import { ARMORS, BIOMES, BOSSES, INITIAL_QUESTS, SPELLS, WEAPONS } from './catalog';
import type {
  ArmorDef,
  BiomeId,
  DamageType,
  DerivedStats,
  EnemyArchetype,
  EnemyBehaviorState,
  PlayerAttributes,
  SaveState,
  WeaponDef,
} from './types';

export const SAVE_STORAGE_KEY = 'ashen_realm_save_v1';
export const SETTINGS_STORAGE_KEY = 'ashen_realm_settings_v1';

export function xpForNextLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.round(140 + (safeLevel - 1) * 95 + Math.pow(safeLevel - 1, 1.55) * 40);
}

export function canLevelUp(save: Pick<SaveState, 'level' | 'shards'>): boolean {
  return save.shards >= xpForNextLevel(save.level);
}

export function computeDerivedStats(
  attrs: PlayerAttributes,
  weapon: WeaponDef,
  weaponLevel: number,
  armor: ArmorDef,
  defeatedBossCount = 0
): DerivedStats {
  const maxHp = Math.round(140 + attrs.vitality * 18 + Math.min(defeatedBossCount, 4) * 15);
  const maxStamina = Math.round(90 + attrs.endurance * 7);
  const maxMana = Math.round(60 + attrs.intelligence * 12);

  const upgradeBonus = 1 + Math.max(0, weaponLevel) * 0.14;
  const rawAttack =
    weapon.baseDamage +
    attrs.strength * weapon.strScaling +
    attrs.dexterity * weapon.dexScaling +
    attrs.intelligence * weapon.intScaling;
  const attackPower = Math.round(rawAttack * upgradeBonus);

  const defense = Math.round(armor.defense + attrs.vitality * 0.8 + attrs.endurance * 0.6);
  const poise = Math.round(armor.poise + attrs.endurance * 1.4);
  const maxFlasks = Math.min(8, 4 + Math.floor(defeatedBossCount / 2) + (attrs.vitality >= 15 ? 1 : 0));
  const flaskHeal = Math.round(maxHp * 0.48);
  const staminaRegen = Math.round(30 + attrs.endurance * 1.15);

  return {
    maxHp,
    maxStamina,
    maxMana,
    attackPower,
    defense,
    poise,
    maxFlasks,
    flaskHeal,
    staminaRegen,
  };
}

export function computeSpellDamage(spellBase: number, intelligence: number, weapon: WeaponDef): number {
  const staffBonus = weapon.kind === 'staff' ? 1.32 : 1.0;
  return Math.round((spellBase + intelligence * 3.8) * staffBonus);
}

export function computeDamageWithResist(
  incomingDamage: number,
  damageType: DamageType,
  defense: number,
  armor: ArmorDef,
  isBlocking = false
): number {
  const flatMitigation = 100 / (100 + Math.max(0, defense) * 1.4);
  let resist = 0;
  if (damageType === 'fire') resist = armor.fireResist;
  else if (damageType === 'frost') resist = armor.frostResist;
  else if (damageType === 'arcane' || damageType === 'lightning') resist = armor.arcaneResist;

  const afterResist = incomingDamage * flatMitigation * (1 - Math.min(0.65, resist));
  const afterBlock = isBlocking ? afterResist * 0.25 : afterResist;
  return Math.max(1, Math.round(afterBlock));
}

export interface MeleeHitInput {
  attackPower: number;
  comboStep: number;
  isHeavy: boolean;
  isCritical: boolean;
  targetStaggered: boolean;
  targetPos: { x: number; z: number };
  attackerPos: { x: number; z: number };
  targetFacingRad: number;
  damageMultiplier?: number;
}

export function isBackstabAngle(
  attackerPos: { x: number; z: number },
  targetPos: { x: number; z: number },
  targetFacingRad: number
): boolean {
  const toAttackerX = attackerPos.x - targetPos.x;
  const toAttackerZ = attackerPos.z - targetPos.z;
  const len = Math.hypot(toAttackerX, toAttackerZ);
  if (len < 0.001) return false;
  // Target faces (sin(facing), cos(facing)) in Three.js Y-up
  const fx = Math.sin(targetFacingRad);
  const fz = Math.cos(targetFacingRad);
  const dot = (toAttackerX * fx + toAttackerZ * fz) / len;
  return dot < -0.58;
}

