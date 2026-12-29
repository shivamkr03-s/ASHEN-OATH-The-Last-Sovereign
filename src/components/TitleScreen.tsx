import {trials,type Trial} from '../game/mobile';
import {Gamepad2, Smartphone, Maximize, Keyboard, X} from 'lucide-react';
import {fullscreen} from './TouchHud';
import type { VoiceLanguage } from '../game/types';
import { useState } from 'react';

interface TitleScreenProps {
  onTrial:(name:Trial)=>void;
  touch:boolean;
  toggle:()=>void;
  hasSave: boolean;
  voiceLanguage: VoiceLanguage;
  onChangeLanguage: (lang: VoiceLanguage) => void;
  onNewGame: () => void;
  onContinue: () => void;
  onWatchIntro: () => void;
  onOpenTab: (tab: 'character' | 'settings' | 'controls' | 'credits') => void;
}

export function TitleScreen({
  hasSave,onTrial,touch,toggle,
  voiceLanguage,
  onChangeLanguage,
  onNewGame,
  onContinue,
  onWatchIntro,
  onOpenTab,
}: TitleScreenProps) {
  const [confirmNew, setConfirmNew] = useState(false);
  const [modes,showModes]=useState(false);
  const [selected, setSelected] = useState(0);
  const options = [
    ...(hasSave ? [{ title: 'Continue', act: onContinue }] : []),
    { title: 'New Game', act: () => hasSave ? setConfirmNew(true) : onNewGame() },
    { title: 'Battle Modes', act: ()=>showModes(true) },
    { title: 'Character', act: () => onOpenTab('character') },
    { title: 'Settings', act: () => onOpenTab('settings') },
    { title: 'Controls', act: () => onOpenTab('controls') },
    { title: 'Watch Intro', act: onWatchIntro },
    { title: 'Credits', act: () => onOpenTab('credits') },
  ];
  return (
    <main className="realm-title" onKeyDown={e=>{
      if(e.code!=='ArrowDown' && e.code!=='ArrowUp') return;
      e.preventDefault();
      const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('.realm-choice');
      const n=(selected+(e.code==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
      buttons[n]?.focus();
    }}>
      <div className="embers" aria-hidden="true">{Array.from({length:34},(_,i)=>
        <i key={i} style={{left:(8+(i*47)%91)+'%', animationDelay:-(i%14)*1.12+'s', animationDuration:(7+i%8)+'s'}}/>)}</div>
      <div className="voice-picker" role="group" aria-label="Voice language">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12H21"/>
        </svg>
        {(['en','hi'] as const).map(lang=>
          <button key={lang} aria-pressed={voiceLanguage===lang} onClick={()=>onChangeLanguage(lang)}>{lang==='en'?'EN':'हिंदी'}</button>)}
      </div>
      <section className="realm-menu" aria-label="Main menu">
        <div className="realm-lockup">
          <svg viewBox="0 0 330 62" aria-hidden="true">
            <g fill="none" stroke="currentColor" strokeWidth=".85">
              <path d="M0 33H135 M195 33H330 M108 30H130 M200 30H222"/>
              <circle cx="165" cy="31" r="21"/><circle cx="165" cy="31" r="17.5" strokeDasharray="24 3.49"/>
              <path d="M165 4 L191 31 165 58 139 31Z M148 24 Q165 28 182 24"/>
            </g>
            <path fill="currentColor" d="M165 0L168 23 165 61 162 23Z M150 22L165 24 180 22 165 28Z M136 29l4 4-4 4-4-4z M194 29l4 4-4 4-4-4z"/>
          </svg>
          <h1>Ashen Realm</h1>
          <div>The Last Sovereign</div>
        </div>
        <nav aria-label="Game options">
          {options.map(({title,act},i)=><button key={title} type="button"
            className="realm-choice" autoFocus={i===0} data-active={i===selected} data-start={i===0||undefined}
            onPointerEnter={()=>setSelected(i)} onFocus={()=>setSelected(i)}
            onClick={e=>{e.currentTarget.blur();act()}}>
            <span aria-hidden="true"/>{title}
          </button>)}
        </nav>
      </section>
      <div className="v6-title-tools">
        {document.fullscreenEnabled&&<button title="Fullscreen" onClick={fullscreen}><Maximize size={17}/></button>}
        <button aria-pressed={touch} onClick={toggle}>{touch?<Smartphone size={18}/>:<Keyboard size={18}/>} {touch?'Touch HUD':'Keyboard'} </button>
      </div>
      <div className="v6-version">Soul Fight　·　V6</div>
      {modes&&<section className="v6-sheet" onClick={()=>showModes(false)}><div className="v6-wheel v6-modes" onClick={e=>e.stopPropagation()}>
        <h2>Battle Modes</h2>
        {(Object.keys(trials) as Trial[]).map(k=><button className="btn-stone" key={k} onClick={()=>onTrial(k)}><strong>{trials[k][0]}</strong><small>{trials[k][1]}</small></button>)}
        <button className="btn-stone v6-done" onClick={()=>showModes(false)}>Back to story menu</button>
        <p>Practice progress stays separate from your story.</p>
      </div></section>}
      {!touch&&<div className="realm-foot"><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>Enter</kbd> Select</div>}
      {confirmNew && <div className="realm-confirm">
        <section role="alertdialog" aria-label="Start over">
          <h2>Begin a new journey?</h2><p>This will replace your saved progress on this device.</p>
          <button className="btn-stone" autoFocus onClick={()=>setConfirmNew(false)}>Cancel</button>
          <button className="btn-gold" onClick={onNewGame}>New Game</button>
        </section>
      </div>}
    </main>
  );
}
