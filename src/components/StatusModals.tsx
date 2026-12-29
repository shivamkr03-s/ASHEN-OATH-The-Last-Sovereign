import type { SaveState } from '../game/types';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function PauseModal({
  onResume,
  onOpenSanctuary,
  onOpenSettings,
  onRestartRegion,
  onTitle,
}: {
  onResume: () => void;
  onOpenSanctuary: () => void;
  onOpenSettings: () => void;
  onRestartRegion: () => void;
  onTitle: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="hud-panel modal-enter w-full max-w-[360px] p-7 flex flex-col items-center gap-4">
        <h2 className="font-display text-2xl tracking-[0.22em] text-[#f2e8d4] uppercase">
          Paused
        </h2>
        <div className="w-full flex flex-col gap-2.5 mt-1">
          <button
            type="button"
            onClick={onResume}
            className="btn-gold py-2.5 text-xs font-display tracking-[0.2em] uppercase cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onOpenSanctuary}
            className="btn-stone py-2.5 text-xs font-display tracking-[0.2em] uppercase cursor-pointer"
          >
            Character & Gear
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="btn-stone py-2.5 text-xs font-display tracking-[0.2em] uppercase cursor-pointer"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onRestartRegion}
            className="btn-stone py-2.5 text-xs font-display tracking-[0.2em] uppercase cursor-pointer"
          >
            Restart Region
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="btn-stone py-2.5 text-xs font-display tracking-[0.2em] uppercase cursor-pointer text-[#bfa88a]"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}

export function GameOverModal({
  victory,
  save,
  bossRemainingPct,
  onRetry,
  onNewGamePlus,
  onTitle,
}: {
  victory: boolean;
  save: SaveState;
  bossRemainingPct: number;
  onRetry: () => void;
  onNewGamePlus: () => void;
  onTitle: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/78">
      <div className="hud-panel modal-enter w-full max-w-[440px] p-8 flex flex-col items-center text-center gap-5">
        <div>
          <h2
            className="font-display text-3xl tracking-[0.22em] uppercase"
            style={{ color: victory ? '#f2cb72' : '#c43129' }}
          >
            {victory ? 'Sovereign Felled' : 'You Died'}
          </h2>
          <p className="text-sm italic text-[#b9ad94] mt-1.5">
            {victory
              ? 'The Eclipse yields to your blade. The dying realm breathes once more.'
              : 'Your ember fades into the ash. Rise again at the bonfire.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 w-full border-y border-[#d4af68]/20 py-4">
          <div className="flex flex-col">
            <span className="font-mono-num text-xl text-[#f2e8d4]">{formatTime(save.playTimeSec)}</span>
            <span className="text-[10px] uppercase tracking-widest text-[#9e937f] mt-0.5">Time</span>
          </div>
          <div className="flex flex-col">
            <span className="font-mono-num text-xl text-[#f2e8d4]">{save.defeatedBosses.length}/5</span>
            <span className="text-[10px] uppercase tracking-widest text-[#9e937f] mt-0.5">Bosses</span>
          </div>
          <div className="flex flex-col">
            <span className="font-mono-num text-xl text-[#f2cf7e]">
              {victory ? `LV ${save.level}` : `${Math.round(bossRemainingPct)}%`}
            </span>
            <span className="text-[10px] uppercase tracking-widest text-[#9e937f] mt-0.5">
              {victory ? 'Level' : 'Boss HP'}
            </span>
          </div>
        </div>

        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={victory ? onNewGamePlus : onRetry}
            className="btn-gold py-3 text-xs font-display tracking-[0.2em] uppercase cursor-pointer"
          >
            {victory ? 'Begin Rematch (NG+)' : 'Try Again'}
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="btn-stone py-2.5 text-xs font-display tracking-[0.2em] uppercase cursor-pointer"
          >
            Title Screen
          </button>
        </div>
      </div>
    </div>
  );
}
