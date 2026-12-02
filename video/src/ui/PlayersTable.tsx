// PlayersTable - the report's "Aliados" / "Inimigos" panel (Jogadores tab), rebuilt from the
// DOM measurements in docs/video/ui-capture.md ("players-table.png"): CSS px of the page, so
// a scene scales the whole panel. Columns are the report's own, minus the ones always empty
// in the demo fight (Cura, Overheal, CC recebido, Comida, Cobertura) to keep the row legible.

import React from "react";
import { colors, fonts, radius } from "../theme";
import type { PlayerRow } from "../data/demo";

const fmt = (n: number) => (n ? n.toLocaleString("pt-BR") : "—");
const cc = (n: number) => (n ? n.toFixed(1) : "—");

const COLS: { label: string; w: number; num?: boolean }[] = [
  { label: "Jogador", w: 516 }, // fills the page width (1384) like the real table
  { label: "Função", w: 150 },
  { label: "Dano", w: 110, num: true },
  { label: "Recebido", w: 110, num: true },
  { label: "CC causado", w: 110, num: true },
  { label: "Pierce", w: 86, num: true },
  { label: "Abates", w: 86, num: true },
  { label: "Mortes", w: 86, num: true },
  { label: "Poções", w: 86, num: true },
];
export const TABLE_WIDTH = COLS.reduce((s, c) => s + c.w, 0) + 44; // 1384, the report column
export const ROW_H = 49;
export const HEAD_H = 86; // panel title + header row

const cell = (w: number, num?: boolean): React.CSSProperties => ({
  width: w,
  padding: "4px 8px",
  textAlign: num ? "right" : "left",
  boxSizing: "border-box",
  flex: "none",
});

const Bar: React.FC<{ value: number; max: number; color: string }> = ({ value, max, color }) => (
  <div style={{ height: 3, borderRadius: 2, background: colors.grid, marginTop: 6, marginLeft: "auto", width: 72 }}>
    <div style={{ height: 3, borderRadius: 2, background: color, width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} />
  </div>
);

export interface PlayersTableProps {
  title: string;
  rows: PlayerRow[];
  /** Blur (px) of row i: the scene's depth of field. */
  rowBlur?: (i: number) => number;
  /** The one row that matters in the frame: a left bar and tint in the report's accent. */
  accentRow?: number | null;
  accentLevel?: number;
}

export const PlayersTable: React.FC<PlayersTableProps> = ({ title, rows, rowBlur = () => 0, accentRow = null, accentLevel = 1 }) => {
  const maxDmg = Math.max(...rows.map((r) => r.damage));
  const maxTaken = Math.max(...rows.map((r) => r.taken));
  return (
    <div
      style={{
        width: TABLE_WIDTH,
        background: colors.surface,
        borderRadius: radius,
        padding: "20px 22px",
        boxSizing: "border-box",
        fontFamily: fonts.ui,
        fontVariantNumeric: "tabular-nums",
        color: colors.ink,
      }}
    >
      <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: -0.15, marginBottom: 18 }}>
        {title} <span style={{ color: colors.inkMuted }}>{rows.length}</span>
      </div>
      <div style={{ display: "flex", fontSize: 12, fontWeight: 500, color: colors.inkMuted, borderBottom: `1px solid ${colors.line}`, height: 31, alignItems: "center" }}>
        {COLS.map((c) => (
          <div key={c.label} style={cell(c.w, c.num)}>
            {c.label}
          </div>
        ))}
      </div>
      {rows.map((r, i) => {
        const accent = accentRow === i;
        return (
          <div
            key={r.name}
            style={{
              display: "flex",
              height: ROW_H,
              alignItems: "flex-start",
              paddingTop: 6,
              boxSizing: "border-box",
              borderBottom: `1px solid ${colors.grid}`,
              fontSize: 14,
              position: "relative",
              filter: rowBlur(i) > 0.05 ? `blur(${rowBlur(i)}px)` : undefined,
              background: accent ? `rgba(255, 84, 112, ${0.1 * accentLevel})` : undefined,
            }}
          >
            {accent ? (
              <div style={{ position: "absolute", left: -22, top: 0, bottom: 0, width: 3, background: colors.reportAccent, opacity: accentLevel }} />
            ) : null}
            <div style={cell(COLS[0].w)}>
              <div style={{ fontWeight: 700 }}>{r.name}</div>
              <div style={{ fontSize: 11.5, color: colors.inkMuted, marginTop: 2 }}>{r.weapon}</div>
            </div>
            <div style={{ ...cell(COLS[1].w), color: colors.inkMuted }}>{r.role}</div>
            <div style={cell(COLS[2].w, true)}>
              {fmt(r.damage)}
              <Bar value={r.damage} max={maxDmg} color={colors.ours} />
            </div>
            <div style={cell(COLS[3].w, true)}>
              {fmt(r.taken)}
              <Bar value={r.taken} max={maxTaken} color={colors.theirs} />
            </div>
            <div style={cell(COLS[4].w, true)}>{cc(r.cc)}</div>
            <div style={cell(COLS[5].w, true)}>{fmt(r.pierce)}</div>
            <div style={{ ...cell(COLS[6].w, true), color: accent && r.kills ? colors.reportAccent : undefined, fontWeight: accent && r.kills ? 700 : undefined }}>{fmt(r.kills)}</div>
            <div style={cell(COLS[7].w, true)}>{fmt(r.deaths)}</div>
            <div style={cell(COLS[8].w, true)}>{fmt(r.potions)}</div>
          </div>
        );
      })}
    </div>
  );
};
