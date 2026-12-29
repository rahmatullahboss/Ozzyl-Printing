interface OzzylLogoProps {
  onClick?: () => void;
  size?: 'sm' | 'md';
  tone?: 'dark' | 'light';
}

export function OzzylLogo({ onClick, size = 'md', tone = 'dark' }: OzzylLogoProps) {
  const iconSize = size === 'sm' ? 28 : 32;
  const textColor = tone === 'light' ? 'text-white' : 'text-[#0f1f1b]';
  const focusRing = tone === 'light' ? 'focus-visible:ring-white' : 'focus-visible:ring-[#0d7a5f]';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 ${focusRing} rounded-md`}
      aria-label="ওজিল প্রিন্টিং — হোম পেজ"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Minimalist geometric Ozzyl Printing aperture & sheet mark */}
        <rect x="2" y="2" width="32" height="32" rx="8" fill={tone === 'light' ? '#10b981' : '#0f1f1b'} />
        <path
          d="M11 10H21L25 14V26C25 27.1046 24.1046 28 23 28H11C9.89543 28 9 27.1046 9 26V12C9 10.8954 9.89543 10 11 10Z"
          fill={tone === 'light' ? '#0f1f1b' : '#ffffff'}
        />
        <path d="M21 10V14H25" fill={tone === 'light' ? '#34d399' : '#0d7a5f'} />
        <circle cx="17" cy="20" r="4" stroke={tone === 'light' ? '#34d399' : '#0d7a5f'} strokeWidth="2.4" />
      </svg>
      <span className={`font-bold tracking-tight leading-none ${textColor} ${size === 'sm' ? 'text-[19px]' : 'text-[21px]'}`}>
        ওজিল প্রিন্টিং
      </span>
    </button>
  );
}
