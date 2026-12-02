// The report's phase card (Drops e defesas) and kill card (Eventos), rebuilt from the captures
// (docs/video/ui-capture.md "drop-phase-01.png", public/ui/event-kill-card.png) in CSS px of the
// page. Rows can arrive one after another (the way the report renders) and carry a depth of field.

import React from "react";
import { colors, fonts, radius } from "../theme";
import { DROP, KILL } from "../data/demo";

export const CARD_W = 1180;

const base: React.CSSProperties = {
  width: CARD_W,
  background: colors.surface,
  borderRadius: radius,
  border: `1px solid ${colors.line}`,
  boxSizing: "border-box",
  fontFamily: fonts.ui,
  fontVariantNumeric: "tabular-nums",
  color: colors.ink,
  overflow: "hidden",
};

export interface RowsProps {
  /** How many rows are in (fractional: the next one is arriving). */
  shown: number;
  /** Blur (px) per row, the depth of field. */
  rowBlur?: (i: number) => number;
  /** The one row that matters, and how strongly it is marked. */
  accentRow?: number | null;
  accentLevel?: number;
}

const arrive = (i: number, shown: number): React.CSSProperties => {
  const t = Math.max(0, Math.min(1, shown - i));
  return { opacity: t, transform: `translateY(${(1 - t) * 10}px)` };
};

const Tag: React.FC<{ children: React.ReactNode; color: string; fill?: boolean }> = ({ children, color, fill }) => (
  <span
    style={{
      fontSize: 13,
      fontWeight: 600,
      color: fill ? colors.ink : color,
      background: fill ? color : "rgba(255, 84, 112, 0.12)",
      borderRadius: 6,
      padding: "4px 10px",
    }}
  >
    {children}
  </span>
);

const DROP_COLS = [
  { label: "#", w: 50, num: true },
  { label: "Momento", w: 110, num: true },
  { label: "Jogador", w: 180 },
  { label: "Skill", w: 270 },
  { label: "Função", w: 200 },
  { label: "Inimigos", w: 110, num: true },
  { label: "Dano", w: 110, num: true },
  { label: "Dist.", w: 110, num: true },
];
const cellStyle = (w: number, num?: boolean): React.CSSProperties => ({ width: w, padding: "0 10px", textAlign: num ? "right" : "left", flex: "none", boxSizing: "border-box" });
export const DROP_ROW_H = 40;
export const DROP_HEAD_H = 150;

export const DropCard: React.FC<RowsProps> = ({ shown, rowBlur = () => 0, accentRow = null, accentLevel = 0 }) => (
  <div style={base}>
    <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 24px", borderBottom: `1px solid ${colors.line}` }}>
      <span style={{ color: colors.inkMuted, fontSize: 16 }}>{DROP.index}</span>
      <Tag color={colors.reportAccent}>{DROP.kind}</Tag>
      <span style={{ fontSize: 19, fontWeight: 600 }}>{DROP.clock}</span>
      <Tag color={colors.reportAccent} fill>
        {DROP.badge}
      </Tag>
      <span style={{ fontSize: 17, color: colors.inkSoft }}>{DROP.facts}</span>
      <span style={{ color: colors.inkMuted }}>·</span>
      <span style={{ fontSize: 17, color: colors.good }}>{DROP.kills}</span>
    </div>
    <div style={{ padding: "18px 24px 8px", fontSize: 14, fontWeight: 600 }}>Ordem em que as skills caíram</div>
    <div style={{ display: "flex", padding: "0 14px", fontSize: 12.5, fontWeight: 500, color: colors.inkMuted, height: 30, alignItems: "center", borderBottom: `1px solid ${colors.line}` }}>
      {DROP_COLS.map((c) => (
        <div key={c.label} style={cellStyle(c.w, c.num)}>
          {c.label}
        </div>
      ))}
    </div>
    <div style={{ padding: "0 14px 14px" }}>
      {DROP.rows.map((r, i) => {
        const accent = accentRow === i;
        const b = rowBlur(i);
        return (
          <div
            key={r.n}
            style={{
              display: "flex",
              alignItems: "center",
              height: DROP_ROW_H,
              fontSize: 15,
              borderBottom: `1px solid ${colors.grid}`,
              position: "relative",
              background: accent ? `rgba(255, 84, 112, ${0.12 * accentLevel})` : undefined,
              filter: b > 0.05 ? `blur(${b}px)` : undefined,
              ...arrive(i, shown),
            }}
          >
            {accent ? <div style={{ position: "absolute", left: -14, top: 0, bottom: 0, width: 3, background: colors.reportAccent, opacity: accentLevel }} /> : null}
            <div style={{ ...cellStyle(DROP_COLS[0].w, true), color: colors.inkMuted }}>{r.n}</div>
            <div style={{ ...cellStyle(DROP_COLS[1].w, true), fontFamily: fonts.mono, fontWeight: 700, fontSize: 14 }}>{r.at}</div>
            <div style={{ ...cellStyle(DROP_COLS[2].w), fontWeight: 700 }}>{r.name}</div>
            <div style={cellStyle(DROP_COLS[3].w)}>
              <span style={{ fontSize: 11, color: colors.inkMuted, border: `1px solid ${colors.line}`, borderRadius: 4, padding: "0 5px", marginRight: 8 }}>E</span>
              {r.skill}
            </div>
            <div style={{ ...cellStyle(DROP_COLS[4].w), color: colors.inkMuted }}>{r.role}</div>
            <div style={{ ...cellStyle(DROP_COLS[5].w, true), color: r.enemies === "errou" ? (accent ? colors.reportAccent : colors.inkMuted) : undefined, fontWeight: accent ? 700 : undefined }}>{r.enemies}</div>
            <div style={{ ...cellStyle(DROP_COLS[6].w, true), color: r.damage === "—" ? colors.inkMuted : undefined }}>{r.damage}</div>
            <div style={{ ...cellStyle(DROP_COLS[7].w, true), fontWeight: accent ? 700 : undefined }}>{r.dist}</div>
          </div>
        );
      })}
    </div>
  </div>
);

