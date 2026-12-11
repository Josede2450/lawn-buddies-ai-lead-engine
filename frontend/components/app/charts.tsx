"use client";

import {
  Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { label } from "@/lib/format";

// Palette validated with the dataviz validator (light surface): #166534 / #7c3aed — all checks pass.
export const SERIES = { inbound: "#166534", outbound: "#7c3aed" };
const INK = "#0f172a";
const MUTED = "#64748b";
const GRID = "#e2e8f0";

const tooltipStyle = {
  contentStyle: { borderRadius: 8, border: `1px solid ${GRID}`, fontSize: 12, color: INK, boxShadow: "0 4px 12px rgb(15 23 42 / 0.08)" },
  labelStyle: { color: MUTED, fontWeight: 500 },
  cursor: { fill: "rgb(22 101 52 / 0.06)" },
};

/** Single-series horizontal bars (magnitude by category). Sorted, one hue, value labels at bar ends. */
export function HBarChart({ data, title }: { data: Record<string, number>; title: string }) {
  const rows = Object.entries(data)
    .map(([k, v]) => ({ name: label(k), value: v }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
  if (!rows.length) return <p className="py-8 text-center text-xs text-muted-foreground">No data yet</p>;
  return (
    <div role="img" aria-label={`${title}: ${rows.map((r) => `${r.name} ${r.value}`).join(", ")}`}>
      <ResponsiveContainer width="100%" height={Math.max(140, rows.length * 30 + 10)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 32, bottom: 0, left: 0 }} barCategoryGap={6}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={136} tickLine={false} axisLine={false}
                 tick={{ fontSize: 12, fill: INK }} />
          <Tooltip {...tooltipStyle} formatter={(v) => [v, "Leads"]} />
          <Bar dataKey="value" fill={SERIES.inbound} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" style={{ fontSize: 12, fill: INK, fontVariantNumeric: "tabular-nums" }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Two series over time: inbound vs outbound. Legend + tooltip crosshair; one y-axis. */
export function TrendChart({ data }: { data: { date: string; inbound: number; outbound: number }[] }) {
  const rows = data.map((d) => ({ ...d, day: new Date(d.date + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) }));
  const total = rows.reduce((s, r) => s + r.inbound + r.outbound, 0);
  return (
    <div role="img" aria-label={`Leads created per day, last ${rows.length} days. Total ${total}.`}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: GRID }} tick={{ fontSize: 11, fill: MUTED }} minTickGap={16} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: MUTED }} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: MUTED, strokeDasharray: "3 3" }} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: INK }} formatter={(v) => <span style={{ color: INK }}>{label(String(v))}</span>} />
          <Line type="monotone" dataKey="inbound" name="Inbound leads" stroke={SERIES.inbound} strokeWidth={2} dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} isAnimationActive={false} />
          <Line type="monotone" dataKey="outbound" name="Outbound prospects" stroke={SERIES.outbound} strokeWidth={2} dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
