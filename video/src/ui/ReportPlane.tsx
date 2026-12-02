// ReportPlane - the report as one physical surface in space, the film's shared world
// (brief: "the report is a physical surface seen from changing angles"). It lays out the page
// as the report does (header, then the Aliados and Inimigos tables) and places it under a camera:
// a tilt, a turn, a scale and a travel, plus a scroll of the page itself.
//
// Depth of field is per row: a row's blur grows with its distance (in rows) from the focus row,
// so a rack focus is the focus row moving and the spread narrowing or opening. Rows read as
// physically out of focus, and one row can be the only sharp band in the frame.

import React from "react";
import { AbsoluteFill } from "remotion";
import { colors } from "../theme";
import { OURS, THEIRS } from "../data/demo";
import { HEADER_H, ReportHeader } from "./ReportHeader";
import { HEAD_H, PlayersTable, ROW_H, TABLE_WIDTH } from "./PlayersTable";

export interface PlaneCamera {
  /** Tilt back (deg), turn (deg), scale, travel of the plane's center from the frame's center (px). */
  rx: number;
  rz: number;
  ry?: number;
  scale: number;
  x: number;
  y: number;
  /** How far the page has scrolled (CSS px of the page). */
  scroll: number;
}

export interface PlaneFocus {
  /** The sharp row, as an index into OURS then THEIRS; may be fractional while it moves. */
  row: number;
  /** Blur added per row of distance (px), and the most a row gets. */
  spread: number;
  max: number;
  /** Blur on everything (px), on top of the depth of field. */
  global?: number;
}

export interface ReportPlaneProps {
  camera: PlaneCamera;
  focus: PlaneFocus;
  /** 0 hides the header (the page starts at the tables), 1 shows it. */
  header?: number;
  /** The accented row (index into OURS) and how strongly. */
  accentRow?: number | null;
  accentLevel?: number;
  /** Brightness of the surface: the film's tonal arc (1 = as the report renders). */
  tone?: number;
}

export const PAGE_GAP = 24;
/** Page y (CSS px) of row i (OURS then THEIRS), measured from the top of the Aliados table. */
export const rowY = (i: number): number =>
  i < OURS.length ? HEAD_H + i * ROW_H : HEAD_H + OURS.length * ROW_H + 20 + PAGE_GAP + HEAD_H + (i - OURS.length) * ROW_H;

export const ReportPlane: React.FC<ReportPlaneProps> = ({ camera, focus, header = 0, accentRow = null, accentLevel = 0, tone = 1 }) => {
  const blurOf = (i: number) => Math.min(focus.max, Math.abs(i - focus.row) * focus.spread);
  const headerSpace = header * (HEADER_H + PAGE_GAP);
  return (
    <AbsoluteFill style={{ background: colors.background, perspective: 1600, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transformStyle: "preserve-3d",
          transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale}) rotateX(${camera.rx}deg) rotateY(${camera.ry ?? 0}deg) rotateZ(${camera.rz}deg)`,
          transformOrigin: "50% 50%",
          // AbsoluteFill is a flex column: center across, page top placed by its margin
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-start",
          alignItems: "center",
          filter: `${focus.global ? `blur(${focus.global}px) ` : ""}brightness(${tone})`,
        }}
      >
        <div style={{ width: TABLE_WIDTH, marginTop: 1080 / 2 - camera.scroll - headerSpace, display: "flex", flexDirection: "column", gap: PAGE_GAP }}>
          {header > 0 ? (
            <div style={{ opacity: header, filter: header < 1 ? `blur(${(1 - header) * 16}px)` : undefined }}>
              <ReportHeader />
            </div>
          ) : null}
          <PlayersTable title="Aliados" rows={OURS} rowBlur={blurOf} accentRow={accentRow} accentLevel={accentLevel} />
          <PlayersTable title="Inimigos" rows={THEIRS} rowBlur={(i) => blurOf(OURS.length + i)} />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
