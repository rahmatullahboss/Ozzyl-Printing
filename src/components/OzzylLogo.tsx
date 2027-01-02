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
      <img
        src="/logo-icon.png"
        alt=""
        width={iconSize}
        height={iconSize}
        aria-hidden="true"
        className="shrink-0 rounded-lg object-cover ring-1 ring-black/10"
      />
      <span className={`font-bold tracking-tight leading-none ${textColor} ${size === 'sm' ? 'text-[19px]' : 'text-[21px]'}`}>
        ওজিল প্রিন্টিং
      </span>
    </button>
  );
}
