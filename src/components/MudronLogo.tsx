interface MudronLogoProps {
  onClick?: () => void;
  size?: 'sm' | 'md';
}

export function MudronLogo({ onClick, size = 'md' }: MudronLogoProps) {
  const iconSize = size === 'sm' ? 28 : 34;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a56db] rounded-md"
      aria-label="মুদ্রণ — হোম পেজ"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Bold CMYK offset printer mark inspired by mudron.org */}
        <rect x="6" y="4" width="22" height="10" rx="2" fill="#1a56db" stroke="#111318" strokeWidth="2.5" />
        <rect x="3" y="13" width="34" height="16" rx="4" fill="#111318" />
        <rect x="7" y="17" width="12" height="3.5" rx="1.75" fill="#06b6d4" />
        <circle cx="29" cy="18.75" r="2.2" fill="#ffe01b" />
        <circle cx="33.5" cy="18.75" r="1.4" fill="#e11d74" />
        <path
          d="M11 23H29V34C29 35.1046 28.1046 36 27 36H13C11.8954 36 11 35.1046 11 34V23Z"
          fill="#ffffff"
          stroke="#111318"
          strokeWidth="2.5"
        />
        <line x1="15" y1="27.5" x2="25" y2="27.5" stroke="#111318" strokeWidth="2" strokeLinecap="round" />
        <line x1="15" y1="31.5" x2="22" y2="31.5" stroke="#1a56db" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className={`font-bold tracking-tight text-[#111318] leading-none ${size === 'sm' ? 'text-xl' : 'text-[23px]'}`}>
        মুদ্রণ
      </span>
    </button>
  );
}
