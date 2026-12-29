import type { WeaponKind } from '../game/types';

export function AshenCrestSvg({ className = 'w-full max-w-[460px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 460 176"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="ASHEN REALM — The Last Sovereign"
      role="img"
    >
      {/* Subtle eclipsed sun halo behind crest */}
      <circle cx="230" cy="48" r="28" stroke="#c89e4e" strokeWidth="1.2" strokeOpacity="0.6" />
      <circle cx="230" cy="48" r="21" fill="#0d0e14" stroke="#e4c278" strokeWidth="1.5" strokeOpacity="0.85" />
      {/* Crown spikes */}
      <path d="M214 38 L220 22 L230 32 L240 22 L246 38" stroke="#e6c478" strokeWidth="1.6" strokeLinejoin="round" />
      {/* Vertical ceremonial sword piercing eclipse */}
      <path d="M230 14 L230 82" stroke="#f0dfb8" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M216 48 L244 48" stroke="#d4af68" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M227 78 L230 87 L233 78" fill="#f0dfb8" />
      {/* Fine horizontal filigree dividers */}
      <line x1="68" y1="90" x2="205" y2="90" stroke="#c89e4e" strokeWidth="1" strokeOpacity="0.55" />
      <line x1="255" y1="90" x2="392" y2="90" stroke="#c89e4e" strokeWidth="1" strokeOpacity="0.55" />
      <circle cx="212" cy="90" r="2" fill="#d4af68" />
      <circle cx="248" cy="90" r="2" fill="#d4af68" />
      {/* Display Title */}
      <text
        x="230"
        y="132"
        textAnchor="middle"
        fill="#f2e7ce"
        fontFamily="Cinzel, Georgia, serif"
        fontSize="44"
        fontWeight="600"
        letterSpacing="6"
        style={{ paintOrder: 'stroke fill', stroke: '#07080b', strokeWidth: '4px' }}
      >
        ASHEN REALM
      </text>
      {/* Subtitle */}
      <text
        x="230"
        y="159"
        textAnchor="middle"
        fill="#d1b06e"
        fontFamily="Cinzel, Georgia, serif"
        fontSize="14"
        fontWeight="500"
        letterSpacing="5.5"
        style={{ paintOrder: 'stroke fill', stroke: '#07080b', strokeWidth: '3px' }}
      >
        THE LAST SOVEREIGN
      </text>
    </svg>
  );
}

export function WeaponIcon({ kind, className = 'w-6 h-6' }: { kind: WeaponKind; className?: string }) {
  if (kind === 'axe') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none">
        <path d="M5 19L16 8" stroke="#8a6b42" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M12 6C15 5 18 6 19 9C17 11 14 12 12 11L12 6Z" fill="#cfd6e0" stroke="#0d0e14" strokeWidth="1.2" />
      </svg>
    );
  }
  if (kind === 'spear' || kind === 'halberd') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none">
        <path d="M4 20L17 7" stroke="#9d8356" strokeWidth="2" strokeLinecap="round" />
        <path d="M15 5L20 4L19 9L15 5Z" fill="#cfe6f5" stroke="#0d0e14" strokeWidth="1" />
        {kind === 'halberd' && (
          <path d="M13 10C15 11 16 13 15 15L12 12" fill="#b7d2e0" stroke="#0d0e14" strokeWidth="1" />
        )}
      </svg>
    );
  }
  if (kind === 'staff') {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none">
        <path d="M5 19L15 9" stroke="#7c6e58" strokeWidth="2" strokeLinecap="round" />
        <circle cx="17.5" cy="6.5" r="3" fill="#7cb8ff" stroke="#d4af68" strokeWidth="1.4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path d="M5 19L8 16" stroke="#8f7245" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7.5 13.5L10.5 16.5" stroke="#d4af68" strokeWidth="2" strokeLinecap="round" />
      <path
        d={kind === 'greatsword' ? 'M9 15L19 5L19 4L18 4L8 14L9 15Z' : 'M9.5 14.5L19 5L18 4L8.5 13.5L9.5 14.5Z'}
        fill="#dce2eb"
        stroke="#0e1016"
        strokeWidth="1"
      />
    </svg>
  );
}

export function FlaskIcon({ empty = false, className = 'w-6 h-6' }: { empty?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path
        d="M9 3H15M10 3V7L5.8 14.2C4.9 15.8 6 18 7.9 18H16.1C18 18 19.1 15.8 18.2 14.2L14 7V3"
        stroke="#d8c08a"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {!empty && (
        <path
          d="M7.4 13.4L16.6 13.4L17.4 14.8C17.9 15.8 17.2 17 16.1 17H7.9C6.8 17 6.1 15.8 6.6 14.8L7.4 13.4Z"
          fill="#d97b2b"
        />
      )}
    </svg>
  );
}

export function SpellIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path
        d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z"
        fill="#7db8ff"
        stroke="#0d1016"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function ShardIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path d="M12 2L18 12L12 22L6 12L12 2Z" fill="#e5bf6c" stroke="#1a1610" strokeWidth="1.4" />
      <path d="M12 6L15 12L12 18" stroke="#fff3d1" strokeWidth="1" strokeOpacity="0.65" />
    </svg>
  );
}

export function BonfireIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path
        d="M12 3C12 7 17 9 17 14C17 17.5 14.8 20 12 20C9.2 20 7 17.5 7 14C7 10.8 9.3 8.8 10.5 7C10.8 8.5 11.4 9.5 12 9.5C13 7 12.5 5 12 3Z"
        fill="#ff8d3a"
        stroke="#241108"
        strokeWidth="1.1"
      />
    </svg>
  );
}

export function ShieldIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path d="M12 3L19 6V12C19 16.5 15.8 19.6 12 21C8.2 19.6 5 16.5 5 12V6L12 3Z" stroke="#d8c08a" strokeWidth="1.6" />
    </svg>
  );
}

export function AudioIcon({ muted, className = 'w-4 h-4' }: { muted: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <path d="M5 9H9L14 5V19L9 15H5V9Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      {muted ? (
        <path d="M17 9L21 15M21 9L17 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      ) : (
        <path d="M17 8.5C18.5 10 18.5 14 17 15.5M19.5 6C22 8.8 22 15.2 19.5 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function PauseIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <rect x="6" y="5" width="4" height="14" stroke="currentColor" strokeWidth="1.7" />
      <rect x="14" y="5" width="4" height="14" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function GearIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none">
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M12 2V5M12 19V22M4.9 4.9L7 7M17 17L19.1 19.1M2 12H5M19 12H22M4.9 19.1L7 17M17 7L19.1 4.9"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
