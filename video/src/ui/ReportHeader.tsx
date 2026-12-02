// ReportHeader - the report's matchup band and KPI strip (Visão geral), rebuilt from the DOM
// measurements in docs/video/ui-capture.md ("report-header-kpis.png"), in CSS px of the page.

import React from "react";
import { colors, fonts } from "../theme";
import { FIGHT } from "../data/demo";

export const HEADER_W = 1384;
export const HEADER_H = 280;

const Dot: React.FC<{ color: string }> = ({ color }) => (
  <i style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: color, margin: "0 8px 1px" }} />
);

const Kpi: React.FC<{ label: string; children: React.ReactNode; first?: boolean }> = ({ label, children, first }) => (
  <div style={{ flex: 1, padding: "14px 32px 16px", borderLeft: first ? undefined : `1px solid ${colors.line}` }}>
    <div style={{ fontSize: 12, fontWeight: 500, color: colors.inkMuted }}>{label}</div>
    {children}
  </div>
);

export const ReportHeader: React.FC = () => (
  <div
    style={{
      width: HEADER_W,
      height: HEADER_H,
      background: colors.bg2,
      border: `1px solid ${colors.line}`,
      borderRadius: 16,
      boxSizing: "border-box",
      fontFamily: fonts.ui,
      fontVariantNumeric: "tabular-nums",
      color: colors.ink,
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    }}
  >
    <div style={{ padding: "20px 32px 0", flex: 1, position: "relative" }}>
      <div style={{ fontSize: 13 }}>
        <span style={{ fontWeight: 500, color: colors.inkSoft }}>{FIGHT.zone}</span>
        <span style={{ color: colors.inkMuted, marginLeft: 12 }}>{FIGHT.date}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 26 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: colors.inkMuted, marginLeft: -8 }}>
            <Dot color={colors.ours} />
            Nós · {FIGHT.ours.players} jogadores
          </div>
          <div style={{ fontSize: 36, fontWeight: 600, letterSpacing: -1.08, marginTop: 8 }}>{FIGHT.ours.name}</div>
        </div>
        <div style={{ textAlign: "center", marginTop: -6 }}>
          <div style={{ fontSize: 48, fontWeight: 600, letterSpacing: -1.92, lineHeight: "48px" }}>
            {FIGHT.kills}
            <span style={{ fontSize: 29.76, fontWeight: 400, color: colors.inkMuted, margin: "0 10px" }}>×</span>
            {FIGHT.deaths}
          </div>
          <div
            style={{
              display: "inline-block",
              marginTop: 12,
              fontSize: 13,
              color: colors.good,
              border: "1px solid rgba(46, 230, 214, 0.35)",
              borderRadius: 999,
              padding: "2px 12px",
            }}
          >
            {FIGHT.verdict}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: colors.inkMuted }}>
            Eles · {FIGHT.theirs.players} jogadores
            <Dot color={colors.theirs} />
          </div>
          <div style={{ fontSize: 36, fontWeight: 600, letterSpacing: -1.08, marginTop: 8 }}>{FIGHT.theirs.name}</div>
        </div>
      </div>
    </div>
    <div style={{ display: "flex", borderTop: `1px solid ${colors.line}`, height: 98 }}>
      <Kpi label="Skills de drop usadas" first>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: "50%",
              border: `4px solid ${colors.good}`,
              boxSizing: "border-box",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {FIGHT.dropSkillsUsed.pct}
          </div>
          <div style={{ fontSize: 12.5, color: colors.inkMuted, lineHeight: "18.75px" }}>
            {FIGHT.dropSkillsUsed.used} usaram
            <br />
            {FIGHT.dropSkillsUsed.outside}
          </div>
        </div>
      </Kpi>
      <Kpi label="Fases">
        <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.44, marginTop: 4 }}>{FIGHT.phases.total}</div>
        <div style={{ fontSize: 12.5, marginTop: 2 }}>
          <span style={{ color: colors.reportAccent }}>{FIGHT.phases.attacks} ataques</span>
          <span style={{ color: colors.reportAccent, marginLeft: 10 }}>{FIGHT.phases.counter} contra-drop</span>
          <span style={{ color: colors.inkMuted, marginLeft: 10 }}>{FIGHT.phases.trade} troca</span>
          <span style={{ color: colors.theirs, marginLeft: 10 }}>{FIGHT.phases.defense} defesa</span>
        </div>
      </Kpi>
      <Kpi label="Cobertura">
        <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.44, marginTop: 4 }}>{FIGHT.coverage.pct}%</div>
        <div style={{ fontSize: 12.5, color: colors.inkMuted, marginTop: 2 }}>{FIGHT.coverage.recorders}</div>
      </Kpi>
    </div>
  </div>
);
