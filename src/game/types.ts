export type GameMode = 'title' | 'intro' | 'boss_intro' | 'playing' | 'sanctuary' | 'paused' | 'victory' | 'defeat';

export type BiomeId =
  | 'forgotten_kingdom'
  | 'infernal_forge'
  | 'whispering_forest'
  | 'frozen_kingdom'
  | 'abyssal_coast';

export type WeaponKind = 'longsword' | 'greatsword' | 'axe' | 'spear' | 'staff' | 'halberd' | 'bow' | 'dual' | 'guard';

export type DamageType = 'physical' | 'fire' | 'frost' | 'arcane' | 'lightning';

export type GraphicsTier = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic';

export type VoiceLanguage = 'en' | 'hi';

export interface PlayerAttributes {
  vitality: number;     // Max HP
  endurance: number;    // Max Stamina & carry poise
  strength: number;     // Heavy/Axe/Greatsword damage
  dexterity: number;    // Speed/Longsword/Spear damage & cast speed
  intelligence: number; // Mana & Spell damage
}

export interface WeaponDef {
  id: string;
  name: string;
  kind: WeaponKind;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  baseDamage: number;
  damageType: DamageType;
  range: number;
  arcAngle: number; // radians
  staminaCostLight: number;
  staminaCostHeavy: number;
  windupLight: number;
  activeLight: number;
  recoveryLight: number;
  windupHeavy: number;
  activeHeavy: number;
  recoveryHeavy: number;
  poiseDamage: number;
  strScaling: number;
  dexScaling: number;
  intScaling: number;
  bladeColor: string;
  hiltColor: string;
  glowColor?: string;
  description: string;
}

export interface ArmorDef {
  id: string;
  name: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  defense: number;
  poise: number;
  fireResist: number;
  frostResist: number;
  arcaneResist: number;
  primaryColor: string;
  trimColor: string;
  capeColor: string;
  helmStyle: 'sallet' | 'horned' | 'crown' | 'hood';
  description: string;
}

export interface SpellDef {
  id: string;
  name: string;
  manaCost: number;
  cooldown: number;
  damage: number;
  damageType: DamageType;
  range: number;
  radius: number;
  color: string;
  kind: 'bolt' | 'nova' | 'wave' | 'heal';
  description: string;
}

export interface BossDef {
  id: string;
  biomeId: BiomeId;
  name: string;
  title: string;
  maxHp: number;
  poise: number;
  shardReward: number;
  damage: number;
  damageType: DamageType;
  weaponRewardId?: string;
  armorRewardId?: string;
  primaryColor: string;
  accentColor: string;
  emissiveColor: string;
  scale: number;
}

export interface BiomeDef {
  id: BiomeId;
  name: string;
  subtitle: string;
  bossId: string;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  groundTint: string;
  stoneTint: string;
  weather: 'ash' | 'embers' | 'spores' | 'snow' | 'rain';
  arenaRadius: number;
  bonfirePos: { x: number; z: number };
  bossSpawnPos: { x: number; z: number };
  playerSpawnPos: { x: number; z: number };
  lore: string;
}

export interface QuestState {
  id: string;
  title: string;
  description: string;
  biomeId: BiomeId;
  targetBossId: string;
  completed: boolean;
  rewardShards: number;
}

export interface GameSettings {
  mobile?:import('./mobile').Options;
  graphicsTier: GraphicsTier;
  masterVolume: number;
  voiceVolume: number;
  musicVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  muted: boolean;
  voiceLanguage: VoiceLanguage;
  subtitlesEnabled: boolean;
  mouseSensitivity: number;
  fov: number;
  cameraShake: number;
}

export interface SaveState {
  version: number;
  playerName: string;
  level: number;
  shards: number;
  totalShardsEarned: number;
  upgradeStones: number;
  attributes: PlayerAttributes;
  currentBiome: BiomeId;
  unlockedWeapons: string[];
  equippedWeaponId: string;
  weaponLevels: Record<string, number>;
  armorLevels?:Record<string,number>;
  talents?:string[];
  unlockedArmors: string[];
  equippedArmorId: string;
  equippedSpellId: string;
  unlockedSpells: string[];
  defeatedBosses: string[];
  collectedShrines: string[];
  discoveredBiomes: BiomeId[];
  quests: QuestState[];
  heardDialogues?: string[];
  introSeen?: boolean;
  deaths: number;
  enemiesSlain: number;
  playTimeSec: number;
  bestClearTimeSec: number | null;
  newGamePlus: number;
  savedAt: string;
}

export interface DerivedStats {
  maxHp: number;
  maxStamina: number;
  maxMana: number;
  attackPower: number;
  defense: number;
  poise: number;
  maxFlasks: number;
  flaskHeal: number;
  staminaRegen: number;
}

export type EnemyArchetype = 'knight' | 'archer' | 'sorcerer' | 'vanguard';

export type EnemyBehaviorState =
  | 'patrol'
  | 'chase'
  | 'strafe'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'dead';

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'enemy' | 'boss' | 'bonfire' | 'shrine' | 'waygate';
  label?: string;
}

export interface FloatingCallout {
  id: number;
  text: string;
  x: number; // viewport %
  y: number; // viewport %
  color: string;
  kind: 'damage' | 'crit' | 'parry' | 'heal' | 'info';
}

export interface HudSnapshot {
  live?:import('./mobile').Live;
  hp: number;
  maxHp: number;
  hpGhost: number;
  stamina: number;
  maxStamina: number;
  staminaGhost: number;
  mana: number;
  maxMana: number;
  flasks: number;
  maxFlasks: number;
  shards: number;
  level: number;
  biomeId: BiomeId;
  biomeName: string;
  biomeSubtitle: string;
  weaponName: string;
  weaponLevel: number;
  weaponKind: WeaponKind;
  spellName: string;
  spellCooldown: number;
  spellManaCost: number;
  shieldBlocking: boolean;
  lockedOn: boolean;
  lockScreenPos: { x: number; y: number } | null;
  bossActive: boolean;
  bossName: string;
  bossTitle: string;
  bossHp: number;
  bossMaxHp: number;
  bossHpGhost: number;
  bossPhase: 1 | 2;
  bossStaggered: boolean;
  headingDeg: number;
  playerX: number;
  playerZ: number;
  minimapEntities: MinimapEntity[];
  promptText: string | null;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerKind: 'boss_slain' | 'area' | 'phase' | 'shrine' | 'died' | null;
  bannerNonce: number;
  callouts: FloatingCallout[];
  comboStep: number;
  lowHpRatio: number;
  questObjective: string;
  introSceneIndex: number; // 0..3 during 'intro'
  bossIntroName: string;
  bossIntroTitle: string;
  activeDialogue: {
    id: string;
    speaker: string;
    speakerTitle?: string;
    text: string;
    nativeAudio: boolean;
    choices?: {
      id: string;
      labelEn: string;
      labelHi: string;
      nextLineId?: string;
      action?: 'open_blacksmith' | 'open_realms' | 'dismiss';
    }[];
  } | null;
}
