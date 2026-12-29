import {TouchHud} from './components/TouchHud';
import {defaults, trials, type Trial} from './game/mobile';
import {Smartphone,RotateCw} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CinematicOverlay } from './components/CinematicOverlay';
import { HudOverlay } from './components/HudOverlay';
import { SanctuaryModal } from './components/SanctuaryModal';
import { GameOverModal, PauseModal } from './components/StatusModals';
import { TitleScreen } from './components/TitleScreen';
import { DEFAULT_SETTINGS } from './game/catalog';
import { AshenGameEngine } from './game/engine';
import {
  createInitialSaveState,
  deserializeSave,
  SAVE_STORAGE_KEY,
  serializeSave,
  SETTINGS_STORAGE_KEY,
} from './game/rules';
import type { BiomeId, GameMode, GameSettings, HudSnapshot, SaveState, VoiceLanguage } from './game/types';

function loadStoredSave(): { save: SaveState; existed: boolean } {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    const parsed = deserializeSave(raw);
    if (parsed) return { save: parsed, existed: true };
  } catch {
    // ignore storage errors
  }
  return { save: createInitialSaveState(), existed: false };
}

function loadStoredSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_SETTINGS,graphicsTier:navigator.maxTouchPoints>0?((navigator.hardwareConcurrency??4)<6?'low':'medium'):'high' };
}

