import assert from 'node:assert/strict';
import test from 'node:test';
import { ARMORS, BOSSES, SPELLS, WEAPONS } from './catalog';
import {
  applyBossDefeat,
  applyLevelUp,
  applyUpgradeWeapon,
  canAcquireAttackToken,
  canLevelUp,
  canUpgradeWeapon,
  checkParryTiming,
  computeAngleDelta,
  computeDamageWithResist,
  computeDerivedStats,
  computeSpellDamage,
  consumeStamina,
  createInitialSaveState,
  deserializeSave,
  isBackstabAngle,
  isDodgeInvulnerable,
  resolveMeleeHit,
  selectNextEnemyAction,
  serializeSave,
  sovereignPowerScale,
  tickStamina,
  updateInputBuffer,
  upgradeWeaponCost,
  xpForNextLevel,
} from './rules';

test('XP threshold scales monotonically and leveling consumes shards', () => {
  const s0 = createInitialSaveState();
  const c1 = xpForNextLevel(1);
  const c2 = xpForNextLevel(2);
  assert.ok(c2 > c1);

  const wealthy = { ...s0, shards: c1 + 50 };
  assert.equal(canLevelUp(wealthy), true);
  const leveled = applyLevelUp(wealthy, 'strength');
  assert.equal(leveled.level, 2);
  assert.equal(leveled.attributes.strength, s0.attributes.strength + 1);
  assert.equal(leveled.shards, 50);

  const poor = { ...s0, shards: 10 };
  assert.equal(canLevelUp(poor), false);
  assert.deepEqual(applyLevelUp(poor, 'vitality'), poor);
});

test('derived stats scale with attributes, weapon upgrades, and defeated bosses', () => {
  const attrs = { vitality: 10, endurance: 10, strength: 12, dexterity: 10, intelligence: 8 };
  const base = computeDerivedStats(attrs, WEAPONS.ashen_longsword, 0, ARMORS.fallen_knight, 0);
  const upgraded = computeDerivedStats(attrs, WEAPONS.ashen_longsword, 3, ARMORS.fallen_knight, 2);
  assert.ok(upgraded.attackPower > base.attackPower);
  assert.ok(upgraded.maxHp > base.maxHp);
  assert.ok(upgraded.maxFlasks >= base.maxFlasks);

  const spellWithSword = computeSpellDamage(SPELLS.soul_lance.damage, 12, WEAPONS.ashen_longsword);
  const spellWithStaff = computeSpellDamage(SPELLS.soul_lance.damage, 12, WEAPONS.astral_staff);
  assert.ok(spellWithStaff > spellWithSword);
});

test('combat mitigation respects resistances and shield block', () => {
  const unblocked = computeDamageWithResist(100, 'fire', 20, ARMORS.fallen_knight, false);
  const fireArmor = computeDamageWithResist(100, 'fire', 20, ARMORS.ember_plate, false);
  const blocked = computeDamageWithResist(100, 'fire', 20, ARMORS.fallen_knight, true);
  assert.ok(fireArmor < unblocked);
  assert.ok(blocked < unblocked * 0.4);
  assert.ok(computeDamageWithResist(0, 'physical', 999, ARMORS.sovereign_regalia, true) >= 1);
});

test('melee hit resolves combo multipliers, heavy poise, backstabs, and crits', () => {
  const facingNorth = Math.PI; // forward vector (0, -1)
  assert.equal(
    isBackstabAngle({ x: 0, z: 3 }, { x: 0, z: 0 }, facingNorth),
    true
  );
  assert.equal(
    isBackstabAngle({ x: 0, z: -3 }, { x: 0, z: 0 }, facingNorth),
    false
  );

  const light1 = resolveMeleeHit({
    attackPower: 100,
    comboStep: 1,
    isHeavy: false,
    isCritical: false,
    targetStaggered: false,
    attackerPos: { x: 0, z: -3 },
    targetPos: { x: 0, z: 0 },
    targetFacingRad: facingNorth,
  });
  const heavy = resolveMeleeHit({
    attackPower: 100,
    comboStep: 1,
    isHeavy: true,
    isCritical: false,
    targetStaggered: false,
    attackerPos: { x: 0, z: -3 },
    targetPos: { x: 0, z: 0 },
    targetFacingRad: facingNorth,
  });
  const crit = resolveMeleeHit({
    attackPower: 100,
    comboStep: 1,
    isHeavy: false,
    isCritical: true,
    targetStaggered: true,
    attackerPos: { x: 0, z: -3 },
    targetPos: { x: 0, z: 0 },
    targetFacingRad: facingNorth,
  });
  assert.equal(light1.damage, 100);
  assert.ok(heavy.damage > light1.damage);
  assert.ok(heavy.poiseMult > light1.poiseMult);
  assert.equal(crit.isCrit, true);
  assert.ok(crit.damage > heavy.damage);
});

