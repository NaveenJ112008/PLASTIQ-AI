interface BrandLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md';
}

export function BrandLogo({ variant = 'dark', size = 'md' }: BrandLogoProps) {
  const textColor = variant === 'light' ? 'text-white' : 'text-[#0B261C]';
  const markSize = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none ${textColor}`}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={`${markSize} shrink-0`}
      >
        <rect width="32" height="32" rx="7" fill={variant === 'light' ? '#10B981' : '#0B261C'} />
        <path
          d="M16 6.5L24 11.2V20.8L16 25.5L8 20.8V11.2L16 6.5Z"
          stroke={variant === 'light' ? '#071A13' : '#10B981'}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M16 11.5L20 13.8V18.2L16 20.5L12 18.2V13.8L16 11.5Z"
          fill={variant === 'light' ? '#071A13' : '#10B981'}
        />
      </svg>
      <span className="font-display font-bold tracking-tight text-lg leading-none">PLASTIQ AI</span>
    </span>
  );
}
