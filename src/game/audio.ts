import {assetUrl} from './assetUrl';
import type { BiomeId } from './types';

export type MusicMood = 'menu' | 'intro' | 'explore' | 'combat' | 'boss_p1' | 'boss_p2' | 'victory' | 'ending';

interface BiomeHarmony {
  root: number;
  chord: number[]; // frequency ratios relative to root
  melody: number[];
  tempoMs: number;
  ambienceType: 'wind' | 'forge' | 'forest' | 'blizzard' | 'ocean';
}

const BIOME_HARMONY: Record<BiomeId, BiomeHarmony> = {
  forgotten_kingdom: {
    root: 55.0, // A1 dark aeolian
    chord: [1, 1.189, 1.498, 2.0, 2.378], // Am with octave
    melody: [220, 261.63, 246.94, 196.0, 220, 174.61, 164.81, 196.0],
    tempoMs: 1180,
    ambienceType: 'wind',
  },
  infernal_forge: {
    root: 48.99, // G1 phrygian industrial
    chord: [1, 1.059, 1.498, 2.0],
    melody: [146.83, 155.56, 130.81, 146.83, 196.0, 155.56, 130.81, 110.0],
    tempoMs: 780,
    ambienceType: 'forge',
  },
  whispering_forest: {
    root: 65.41, // C2 haunting dorian
    chord: [1, 1.189, 1.498, 1.782],
    melody: [261.63, 311.13, 349.23, 293.66, 261.63, 233.08, 261.63, 392.0],
    tempoMs: 1320,
    ambienceType: 'forest',
  },
  frozen_kingdom: {
    root: 73.42, // D2 ethereal minor
    chord: [1, 1.189, 1.498, 2.245],
    melody: [293.66, 349.23, 440.0, 392.0, 329.63, 293.66, 261.63, 220.0],
    tempoMs: 1450,
    ambienceType: 'blizzard',
  },
  abyssal_coast: {
    root: 43.65, // F1 deep tempest
    chord: [1, 1.189, 1.498, 1.888],
    melody: [174.61, 207.65, 261.63, 233.08, 196.0, 174.61, 155.56, 130.81],
    tempoMs: 980,
    ambienceType: 'ocean',
  },
};

