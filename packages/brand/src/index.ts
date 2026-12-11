// Albion Rage brand, one source for the desktop app, the public site and the battle report.
// Palette after Blitz (blitz.gg): blue-black shades, a hot crimson primary, turquoise for "good",
// orange-red for "bad", gold for "warn". Dark only, like the game overlays it sits next to.

export const BRAND = {
  name: 'Albion Rage',
  short: 'Rage',
  tagline: 'Relatório de ZvZ do seu grupo: drops, defesas, calls e execução da comp.',
} as const

/** Font stacks. The app bundles the files (fonts.css), the site self-hosts them, the report links them. */
export const FONT = {
  display: "'Saira Variable', 'Saira', 'Bahnschrift', 'Segoe UI', sans-serif",
  body: "'Figtree Variable', 'Figtree', 'Segoe UI', system-ui, sans-serif",
  mono: "'Cascadia Mono', 'Consolas', ui-monospace, monospace",
}

export const GOOGLE_FONTS_URL = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400..800&family=Saira:wght@500..800&display=swap'

/**
 * Design tokens as CSS custom properties. Shades go from the page (0) to raised surfaces (3) and lines;
 * text-1..3 are the ink levels. Semantic colors never carry identity (series colors live in the report).
 */
export const TOKENS_CSS = `:root {
  --font-display: ${FONT.display};
  --font-body: ${FONT.body};
  --font-mono: ${FONT.mono};

  --bg: #0e1015;
  --bg-1: #13161c;
  --surface: #181b22;
  --surface-2: #1f232b;
  --surface-3: #2a2e37;
  --line: #2c3039;
  --line-soft: #22262e;
  --text-1: #f3f4f6;
  --text-2: #b0b3ba;
  --text-3: #7d818b;
  --text-4: #575b64;

  --primary: #f5003d;
  --primary-hover: #ff2b5e;
  --primary-soft: rgb(245 0 61 / 0.14);
  --primary-ink: #ffffff;
  --turq: #2ee6d6;
  --turq-soft: rgb(46 230 214 / 0.13);
  --red: #ff5a3c;
  --red-soft: rgb(255 90 60 / 0.14);
  --gold: #f6c46a;
  --gold-soft: rgb(246 196 106 / 0.14);
  --blue: #3ea6ff;
  --blue-soft: rgb(62 166 255 / 0.14);

  --good: var(--turq);
  --good-soft: var(--turq-soft);
  --bad: var(--red);
  --bad-soft: var(--red-soft);
  --warn: var(--gold);
  --warn-soft: var(--gold-soft);
  --info: var(--blue);
  --info-soft: var(--blue-soft);

  --radius-s: 6px;
  --radius: 10px;
  --radius-l: 16px;
  --shadow: 0 1px 0 rgb(255 255 255 / 0.03) inset, 0 12px 32px -12px rgb(0 0 0 / 0.6);
  --glow: 0 0 0 1px rgb(245 0 61 / 0.5), 0 8px 28px -6px rgb(245 0 61 / 0.45);

  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --t-fast: 120ms;
  --t: 220ms;
  --t-slow: 420ms;
  color-scheme: dark;
}
@media (prefers-reduced-motion: reduce) {
  :root { --t-fast: 0ms; --t: 0ms; --t-slow: 0ms; }
  *, *::before, *::after { animation-duration: 0ms !important; animation-iteration-count: 1 !important; transition-duration: 0ms !important; }
}`

/** The mark: a crimson shard split by a slash (rage + a cut through the enemy line). */
export function logoSvg(size = 24, title = BRAND.name): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" role="img" aria-label="${title}" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2b5e"/><stop offset="1" stop-color="#c8002f"/></linearGradient></defs>
  <path d="M16 1.5 29 9v14l-13 7.5L3 23V9Z" fill="url(#rg)"/>
  <path d="M19.8 6.5 9.2 19.2h6.1l-3.1 6.3 10.6-12.7h-6.1Z" fill="#0e1015"/>
</svg>`
}

export { type PartnerLogo, partnerLogo, WORKS_WITH, worksWithItems } from './works-with'
