"use client";

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { label } from "@/lib/format";

// Green vs. purple; the legend and tooltip name each series too.
export const SERIES = { inbound: "#3fa815", outbound: "#9333ea" };
const BAR = "#2a8a12";
const INK = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const GRID = "var(--border)";

const tooltipStyle = {
  contentStyle: { borderRadius: 10, border: `1px solid ${GRID}`, background: "var(--popover)", fontSize: 12, color: INK, boxShadow: "0 8px 24px rgb(0 0 0 / 0.35)" },
  itemStyle: { color: INK },
  labelStyle: { color: MUTED, fontWeight: 500 },
  cursor: { fill: "rgb(47 125 20 / 0.06)" },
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
          <YAxis type="category" dataKey="name" width={128} tickLine={false} axisLine={false}
                 tick={{ fontSize: 12, fill: INK }} />
          <Tooltip {...tooltipStyle} formatter={(v) => [v, "Leads"]} />
          <Bar dataKey="value" fill={BAR} background={{ fill: "var(--muted)", radius: 4 }} radius={4} maxBarSize={18} isAnimationActive={false}>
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
        <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <defs>
            {Object.entries(SERIES).map(([key, color]) => (
              <linearGradient key={key} id={`trend-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={{ stroke: GRID }} tick={{ fontSize: 11, fill: MUTED }} minTickGap={16} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: MUTED }} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: MUTED, strokeDasharray: "3 3" }} />
          <Legend iconType="circle" iconSize={9} wrapperStyle={{ fontSize: 12, color: INK }} formatter={(v) => <span style={{ color: INK }}>{label(String(v))}</span>} />
          <Area type="monotone" dataKey="inbound" name="Inbound leads" stroke={SERIES.inbound} strokeWidth={2.5} fill="url(#trend-inbound)"
                dot={{ r: 3, strokeWidth: 0, fill: SERIES.inbound }} activeDot={{ r: 5 }} isAnimationActive={false} />
          <Area type="monotone" dataKey="outbound" name="Outbound prospects" stroke={SERIES.outbound} strokeWidth={2.5} fill="url(#trend-outbound)"
                dot={{ r: 3, strokeWidth: 0, fill: SERIES.outbound }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