const INITIAL_HUD: HudSnapshot = {
  hp: 320,
  maxHp: 320,
  hpGhost: 320,
  stamina: 160,
  maxStamina: 160,
  staminaGhost: 160,
  mana: 168,
  maxMana: 168,
  flasks: 4,
  maxFlasks: 4,
  shards: 180,
  level: 1,
  biomeId: 'forgotten_kingdom',
  biomeName: 'The Forgotten Kingdom',
  biomeSubtitle: 'Ashen Courtyard & Eclipse Throne',
  weaponName: 'Ashen Longsword',
  weaponLevel: 0,
  weaponKind: 'longsword',
  spellName: 'Ashen Bolt',
  spellCooldown: 0,
  spellManaCost: 18,
  shieldBlocking: false,
  lockedOn: false,
  lockScreenPos: null,
  bossActive: false,
  bossName: '',
  bossTitle: '',
  bossHp: 1,
  bossMaxHp: 1,
  bossHpGhost: 1,
  bossPhase: 1,
  bossStaggered: false,
  headingDeg: 0,
  playerX: 0,
  playerZ: 28,
  minimapEntities: [],
  promptText: null,
  bannerText: null,
  bannerSubtext: null,
  bannerKind: null,
  bannerNonce: 0,
  callouts: [],
  comboStep: 0,
  lowHpRatio: 1,
  questObjective: 'Speak with Lyra or challenge the Last Sovereign',
  introSceneIndex: 0,
  bossIntroName: '',
  bossIntroTitle: '',
  activeDialogue: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AshenGameEngine | null>(null);
  const prevModeRef = useRef<GameMode>('title');

  const [initialLoaded] = useState(loadStoredSave);
  const [hasSave, setHasSave] = useState(initialLoaded.existed);
  const [save, setSave] = useState<SaveState>(initialLoaded.save);
  const [settings, setSettings] = useState<GameSettings>(loadStoredSettings);
  const [trial,setTrial]=useState<Trial|null>(null);
  const trialRef=useRef(false);
  const [small,setSmall]=useState(()=>innerWidth<975||innerHeight<550);
  const opts={...defaults,...settings.mobile};
  const touch=opts.touch==='On'||opts.touch==='Auto'&&(small||navigator.maxTouchPoints>0);
  const change=(mobile:typeof opts)=>handleUpdateSettings({...settings,mobile});
  const swapInput=()=>change({...opts,touch:touch?'Off':'On'});
  const selectTab=(tab:string)=>{prevModeRef.current='playing';setSanctuaryTab(tab);engineRef.current?.setMode('sanctuary')};
  const [mode, setMode] = useState<GameMode>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [sanctuaryTab, setSanctuaryTab] = useState('character');
  const [webglError, setWebglError] = useState(false);
  const [progress,setProgress]=useState(-1);
  const [artReady,setArtReady] = useState<boolean|null>(null);

  const persistSave = (next: SaveState) => {
    if(trialRef.current)return;
    try {
      window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSave(next));
      setHasSave(true);
    } catch {
      // ignore quota errors
    }
  };

  useEffect(() => {
    document.body.dataset.state = 'title';
    const el = mountRef.current;
    if (!el) return;

    const engine = new AshenGameEngine(el, initialLoaded.save, {...settings,mobile:{...defaults,...settings.mobile}}, {
      onHudUpdate: (snap) => setHud(snap),
      onSaveChange: (nextSave) => {
        setSave(nextSave);
        persistSave(nextSave);
      },
      onModeChange: (nextMode) => {
        if(nextMode==='title'){trialRef.current=false;setTrial(null);}
        setMode(nextMode);
      },
      onOpenSanctuary: (tab) => {
        prevModeRef.current = 'playing';
        if (tab) setSanctuaryTab(tab);
      },
      onSettingsChange: handleUpdateSettings,
      onProgress:setProgress,onArtReady: setArtReady,
      onWebglError: () => setWebglError(true),
    });
    engineRef.current = engine;
    const adapt=()=>{setSmall(innerWidth<975||innerHeight<550);if(innerHeight>innerWidth&&document.body.dataset.state==='playing'&&navigator.maxTouchPoints>0)engine.pauseForRotation();};
    window.addEventListener('resize',adapt);

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startPlaying(false);
    }

    return () => {
      window.removeEventListener('resize',adapt);engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateSave = (next: SaveState, reloadEquip = false) => {
    setSave(next);
    persistSave(next);
    engineRef.current?.applySaveFromUI(next, reloadEquip);
  };

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    engineRef.current?.updateSettings(next);
  };

  const handleLanguageChange = (voiceLanguage: VoiceLanguage) => {
    handleUpdateSettings({ ...settings, voiceLanguage });
  };

  const handleNewGame = () => {
    const fresh = createInitialSaveState();
    setSave(fresh);
    persistSave(fresh);
    engineRef.current?.startNewJourney(fresh);
    engineRef.current?.startOpeningCinematic();
  };

  const handleContinue = () => {
    engineRef.current?.startPlaying(true, true);
  };

  const handleWatchIntro = () => {
    if(trial)engineRef.current?.setMode("title");
    prevModeRef.current = 'playing';
    engineRef.current?.startOpeningCinematic(true);
  };

  const handleTravel = (biomeId: BiomeId) => {
    if(trial&&trial!=='explore'){engineRef.current?.setMode('title');trialRef.current=true;setTrial('explore');engineRef.current?.enterTrial('explore');}
    engineRef.current?.travelToBiome(biomeId);
  };

  const handleNewGamePlus = () => {
    const next: SaveState = {
      ...save,
      newGamePlus: save.newGamePlus + 1,
      defeatedBosses: [],
      currentBiome: 'forgotten_kingdom',
      quests: save.quests.map((q) => ({ ...q, completed: false })),
    };
    setSave(next);
    persistSave(next);
    engineRef.current?.startNewJourney(next);
    engineRef.current?.startPlaying();
  };

  if (webglError) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#0b0c10] text-[#ede6d6] p-6 text-center">
        <h1 className="font-display text-2xl tracking-[0.18em] text-[#e6c278] uppercase">
          WebGL Context Unavailable
        </h1>
        <p className="mt-2 max-w-md text-sm text-[#aba08a]">
          Your browser lost or does not support hardware-accelerated WebGL. Reload the page to restore ASHEN REALM.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-gold mt-5 px-6 py-2.5 text-xs font-display tracking-widest uppercase cursor-pointer"
        >
          Reload Game
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0c10]">
      {/* Isolated WebGL canvas host */}
      <div
        ref={mountRef}
        data-testid="game-canvas-host"
        className="fixed inset-0 w-full h-full"
      />

      {artReady===null&&mode!=='title'&&mode!=='sanctuary'&&<div className="absolute inset-0 z-40 grid place-items-center bg-[#0b0b0e] text-[#eed298] font-display tracking-[.18em]">{progress<0?'Loading Aethoria…':'Preparing models · '+progress+'%'}</div>}
      {artReady===false&&mode==='title'&&<div className="fixed bottom-5 right-6 z-40 text-sm text-amber-100">Lightweight models active</div>}
      {mode === 'title' && (
        <TitleScreen
          hasSave={hasSave}
          touch={touch} toggle={swapInput}
          onTrial={name=>{trialRef.current=true;setTrial(name);engineRef.current?.enterTrial(name)}}
          voiceLanguage={settings.voiceLanguage}
          onChangeLanguage={handleLanguageChange}
          onNewGame={handleNewGame}
          onContinue={handleContinue}
          onWatchIntro={handleWatchIntro}
          onOpenTab={(tab) => {
            prevModeRef.current = 'title';
            setSanctuaryTab(tab);
            engineRef.current?.setMode('sanctuary');
          }}
        />
      )}

      {(mode === 'intro' || mode === 'boss_intro') && (
        <CinematicOverlay
          mode={mode}
          hud={hud}
          subtitlesEnabled={settings.subtitlesEnabled}
          language={settings.voiceLanguage}
          onSkip={() => {
            if (mode === 'intro') engineRef.current?.skipIntro();
            else engineRef.current?.finishBossIntro();
          }}
        />
      )}

      {touch&&<div className="v6-rotate"><RotateCw size={36}/>Rotate your device to landscape</div>}
      {mode==='playing'&&touch&&engineRef.current&&<TouchHud hud={hud} save={save} settings={settings} engine={engineRef.current} change={change} open={selectTab}/>}
      {mode==='playing'&&!touch&&<div className="v6-desktop">
        <button onClick={swapInput} title="Enable touch controls"><Smartphone size={17}/></button>
        {opts.showFPS&&<span>{hud.live?.fps} FPS</span>}
        <span>{hud.live?.goal}</span><span>U · {hud.live?.boost?Math.ceil(hud.live.boost)+'s':Math.floor(hud.live?.soul||0)+'% soul'}</span>
        {hud.live?.finish&&<button onClick={()=>engineRef.current?.action('finish')}>N · {hud.live.finish}</button>}
      </div>}
      {mode === 'playing' && !touch && (
        <HudOverlay
          hud={hud}
          muted={settings.muted}
          subtitlesEnabled={settings.subtitlesEnabled}
          voiceLanguage={settings.voiceLanguage}
          onToggleMute={() => handleUpdateSettings({ ...settings, muted: !settings.muted })}
          onPause={() => engineRef.current?.setMode('paused')}
          onOpenSanctuary={() => {
            prevModeRef.current = 'playing';
            setSanctuaryTab('character');
            engineRef.current?.setMode('sanctuary');
          }}
          onDialogueChoice={(choice) => engineRef.current?.handleDialogueChoice(choice)}
        />
      )}

      {mode === 'sanctuary' && (
        <SanctuaryModal
          initialTab={sanctuaryTab} practice={!!trial}
          save={save}
          settings={settings}
          dialogueHistory={engineRef.current?.getDialogueHistory() ?? []}
          onUpdateSave={handleUpdateSave}
          onWeaponUpgraded={() => engineRef.current?.notifyWeaponUpgraded()}
          onUpdateSettings={handleUpdateSettings}
          onTravel={handleTravel}
          onRestHeal={() => engineRef.current?.refillAtBonfire()}
          onWatchIntro={handleWatchIntro}
          onClose={() => {
            const target = prevModeRef.current === 'title' ? 'title' : 'playing';
            engineRef.current?.setMode(target);
          }}
          onManualSave={() => persistSave(save)}
          onResetSave={() => {
            const fresh = createInitialSaveState();
            setSave(fresh);
            persistSave(fresh);
            engineRef.current?.startNewJourney(fresh);
          }}
        />
      )}

      {mode === 'paused' && (
        <PauseModal
          onResume={() => engineRef.current?.setMode('playing')}
          onOpenSanctuary={() => {
            prevModeRef.current = 'playing';
            setSanctuaryTab('character');
            engineRef.current?.setMode('sanctuary');
          }}
          onOpenSettings={() => {
            prevModeRef.current = 'playing';
            setSanctuaryTab('settings');
            engineRef.current?.setMode('sanctuary');
          }}
          onRestartRegion={() => {
            if(trial){engineRef.current?.enterTrial(trial);return;}
            engineRef.current?.respawnPlayer(true);
            engineRef.current?.setMode('playing');
          }}
          onTitle={() => engineRef.current?.setMode('title')}
        />
      )}

      {trial&&(mode==='defeat'||mode==='victory')&&<section className="v6-sheet"><div className="v6-wheel">
        <h2>{mode==='victory'?hud.live?.result||'Victory':'Defeat'}</h2>
        <p>{trials[trial][0]} · Stage {hud.live?.wave} · Best clear {hud.live?.waveBest}</p>
        <button className="btn-gold v6-done" onClick={()=>engineRef.current?.enterTrial(trial)}>Play again</button>
        <button className="btn-stone v6-done" onClick={()=>engineRef.current?.setMode('title')}>Return to title</button>
      </div></section>}
      {!trial&&(mode === 'defeat' || mode === 'victory') && (
        <GameOverModal
          victory={mode === 'victory'}
          save={save}
          bossRemainingPct={(hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100}
          onRetry={() => {
            engineRef.current?.respawnPlayer(true);
            engineRef.current?.setMode('playing');
          }}
          onNewGamePlus={handleNewGamePlus}
          onTitle={() => engineRef.current?.setMode('title')}
        />
      )}
    </div>
  );
}
