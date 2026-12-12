"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from "recharts";

type ValueType = TooltipValueType;
type NameType = string | number;
import { formatCop, type ForecastPointDTO, type PricePointDTO, type Trend } from "@arrox/shared";
import { fmtDate, fmtShort } from "@/lib/format";

interface Row {
  date: string;
  price?: number;
  forecast?: number;
  band?: [number, number];
  model?: number;
}

const COLOR = {
  history: "#1d4a2c",
  UP: "#b3261e",
  DOWN: "#1f7a3a",
  STABLE: "#9a5a06",
  band: "#e5bf62",
  grid: "#e4d5b1",
  axis: "#4a4535",
};

function compactCop(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1).replace(".", ",")} M`;
  if (v >= 10_000) return `$${Math.round(v / 1000)} mil`;
  return formatCop(v);
}

function ChartTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as Row | undefined;
  if (!row) return null;
  return (
    <div className="rounded-xl border border-linea bg-crudo px-3 py-2 text-sm shadow-[var(--shadow-saco)]">
      <p className="font-bold">{fmtDate(row.date)}</p>
      {row.price !== undefined && (
        <p className="num">
          Precio: <strong>{formatCop(row.price)}</strong>
        </p>
      )}
      {row.forecast !== undefined && row.price === undefined && (
        <>
          <p className="num">
            Esperado: <strong>{formatCop(row.forecast)}</strong>
          </p>
          {row.band && (
            <p className="num text-tinta-2">
              Entre {formatCop(row.band[0])} y {formatCop(row.band[1])}
            </p>
          )}
          {row.model !== undefined && row.model !== row.forecast && (
            <p className="num text-tinta-2">Modelo: {formatCop(row.model)}</p>
          )}
        </>
      )}
    </div>
  );
}

export function PriceChart({
  history,
  forecast,
  trend = "STABLE",
  height = 280,
  modelSeries,
  label,
}: {
  history: PricePointDTO[];
  forecast?: ForecastPointDTO[];
  trend?: Trend;
  height?: number;
  modelSeries?: ForecastPointDTO[];
  label: string;
}) {
  const rows: Row[] = history.map((p) => ({ date: p.date, price: p.priceCop }));
  const last = history[history.length - 1];
  const fc = forecast ?? [];
  if (fc.length) {
    if (last) {
      const bridge = rows[rows.length - 1]!;
      bridge.forecast = last.priceCop;
      bridge.band = [last.priceCop, last.priceCop];
    }
    const modelByDate = new Map((modelSeries ?? []).map((m) => [m.date, m.price]));
    for (const p of fc) {
      if (last && p.date <= last.date) continue;
      rows.push({ date: p.date, forecast: p.price, band: [p.lower, p.upper], model: modelByDate.get(p.date) });
    }
  }

  if (!rows.length) return null;
  const fcColor = COLOR[trend];
  const values = rows
    .flatMap((r) => [r.price, r.forecast, r.band?.[0], r.band?.[1], r.model])
    .filter((v): v is number => typeof v === "number");
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max((max - min) * 0.12, max * 0.01);

  return (
    <figure aria-label={label} className="w-full">
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height }}>
          <ComposedChart data={rows} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={COLOR.grid} strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(d: string) => fmtShort(d)}
              tick={{ fill: COLOR.axis, fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: COLOR.grid }}
              minTickGap={28}
            />
            <YAxis
              domain={[Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)]}
              tickFormatter={compactCop}
              tick={{ fill: COLOR.axis, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={64}
            />
            <Tooltip content={ChartTooltip} cursor={{ stroke: COLOR.axis, strokeDasharray: "3 3" }} />
            {fc.length > 0 && (
              <Area
                type="monotone"
                dataKey="band"
                stroke="none"
                fill={COLOR.band}
                fillOpacity={0.35}
                isAnimationActive={false}
                name="Rango probable"
              />
            )}
            {last && fc.length > 0 && (
              <ReferenceLine
                x={last.date}
                stroke={COLOR.axis}
                strokeDasharray="2 4"
                label={{ value: "Hoy", position: "insideTopLeft", fill: COLOR.axis, fontSize: 12 }}
              />
            )}
            <Line
              type="monotone"
              dataKey="price"
              stroke={COLOR.history}
              strokeWidth={3}
              dot={false}
              activeDot={{ r: 5 }}
              connectNulls
              name="Precio"
              isAnimationActive={false}
            />
            {modelSeries && modelSeries.length > 0 && (
              <Line
                type="monotone"
                dataKey="model"
                stroke={COLOR.axis}
                strokeWidth={1.5}
                strokeDasharray="2 3"
                dot={false}
                connectNulls
                name="Modelo"
                isAnimationActive={false}
              />
            )}
            {fc.length > 0 && (
              <Line
                type="monotone"
                dataKey="forecast"
                stroke={fcColor}
                strokeWidth={3}
                strokeDasharray="7 5"
                dot={false}
                activeDot={{ r: 5 }}
                connectNulls
                name="Pronóstico"
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-tinta-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-1 w-5 rounded bg-arrozal" /> Precio real
        </span>
        {fc.length > 0 && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-0 w-5 border-t-[3px] border-dashed"
                style={{ borderColor: fcColor }}
              />
              Pronóstico
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-5 rounded bg-espiga-2/60" /> Rango probable
            </span>
          </>
        )}
        {modelSeries && modelSeries.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0 w-5 border-t-2 border-dotted border-tinta-2" /> Modelo original
          </span>
        )}
      </figcaption>
    </figure>
  );
}
