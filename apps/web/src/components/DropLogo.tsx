interface DropLogoProps {
  className?: string;
  size?: number;
}

/** DropXYZ mark: an open isometric frame with a tile sliding out. Uses the current text colour. */
export function DropLogo({ className = "", size = 20 }: DropLogoProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="currentColor" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <path d="M40.3 95.35Q38.6 97.5 36.22 96.13L9.07 80.49Q3 77 3 70L3 37Q3 30 9.07 26.51L44.8 5.99Q50 3 55.19 6L84.94 23.2Q91 26.7 91 33.7L91 62Q91 66 87.54 64L80.46 59.9Q77 57.9 77 53.9L77 39.2Q77 34.2 72.67 31.69L67.19 28.51Q62 25.5 56.8 28.5L31.2 43.3Q26 46.3 26 52.3L26 78Q26 84 31.2 86.99L39.62 91.83Q42 93.2 40.3 95.35Z" />
      <path d="M44.9 84.25Q41 82 44.9 79.75L63.67 68.9Q68 66.4 72.33 68.9L91.1 79.75Q95 82 91.1 84.25L72.33 95.1Q68 97.6 63.67 95.1Z" />
    </svg>
  );
}
