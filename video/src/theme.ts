// theme.ts - brand tokens: colors, fonts, canvas size.
//
// Albion Rage's brand (packages/brand) and the report's own data colors. Components
// read these tokens and never hard-code a hex value, so the whole film re-skins here.
// If you change a font family here, change the matching loadFont() in Root.tsx.

export const colors = {
  // the film's own chrome: the brand (packages/brand)
  accent: "#f5003d", // brand red: the logo, the CTA
  accentSoft: "rgba(245, 0, 61, 0.18)",
  onAccent: "#ffffff",
  // the report as it renders today (docs/video/ui-capture.md, computed values)
  background: "#08090a", // the ink field: the report's page background
  bg2: "#0d0e10",
  surface: "#101113", // the report's cards
  surface2: "#16171a",
  line: "rgba(255, 255, 255, 0.09)",
  grid: "rgba(255, 255, 255, 0.06)",
  ink: "#f7f8f8",
  inkSoft: "#d0d6e0",
  inkMuted: "#8a8f98",
  inkFaint: "#575b64",
  neutral: "#7d818b",
  border: "rgba(255, 255, 255, 0.09)",
  shadowTint: "rgba(0, 0, 0, 0.5)",
  reportAccent: "#ff5470", // the report's own accent: the one thing that matters in a frame of UI
  good: "#2ee6d6",
  bad: "#ff5a3c",
  warn: "#f6c46a",
  ours: "#3ea6ff", // series 1: us / damage dealt
  theirs: "#ff7a45", // series 2: them / damage taken
} as const;

export const fonts = {
  display: "Saira, system-ui, sans-serif", // the film's headlines (the brand's display face)
  ui: "Inter, 'Segoe UI', system-ui, sans-serif", // the report's UI, as it renders
  mono: "'JetBrains Mono', ui-monospace, Menlo, monospace",
} as const;

export const radius = 12; // the report's card radius

// 16:9 master, and the 9:16 size used by the optional vertical master.
export const canvas = { width: 1920, height: 1080 } as const;
export const canvasVertical = { width: 1080, height: 1920 } as const;

/** Blend two #rrggbb colors; t = 0 gives a, t = 1 gives b. For scene-background shifts without a cut. */
export const blendHex = (a: string, b: string, t: number): string => {
  const channels = (hex: string) =>
    [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((h) => parseInt(h, 16));
  const [ar, ag, ab] = channels(a);
  const [br, bg, bb] = channels(b);
  return `#${[ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t]
    .map((n) => Math.round(n).toString(16).padStart(2, "0"))
    .join("")}`;
};
