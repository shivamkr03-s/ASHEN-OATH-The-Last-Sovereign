import { AudioIcon, BonfireIcon, FlaskIcon, GearIcon, PauseIcon, ShardIcon, ShieldIcon, SpellIcon, WeaponIcon } from './Icons';
import type { DialogueChoice } from '../game/dialogueEngine';
import type { HudSnapshot, VoiceLanguage } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  muted: boolean;
  subtitlesEnabled: boolean;
  voiceLanguage: VoiceLanguage;
  onToggleMute: () => void;
  onPause: () => void;
  onOpenSanctuary: () => void;
  onDialogueChoice: (choice: DialogueChoice) => void;
}

export function HudOverlay({
  hud,
  muted,
  subtitlesEnabled,
  voiceLanguage,
  onToggleMute,
  onPause,
  onOpenSanctuary,
  onDialogueChoice,
}: HudOverlayProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const hpGhostPct = Math.max(0, Math.min(100, (hud.hpGhost / Math.max(1, hud.maxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, (hud.stamina / Math.max(1, hud.maxStamina)) * 100));
  const stamGhostPct = Math.max(0, Math.min(100, (hud.staminaGhost / Math.max(1, hud.maxStamina)) * 100));
  const manaPct = Math.max(0, Math.min(100, (hud.mana / Math.max(1, hud.maxMana)) * 100));
  const bossPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const bossGhostPct = Math.max(0, Math.min(100, (hud.bossHpGhost / Math.max(1, hud.bossMaxHp)) * 100));

  const cardinal =
    hud.headingDeg >= 337.5 || hud.headingDeg < 22.5
      ? 'N'
      : hud.headingDeg < 67.5
        ? 'NW'
        : hud.headingDeg < 112.5
          ? 'W'
          : hud.headingDeg < 157.5
            ? 'SW'
            : hud.headingDeg < 202.5
              ? 'S'
              : hud.headingDeg < 247.5
                ? 'SE'
                : hud.headingDeg < 292.5
                  ? 'E'
                  : 'NE';

  const mapScale = 1.45;
  const mapHalf = 46;
  const dialogue = hud.activeDialogue;
  const showDialogueBox = Boolean(dialogue && (subtitlesEnabled || dialogue.choices?.length));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none overflow-hidden">
      {/* Subtle cinematic peripheral vignette (zero GPU backdrop blur overhead) */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(ellipse at center, transparent 58%, rgba(5,6,10,0.48) 100%)',
        }}
      />
      {/* Subtle bottom edge contrast scrim for weapon/shard legibility across bright stone/snow */}
      <div
        className="fixed inset-x-0 bottom-0 h-32 pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, transparent 0%, rgba(7,8,12,0.78) 100%)',
        }}
      />
      {/* Subtle critical low-HP peripheral vignette */}
      {hud.lowHpRatio < 0.32 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle, transparent 48%, rgba(140, 18, 18, ${Math.min(0.45, (0.32 - hud.lowHpRatio) * 1.4)}) 100%)`,
          }}
        />
      )}

      {/* Lock-on target reticle */}
      {hud.lockedOn && hud.lockScreenPos && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ left: `${hud.lockScreenPos.x}%`, top: `${hud.lockScreenPos.y}%` }}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
            <circle cx="14" cy="14" r="9" stroke="#f2cf7e" strokeWidth="1.5" strokeOpacity="0.9" />
            <circle cx="14" cy="14" r="2.5" fill="#fff2d0" />
          </svg>
        </div>
      )}

      {/* Floating combat callouts */}
      {hud.callouts.map((c) => (
        <div
          key={c.id}
          className="fixed -translate-x-1/2 -translate-y-1/2 font-mono-num text-shadow-crisp font-semibold pointer-events-none transition-opacity"
          style={{
            left: `${c.x}%`,
            top: `${c.y}%`,
            color: c.color,
            fontSize: c.kind === 'parry' || c.kind === 'crit' ? '1.15rem' : '0.92rem',
          }}
        >
          {c.text}
        </div>
      ))}

      {/* Top-Left: Vitality, Stamina, Mana & Active Quest Objective */}
      <div className="absolute top-5 left-5 flex flex-col gap-1.5 w-[270px] sm:w-[300px]">
        <div className="flex items-baseline justify-between text-xs text-[#d6cbb3] text-shadow-crisp px-0.5">
          <span className="font-display tracking-[0.16em] uppercase text-[11px]">{hud.biomeName}</span>
          <span className="font-mono-num text-[11px] text-[#e0c27e]">LV {hud.level}</span>
        </div>

        {/* HP Bar */}
        <div className="relative h-3.5 hud-bar-track overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 bg-[#d4a359]/80"
            style={{ width: `${hpGhostPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${hpPct}%`,
              background: 'linear-gradient(90deg, #6e1616 0%, #b82924 72%, #d4473b 100%)',
            }}
          />
        </div>

        {/* Mana Bar */}
        <div className="relative h-2 w-[82%] hud-bar-track overflow-hidden">
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${manaPct}%`,
              background: 'linear-gradient(90deg, #1b3a66 0%, #3b74b8 80%, #6ea8e6 100%)',
            }}
          />
        </div>

        {/* Stamina Bar */}
        <div className="relative h-2.5 w-[90%] hud-bar-track overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 bg-[#d9c89a]/75"
            style={{ width: `${stamGhostPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${stamPct}%`,
              background: 'linear-gradient(90deg, #274f2c 0%, #4b8a4e 85%, #69a865 100%)',
            }}
          />
        </div>

        <div className="flex items-center gap-3 mt-0.5 text-[11px] font-mono-num text-[#e6decb] text-shadow-crisp">
          <span>{hud.hp}/{hud.maxHp} HP</span>
          {hud.shieldBlocking && (
            <span className="inline-flex items-center gap-1 text-[#e8cf91]">
              <ShieldIcon className="w-3.5 h-3.5" /> Guard
            </span>
          )}
        </div>

        {hud.questObjective && (
          <div className="mt-1 pl-2 border-l border-[#d4af68]/60 text-[11px] font-body text-[#e2d3b4]/90 text-shadow-crisp leading-snug">
            {hud.questObjective}
          </div>
        )}
      </div>

      {/* Top-Center: Minimal Compass Strip */}
      <div className="hidden md:flex absolute top-5 left-1/2 -translate-x-1/2 flex-col items-center gap-1">
        <div className="flex items-center gap-4 text-[11px] font-display tracking-[0.22em] text-[#e8dcc4]/85 text-shadow-crisp">
          <span className="opacity-40">·</span>
          <span>{cardinal}</span>
          <span className="opacity-40">·</span>
          <span className="font-mono-num text-[10px] opacity-75">{Math.round(hud.headingDeg)}°</span>
          <span className="opacity-40">·</span>
        </div>
      </div>

      {/* Top-Right: Utility Controls + Compact SVG Minimap */}
      <div className="absolute top-5 right-5 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            title="Character & Gear (I)"
            aria-label="Open character and gear menu"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSanctuary();
            }}
            className="w-9 h-9 flex items-center justify-center btn-stone cursor-pointer"
          >
            <GearIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Mute (M)"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 flex items-center justify-center btn-stone cursor-pointer"
          >
            <AudioIcon muted={muted} className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Pause (Esc)"
            aria-label="Pause game"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 flex items-center justify-center btn-stone cursor-pointer"
          >
            <PauseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Radar Minimap */}
        <svg
          width="96"
          height="96"
          viewBox={`0 0 ${mapHalf * 2} ${mapHalf * 2}`}
          className="hidden sm:block rounded-full"
          style={{
            background: 'rgba(10, 12, 17, 0.78)',
            boxShadow: 'inset 0 0 0 1px rgba(212, 175, 104, 0.32)',
          }}
        >
          <circle cx={mapHalf} cy={mapHalf} r={mapHalf - 8} stroke="rgba(212,175,104,0.12)" strokeWidth="1" fill="none" />
          <line x1={mapHalf} y1={4} x2={mapHalf} y2={mapHalf * 2 - 4} stroke="rgba(212,175,104,0.1)" strokeWidth="1" />
          <line x1={4} y1={mapHalf} x2={mapHalf * 2 - 4} y2={mapHalf} stroke="rgba(212,175,104,0.1)" strokeWidth="1" />
          {hud.minimapEntities.map((ent, idx) => {
            const dx = (ent.x - hud.playerX) * mapScale;
            const dz = (ent.z - hud.playerZ) * mapScale;
            const dist = Math.hypot(dx, dz);
            const clamped = Math.min(dist, mapHalf - 6);
            const ang = Math.atan2(dz, dx);
            const cx = mapHalf + Math.cos(ang) * clamped;
            const cy = mapHalf + Math.sin(ang) * clamped;
            const fill =
              ent.kind === 'boss'
                ? '#e04538'
                : ent.kind === 'enemy'
                  ? '#d98a4e'
                  : ent.kind === 'bonfire'
                    ? '#ffb248'
                    : '#76c8ff';
            const r = ent.kind === 'boss' ? 4.2 : ent.kind === 'bonfire' ? 3.2 : 2.5;
            return <circle key={idx} cx={cx} cy={cy} r={r} fill={fill} />;
          })}
          {/* Player marker */}
          <circle cx={mapHalf} cy={mapHalf} r="3.4" fill="#f5efe2" stroke="#0d0e14" strokeWidth="1.2" />
        </svg>
      </div>

      {/* Bottom-Left: Equipped Weapon, Spell & Flask Slots */}
      <div className="absolute bottom-5 left-5 flex items-end gap-3">
        <div
          className="flex flex-col items-center justify-center w-14 h-16 px-1"
          style={{
            background: 'rgba(12, 13, 18, 0.86)',
            boxShadow: 'inset 0 0 0 1px rgba(212, 175, 104, 0.34)',
          }}
        >
          <FlaskIcon empty={hud.flasks <= 0} className="w-6 h-6" />
          <span className="font-mono-num text-xs text-[#f0e5cc] mt-0.5">{hud.flasks}</span>
          <span className="text-[9px] text-[#b8ab8e] tracking-wider">F</span>
        </div>

        <div
          className="flex flex-col items-center justify-center w-14 h-16 px-1 relative"
          style={{
            background: 'rgba(12, 13, 18, 0.86)',
            boxShadow: 'inset 0 0 0 1px rgba(125, 184, 255, 0.34)',
          }}
        >
          <SpellIcon className="w-5 h-5" />
          <span className="font-mono-num text-[10px] text-[#b8d4ff] mt-0.5">
            {hud.spellCooldown > 0 ? `${hud.spellCooldown}s` : hud.spellManaCost}
          </span>
          <span className="text-[9px] text-[#b8ab8e] tracking-wider">R</span>
        </div>

        <div className="flex flex-col justify-end pb-0.5 text-shadow-crisp">
          <div className="flex items-center gap-1.5">
            <WeaponIcon kind={hud.weaponKind} className="w-5 h-5" />
            <span className="font-display text-xs tracking-wide text-[#f0e6cf]">
              {hud.weaponName}
              {hud.weaponLevel > 0 ? ` +${hud.weaponLevel}` : ''}
            </span>
          </div>
          <span className="text-[11px] text-[#b8b09c] mt-0.5">{hud.spellName} · [1–4]</span>
        </div>
      </div>

      {/* Bottom-Right: Ashen Shards Counter */}
      <div className="absolute bottom-5 right-5 flex items-center gap-2 text-shadow-crisp">
        <ShardIcon className="w-5 h-5" />
        <div className="flex flex-col items-end">
          <span className="font-mono-num text-xl leading-none text-[#f2e6cb]">{hud.shards}</span>
          <span className="font-display text-[9px] tracking-[0.18em] uppercase text-[#c4b186] mt-0.5">
            Ashen Shards
          </span>
        </div>
      </div>

      {/* Synchronized Dialogue Subtitle & Optional NPC Choices */}
      {showDialogueBox && dialogue && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 w-[min(640px,84vw)] flex flex-col items-center gap-2 px-5 py-3.5 text-center ${
            dialogue.choices?.length ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          style={{
            bottom: hud.bossActive ? '128px' : '92px',
            background: 'rgba(8, 10, 14, 0.88)',
            boxShadow: 'inset 0 0 0 1px rgba(212, 175, 104, 0.36)',
          }}
        >
          <div className="flex items-center gap-2 text-[11px] font-display tracking-[0.18em] uppercase text-[#e6c278]">
            <span>{dialogue.speaker}</span>
            {dialogue.speakerTitle && (
              <span className="text-[#9a907d] font-body italic tracking-normal lowercase">
                — {dialogue.speakerTitle}
              </span>
            )}
            {!dialogue.nativeAudio && voiceLanguage === 'hi' && (
              <span className="text-[10px] font-body tracking-normal text-[#9e9480]">(EN audio · HI text)</span>
            )}
          </div>
          {subtitlesEnabled && (
            <p className="font-body text-xs sm:text-sm leading-relaxed text-[#f2ead8]">
              “{dialogue.text}”
            </p>
          )}
          {dialogue.choices && dialogue.choices.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
              {dialogue.choices.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onDialogueChoice(ch);
                  }}
                  className="btn-stone px-3 py-1.5 text-[11px] font-body tracking-wide text-[#f4ead4] cursor-pointer"
                >
                  {voiceLanguage === 'hi' ? ch.labelHi : ch.labelEn}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Center-Bottom: Boss Health Bar */}
      {hud.bossActive && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 w-[min(680px,78vw)] flex flex-col gap-1">
          <div className="flex items-baseline justify-between px-0.5 text-shadow-crisp">
            <div className="flex items-baseline gap-2.5">
              <span className="font-display text-sm sm:text-base tracking-[0.12em] text-[#f4ebd8]">
                {hud.bossName}
              </span>
              <span className="hidden sm:inline text-xs italic text-[#cbb995]">{hud.bossTitle}</span>
            </div>
            <span className="font-mono-num text-[11px] text-[#e8b86b]">
              {hud.bossStaggered ? 'STAGGERED' : `Phase ${hud.bossPhase}`}
            </span>
          </div>
          <div className="relative h-3.5 hud-bar-track overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#f0be5e]/70"
              style={{ width: `${bossGhostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0"
              style={{
                width: `${bossPct}%`,
                background:
                  hud.bossPhase === 2
                    ? 'linear-gradient(90deg, #8a1f0a 0%, #d94a1c 68%, #f59c3d 100%)'
                    : 'linear-gradient(90deg, #691418 0%, #a82022 72%, #c93b2e 100%)',
              }}
            />
          </div>
        </div>
      )}

      {/* Interaction Prompt */}
      {hud.promptText && !dialogue?.choices?.length && (
        <div
          className="absolute bottom-[28%] left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-1.5 text-xs font-display tracking-[0.14em] text-[#f5ecd6]"
          style={{
            background: 'rgba(10, 12, 16, 0.86)',
            boxShadow: 'inset 0 0 0 1px rgba(218, 180, 106, 0.45)',
          }}
        >
          <BonfireIcon className="w-4 h-4" />
          <span>{hud.promptText}</span>
        </div>
      )}

      {/* Cinematic Area / Boss Felled / Phase II / You Died Banner */}
      {hud.bannerText && (
        <div
          key={hud.bannerNonce}
          className="fixed inset-x-0 top-[24%] flex flex-col items-center justify-center py-5 pointer-events-none banner-reveal"
          style={{
            background:
              hud.bannerKind === 'died'
                ? 'linear-gradient(90deg, transparent 0%, rgba(12,6,6,0.92) 30%, rgba(12,6,6,0.92) 70%, transparent 100%)'
                : 'linear-gradient(90deg, transparent 0%, rgba(8,10,14,0.8) 30%, rgba(8,10,14,0.8) 70%, transparent 100%)',
          }}
        >
          <div
            className="font-display text-3xl sm:text-5xl tracking-[0.22em] uppercase text-shadow-crisp"
            style={{
              color:
                hud.bannerKind === 'died'
                  ? '#b82a24'
                  : hud.bannerKind === 'boss_slain'
                    ? '#f0cb75'
                    : '#f2ead8',
            }}
          >
            {hud.bannerText}
          </div>
          {hud.bannerSubtext && (
            <div className="mt-1.5 font-body italic text-sm tracking-wide text-[#d4c4a2]">
              {hud.bannerSubtext}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
