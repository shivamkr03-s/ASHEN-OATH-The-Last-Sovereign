import type { WeaponDef } from './types';

export type CombatActionState =
  | 'idle'
  | 'light_attack'
  | 'heavy_attack'
  | 'dodge'
  | 'parry'
  | 'block'
  | 'spell'
  | 'heal'
  | 'hurt'
  | 'dead';

export type QueuedCombatInput = 'light' | 'heavy' | 'dodge' | 'parry' | 'spell' | 'heal' | null;

export type AnimNotifyType =
  | 'windup_start'
  | 'hit_trace_start'
  | 'hit_trace_end'
  | 'combo_window_open'
  | 'combo_window_close'
  | 'iframe_start'
  | 'iframe_end'
  | 'action_end';

export interface AnimNotifyEvent {
  time: number; // normalized 0..1 within action duration
  type: AnimNotifyType;
}

export interface CombatActionSpec {
  state: CombatActionState;
  duration: number;
  staminaCost: number;
  comboStep: number;
  isHeavy: boolean;
  damageMultiplier: number;
  poiseMultiplier: number;
  lungeSpeed: number;
  notifies: AnimNotifyEvent[];
}

export interface CombatTickResult {
  notifiesFired: AnimNotifyType[];
  hitWindowJustOpened: boolean;
  hitWindowActive: boolean;
  iFramesActive: boolean;
  comboWindowOpen: boolean;
  actionStarted: CombatActionSpec | null;
  actionEnded: boolean;
  lungeSpeed: number;
}

export function buildLightComboSpec(weapon: WeaponDef, step: 1 | 2 | 3): CombatActionSpec {
  const stepMult = step === 1 ? 1.0 : step === 2 ? 1.05 : 1.24;
  const duration = (weapon.windupLight + weapon.activeLight + weapon.recoveryLight) * stepMult;
  const winEnd = weapon.windupLight / duration;
  const hitEnd = (weapon.windupLight + weapon.activeLight) / duration;
  return {
    state: 'light_attack',
    duration,
    staminaCost: step === 3 ? Math.round(weapon.staminaCostLight * 1.18) : weapon.staminaCostLight,
    comboStep: step,
    isHeavy: false,
    damageMultiplier: step === 1 ? 1.0 : step === 2 ? 1.16 : 1.42,
    poiseMultiplier: step === 3 ? 1.45 : 1.0,
    lungeSpeed: step === 3 ? 3.8 : 2.5,
    notifies: [
      { time: 0.0, type: 'windup_start' },
      { time: Math.min(0.6, winEnd), type: 'hit_trace_start' },
      { time: Math.min(0.8, hitEnd), type: 'hit_trace_end' },
      { time: Math.min(0.82, hitEnd * 0.92), type: 'combo_window_open' },
      { time: 0.98, type: 'combo_window_close' },
      { time: 1.0, type: 'action_end' },
    ],
  };
}

export function buildHeavyComboSpec(weapon: WeaponDef, step: 1 | 2): CombatActionSpec {
  const duration =
    (weapon.windupHeavy + weapon.activeHeavy + weapon.recoveryHeavy) * (step === 2 ? 1.15 : 1.0);
  const winEnd = weapon.windupHeavy / duration;
  const hitEnd = (weapon.windupHeavy + weapon.activeHeavy) / duration;
  return {
    state: 'heavy_attack',
    duration,
    staminaCost: step === 2 ? Math.round(weapon.staminaCostHeavy * 1.15) : weapon.staminaCostHeavy,
    comboStep: step,
    isHeavy: true,
    damageMultiplier: step === 1 ? 1.58 : 1.95,
    poiseMultiplier: step === 1 ? 1.85 : 2.3,
    lungeSpeed: step === 2 ? 5.2 : 4.2,
    notifies: [
      { time: 0.0, type: 'windup_start' },
      { time: Math.min(0.65, winEnd), type: 'hit_trace_start' },
      { time: Math.min(0.82, hitEnd), type: 'hit_trace_end' },
      { time: Math.min(0.86, hitEnd * 0.95), type: 'combo_window_open' },
      { time: 0.98, type: 'combo_window_close' },
      { time: 1.0, type: 'action_end' },
    ],
  };
}

