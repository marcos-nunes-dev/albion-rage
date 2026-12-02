// The signature, "A luta entra em foco" (brief): three scenes on one surface, the report.
//   Hook      the report tilted and defocused, every row of the fight streaming past; "A luta acabou."
//   Killboard a new drifting angle of the same surface; the pain in two lines, then a rack focus
//             lands on the one row where the fight turned, and it takes the film's first accent.
//   Report    the plane turns frontal, focus opens, the header resolves above the rows and the tone
//             steps up: the fight became one report.
// Every event sits on a beat of its own scene (sceneBeats), never on a typed frame.

import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { BlurText } from "../components/BlurText";
import { OURS } from "../data/demo";
import { sceneBeats } from "../scene-frames";
import { BEATS, SCENES } from "../timing";
import { ReportPlane, rowY } from "../ui/ReportPlane";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const drift = Easing.bezier(0.33, 0, 0.67, 1); // even creep in holds
const settle = Easing.bezier(0.16, 1, 0.3, 1); // fast start, long settle
const OUT_LEAD = 11; // frames before the cut a line starts blurring out

/** The row where the fight turned: the ally with the fight's first kill (sample data). */
export const TURN_ROW = Math.max(0, OURS.findIndex((p) => p.kills > 0));
/** The page scroll that puts the turn row at the frame's center: where the killboard scene ends and the report scene starts. */
const TURN_SCROLL = rowY(TURN_ROW) + 24;

const beat = (scene: keyof typeof SCENES, n: number): number => {
  const local = sceneBeats(BEATS, SCENES[scene]);
  return local[Math.min(n, local.length - 1)] ?? 0;
};

const TextBlock: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ justifyContent: "center", paddingLeft: 160 }}>{children}</AbsoluteFill>
);

export const HookScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.hook;
  const t = frame / duration;
  return (
    <AbsoluteFill>
      <ReportPlane
        camera={{
          rx: 40,
          rz: -16,
          scale: interpolate(t, [0, 1], [1.32, 1.38], { easing: drift }),
          x: 120,
          y: 40,
          scroll: interpolate(t, [0, 1], [160, 900], { easing: drift }),
        }}
        focus={{ row: -30, spread: 0.5, max: 7, global: 1.5 }}
        tone={0.5}
      />
      <TextBlock>
        <BlurText text="A luta acabou." enterAt={beat("hook", 1)} exitAt={duration - OUT_LEAD} />
      </TextBlock>
    </AbsoluteFill>
  );
};

export const KillboardScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.killboard;
  const t = frame / duration;
  // the rack focus: from nowhere to the turn row over the last beats of the scene
  const rackFrom = beat("killboard", 6);
  const rack = interpolate(frame, [rackFrom, duration - 4], [0, 1], { ...clamp, easing: settle });
  return (
    <AbsoluteFill>
      <ReportPlane
        camera={{
          rx: 30,
          rz: 9,
          ry: -6,
          scale: interpolate(t, [0, 1], [1.5, 1.62], { easing: drift }),
          x: interpolate(rack, [0, 1], [-60, 260]),
          y: interpolate(rack, [0, 1], [0, 30]),
          // the rack lands with the turn row at the frame's center
          scroll: interpolate(rack, [0, 1], [interpolate(t, [0, 1], [1100, 1180], { easing: drift }), TURN_SCROLL]),
        }}
        focus={{
          row: interpolate(rack, [0, 1], [-30, TURN_ROW]),
          spread: interpolate(rack, [0, 1], [0.5, 2.2]),
          max: interpolate(rack, [0, 1], [7, 9]),
          global: interpolate(rack, [0, 1], [1.5, 0]),
        }}
        accentRow={TURN_ROW}
        accentLevel={interpolate(rack, [0.55, 1], [0, 1], clamp)}
        tone={interpolate(rack, [0, 1], [0.5, 0.62])}
      />
      <TextBlock>
        <BlurText text="O killboard diz quem morreu." enterAt={beat("killboard", 0) + 2} exitAt={beat("killboard", 3) - OUT_LEAD + 4} />
        <BlurText text="Não diz por quê." enterAt={beat("killboard", 3)} exitAt={rackFrom - 2} style={{ position: "absolute", left: 160 }} />
      </TextBlock>
    </AbsoluteFill>
  );
};

export const ReportScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { duration } = SCENES.report;
  // the turn: from the killboard angle to frontal, landing on the scene's third beat
  const landAt = beat("report", 3);
  const turn = interpolate(frame, [0, landAt], [0, 1], { ...clamp, easing: settle });
  const header = interpolate(frame, [landAt - 10, landAt + 6], [0, 1], clamp);
  const hold = interpolate(frame, [landAt, duration], [0, 1], { ...clamp, easing: drift });
  return (
    <AbsoluteFill>
      <ReportPlane
        camera={{
          rx: interpolate(turn, [0, 1], [30, 0]),
          rz: interpolate(turn, [0, 1], [9, 0]),
          ry: interpolate(turn, [0, 1], [-6, 0]),
          scale: interpolate(turn, [0, 1], [1.62, 1.18]) + hold * 0.025,
          x: interpolate(turn, [0, 1], [260, 0]),
          y: interpolate(turn, [0, 1], [30, -70]),
          scroll: interpolate(turn, [0, 1], [TURN_SCROLL, 0]),
        }}
        focus={{
          row: TURN_ROW,
          spread: interpolate(turn, [0, 1], [2.2, 0]),
          max: interpolate(turn, [0, 1], [9, 0]),
        }}
        header={header}
        accentRow={TURN_ROW}
        accentLevel={interpolate(turn, [0, 0.6], [1, 0], clamp)}
        tone={interpolate(turn, [0, 1], [0.62, 1])}
      />
      <TextBlock>
        <BlurText text="Um relatório por luta." enterAt={beat("report", 0) + 2} exitAt={landAt - 14} />
      </TextBlock>
    </AbsoluteFill>
  );
};