test('parry window, dodge i-frames, stamina regen, and input buffering work', () => {
  assert.equal(checkParryTiming(0.1), true);
  assert.equal(checkParryTiming(0.4), false);
  assert.equal(isDodgeInvulnerable(0.2), true);
  assert.equal(isDodgeInvulnerable(0.5), false);

  const spend = consumeStamina(50, 20);
  assert.equal(spend.allowed, true);
  assert.equal(spend.stamina, 30);
  assert.equal(tickStamina(30, 100, 40, spend.delayRemaining, 0.2, false).stamina, 30);
  assert.ok(tickStamina(30, 100, 40, 0, 0.5, false).stamina > 30);
  assert.equal(consumeStamina(0, 20).allowed, false);

  const buffered = updateInputBuffer(0, true, 0.016);
  assert.ok(buffered > 0.1);
  assert.ok(updateInputBuffer(buffered, false, 0.05) < buffered);
});

test('weapon upgrading, boss defeat rewards, and save serialization preserve progress', () => {
  let save = createInitialSaveState();
  save.shards = 1000;
  save.upgradeStones = 4;
  assert.equal(canUpgradeWeapon(save, 'ashen_longsword'), true);
  const cost = upgradeWeaponCost(0);
  save = applyUpgradeWeapon(save, 'ashen_longsword');
  assert.equal(save.weaponLevels.ashen_longsword, 1);
  assert.equal(save.shards, 1000 - cost.shards);

  const result = applyBossDefeat(save, 'iron_colossus');
  assert.equal(result.newWeaponId, BOSSES.iron_colossus.weaponRewardId);
  assert.ok(result.save.defeatedBosses.includes('iron_colossus'));
  assert.ok(result.save.quests.find((q) => q.id === 'q_forge')?.completed);

  const roundTrip = deserializeSave(serializeSave(result.save));
  assert.ok(roundTrip);
  assert.equal(roundTrip.weaponLevels.ashen_longsword, 1);
  assert.ok(roundTrip.unlockedWeapons.includes('iron_cleaver'));
  assert.equal(deserializeSave('{broken'), null);
});

test('enemy AI state selection and attack token pool keep combat fair', () => {
  assert.equal(canAcquireAttackToken(0, 2), true);
  assert.equal(canAcquireAttackToken(2, 2), false);

  assert.equal(
    selectNextEnemyAction({
      archetype: 'knight',
      distToPlayer: 3,
      hasAttackToken: true,
      cooldownRemaining: 0,
      aggroRange: 20,
      attackRange: 3.5,
    }),
    'windup'
  );
  assert.equal(
    selectNextEnemyAction({
      archetype: 'knight',
      distToPlayer: 3,
      hasAttackToken: false,
      cooldownRemaining: 0,
      aggroRange: 20,
      attackRange: 3.5,
    }),
    'strafe'
  );
  assert.equal(
    selectNextEnemyAction({
      archetype: 'archer',
      distToPlayer: 4,
      hasAttackToken: false,
      cooldownRemaining: 1.0,
      aggroRange: 24,
      attackRange: 18,
    }),
    'strafe'
  );
  assert.ok(Math.abs(computeAngleDelta(0.1, Math.PI * 2 - 0.1) + 0.2) < 0.001);

  const unweakened = sovereignPowerScale(0, 0);
  const weakened = sovereignPowerScale(4, 0);
  assert.ok(weakened.bossDamageScale < unweakened.bossDamageScale);
  assert.ok(weakened.playerBonusMult > unweakened.playerBonusMult);
});