export const DODGE_SPEC: CombatActionSpec = {
  state: 'dodge',
  duration: 0.48,
  staminaCost: 20,
  comboStep: 0,
  isHeavy: false,
  damageMultiplier: 0,
  poiseMultiplier: 0,
  lungeSpeed: 13.8,
  notifies: [
    { time: 0.04, type: 'iframe_start' },
    { time: 0.72, type: 'iframe_end' },
    { time: 0.84, type: 'combo_window_open' },
    { time: 1.0, type: 'action_end' },
  ],
};

export const PARRY_SPEC: CombatActionSpec = {
  state: 'parry',
  duration: 0.44,
  staminaCost: 12,
  comboStep: 0,
  isHeavy: false,
  damageMultiplier: 0,
  poiseMultiplier: 0,
  lungeSpeed: 0,
  notifies: [
    { time: 0.05, type: 'iframe_start' },
    { time: 0.64, type: 'iframe_end' },
    { time: 1.0, type: 'action_end' },
  ],
};

/**
 * Closest distance squared from point P to segment AB in XZ plane.
 * Used by animation-notify weapon blade trace (socket -> tip) hit detection.
 */
export function pointToSegmentDistSqXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq)) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

export class CombatStateMachine {
  public state: CombatActionState = 'idle';
  public currentSpec: CombatActionSpec | null = null;
  public actionElapsed = 0;
  public stamina = 160;
  public maxStamina = 160;
  public staminaRegenRate = 40;
  public staminaRegenDelay = 0;
  public exhaustedLockout = false;

  public hitWindowActive = false;
  public iFramesActive = false;
  public comboWindowOpen = false;
  public queuedInput: QueuedCombatInput = null;
  public queueTimer = 0;
  public comboResetTimer = 0;
  public comboStep = 0;
  public lastAttackWasHeavy = false;
  public hitActorIds = new Set<number>();

  private firedNotifyIndices = new Set<number>();

  public configureStamina(maxStamina: number, regenRate: number): void {
    this.maxStamina = maxStamina;
    this.staminaRegenRate = regenRate;
    this.stamina = Math.min(this.stamina, maxStamina);
  }

  public reset(maxStamina: number, regenRate: number): void {
    this.state = 'idle';
    this.currentSpec = null;
    this.actionElapsed = 0;
    this.maxStamina = maxStamina;
    this.stamina = maxStamina;
    this.staminaRegenRate = regenRate;
    this.staminaRegenDelay = 0;
    this.exhaustedLockout = false;
    this.hitWindowActive = false;
    this.iFramesActive = false;
    this.comboWindowOpen = false;
    this.queuedInput = null;
    this.queueTimer = 0;
    this.comboResetTimer = 0;
    this.comboStep = 0;
    this.lastAttackWasHeavy = false;
    this.hitActorIds.clear();
    this.firedNotifyIndices.clear();
  }

  public queueInput(input: Exclude<QueuedCombatInput, null>, windowSec = 0.24): void {
    if (this.state === 'dead') return;
    this.queuedInput = input;
    this.queueTimer = windowSec;
  }

  public triggerHurt(duration = 0.24): void {
    if (this.state === 'dead') return;
    this.state = 'hurt';
    this.currentSpec = {
      state: 'hurt',
      duration,
      staminaCost: 0,
      comboStep: 0,
      isHeavy: false,
      damageMultiplier: 0,
      poiseMultiplier: 0,
      lungeSpeed: 0,
      notifies: [{ time: 1.0, type: 'action_end' }],
    };
    this.actionElapsed = 0;
    this.hitWindowActive = false;
    this.iFramesActive = false;
    this.comboWindowOpen = false;
    this.firedNotifyIndices.clear();
  }

