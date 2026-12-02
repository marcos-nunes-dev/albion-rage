// UiStage - the product scenes' camera: the report's UI on the right of the frame, a surface
// in the same world as the signature (scenes 1-3). It enters turned a little and settles frontal
// on the scene's first beat, then creeps forward evenly; a blur on the whole surface is available
// for the moment the title owns the frame.

import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { colors } from "../theme";

const settle = Easing.bezier(0.16, 1, 0.3, 1);
const drift = Easing.bezier(0.33, 0, 0.67, 1);

export interface UiStageProps {
  /** Scene length (frames) and the frame the surface has settled by. */
  duration: number;
  landAt: number;
  /** Center of the UI in the frame and its scale once settled. */
  x?: number;
  y?: number;
  scale?: number;
  /** Extra page scroll (px of the UI) over the scene: a push-through inside the report. */
  scroll?: number;
  blur?: number;
  children: React.ReactNode;
}

export const UiStage: React.FC<UiStageProps> = ({ duration, landAt, x = 1280, y = 540, scale = 1, scroll = 0, blur = 0, children }) => {
  const frame = useCurrentFrame();
  const land = interpolate(frame, [0, landAt], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: settle });
  const hold = interpolate(frame, [landAt, duration], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: drift });
  const ry = interpolate(land, [0, 1], [-14, -4]);
  const s = scale * (interpolate(land, [0, 1], [0.92, 1]) + hold * 0.025);
  return (
    <AbsoluteFill style={{ background: colors.background, perspective: 1800, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: x,
          top: y,
          transform: `translate(-50%, -50%) translateX(${interpolate(land, [0, 1], [80, 0])}px) scale(${s}) rotateY(${ry}deg)`,
          transformOrigin: "50% 50%",
          opacity: interpolate(land, [0, 0.25], [0, 1], { extrapolateRight: "clamp" }),
          filter: blur > 0.1 ? `blur(${blur}px)` : undefined,
        }}
      >
        <div style={{ transform: `translateY(${-scroll}px)` }}>{children}</div>
      </div>
    </AbsoluteFill>
  );
};