export function resolveMeleeHit(input: MeleeHitInput): {
  damage: number;
  isCrit: boolean;
  poiseMult: number;
} {
  let mult = input.damageMultiplier ?? 1;
  if (input.isHeavy) mult *= 1.55;
  else if (input.comboStep === 2) mult *= 1.15;
  else if (input.comboStep === 3) mult *= 1.38;

  const backstab = isBackstabAngle(input.attackerPos, input.targetPos, input.targetFacingRad);
  const isCrit = input.isCritical || input.targetStaggered || backstab;
  if (input.isCritical) mult *= 2.1;
  else if (input.targetStaggered) mult *= 1.65;
  else if (backstab) mult *= 1.55;

  const poiseMult = input.isHeavy ? 1.85 : input.comboStep === 3 ? 1.4 : 1.0;
  return {
    damage: Math.max(1, Math.round(input.attackPower * mult)),
    isCrit,
    poiseMult,
  };
}

export function checkParryTiming(parryElapsedSec: number, windowSec = 0.28): boolean {
  return parryElapsedSec >= 0 && parryElapsedSec <= windowSec;
}

export function isDodgeInvulnerable(dodgeElapsedSec: number, iFrameDuration = 0.34): boolean {
  return dodgeElapsedSec >= 0 && dodgeElapsedSec <= iFrameDuration;
}

export function tickStamina(
  current: number,
  max: number,
  regenPerSec: number,
  regenDelayRemaining: number,
  dt: number,
  isBlocking: boolean
): { stamina: number; delayRemaining: number } {
  if (regenDelayRemaining > 0) {
    return {
      stamina: Math.max(0, Math.min(max, current)),
      delayRemaining: Math.max(0, regenDelayRemaining - dt),
    };
  }
  const rate = isBlocking ? regenPerSec * 0.32 : regenPerSec;
  return {
    stamina: Math.min(max, current + rate * dt),
    delayRemaining: 0,
  };
}

export function consumeStamina(
  current: number,
  cost: number,
  delayOnSpend = 0.55
): { allowed: boolean; stamina: number; delayRemaining: number } {
  if (current <= 0.5) {
    return { allowed: false, stamina: 0, delayRemaining: delayOnSpend };
  }
  return {
    allowed: true,
    stamina: Math.max(0, current - cost),
    delayRemaining: delayOnSpend,
  };
}

export function upgradeWeaponCost(currentLevel: number): { shards: number; stones: number } {
  const safe = Math.max(0, currentLevel);
  return {
    shards: 160 + safe * 140,
    stones: 1 + Math.floor(safe / 2),
  };
}

export function canUpgradeWeapon(save: SaveState, weaponId: string): boolean {
  if (!save.unlockedWeapons.includes(weaponId)) return false;
  const lvl = save.weaponLevels[weaponId] ?? 0;
  if (lvl >= 10) return false;
  const cost = upgradeWeaponCost(lvl);
  return save.shards >= cost.shards && save.upgradeStones >= cost.stones;
}

export function applyUpgradeWeapon(save: SaveState, weaponId: string): SaveState {
  if (!canUpgradeWeapon(save, weaponId)) return save;
  const lvl = save.weaponLevels[weaponId] ?? 0;
  const cost = upgradeWeaponCost(lvl);
  return {
    ...save,
    shards: save.shards - cost.shards,
    upgradeStones: save.upgradeStones - cost.stones,
    weaponLevels: {
      ...save.weaponLevels,
      [weaponId]: lvl + 1,
    },
  };
}

export function applyLevelUp(save: SaveState, stat: keyof PlayerAttributes): SaveState {
  const cost = xpForNextLevel(save.level);
  if (save.shards < cost) return save;
  return {
    ...save,
    level: save.level + 1,
    shards: save.shards - cost,
    attributes: {
      ...save.attributes,
      [stat]: save.attributes[stat] + 1,
    },
  };
}

export function createInitialSaveState(): SaveState {
  return {
    version: 1,
    playerName: 'Ashen Wanderer',
    level: 1,
    shards: 180,
    totalShardsEarned: 180,
    upgradeStones: 2,
    attributes: {
      vitality: 10,
      endurance: 10,
      strength: 11,
      dexterity: 10,
      intelligence: 9,
    },
    currentBiome: 'forgotten_kingdom',
    unlockedWeapons: ['ashen_longsword', 'cinder_greatsword', 'astral_staff', 'twin_fangs', 'dawn_guard', 'dusk_bow'],
    equippedWeaponId: 'ashen_longsword',
    weaponLevels: {
      ashen_longsword: 0,
      cinder_greatsword: 0,
      astral_staff: 0,
    },
    unlockedArmors: ['fallen_knight'],
    equippedArmorId: 'fallen_knight',
    equippedSpellId: 'soul_lance',
    unlockedSpells: ['soul_lance', 'ember_wave', 'rime_nova', 'vital_ward'],
    defeatedBosses: [],
    collectedShrines: [],
    discoveredBiomes: ['forgotten_kingdom'],
    quests: INITIAL_QUESTS.map((q) => ({ ...q })),
    deaths: 0,
    enemiesSlain: 0,
    playTimeSec: 0,
    bestClearTimeSec: null,
    newGamePlus: 0,
    savedAt: new Date().toISOString(),
  };
}