  public triggerDead(): void {
    this.state = 'dead';
    this.currentSpec = null;
    this.hitWindowActive = false;
    this.iFramesActive = false;
    this.comboWindowOpen = false;
    this.queuedInput = null;
  }

  public drainBlockStamina(amount: number): void {
    this.stamina = Math.max(0, this.stamina - amount);
    this.staminaRegenDelay = 0.65;
    if (this.stamina <= 0.1) {
      this.exhaustedLockout = true;
    }
  }

  public startCustomAction(state: 'spell' | 'heal', duration: number): boolean {
    if (this.state !== 'idle' && this.state !== 'block') return false;
    this.state = state;
    this.currentSpec = {
      state,
      duration,
      staminaCost: 0,
      comboStep: 0,
      isHeavy: false,
      damageMultiplier: 0,
      poiseMultiplier: 0,
      lungeSpeed: 0,
      notifies: [{ time: 1.0, type: 'action_end' }],
    };
    this.actionElapsed = 0;
    this.hitWindowActive = false;
    this.iFramesActive = false;
    this.comboWindowOpen = false;
    this.firedNotifyIndices.clear();
    return true;
  }

  public canSpendStamina(): boolean {
    return !this.exhaustedLockout && this.stamina > 1.0;
  }

  private spendStamina(cost: number): boolean {
    if (!this.canSpendStamina()) return false;
    this.stamina = Math.max(0, this.stamina - cost);
    this.staminaRegenDelay = cost >= 24 ? 0.68 : 0.52;
    if (this.stamina <= 0.1) {
      this.exhaustedLockout = true;
    }
    return true;
  }

  private beginSpec(spec: CombatActionSpec): boolean {
    if (spec.staminaCost > 0 && !this.spendStamina(spec.staminaCost)) {
      return false;
    }
    this.state = spec.state;
    this.currentSpec = spec;
    this.actionElapsed = 0;
    this.hitWindowActive = false;
    this.iFramesActive = false;
    this.comboWindowOpen = false;
    this.comboResetTimer = 0.9;
    this.hitActorIds.clear();
    this.firedNotifyIndices.clear();
    if (spec.state === 'light_attack' || spec.state === 'heavy_attack') {
      this.comboStep = spec.comboStep;
      this.lastAttackWasHeavy = spec.isHeavy;
    }
    return true;
  }

  private tryConsumeQueued(weapon: WeaponDef): CombatActionSpec | null {
    if (!this.queuedInput) return null;
    const req = this.queuedInput;
    let spec: CombatActionSpec | null = null;
    if (req === 'dodge') {
      spec = DODGE_SPEC;
    } else if (req === 'parry') {
      spec = PARRY_SPEC;
    } else if (req === 'light') {
      const nextStep = (this.state === 'light_attack' || this.comboResetTimer > 0) && !this.lastAttackWasHeavy
        ? ((this.comboStep % 3) + 1) as 1 | 2 | 3
        : 1;
      spec = buildLightComboSpec(weapon, nextStep);
    } else if (req === 'heavy') {
      const nextStep = (this.lastAttackWasHeavy && this.comboStep === 1 && this.comboResetTimer > 0) ||
        (!this.lastAttackWasHeavy && this.comboStep >= 2 && this.comboResetTimer > 0)
        ? 2
        : 1;
      spec = buildHeavyComboSpec(weapon, nextStep as 1 | 2);
    }

    if (!spec) return null;
    if (this.beginSpec(spec)) {
      this.queuedInput = null;
      this.queueTimer = 0;
      return spec;
    }
    return null;
  }