export class AshenAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private droneOscs: OscillatorNode[] = [];
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;

  private ambienceNode: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceVolNode: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private musicScheduler: number | null = null;
  private stepIdx = 0;

  // Real MP3 voice playback element (routed safely via Web Audio or native volume)
  private score?:HTMLAudioElement;
  private scoreGain?:GainNode;
  private voiceEl: HTMLAudioElement | null = null;
  private isSpeaking = false;

  private masterVol = 0.78;
  private voiceVol = 0.95;
  private musicVol = 0.48;
  private ambienceVol = 0.52;
  private sfxVol = 0.85;
  private muted = false;

  private currentBiome: BiomeId = 'forgotten_kingdom';
  private mood: MusicMood = 'menu';

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.voiceGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.musicDuckGain = ctx.createGain();
    this.ambienceGain = ctx.createGain();
    this.sfxGain = ctx.createGain();

    this.musicDuckGain.gain.value = 1.0;

    this.voiceGain.connect(this.masterGain);
    this.musicGain.connect(this.musicDuckGain);
    this.musicDuckGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Reusable 2.5s white/pink-ish noise buffer for spatial wind, surf, swings, impacts
    const bufLen = Math.floor(ctx.sampleRate * 2.5);
    const buffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    this.noiseBuffer = buffer;

    this.applyVolumes();
    const score=this.score=new Audio(assetUrl('/assets/audio/LastVigil.mp3'));
    score.loop=true;
    const level=this.scoreGain=ctx.createGain();
    ctx.createMediaElementSource(score).connect(level).connect(this.musicGain);
    level.gain.value=0;
    this.blendScore();
    void score.play().catch(()=>{this.score=undefined;});
    this.startOrchestralBed();
    this.startAmbienceLoop();
    this.restartScheduler();
  }

  public setVolumes(
    master: number,
    music: number,
    sfx: number,
    muted: boolean,
    voice = this.voiceVol,
    ambience = this.ambienceVol
  ): void {
    this.masterVol = master;
    this.voiceVol = voice;
    this.musicVol = music;
    this.ambienceVol = ambience;
    this.sfxVol = sfx;
    this.muted = muted;
    this.applyVolumes();
    if (this.voiceEl) {
      this.voiceEl.volume = muted ? 0 : Math.max(0, Math.min(1, master * voice));
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.voiceGain || !this.musicGain || !this.ambienceGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, t, 0.04);
    this.voiceGain.gain.setTargetAtTime(this.voiceVol, t, 0.04);
    this.musicGain.gain.setTargetAtTime(this.musicVol, t, 0.08);
    this.ambienceGain.gain.setTargetAtTime(this.ambienceVol, t, 0.12);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, t, 0.03);
  }

  private setDucking(speaking: boolean): void {
    this.isSpeaking = speaking;
    if (!this.ctx || !this.musicDuckGain) return;
    const t = this.ctx.currentTime;
    this.musicDuckGain.gain.setTargetAtTime(speaking ? 0.36 : 1.0, t, 0.18);
    if (this.ambienceVolNode) {
      const targetAmb = speaking ? 0.08 : 0.16;
      this.ambienceVolNode.gain.setTargetAtTime(targetAmb, t, 0.22);
    }
  }

  /** Plays a real mastered MP3 voice line with automatic music/ambience ducking. */
  public playVoiceLine(url: string, onEnd?: () => void): void {
    this.stopVoice();
    if (!url || this.muted) {
      return;
    }
    const audio = new Audio(assetUrl(url));
    audio.preload = 'auto';
    audio.volume = Math.max(0, Math.min(1, this.masterVol * this.voiceVol));
    this.voiceEl = audio;
    this.setDucking(true);

    audio.addEventListener('ended', () => {
      if (this.voiceEl === audio) {
        this.voiceEl = null;
        this.setDucking(false);
        onEnd?.();
      }
    });
    audio.addEventListener('error', () => {
      if (this.voiceEl === audio) {
        this.voiceEl = null;
        this.setDucking(false);
      }
    });
    void audio.play().catch(() => {
      // Autoplay blocked until user gesture; subtitle continues cleanly
      if (this.voiceEl === audio) {
        this.setDucking(false);
      }
    });
  }

  public stopVoice(): void {
    if (this.voiceEl) {
      try {
        this.voiceEl.pause();
        this.voiceEl.src = '';
      } catch {
        // ignore
      }
      this.voiceEl = null;
    }
    if (this.isSpeaking) {
      this.setDucking(false);
    }
  }

  public setBiome(biomeId: BiomeId): void {
    if (this.currentBiome === biomeId) return;
    this.currentBiome = biomeId;
    this.updateDroneHarmony();
    this.updateAmbienceTuning();
    this.restartScheduler();
  }

  private blendScore(){
    if(!this.scoreGain||!this.ctx)return;
    const level=this.mood==='boss_p2'?.98:this.mood==='boss_p1'?.83:this.mood==='combat'?.74:this.mood==='explore'?.39:.59;
    this.scoreGain.gain.setTargetAtTime(level,this.ctx.currentTime,.45);
  }

  public setMood(mood: MusicMood): void {
    if (this.mood === mood) return;
    this.mood = mood;
    this.blendScore();
    this.updateDroneHarmony();
    this.restartScheduler();
  }

  public setBossMode(active: boolean, phase: 1 | 2 = 1): void {
    if (active) {
      this.setMood(phase === 2 ? 'boss_p2' : 'boss_p1');
    } else if (this.mood === 'boss_p1' || this.mood === 'boss_p2') {
      this.setMood('explore');
    }
  }

  private startOrchestralBed(): void {
    if (!this.ctx || !this.musicGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.8;

    const g = this.ctx.createGain();
    g.gain.value = 0.14;

    filter.connect(g);
    g.connect(this.musicGain);

    this.droneFilter = filter;
    this.droneGain = g;

    // 4 layered detuned string/cello/choir oscillators
    const specs: { type: OscillatorType; detune: number }[] = [
      { type: 'sawtooth', detune: -6 },
      { type: 'sawtooth', detune: 5 },
      { type: 'triangle', detune: 0 },
      { type: 'sine', detune: 12 },
    ];
    this.droneOscs = specs.map((sp) => {
      const osc = this.ctx!.createOscillator();
      osc.type = sp.type;
      osc.detune.value = sp.detune;
      osc.frequency.value = 55;
      osc.connect(filter);
      osc.start();
      return osc;
    });
    this.updateDroneHarmony();
  }

  private updateDroneHarmony(): void {
    if (!this.ctx || !this.droneGain || !this.droneFilter || this.droneOscs.length < 4) return;
    const t = this.ctx.currentTime;
    const h = BIOME_HARMONY[this.currentBiome];
    const mult =
      this.mood === 'boss_p2' ? 1.06 :
      this.mood === 'victory' || this.mood === 'ending' ? 1.122 : 1.0;

    this.droneOscs[0].frequency.setTargetAtTime(h.root * mult, t, 0.9);
    this.droneOscs[1].frequency.setTargetAtTime(h.root * h.chord[1] * mult, t, 0.9);
    this.droneOscs[2].frequency.setTargetAtTime(h.root * h.chord[2] * mult, t, 0.9);
    this.droneOscs[3].frequency.setTargetAtTime(h.root * 2.0 * mult, t, 0.9);

    const cutoff =
      this.mood === 'boss_p2' ? 860 :
      this.mood === 'boss_p1' ? 680 :
      this.mood === 'combat' ? 540 :
      this.mood === 'intro' ? 490 :
      this.mood === 'victory' || this.mood === 'ending' ? 720 : 340;

    const vol =
      this.mood === 'boss_p2' ? 0.22 :
      this.mood === 'boss_p1' ? 0.18 :
      this.mood === 'combat' ? 0.15 :
      this.mood === 'intro' ? 0.16 : 0.11;

    this.droneFilter.frequency.setTargetAtTime(cutoff, t, 0.7);
    this.droneGain.gain.setTargetAtTime(this.score?vol*.21:vol, t, 0.6);
  }

  private startAmbienceLoop(): void {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 0.7;

    const g = this.ctx.createGain();
    g.gain.value = 0.16;

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambienceGain);
    src.start();

    this.ambienceNode = src;
    this.ambienceFilter = filter;
    this.ambienceVolNode = g;
    this.updateAmbienceTuning();
  }

  private updateAmbienceTuning(): void {
    if (!this.ctx || !this.ambienceFilter) return;
    const t = this.ctx.currentTime;
    const h = BIOME_HARMONY[this.currentBiome];
    const freqMap = {
      wind: 280,
      forge: 145,
      forest: 620,
      blizzard: 940,
      ocean: 210,
    };
    const qMap = {
      wind: 0.9,
      forge: 0.45,
      forest: 0.65,
      blizzard: 1.4,
      ocean: 0.5,
    };
    this.ambienceFilter.frequency.setTargetAtTime(freqMap[h.ambienceType], t, 0.8);
    this.ambienceFilter.Q.setTargetAtTime(qMap[h.ambienceType], t, 0.8);
  }

  private restartScheduler(): void {
    if (this.musicScheduler !== null) {
      window.clearInterval(this.musicScheduler);
      this.musicScheduler = null;
    }
    if (!this.ctx) return;
    const h = BIOME_HARMONY[this.currentBiome];
    const interval =
      this.mood === 'boss_p2' ? Math.max(360, h.tempoMs * 0.42) :
      this.mood === 'boss_p1' ? Math.max(440, h.tempoMs * 0.55) :
      this.mood === 'combat' ? Math.max(520, h.tempoMs * 0.65) : h.tempoMs;

    this.musicScheduler = window.setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
      this.playMusicBeat();
    }, interval);
  }

  private playMusicBeat(): void {
    if(this.score&&!this.score.paused)return;
    if (!this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const h = BIOME_HARMONY[this.currentBiome];
    const beat = this.stepIdx++;

    // Subtle medieval harp / piano / dark-string arpeggio melody
    const shouldPlayMelody =
      this.mood === 'menu' ||
      this.mood === 'intro' ||
      this.mood === 'ending' ||
      this.mood === 'victory' ||
      beat % 2 === 0;

    if (shouldPlayMelody) {
      const note = h.melody[beat % h.melody.length];
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = this.mood === 'boss_p1' || this.mood === 'boss_p2' ? 'sawtooth' : 'triangle';
      const pitchShift = this.mood === 'victory' || this.mood === 'ending' ? 1.122 : 1.0;
      osc.frequency.setValueAtTime(note * pitchShift, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(
        this.mood === 'boss_p2' ? 1900 : this.mood === 'intro' || this.mood === 'ending' ? 1350 : 950,
        t
      );
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.mood === 'explore' ? 0.045 : 0.075, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + 1.4);
    }

    // Orchestral brass swell on bar downbeats in boss/intro/victory
    if (beat % 4 === 0 && (this.mood === 'boss_p1' || this.mood === 'boss_p2' || this.mood === 'intro' || this.mood === 'victory')) {
      const brass = this.ctx.createOscillator();
      const bf = this.ctx.createBiquadFilter();
      const bg = this.ctx.createGain();
      brass.type = 'sawtooth';
      brass.frequency.setValueAtTime(h.root * (this.mood === 'victory' ? 2.245 : 2.0), t);
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(180, t);
      bf.frequency.exponentialRampToValueAtTime(this.mood === 'boss_p2' ? 1200 : 720, t + 0.55);
      bg.gain.setValueAtTime(0.001, t);
      bg.gain.linearRampToValueAtTime(this.mood === 'boss_p2' ? 0.14 : 0.09, t + 0.35);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
      brass.connect(bf);
      bf.connect(bg);
      bg.connect(this.musicGain);
      brass.start(t);
      brass.stop(t + 2.0);
    }

    // Adaptive war drums & timpani in combat and boss battles
    if (this.mood === 'combat' || this.mood === 'boss_p1' || this.mood === 'boss_p2') {
      const heavyHit = beat % 2 === 0 || this.mood === 'boss_p2';
      if (heavyHit) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(this.mood === 'boss_p2' ? 105 : 88, t);
        osc.frequency.exponentialRampToValueAtTime(32, t + 0.28);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(this.mood === 'boss_p2' ? 0.3 : 0.2, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(t);
        osc.stop(t + 0.38);
      }
    }

    // Gentle ocean wave swell modulation on Abyssal Coast
    if (this.currentBiome === 'abyssal_coast' && beat % 6 === 0 && this.ambienceFilter) {
      this.ambienceFilter.frequency.setValueAtTime(160, t);
      this.ambienceFilter.frequency.exponentialRampToValueAtTime(480, t + 1.1);
      this.ambienceFilter.frequency.exponentialRampToValueAtTime(180, t + 2.8);
    }
  }

  private pitchJitter(): number {
    return 0.92 + Math.random() * 0.16;
  }

  public playSwing(heavy = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = heavy ? 1.4 : 2.1;
    filter.frequency.setValueAtTime((heavy ? 420 : 780) * this.pitchJitter(), t);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 120 : 210, t + (heavy ? 0.28 : 0.16));
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(heavy ? 0.26 : 0.18, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.3 : 0.18));
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.32);
  }

  public playHit(heavy = false, crit = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime((crit ? 210 : heavy ? 150 : 185) * this.pitchJitter(), t);
    sub.frequency.exponentialRampToValueAtTime(38, t + (heavy ? 0.18 : 0.11));
    subGain.gain.setValueAtTime(crit ? 0.48 : heavy ? 0.36 : 0.24, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.2 : 0.12));
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.22);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = crit ? 1400 : 800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(crit ? 0.22 : 0.14, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(t);
    noise.stop(t + 0.1);
  }

  public playParry(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    [980, 1480, 2240].forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * this.pitchJitter(), t);
      gain.gain.setValueAtTime(0.18 / (idx + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  public playBlock(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140 * this.pitchJitter(), t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playDodge(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(140, t + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.26);
  }

  public playSpell(kind: 'bolt' | 'wave' | 'nova' | 'heal'): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kind === 'heal' ? 'sine' : 'triangle';
    if (kind === 'heal') {
      osc.frequency.setValueAtTime(392, t);
      osc.frequency.exponentialRampToValueAtTime(784, t + 0.45);
    } else if (kind === 'nova') {
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(64, t + 0.48);
    } else {
      osc.frequency.setValueAtTime(580, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.26);
    }
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.52);
  }

  /** Terrain-aware footstep SFX with subtle randomized variations */
  public playFootstep(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = this.currentBiome === 'frozen_kingdom' ? 'bandpass' : 'lowpass';
    const baseFreq =
      this.currentBiome === 'frozen_kingdom' ? 1450 :
      this.currentBiome === 'abyssal_coast' ? 780 :
      this.currentBiome === 'infernal_forge' ? 620 :
      this.currentBiome === 'whispering_forest' ? 280 : 390;
    filter.frequency.value = baseFreq * this.pitchJitter();
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.currentBiome === 'abyssal_coast' ? 0.06 : 0.048, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.08);
  }

  public playBossSlam(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.55);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.62);
  }

  public playTelegraph(pan=0,distance=0): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.28);
    g.gain.setValueAtTime(0.105/(1+.055*distance), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(g);
    const panner=this.ctx.createStereoPanner();
    panner.pan.value=Math.max(-1,Math.min(1,pan));
    g.connect(panner).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  public playThunder(): void {
    if (!this.ctx || !this.ambienceGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, t);
    filter.frequency.exponentialRampToValueAtTime(55, t + 2.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.45, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ambienceGain);
    src.start(t);
    src.stop(t + 2.7);
  }

  public playBellToll(victory = false): void {
    if (!this.ctx || !this.musicGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = victory ? [261.63, 329.63, 392.0, 523.25] : [130.81, 155.56, 196.0];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.musicGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = victory ? 'triangle' : 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = victory ? 1800 : 480;
      const start = t + idx * (victory ? 0.14 : 0.02);
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(victory ? 0.16 : 0.14, start + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, start + 2.2);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(start);
      osc.stop(start + 2.3);
    });
  }

  public playUiTick(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.05);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  public dispose(): void {
    this.score?.pause();
    this.score=undefined;
    this.stopVoice();
    if (this.musicScheduler !== null) {
      window.clearInterval(this.musicScheduler);
      this.musicScheduler = null;
    }
    this.droneOscs.forEach((o) => { try { o.stop(); } catch { /* ignore */ } });
    try { this.ambienceNode?.stop(); } catch { /* ignore */ }
    void this.ctx?.close();
    this.ctx = null;
  }
}