const KILL_COLS = [
  { label: "Momento", w: 150, num: true },
  { label: "Quem", w: 300 },
  { label: "Skill", w: 400 },
  { label: "Efeito", w: 280 },
];
export const KILL_ROW_H = 38;

export const KillCard: React.FC<RowsProps & { facts: number }> = ({ shown, facts, rowBlur = () => 0 }) => (
  <div style={base}>
    <div style={{ display: "flex", alignItems: "baseline", gap: 14, padding: "20px 24px", borderBottom: `1px solid ${colors.line}` }}>
      <span style={{ color: colors.inkMuted, fontSize: 16 }}>{KILL.index}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: colors.good, background: "rgba(46, 230, 214, 0.1)", borderRadius: 6, padding: "4px 10px" }}>Abate</span>
      <span style={{ fontSize: 19, fontWeight: 600 }}>{KILL.clock}</span>
      <span style={{ fontSize: 17, color: colors.inkSoft }}>
        {KILL.title} <span style={{ color: colors.inkMuted }}>por</span> <b style={{ color: colors.ink }}>{KILL.by}</b>
      </span>
      <span style={{ fontSize: 15, color: colors.inkMuted }}>· {KILL.attackers}</span>
    </div>
    <div style={{ display: "flex", gap: 12, padding: "18px 24px" }}>
      {KILL.facts.map((f, i) => (
        <div key={f.label} style={{ flex: 1, background: colors.surface2, borderRadius: 10, padding: "14px 16px", ...arrive(i, facts) }}>
          <div style={{ fontSize: 13, color: colors.inkMuted }}>{f.label}</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>{f.value}</div>
          <div style={{ fontSize: 13, color: colors.inkMuted, marginTop: 4 }}>{f.sub}</div>
        </div>
      ))}
    </div>
    <div style={{ padding: "4px 24px 8px", fontSize: 14, fontWeight: 600 }}>
      O que aconteceu, em ordem <span style={{ fontWeight: 400, color: colors.inkMuted, marginLeft: 8 }}>tempo até a queda</span>
    </div>
    <div style={{ display: "flex", padding: "0 14px", fontSize: 12.5, fontWeight: 500, color: colors.inkMuted, height: 30, alignItems: "center", borderBottom: `1px solid ${colors.line}`, margin: "0 0" }}>
      {KILL_COLS.map((c) => (
        <div key={c.label} style={cellStyle(c.w, c.num)}>
          {c.label}
        </div>
      ))}
    </div>
    <div style={{ padding: "0 14px 14px" }}>
      {KILL.steps.map((s, i) => {
        const b = rowBlur(i);
        return (
          <div
            key={`${s.at}${s.who}${i}`}
            style={{
              display: "flex",
              alignItems: "center",
              height: KILL_ROW_H,
              fontSize: 15,
              borderBottom: `1px solid ${colors.grid}`,
              filter: b > 0.05 ? `blur(${b}px)` : undefined,
              ...arrive(i, shown),
            }}
          >
            <div style={{ ...cellStyle(KILL_COLS[0].w, true), fontFamily: fonts.mono, fontWeight: 700, fontSize: 14 }}>{s.at}</div>
            <div style={{ ...cellStyle(KILL_COLS[1].w), fontWeight: 700 }}>{s.who}</div>
            <div style={cellStyle(KILL_COLS[2].w)}>{s.skill}</div>
            <div style={{ ...cellStyle(KILL_COLS[3].w), color: s.effect.startsWith("-") ? colors.bad : colors.warn }}>{s.effect}</div>
          </div>
        );
      })}
    </div>
  </div>
);
