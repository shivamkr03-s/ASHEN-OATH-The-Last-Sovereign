
import type { HudSnapshot, VoiceLanguage } from '../game/types';

interface CinematicOverlayProps {
  mode: 'intro' | 'boss_intro';
  hud: HudSnapshot;
  subtitlesEnabled: boolean;
  language: VoiceLanguage;
  onSkip: () => void;
}

const INTRO_SCENES = [
  { numeral: 'I', labelEn: 'The Kingdom of Aethoria', labelHi: 'एथोरिया का राज्य' },
  { numeral: 'II', labelEn: 'The Eclipse Shattering', labelHi: 'ग्रहण का महाविनाश' },
  { numeral: 'III', labelEn: 'The Ashen Awakening', labelHi: 'राख से जागरण' },
  { numeral: 'IV', labelEn: 'Keeper of the Flame', labelHi: 'ज्वाला की रक्षक' },
];

export function CinematicOverlay({
  mode,
  hud,
  subtitlesEnabled,
  language,
  onSkip,
}: CinematicOverlayProps) {
  const isIntro = mode === 'intro';
  const sceneMeta = INTRO_SCENES[Math.min(INTRO_SCENES.length - 1, Math.max(0, hud.introSceneIndex))];
  const d = hud.activeDialogue;

  return (
    <div className="fixed inset-0 z-25 pointer-events-none flex flex-col justify-between overflow-hidden">
      {/* Top letterbox bar */}
      <div
        className="w-full h-[11vh] min-h-[62px] max-h-[96px] flex items-center justify-between px-6 sm:px-10 pointer-events-auto"
        style={{ background: 'linear-gradient(180deg, rgba(4,5,8,0.96) 0%, rgba(4,5,8,0.88) 100%)' }}
      >
        <div className="flex items-center gap-3 text-[#d8c7a3]">
          {isIntro ? (
            <>
              <span className="font-display text-xs tracking-[0.26em] text-[#e8c67d] uppercase">
                Act {sceneMeta.numeral} / IV
              </span>
              <span className="text-[#8d7d60]">·</span>
              <span className="font-display text-xs sm:text-sm tracking-[0.16em] uppercase text-[#f0e5cc]">
                {language === 'hi' ? sceneMeta.labelHi : sceneMeta.labelEn}
              </span>
            </>
          ) : (
            <span className="font-display text-xs tracking-[0.24em] text-[#e09362] uppercase">
              Guardian Awakening
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSkip();
          }}
          className="pointer-events-auto btn-stone px-4 py-1.5 text-[11px] font-display tracking-[0.18em] uppercase cursor-pointer"
        >
          {isIntro ? (language === 'hi' ? 'परिचय छोड़ें' : 'Skip Intro') : language === 'hi' ? 'छोड़ें' : 'Skip'}
        </button>
      </div>

      {/* Center Boss Nameplate during boss intro */}
      {!isIntro && (
        <div className="flex flex-col items-center justify-center px-6 text-center my-auto pb-8 banner-reveal">
          <div className="h-px w-48 sm:w-72 bg-gradient-to-r from-transparent via-[#d4af68]/80 to-transparent mb-3" />
          <div className="font-display text-3xl sm:text-5xl tracking-[0.2em] uppercase text-[#f5ebd6] text-shadow-crisp">
            {hud.bossIntroName}
          </div>
          <div className="mt-2 font-body italic text-sm sm:text-base tracking-widest text-[#dfb870] text-shadow-crisp">
            {hud.bossIntroTitle}
          </div>
          <div className="h-px w-48 sm:w-72 bg-gradient-to-r from-transparent via-[#d4af68]/80 to-transparent mt-3" />
        </div>
      )}

      {/* Bottom letterbox bar with synchronized speaker + subtitles */}
      <div
        className="w-full min-h-[14vh] max-h-[140px] flex flex-col items-center justify-center px-6 sm:px-12 py-4 text-center"
        style={{ background: 'linear-gradient(0deg, rgba(4,5,8,0.97) 0%, rgba(4,5,8,0.9) 100%)' }}
      >
        {subtitlesEnabled && d ? (
          <div className="max-w-3xl flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2 text-[11px] font-display tracking-[0.2em] uppercase text-[#e6c278]">
              <span>{d.speaker}</span>
              {d.speakerTitle && <span className="text-[#8d826e] font-body italic tracking-normal lowercase">— {d.speakerTitle}</span>}
              {!d.nativeAudio && language === 'hi' && (
                <span className="text-[10px] font-body tracking-normal text-[#9e9480]">(EN audio · HI text)</span>
              )}
            </div>
            <p className="font-body text-sm sm:text-base leading-relaxed text-[#f2ead8] text-shadow-crisp">
              “{d.text}”
            </p>
          </div>
        ) : (
          <div className="text-[11px] font-body tracking-widest uppercase text-[#9d927c]">
            Press Space or Esc to skip
          </div>
        )}

        {isIntro && (
          <div className="mt-2.5 flex items-center gap-2">
            {INTRO_SCENES.map((sc, i) => (
              <span
                key={sc.numeral}
                className="block h-1 transition-all duration-300"
                style={{
                  width: i === hud.introSceneIndex ? '28px' : '12px',
                  backgroundColor:
                    i === hud.introSceneIndex
                      ? '#e6c278'
                      : i < hud.introSceneIndex
                        ? 'rgba(230,194,120,0.45)'
                        : 'rgba(255,255,255,0.18)',
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