export function applyBossDefeat(save: SaveState, bossId: string): {
  save: SaveState;
  newWeaponId: string | null;
  newArmorId: string | null;
  shardsGained: number;
  allDefeated: boolean;
} {
  const boss = BOSSES[bossId];
  if (!boss) {
    return { save, newWeaponId: null, newArmorId: null, shardsGained: 0, allDefeated: false };
  }

  const firstClear = !save.defeatedBosses.includes(bossId);
  const shardsGained = firstClear ? boss.shardReward : Math.round(boss.shardReward * 0.45);
  const defeatedBosses = firstClear ? [...save.defeatedBosses, bossId] : save.defeatedBosses;

  const unlockedWeapons = [...save.unlockedWeapons];
  let newWeaponId: string | null = null;
  if (boss.weaponRewardId && WEAPONS[boss.weaponRewardId] && !unlockedWeapons.includes(boss.weaponRewardId)) {
    unlockedWeapons.push(boss.weaponRewardId);
    newWeaponId = boss.weaponRewardId;
  }

  const unlockedArmors = [...save.unlockedArmors];
  let newArmorId: string | null = null;
  if (boss.armorRewardId && ARMORS[boss.armorRewardId] && !unlockedArmors.includes(boss.armorRewardId)) {
    unlockedArmors.push(boss.armorRewardId);
    newArmorId = boss.armorRewardId;
  }

  let questBonus = 0;
  const quests = save.quests.map((q) => {
    if (!q.completed && q.targetBossId === bossId) {
      questBonus += q.rewardShards;
      return { ...q, completed: true };
    }
    return q;
  });

  const totalGain = shardsGained + questBonus;
  const allDefeated = Object.keys(BOSSES).every((id) => defeatedBosses.includes(id));

  const nextSave: SaveState = {
    ...save,
    shards: save.shards + totalGain,
    totalShardsEarned: save.totalShardsEarned + totalGain,
    upgradeStones: save.upgradeStones + (firstClear ? 2 : 1),
    defeatedBosses,
    unlockedWeapons,
    weaponLevels: newWeaponId ? { ...save.weaponLevels, [newWeaponId]: 0 } : save.weaponLevels,
    unlockedArmors,
    quests,
    bestClearTimeSec:
      bossId === 'last_sovereign' && (save.bestClearTimeSec === null || save.playTimeSec < save.bestClearTimeSec)
        ? Math.round(save.playTimeSec)
        : save.bestClearTimeSec,
    savedAt: new Date().toISOString(),
  };

  return {
    save: nextSave,
    newWeaponId,
    newArmorId,
    shardsGained: totalGain,
    allDefeated,
  };
}

export function serializeSave(save: SaveState): string {
  return JSON.stringify({ ...save, savedAt: new Date().toISOString() });
}

export function deserializeSave(raw: string | null): SaveState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.attributes) return null;
    const base = createInitialSaveState();
    const biome: BiomeId = parsed.currentBiome && BIOMES[parsed.currentBiome] ? parsed.currentBiome : 'forgotten_kingdom';
    const equippedWeaponId =
      parsed.equippedWeaponId && WEAPONS[parsed.equippedWeaponId] ? parsed.equippedWeaponId : base.equippedWeaponId;
    const equippedArmorId =
      parsed.equippedArmorId && ARMORS[parsed.equippedArmorId] ? parsed.equippedArmorId : base.equippedArmorId;
    const equippedSpellId =
      parsed.equippedSpellId && SPELLS[parsed.equippedSpellId] ? parsed.equippedSpellId : base.equippedSpellId;

    return {
      ...base,
      ...parsed,
      currentBiome: biome,
      equippedWeaponId,
      equippedArmorId,
      equippedSpellId,
      attributes: {
        vitality: Number(parsed.attributes.vitality) || base.attributes.vitality,
        endurance: Number(parsed.attributes.endurance) || base.attributes.endurance,
        strength: Number(parsed.attributes.strength) || base.attributes.strength,
        dexterity: Number(parsed.attributes.dexterity) || base.attributes.dexterity,
        intelligence: Number(parsed.attributes.intelligence) || base.attributes.intelligence,
      },
      unlockedWeapons: Array.isArray(parsed.unlockedWeapons)
        ? [...new Set([...parsed.unlockedWeapons.filter((id) => Boolean(WEAPONS[id])), 'twin_fangs','dawn_guard','dusk_bow'])]
        : base.unlockedWeapons,
      unlockedArmors: Array.isArray(parsed.unlockedArmors)
        ? parsed.unlockedArmors.filter((id) => Boolean(ARMORS[id]))
        : base.unlockedArmors,
      defeatedBosses: Array.isArray(parsed.defeatedBosses) ? parsed.defeatedBosses : [],
      collectedShrines: Array.isArray(parsed.collectedShrines) ? parsed.collectedShrines : [],
      discoveredBiomes: Array.isArray(parsed.discoveredBiomes) && parsed.discoveredBiomes.length > 0
        ? parsed.discoveredBiomes.filter((id): id is BiomeId => Boolean(BIOMES[id]))
        : base.discoveredBiomes,
      quests: Array.isArray(parsed.quests) && parsed.quests.length > 0 ? parsed.quests : base.quests,
    };
  } catch {
    return null;
  }
}

