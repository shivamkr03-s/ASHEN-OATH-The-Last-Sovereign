import { VOICE_MANIFEST } from './voiceManifest';
import type { VoiceLanguage } from './types';

export interface DialogueChoice {
  id: string;
  labelEn: string;
  labelHi: string;
  nextLineId?: string;
  action?: 'open_blacksmith' | 'open_realms' | 'dismiss';
}

export interface DialogueEntry {
  id: string;
  speaker: string;
  speakerTitle?: string;
  priority: number; // Higher interrupts lower (10=cinematic, 8=boss, 5=npc, 3=combat)
  oneShot?: boolean;
  choices?: DialogueChoice[];
}

export interface ActiveDialogue {
  id: string;
  speaker: string;
  speakerTitle?: string;
  text: string;
  audioUrl: string;
  durationSec: number;
  elapsedSec: number;
  priority: number;
  nativeAudio: boolean;
  choices?: DialogueChoice[];
}

export interface DialogueHistoryItem {
  id: string;
  speaker: string;
  text: string;
  timestamp: number;
}

export const DIALOGUE_CATALOG: Record<string, DialogueEntry> = {
  intro_01_kingdom: { id: 'intro_01_kingdom', speaker: 'Narrator', speakerTitle: 'Chronicle of Aethoria', priority: 10, oneShot: true },
  intro_02_catastrophe: { id: 'intro_02_catastrophe', speaker: 'Narrator', speakerTitle: 'The Shattering', priority: 10, oneShot: true },
  intro_03_awakening: { id: 'intro_03_awakening', speaker: 'Narrator', speakerTitle: 'Awakening', priority: 10, oneShot: true },
  intro_04_lyra: { id: 'intro_04_lyra', speaker: 'Lyra', speakerTitle: 'Keeper of the Flame', priority: 10, oneShot: true },
  lyra_campfire: {
    id: 'lyra_campfire',
    speaker: 'Lyra',
    speakerTitle: 'Keeper of the Flame',
    priority: 6,
    choices: [
      { id: 'ask_sovereign', labelEn: 'Who was the Sovereign to me?', labelHi: 'सम्राट मेरे कौन थे?', nextLineId: 'lyra_sovereign_truth' },
      { id: 'travel_realms', labelEn: 'Show me the shattered realms', labelHi: 'मुझे टूटे हुए राज्य दिखाओ', action: 'open_realms' },
      { id: 'leave', labelEn: 'I will return', labelHi: 'मैं लौटूँगा', action: 'dismiss' },
    ],
  },
  lyra_sovereign_truth: {
    id: 'lyra_sovereign_truth',
    speaker: 'Lyra',
    speakerTitle: 'Keeper of the Flame',
    priority: 7,
    choices: [
      { id: 'vow', labelEn: 'I remember the burning crown...', labelHi: 'मुझे जलता मुकुट याद आ रहा है...', nextLineId: 'wanderer_vow' },
      { id: 'leave', labelEn: 'Leave', labelHi: 'जाओ', action: 'dismiss' },
    ],
  },
  blacksmith_greet: {
    id: 'blacksmith_greet',
    speaker: 'Blacksmith',
    speakerTitle: 'The Forgotten Smith',
    priority: 6,
    choices: [
      { id: 'temper', labelEn: 'Temper my weapon & gear', labelHi: 'मेरे हथियार और कवच सुधारो', action: 'open_blacksmith' },
      { id: 'leave', labelEn: 'Step away', labelHi: 'वापस जाओ', action: 'dismiss' },
    ],
  },
  blacksmith_upgrade: { id: 'blacksmith_upgrade', speaker: 'Blacksmith', speakerTitle: 'The Forgotten Smith', priority: 5 },
  wanderer_vow: { id: 'wanderer_vow', speaker: 'Ashen Wanderer', speakerTitle: 'Sworn Knight', priority: 6 },
  boss_iron_colossus: { id: 'boss_iron_colossus', speaker: 'The Iron Colossus', speakerTitle: 'Warden of the Crucible', priority: 9, oneShot: true },
  boss_forest_king: { id: 'boss_forest_king', speaker: 'The Hollow Forest King', speakerTitle: 'Antlered Sovereign of Roots', priority: 9, oneShot: true },
  boss_frozen_titan: { id: 'boss_frozen_titan', speaker: 'The Frozen Titan', speakerTitle: 'Lord of the Silent Glacier', priority: 9, oneShot: true },
  boss_abyssal_leviathan: { id: 'boss_abyssal_leviathan', speaker: 'The Abyssal Leviathan', speakerTitle: 'Terror of the Broken Tide', priority: 9, oneShot: true },
  boss_last_sovereign: { id: 'boss_last_sovereign', speaker: 'The Last Sovereign', speakerTitle: 'Heir of the Dying Eclipse', priority: 9, oneShot: true },
  boss_sovereign_phase2: { id: 'boss_sovereign_phase2', speaker: 'The Last Sovereign', speakerTitle: 'Phase II — Eternal Flame', priority: 9, oneShot: true },
  ending_narrator: { id: 'ending_narrator', speaker: 'Narrator', speakerTitle: 'Epilogue', priority: 10 },
};

