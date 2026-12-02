// The product scenes (brief, scenes 4-8): the title flush left, the report's real UI on the right,
// one moment of the UI per scene, then the close. Events sit on the track's beats: the drop's miss
// lands on the lift (beat 32), the player view on the swell (beat 44), the logo on the swell (beat 60).

import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { BlurText } from "../components/BlurText";
import { SideTitle } from "../components/SideTitle";
import { UiStage } from "../components/UiStage";
import { DROP } from "../data/demo";
import { sceneBeats } from "../scene-frames";
import { colors, fonts } from "../theme";
import { BEATS, SCENES, beatInScene } from "../timing";
import { DropCard, KillCard } from "../ui/Cards";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const settle = Easing.bezier(0.16, 1, 0.3, 1);
const OUT_LEAD = 11;

const beat = (scene: keyof typeof SCENES, n: number): number => {
  const local = sceneBeats(BEATS, SCENES[scene]);
  return local[Math.min(n, local.length - 1)] ?? 0;
};

/** The track's lift (beat 32) and swells (beats 44 and 60): references/music/README.md. */
const LIFT = 32;
const SWELL_1 = 44;
const SWELL_2 = 60;

// ---- 4. Cada drop ----------------------------------------------------------------------------
export const DropsScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.drops;
  const lift = beatInScene(LIFT, SCENES.drops);
  // the rows arrive one after another from the card's landing, the way the report renders
  const shown = interpolate(frame, [beat("drops", 1), lift - 10], [0, DROP.rows.length], clamp);
  // on the lift, the depth of field narrows onto the one who used the skill and hit nobody
  const rack = interpolate(frame, [lift - 4, lift + 10], [0, 1], { ...clamp, easing: settle });
  return (
    <AbsoluteFill>
      <UiStage duration={duration} landAt={beat("drops", 2)} x={1335} y={560} scale={0.86}>
        <DropCard
          shown={shown}
          rowBlur={(i) => rack * Math.min(5, Math.abs(i - DROP.missed) * 1.2)}
          accentRow={DROP.missed}
          accentLevel={rack}
        />
      </UiStage>
      <SideTitle lines={["Cada drop."]} enterAt={2} exitAt={duration - OUT_LEAD} slot={{ words: ["quem soltou.", "quem errou."], at: [beat("drops", 2), lift] }} />
    </AbsoluteFill>
  );
};

// ---- 5. Cada morte ---------------------------------------------------------------------------
export const DeathScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.death;
  const facts = interpolate(frame, [beat("death", 1), beat("death", 3)], [0, 4], clamp);
  const shown = interpolate(frame, [beat("death", 3), duration - 14], [0, 11], clamp);
  return (
    <AbsoluteFill>
      <UiStage duration={duration} landAt={beat("death", 2)} x={1335} y={545} scale={0.86}>
        <KillCard facts={facts} shown={shown} />
      </UiStage>
      <SideTitle lines={["Cada morte,", "com os 15 s antes."]} enterAt={2} exitAt={duration - OUT_LEAD} />
    </AbsoluteFill>
  );
};

// ---- 6. Cada jogador -------------------------------------------------------------------------
// The player dialog as captured (public/ui/player-dialog.png, 2x): a chart-heavy view kept as the
// real picture. A focus band (sharp copy clipped to a region over a blurred copy) walks the regions
// the words name. Regions in CSS px of the dialog, measured on the capture.
const DIALOG = { w: 1160, h: 994 };
const REGIONS = [
  { x: 399, y: 96, w: 363, h: 117 }, // Drops certos 5/5
  { x: 464, y: 309, w: 330, h: 78 }, // Pontos fortes
  { x: 21, y: 309, w: 431, h: 98 }, // Pontos de atenção
];