export function selectNextEnemyAction(params: {
  archetype: EnemyArchetype;
  distToPlayer: number;
  hasAttackToken: boolean;
  cooldownRemaining: number;
  aggroRange: number;
  attackRange: number;
}): EnemyBehaviorState {
  const { archetype, distToPlayer, hasAttackToken, cooldownRemaining, aggroRange, attackRange } = params;
  if (distToPlayer > aggroRange) return 'patrol';

  if (archetype === 'archer' || archetype === 'sorcerer') {
    const preferredMin = archetype === 'archer' ? 8 : 7;
    if (distToPlayer <= attackRange && hasAttackToken && cooldownRemaining <= 0) {
      return 'windup';
    }
    if (distToPlayer < preferredMin) {
      return 'strafe';
    }
    return distToPlayer > attackRange * 0.9 ? 'chase' : 'strafe';
  }

  // Melee archetypes: knight & vanguard
  if (distToPlayer <= attackRange && hasAttackToken && cooldownRemaining <= 0) {
    return 'windup';
  }
  if (distToPlayer <= attackRange * 1.45 && (!hasAttackToken || cooldownRemaining > 0)) {
    return 'strafe';
  }
  return 'chase';
}

export function canAcquireAttackToken(activeTokens: number, maxTokens = 2): boolean {
  return activeTokens < maxTokens;
}

export function computeAngleDelta(currentRad: number, targetRad: number): number {
  let diff = ((targetRad - currentRad + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function updateInputBuffer(
  timer: number,
  pressedThisFrame: boolean,
  dt: number,
  bufferWindow = 0.14
): number {
  if (pressedThisFrame) return bufferWindow;
  return Math.max(0, timer - dt);
}

export function sovereignPowerScale(defeatedOtherBosses: number, newGamePlus: number): {
  bossDamageScale: number;
  playerBonusMult: number;
} {
  // Each biome guardian felled weakens the Sovereign's eclipse aura by 8%
  const weakening = Math.min(4, Math.max(0, defeatedOtherBosses));
  return {
    bossDamageScale: Math.max(0.68, 1 - weakening * 0.08) * (1 + newGamePlus * 0.25),
    playerBonusMult: 1 + weakening * 0.12,
  };
}

export const talents=[
 {id:'guard',name:'Iron resolve',description:'Guard uses 25% less stamina.',parent:'',cost:180},
 {id:'focus',name:'Still water',description:'Regenerate mana 50% faster.',parent:'',cost:180},
 {id:'riposte',name:'Reckoning',description:'Double soul gained on a parry.',parent:'guard',cost:320},
 {id:'surge',name:'Eclipse',description:'Awakening lasts 14 seconds.',parent:'focus',cost:320}
];
export function learnTalent(save:SaveState,id:string){
 const t=talents.find(a=>a.id===id);
 const active=save.talents??[];
 if(!t||active.includes(t.id)||t.cost>save.shards||(t.parent&&!active.includes(t.parent)))return save;
 return {...save,talents:[...active,id],shards:save.shards-t.cost};
}
export function reinforce(save:SaveState,id:string){
 const lvl=save.armorLevels?.[id]??0, cost=130+lvl*100;
 if(!save.unlockedArmors.includes(id)||lvl>=5||save.shards<cost||!save.upgradeStones)return save;
 return {...save,shards:save.shards-cost,upgradeStones:save.upgradeStones-1,armorLevels:{...save.armorLevels,[id]:lvl+1}};
}
export function equippedArmor(s:SaveState){
 const a=ARMORS[s.equippedArmorId]??ARMORS.fallen_knight,level=s.armorLevels?.[a.id]??0;
 return {...a,defense:a.defense+5*level,poise:a.poise+2*level};
}
