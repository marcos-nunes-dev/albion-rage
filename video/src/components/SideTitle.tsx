// SideTitle - the product scenes' text block: flush left on the grid, beside the UI.
// Lines use the film's one text move (BlurText). An optional last line holds a word that changes
// in place, Linear's slot roll (references/linear-breakdown.md, "The one text move"): the outgoing
// word rises out of the line with a vertical blur while the next rises in, 0.3 s per swap.

import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { colors, fonts } from "../theme";
import { BlurText, blurTextLevel } from "./BlurText";

const SIZE = 72;
const LINE = 1.08;
const ROLL = 9; // frames per swap: 0.3 s

const roll = Easing.bezier(0.65, 0, 0.35, 1);

export interface SideTitleProps {
  lines: string[];
  enterAt: number;
  exitAt?: number;
  /** A last line whose word changes: the words and the scene-local frame each one arrives. */
  slot?: { words: string[]; at: number[] };
  top?: number;
}

export const SideTitle: React.FC<SideTitleProps> = ({ lines, enterAt, exitAt, slot, top = 360 }) => {
  const frame = useCurrentFrame();
  const lineH = SIZE * LINE;
  return (
    <div style={{ position: "absolute", left: 110, top, width: 640 }}>
      {lines.map((text, i) => (
        <div key={text} style={{ height: lineH }}>
          <BlurText text={text} enterAt={enterAt + i * 3} exitAt={exitAt} size={SIZE} />
        </div>
      ))}
      {slot ? <Slot slot={slot} exitAt={exitAt} lineH={lineH} /> : null}
    </div>
  );
};

const Slot: React.FC<{ slot: { words: string[]; at: number[] }; exitAt?: number; lineH: number }> = ({ slot, exitAt, lineH }) => {
  const frame = useCurrentFrame();
  const level = blurTextLevel(frame, slot.at[0] ?? 0, exitAt);
  if (level <= 0) return null;
  // the word showing, and how far through its swap from the previous one
  let current = 0;
  for (let i = 0; i < slot.at.length; i++) if (frame >= (slot.at[i] ?? 0)) current = i;
  const swap = current > 0 ? interpolate(frame, [slot.at[current] ?? 0, (slot.at[current] ?? 0) + ROLL], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: roll }) : 1;
  const word = (w: string, y: number, o: number, blur: number) => (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translateY(${y}px)`,
        opacity: o,
        filter: blur > 0.1 ? `blur(${blur}px)` : undefined,
        fontFamily: fonts.display,
        fontSize: SIZE,
        fontWeight: 600,
        lineHeight: LINE,
        letterSpacing: "-0.02em",
        color: colors.inkSoft,
        whiteSpace: "nowrap",
      }}
    >
      {w}
    </div>
  );
  return (
    <div style={{ position: "relative", height: lineH, overflow: "hidden", opacity: level, filter: level < 1 ? `blur(${(1 - level) * 16}px)` : undefined }}>
      {current > 0 && swap < 1 ? word(slot.words[current - 1] ?? "", -swap * lineH, 1 - swap, swap * 8) : null}
      {word(slot.words[current] ?? "", (1 - swap) * lineH, swap, (1 - swap) * 8)}
    </div>
  );
};