const FocusImage: React.FC<{ src: string; w: number; h: number; region: { x: number; y: number; w: number; h: number }; amount: number }> = ({ src, w, h, region, amount }) => (
  <div style={{ position: "relative", width: w, height: h, borderRadius: 14, overflow: "hidden", border: `1px solid ${colors.line}` }}>
    <Img src={src} style={{ width: w, height: h, display: "block", filter: amount > 0.02 ? `blur(${amount * 3.5}px) brightness(${1 - amount * 0.35})` : undefined }} />
    {amount > 0.02 ? (
      <Img
        src={src}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: w,
          height: h,
          clipPath: `inset(${region.y}px ${w - region.x - region.w}px ${h - region.y - region.h}px ${region.x}px round 12px)`,
        }}
      />
    ) : null}
  </div>
);

export const PlayerScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.player;
  const land = beatInScene(SWELL_1, SCENES.player);
  const at = [land, beat("player", 4), beat("player", 6)];
  let k = 0;
  for (let i = 0; i < at.length; i++) if (frame >= (at[i] ?? 0)) k = i;
  const from = REGIONS[Math.max(0, k - 1)] ?? REGIONS[0];
  const to = REGIONS[k] ?? REGIONS[0];
  const move = k === 0 ? 1 : interpolate(frame, [at[k] ?? 0, (at[k] ?? 0) + 9], [0, 1], { ...clamp, easing: settle });
  const region = {
    x: interpolate(move, [0, 1], [from.x, to.x]),
    y: interpolate(move, [0, 1], [from.y, to.y]),
    w: interpolate(move, [0, 1], [from.w, to.w]),
    h: interpolate(move, [0, 1], [from.h, to.h]),
  };
  const amount = interpolate(frame, [land, land + 8], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <UiStage duration={duration} landAt={land} x={1310} y={560} scale={0.88} scroll={interpolate(frame, [land, duration], [-60, 40], clamp)}>
        <FocusImage src={staticFile("ui/player-dialog.png")} w={DIALOG.w} h={DIALOG.h} region={region} amount={amount} />
      </UiStage>
      <SideTitle lines={["Cada jogador."]} enterAt={2} exitAt={duration - OUT_LEAD} slot={{ words: ["drops certos.", "pontos fortes.", "pontos de atenção."], at }} />
    </AbsoluteFill>
  );
};

// ---- 7. A luta inteira -----------------------------------------------------------------------
export const RhythmScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.rhythm;
  // the chart draws left to right, the way its time axis runs
  const reveal = interpolate(frame, [beat("rhythm", 1), duration - 10], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.55, 1) });
  return (
    <AbsoluteFill>
      <UiStage duration={duration} landAt={beat("rhythm", 1)} x={1330} y={560} scale={0.78}>
        <div style={{ position: "relative", width: 1384, height: 535, borderRadius: 14, overflow: "hidden", border: `1px solid ${colors.line}` }}>
          <Img src={staticFile("ui/ritmo-da-luta.png")} style={{ width: 1384, height: 535, display: "block" }} />
          <div style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: `${(1 - reveal) * 82}%`, background: colors.surface }} />
        </div>
      </UiStage>
      <SideTitle lines={["A luta inteira,", "segundo a segundo."]} enterAt={2} exitAt={duration - OUT_LEAD} />
    </AbsoluteFill>
  );
};

// ---- 8. Fechamento ---------------------------------------------------------------------------
const LOGO_SIZE = 132;

export const CloseScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.close;
  const logoAt = beatInScene(SWELL_2, SCENES.close);
  const lineOut = logoAt - 12;
  const logo = interpolate(frame, [logoAt, logoAt + 13], [0, 1], { ...clamp, easing: settle });
  const fade = interpolate(frame, [duration - 14, duration], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: colors.background, opacity: fade }}>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <BlurText text="Agora você sabe por quê." enterAt={4} exitAt={lineOut} />
      </AbsoluteFill>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: logo, filter: logo < 1 ? `blur(${(1 - logo) * 16}px)` : undefined }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <Img src={staticFile("logo.svg")} style={{ width: LOGO_SIZE, height: LOGO_SIZE }} />
          <span style={{ fontFamily: fonts.display, fontSize: 112, fontWeight: 700, letterSpacing: "-0.02em", color: colors.ink }}>Albion Rage</span>
        </div>
        <div style={{ marginTop: 34, fontFamily: fonts.ui, fontSize: 52, fontWeight: 500, color: colors.accent }}>albionrage.com</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
