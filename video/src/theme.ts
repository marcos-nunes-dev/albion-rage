// theme.ts - brand tokens: colors, fonts, canvas size.
//
// Albion Rage's brand (packages/brand) and the report's own data colors. Components
// read these tokens and never hard-code a hex value, so the whole film re-skins here.
// If you change a font family here, change the matching loadFont() in Root.tsx.

export const colors = {
  accent: "#f5003d", // brand red: the one thing per frame that matters, the CTA
  accentSoft: "rgba(245, 0, 61, 0.18)",
  onAccent: "#ffffff",
  background: "#0e1015", // the ink field the whole film shares
  bg1: "#13161c",
  surface: "#181b22", // the report's panels
  surface2: "#1f232b",
  surface3: "#2a2e37",
  ink: "#f3f4f6", // headings (light on the dark field)
  inkSoft: "#b0b3ba",
  inkMuted: "#7d818b",
  inkFaint: "#575b64",
  border: "#2c3039",
  borderSoft: "#22262e",
  shadowTint: "rgba(0, 0, 0, 0.45)",
  // the report's data colors
  turq: "#2ee6d6", // us, good
  red: "#ff5a3c", // them, damage taken
  gold: "#f6c46a", // warning, late
  blue: "#3ea6ff", // damage dealt
} as const;

export const fonts = {
  display: "Saira, system-ui, sans-serif",
  ui: "Figtree, system-ui, sans-serif",
  mono: "JetBrains Mono, ui-monospace, Menlo, monospace",
} as const;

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