export const BOSS_INTRO_LINE_BY_ID: Record<string, string> = {
  iron_colossus: 'boss_iron_colossus',
  hollow_forest_king: 'boss_forest_king',
  frozen_titan: 'boss_frozen_titan',
  abyssal_leviathan: 'boss_abyssal_leviathan',
  last_sovereign: 'boss_last_sovereign',
};

/**
 * Pure decoupled dialogue state controller: priority interruption,
 * queue ordering, one-shot deduplication, subtitle timing, and history.
 */
export class DialogueEngine {
  public active: ActiveDialogue | null = null;
  public queue: ActiveDialogue[] = [];
  public history: DialogueHistoryItem[] = [];
  private heardIds: Set<string>;
  private language: VoiceLanguage;

  constructor(language: VoiceLanguage = 'en', initialHeardIds: string[] = []) {
    this.language = language;
    this.heardIds = new Set(initialHeardIds);
  }

  public setLanguage(lang: VoiceLanguage): void {
    this.language = lang;
  }

  public getHeardIds(): string[] {
    return Array.from(this.heardIds);
  }

  public hasHeard(id: string): boolean {
    return this.heardIds.has(id);
  }

  public buildActive(id: string): ActiveDialogue | null {
    const entry = DIALOGUE_CATALOG[id];
    const manifest = VOICE_MANIFEST[id];
    if (!entry || !manifest) return null;
    const loc = this.language === 'hi' ? manifest.hi : manifest.en;
    return {
      id,
      speaker: entry.speaker,
      speakerTitle: entry.speakerTitle,
      text: loc.text,
      audioUrl: loc.url,
      durationSec: Math.max(1.5, loc.durationSec),
      elapsedSec: 0,
      priority: entry.priority,
      nativeAudio: loc.nativeAudio,
      choices: entry.choices,
    };
  }

  /**
   * Triggers a line; returns the newly started ActiveDialogue if it plays immediately,
   * or null if skipped (already heard one-shot) or queued behind higher priority.
   */
  public trigger(id: string, force = false): ActiveDialogue | null {
    const entry = DIALOGUE_CATALOG[id];
    if (!entry) return null;
    if (!force && entry.oneShot && this.heardIds.has(id)) {
      return null;
    }

    const next = this.buildActive(id);
    if (!next) return null;

    if (this.active) {
      if (next.priority >= this.active.priority) {
        // Interrupt current dialogue cleanly
        this.active = next;
        this.record(next, entry.oneShot);
        return next;
      }
      // Queue lower priority if not duplicate
      if (!this.queue.some((q) => q.id === id)) {
        this.queue.push(next);
        this.queue.sort((a, b) => b.priority - a.priority);
      }
      return null;
    }

    this.active = next;
    this.record(next, entry.oneShot);
    return next;
  }

  private record(line: ActiveDialogue, oneShot?: boolean): void {
    if (oneShot) this.heardIds.add(line.id);
    if (this.history[0]?.id !== line.id || Date.now() - this.history[0].timestamp > 1500) {
      this.history.unshift({
        id: line.id,
        speaker: line.speaker,
        text: line.text,
        timestamp: Date.now(),
      });
      if (this.history.length > 40) this.history.pop();
    }
  }

  /** Advances elapsed timer; returns newly dequeued ActiveDialogue when current ends. */
  public tick(dt: number, holdForChoices = false): ActiveDialogue | null {
    if (!this.active) return null;
    this.active.elapsedSec += dt;
    const grace = holdForChoices && this.active.choices?.length ? 999 : 0.45;
    if (this.active.elapsedSec >= this.active.durationSec + grace) {
      const next = this.queue.shift() ?? null;
      this.active = next;
      if (next) {
        this.record(next, DIALOGUE_CATALOG[next.id]?.oneShot);
      }
      return next;
    }
    return null;
  }

  public clear(clearQueue = true): void {
    this.active = null;
    if (clearQueue) this.queue = [];
  }

  public dismissCurrent(): ActiveDialogue | null {
    const next = this.queue.shift() ?? null;
    this.active = next;
    if (next) {
      this.record(next, DIALOGUE_CATALOG[next.id]?.oneShot);
    }
    return next;
  }
}
