import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAPONS } from './catalog';
import {
  CombatStateMachine,
  pointToSegmentDistSqXZ,
} from './combatStateMachine';

test('light combo queues seamlessly across combo_window_open notify into 3-hit chain', () => {
  const sm = new CombatStateMachine();
  sm.reset(160, 40);

  sm.queueInput('light');
  const start = sm.tick(0.016, WEAPONS.ashen_longsword, false);
  assert.equal(sm.state, 'light_attack');
  assert.equal(sm.comboStep, 1);
  assert.ok(start.actionStarted);
  assert.ok(sm.stamina < 160);

  // Advance until hit window opens and queue next light attack
  let sawHitStart = false;
  for (let i = 0; i < 40; i++) {
    const res = sm.tick(0.02, WEAPONS.ashen_longsword, false);
    if (res.notifiesFired.includes('hit_trace_start')) sawHitStart = true;
    if (sm.hitWindowActive) {
      sm.queueInput('light');
    }
    if (res.actionStarted && res.actionStarted.comboStep === 2) {
      break;
    }
  }
  assert.equal(sawHitStart, true);
  assert.equal(sm.comboStep, 2);
  assert.equal(sm.state, 'light_attack');
});

test('light combo chains cleanly into heavy finisher step 2', () => {
  const sm = new CombatStateMachine();
  sm.reset(200, 40);

  sm.queueInput('light');
  sm.tick(0.016, WEAPONS.ashen_longsword, false);
  // Advance to combo 2
  for (let i = 0; i < 30; i++) {
    sm.tick(0.025, WEAPONS.ashen_longsword, false);
    if (sm.comboWindowOpen && sm.comboStep === 1) sm.queueInput('light');
    if (sm.comboStep === 2) break;
  }
  assert.equal(sm.comboStep, 2);
  for (let i = 0; i < 30; i++) {
    const res = sm.tick(0.025, WEAPONS.ashen_longsword, false);
    if (sm.hitWindowActive || sm.comboWindowOpen) {
      sm.queueInput('heavy');
    }
    if (res.actionStarted?.isHeavy) break;
  }
  assert.equal(sm.state, 'heavy_attack');
  assert.equal(sm.comboStep, 2);
});

test('dodge roll grants exact i-frame window from animation notifies', () => {
  const sm = new CombatStateMachine();
  sm.reset(120, 40);
  sm.queueInput('dodge');
  sm.tick(0.01, WEAPONS.ashen_longsword, false);
  assert.equal(sm.state, 'dodge');

  let enteredIFrames = false;
  let exitedIFrames = false;
  for (let i = 0; i < 30; i++) {
    const res = sm.tick(0.02, WEAPONS.ashen_longsword, false);
    if (res.notifiesFired.includes('iframe_start')) enteredIFrames = true;
    if (res.notifiesFired.includes('iframe_end')) exitedIFrames = true;
  }
  assert.equal(enteredIFrames, true);
  assert.equal(exitedIFrames, true);
  assert.equal(sm.state, 'idle');
});

test('stamina exhaustion locks out actions until regen reaches 20% threshold', () => {
  const sm = new CombatStateMachine();
  sm.reset(100, 50);
  sm.drainBlockStamina(100);
  assert.equal(sm.exhaustedLockout, true);
  assert.equal(sm.canSpendStamina(), false);

  sm.queueInput('dodge');
  sm.tick(0.1, WEAPONS.ashen_longsword, false);
  assert.equal(sm.state, 'idle'); // Blocked during lockout

  // Tick past regen delay and up past 20 stamina
  for (let i = 0; i < 20; i++) {
    sm.tick(0.1, WEAPONS.ashen_longsword, false);
  }
  assert.equal(sm.exhaustedLockout, false);
  assert.equal(sm.canSpendStamina(), true);
});

test('swept segment hit-detection measures accurate distance from blade socket to tip', () => {
  // Blade extending from (0, 0) to (0, 4)
  assert.ok(pointToSegmentDistSqXZ(0.3, 2.0, 0, 0, 0, 4) < 0.12);
  assert.ok(pointToSegmentDistSqXZ(0, 4.4, 0, 0, 0, 4) < 0.2);
  assert.ok(pointToSegmentDistSqXZ(2.0, 2.0, 0, 0, 0, 4) > 3.5);
});
