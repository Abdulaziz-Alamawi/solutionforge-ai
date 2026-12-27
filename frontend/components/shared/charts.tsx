"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney, formatNumber } from "@/lib/utils";

export function UsageChart({
  data,
  label,
  currency = false,
  horizontal = false,
}: {
  data: { name: string; value: number }[];
  label: string;
  currency?: boolean;
  horizontal?: boolean;
}) {
  const format = (value: number) => currency ? formatMoney(value, "USD", true) : formatNumber(value);
  return (
    <div style={{ height: horizontal ? Math.max(220, data.length * 42) : 280 }} className="w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} horizontal={!horizontal} />
          {horizontal ? (
            <XAxis key="x" type="number" tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(value: number) => format(value)} axisLine={false} tickLine={false} />
          ) : (
            <XAxis key="x" dataKey="name" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
          )}
          {horizontal ? (
            <YAxis key="y" type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} />
          ) : (
            <YAxis key="y" tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(value: number) => format(value)} axisLine={false} tickLine={false} width={65} />
          )}
          <Tooltip
            formatter={(value) => [format(Number(value)), label]}
            contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }}
            cursor={{ fill: "#f1f5f9" }}
          />
          <Bar dataKey="value" fill="#4f46e5" radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
