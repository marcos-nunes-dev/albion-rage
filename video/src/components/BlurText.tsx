// BlurText - the film's one text move (references/linear-breakdown.md, "The one text move").
//
// In: the line resolves from a 16 px blur to sharp while its opacity rises, with no travel,
// over about 0.45 s. Hold. Out: the reverse over about 0.35 s, or nothing if the line stays
// to the cut. Single lines, sentence case; emphasis is size and weight only.

import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { fonts, colors } from "../theme";

const IN = 13; // frames: about 0.45 s at 30 fps
const OUT = 10; // about 0.35 s
const BLUR = 16;

export interface BlurTextProps {
  text: string;
  /** Scene-local frame the line starts resolving. */
  enterAt: number;
  /** Scene-local frame the line starts blurring out; omit to keep it to the cut. */
  exitAt?: number;
  size?: number;
  weight?: number;
  style?: React.CSSProperties;
}

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const easeIn = Easing.bezier(0.7, 0, 0.84, 0);

/** 0 (gone) to 1 (fully resolved) at a scene-local frame. */
export const blurTextLevel = (frame: number, enterAt: number, exitAt?: number): number => {
  const inT = interpolate(frame, [enterAt, enterAt + IN], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  if (exitAt === undefined) return inT;
  const outT = interpolate(frame, [exitAt, exitAt + OUT], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: easeIn });
  return Math.min(inT, outT);
};

export const BlurText: React.FC<BlurTextProps> = ({ text, enterAt, exitAt, size = 104, weight = 600, style }) => {
  const frame = useCurrentFrame();
  const level = blurTextLevel(frame, enterAt, exitAt);
  if (level <= 0) return null;
  return (
    <div
      style={{
        fontFamily: fonts.display,
        fontSize: size,
        fontWeight: weight,
        lineHeight: 1.05,
        letterSpacing: "-0.02em",
        color: colors.ink,
        whiteSpace: "nowrap",
        opacity: level,
        filter: `blur(${(1 - level) * BLUR}px)`,
        ...style,
      }}
    >
      {text}
    </div>
  );
};