  public tick(
    dt: number,
    weapon: WeaponDef,
    holdingBlock: boolean
  ): CombatTickResult {
    const notifiesFired: AnimNotifyType[] = [];
    let hitWindowJustOpened = false;
    let actionStarted: CombatActionSpec | null = null;
    let actionEnded = false;

    if (this.queueTimer > 0) {
      this.queueTimer = Math.max(0, this.queueTimer - dt);
      if (this.queueTimer === 0) this.queuedInput = null;
    }

    if (this.comboResetTimer > 0 && (this.state === 'idle' || this.state === 'block')) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer === 0) {
        this.comboStep = 0;
        this.lastAttackWasHeavy = false;
      }
    }

    // Stamina regeneration with exhaustion lockout recovery threshold (20%)
    if (this.staminaRegenDelay > 0) {
      this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - dt);
    } else if (this.state === 'idle' || this.state === 'block') {
      const rate = this.state === 'block' ? this.staminaRegenRate * 0.32 : this.staminaRegenRate;
      this.stamina = Math.min(this.maxStamina, this.stamina + rate * dt);
      if (this.exhaustedLockout && this.stamina >= this.maxStamina * 0.2) {
        this.exhaustedLockout = false;
      }
    }

    if (this.state === 'dead') {
      return {
        notifiesFired,
        hitWindowJustOpened,
        hitWindowActive: false,
        iFramesActive: false,
        comboWindowOpen: false,
        actionStarted,
        actionEnded,
        lungeSpeed: 0,
      };
    }

    if (this.state === 'idle' || this.state === 'block') {
      const started = this.tryConsumeQueued(weapon);
      if (started) {
        actionStarted = started;
      } else {
        this.state = holdingBlock && this.canSpendStamina() ? 'block' : 'idle';
      }
    }

    if (this.currentSpec) {
      this.actionElapsed += dt;
      const normTime = Math.min(1, this.actionElapsed / Math.max(0.001, this.currentSpec.duration));

      // Dispatch animation notifies whose normalized timestamp has been reached
      for (let i = 0; i < this.currentSpec.notifies.length; i++) {
        if (this.firedNotifyIndices.has(i)) continue;
        const notify = this.currentSpec.notifies[i];
        if (normTime >= notify.time) {
          this.firedNotifyIndices.add(i);
          notifiesFired.push(notify.type);
          switch (notify.type) {
            case 'hit_trace_start':
              this.hitWindowActive = true;
              hitWindowJustOpened = true;
              break;
            case 'hit_trace_end':
              this.hitWindowActive = false;
              break;
            case 'combo_window_open':
              this.comboWindowOpen = true;
              break;
            case 'combo_window_close':
              this.comboWindowOpen = false;
              break;
            case 'iframe_start':
              this.iFramesActive = true;
              break;
            case 'iframe_end':
              this.iFramesActive = false;
              break;
            case 'action_end':
              actionEnded = true;
              break;
            default:
              break;
          }
        }
      }

      // Allow queued combo/dodge cancel once ComboWindowOpen notify fires
      if (this.comboWindowOpen && this.queuedInput && !actionStarted) {
        const chained = this.tryConsumeQueued(weapon);
        if (chained) {
          actionStarted = chained;
        }
      }

      if (actionEnded && !actionStarted) {
        this.state = holdingBlock && this.canSpendStamina() ? 'block' : 'idle';
        this.currentSpec = null;
        this.actionElapsed = 0;
        this.hitWindowActive = false;
        this.iFramesActive = false;
        this.comboWindowOpen = false;
      }
    }

    const lungeSpeed =
      this.currentSpec && (this.state === 'dodge' || this.hitWindowActive)
        ? this.currentSpec.lungeSpeed *
          (this.state === 'dodge' ? 1 - Math.min(0.42, (this.actionElapsed / this.currentSpec.duration) * 0.42) : 1)
        : 0;

    return {
      notifiesFired,
      hitWindowJustOpened,
      hitWindowActive: this.hitWindowActive,
      iFramesActive: this.iFramesActive,
      comboWindowOpen: this.comboWindowOpen,
      actionStarted,
      actionEnded,
      lungeSpeed,
    };
  }
}
