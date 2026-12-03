import React, { useState } from "react";
import type { PricePoint } from "../types/fundamental";
import { formatPrice, formatScaledNumber, formatVolume } from "../utils/formatters";

interface PriceHistoryChartProps {
  data: PricePoint[];
  currency: string;
  high52w: number | null;
  low52w: number | null;
  range: string;
  onRangeChange: (range: string) => void;
  loadingRange?: boolean;
}

export const PriceHistoryChart: React.FC<PriceHistoryChartProps> = ({
  data,
  currency,
  high52w,
  low52w,
  range,
  onRangeChange,
  loadingRange = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const ranges = [
    { id: "1mo", label: "1B" },
    { id: "3mo", label: "3B" },
    { id: "6mo", label: "6B" },
    { id: "1y", label: "1T" },
    { id: "5y", label: "5T" },
  ];

  const width = 680;
  const height = 240;
  const padL = 14;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const hasData = data.length >= 2;
  const closes = data.map((d) => d.close);
  const minVal = hasData ? Math.min(...closes) : 0;
  const maxVal = hasData ? Math.max(...closes) : 100;
  const span = maxVal - minVal || 1;

  const firstClose = hasData ? data[0].close : 0;
  const lastClose = hasData ? data[data.length - 1].close : 0;
  const periodChangePct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const isPositive = periodChangePct >= 0;
  const strokeColor = isPositive ? "#16A34A" : "#DC2626";
  const gradientId = isPositive ? "priceAreaPos" : "priceAreaNeg";

  const coords = data.map((d, i) => {
    const x = padL + (i / Math.max(data.length - 1, 1)) * plotW;
    const y = padT + plotH - ((d.close - minVal) / span) * plotH;
    return { x, y, point: d };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const activeCoord = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pergerakan Harga Historis
          </h3>
          {hasData && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {activeCoord ? (
                <>
                  {activeCoord.point.date} · {formatPrice(activeCoord.point.close, currency)}
                  {activeCoord.point.volume ? ` · Vol ${formatVolume(activeCoord.point.volume)}` : ""}
                </>
              ) : (
                <>
                  Rentang {range.toUpperCase()} ·{" "}
                  <span className={isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                    {isPositive ? "+" : ""}
                    {periodChangePct.toFixed(2)}%
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          {ranges.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onRangeChange(r.id)}
              disabled={loadingRange}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                range === r.id
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {!hasData ? (
        <div className="flex-1 min-h-[210px] flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center p-6">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Grafik harga historis tidak tersedia untuk ticker ini
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Pastikan kode saham menyertakan akhiran bursa seperti .JK untuk IDX (misal BBCA.JK).
          </p>
        </div>
      ) : (
        <div className="relative flex-1 min-h-[210px]">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className={`w-full h-full overflow-visible select-none transition-opacity duration-150 ${
              loadingRange ? "opacity-50" : "opacity-100"
            }`}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="priceAreaPos" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#16A34A" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#16A34A" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id="priceAreaNeg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#DC2626" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#DC2626" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + plotH * t;
              const val = maxVal - span * t;
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={width - padR}
                    y={y - 4}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                  >
                    {formatScaledNumber(val, currency)}
                  </text>
                </g>
              );
            })}

            <path d={areaPath} fill={`url(#${gradientId})`} />
            <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinejoin="round" />

            {/* X-axis dates */}
            {[0, Math.floor((coords.length - 1) / 2), coords.length - 1].map((idx) => {
              const c = coords[idx];
              if (!c) return null;
              return (
                <text
                  key={idx}
                  x={c.x}
                  y={height - 6}
                  textAnchor={idx === 0 ? "start" : idx === coords.length - 1 ? "end" : "middle"}
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                >
                  {c.point.date}
                </text>
              );
            })}

            {activeCoord && (
              <g>
                <line
                  x1={activeCoord.x}
                  x2={activeCoord.x}
                  y1={padT}
                  y2={padT + plotH}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r="4.5"
                  fill={strokeColor}
                  className="stroke-white dark:stroke-slate-900"
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Interactive invisible vertical slices */}
            {coords.map((c, idx) => {
              const sliceW = plotW / Math.max(coords.length, 1);
              return (
                <rect
                  key={idx}
                  x={c.x - sliceW / 2}
                  y={padT}
                  width={Math.max(sliceW, 4)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              );
            })}
          </svg>
        </div>
      )}

      {(high52w !== null || low52w !== null) && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>52W Low: {formatPrice(low52w, currency)}</span>
          <span>52W High: {formatPrice(high52w, currency)}</span>
        </div>
      )}
    </div>
  );
};

export interface BarSeriesItem {
  key: string;
  label: string;
  color: string;
}

interface GroupedBarChartProps {
  title: string;
  subtitle?: string;
  data: Array<Record<string, string | number | null>>;
  xKey: string;
  series: BarSeriesItem[];
  currency: string;
}

export const GroupedBarChart: React.FC<GroupedBarChartProps> = ({
  title,
  subtitle,
  data,
  xKey,
  series,
  currency,
}) => {
  const [hoveredGroup, setHoveredGroup] = useState<number | null>(null);

  const width = 560;
  const height = 230;
  const padL = 58;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals: number[] = [];
  for (const row of data) {
    for (const s of series) {
      const v = row[s.key];
      if (typeof v === "number" && Number.isFinite(v)) {
        allVals.push(v);
      }
    }
  }

  const maxVal = allVals.length ? Math.max(0, ...allVals) : 100;
  const minVal = allVals.length ? Math.min(0, ...allVals) : 0;
  const span = maxVal - minVal || 1;
  const zeroY = padT + ((maxVal - 0) / span) * plotH;

  const groupW = plotW / Math.max(data.length, 1);
  const barGap = 4;
  const maxBarW = 28;
  const barW = Math.min(maxBarW, Math.max(8, (groupW * 0.68 - barGap * (series.length - 1)) / series.length));

  const formatAxis = (val: number) => {
    const abs = Math.abs(val);
    if (abs >= 1e6) return `${(val / 1e6).toFixed(1)}Jt`;
    if (abs >= 1e3) return `${(val / 1e3).toFixed(1)}Rb`;
    return val.toFixed(0);
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {allVals.length === 0 ? (
        <div className="h-[200px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          Data grafik tidak tersedia untuk metrik ini.
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            onMouseLeave={() => setHoveredGroup(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + plotH * t;
              const val = maxVal - span * t;
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                  >
                    {formatAxis(val)}
                  </text>
                </g>
              );
            })}

            {/* Zero baseline */}
            <line
              x1={padL}
              x2={width - padR}
              y1={zeroY}
              y2={zeroY}
              className="stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="1"
            />

            {data.map((row, gIdx) => {
              const groupCenter = padL + gIdx * groupW + groupW / 2;
              const totalBarsW = series.length * barW + (series.length - 1) * barGap;
              const startX = groupCenter - totalBarsW / 2;
              const isHovered = hoveredGroup === gIdx;

              return (
                <g
                  key={gIdx}
                  onMouseEnter={() => setHoveredGroup(gIdx)}
                  className="cursor-pointer"
                >
                  {isHovered && (
                    <rect
                      x={padL + gIdx * groupW + 2}
                      y={padT}
                      width={Math.max(groupW - 4, 10)}
                      height={plotH}
                      rx="4"
                      className="fill-slate-100/80 dark:fill-slate-800/40"
                    />
                  )}
                  {series.map((s, sIdx) => {
                    const raw = row[s.key];
                    if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
                    const valY = padT + ((maxVal - raw) / span) * plotH;
                    const barTop = Math.min(valY, zeroY);
                    const barH = Math.max(2, Math.abs(zeroY - valY));
                    const x = startX + sIdx * (barW + barGap);
                    return (
                      <rect
                        key={s.key}
                        x={x}
                        y={barTop}
                        width={barW}
                        height={barH}
                        rx="3"
                        fill={s.color}
                        opacity={hoveredGroup === null || isHovered ? 0.92 : 0.45}
                      />
                    );
                  })}
                  <text
                    x={groupCenter}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-600 dark:fill-slate-400 text-[11px] font-mono font-medium"
                  >
                    {String(row[xKey] ?? "")}
                  </text>
                </g>
              );
            })}
          </svg>

          {hoveredGroup !== null && data[hoveredGroup] && (
            <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {String(data[hoveredGroup][xKey])}
              </span>
              <div className="flex flex-wrap items-center gap-4">
                {series.map((s) => {
                  const val = data[hoveredGroup][s.key];
                  return (
                    <span key={s.key} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: s.color }} />
                      {s.label}:{" "}
                      <strong className="text-slate-900 dark:text-white">
                        {typeof val === "number" ? formatScaledNumber(val, currency) : "—"}
                      </strong>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface MultiLineChartProps {
  title: string;
  subtitle?: string;
  data: Array<Record<string, string | number | null>>;
  xKey: string;
  series: BarSeriesItem[];
  unitSuffix?: string;
}

export const MultiLineChart: React.FC<MultiLineChartProps> = ({
  title,
  subtitle,
  data,
  xKey,
  series,
  unitSuffix = "%",
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 560;
  const height = 210;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals: number[] = [];
  for (const row of data) {
    for (const s of series) {
      const v = row[s.key];
      if (typeof v === "number" && Number.isFinite(v)) {
        allVals.push(v);
      }
    }
  }

  const maxVal = allVals.length ? Math.max(...allVals, 10) : 50;
  const minVal = allVals.length ? Math.min(...allVals, 0) : 0;
  const span = maxVal - minVal || 1;

  const getX = (i: number) => padL + ((i + 0.5) / Math.max(data.length, 1)) * plotW;
  const getY = (val: number) => padT + plotH - ((val - minVal) / span) * plotH;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-0.5 inline-block rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {allVals.length === 0 ? (
        <div className="h-[190px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          Data rasio margin tidak tersedia untuk periode ini.
        </div>
      ) : (
        <div>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + plotH * t;
              const val = maxVal - span * t;
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                  >
                    {val.toFixed(0)}
                    {unitSuffix}
                  </text>
                </g>
              );
            })}

            {series.map((s) => {
              const pts: Array<{ x: number; y: number; val: number; idx: number }> = [];
              data.forEach((row, idx) => {
                const v = row[s.key];
                if (typeof v === "number" && Number.isFinite(v)) {
                  pts.push({ x: getX(idx), y: getY(v), val: v, idx });
                }
              });
              if (pts.length === 0) return null;
              const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
              return (
                <g key={s.key}>
                  <path d={pathD} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" />
                  {pts.map((p) => (
                    <circle
                      key={p.idx}
                      cx={p.x}
                      cy={p.y}
                      r={hoverIdx === p.idx ? 5 : 3.5}
                      fill={s.color}
                      className="stroke-white dark:stroke-slate-900"
                      strokeWidth="1.5"
                    />
                  ))}
                </g>
              );
            })}

            {data.map((row, idx) => (
              <g key={idx} onMouseEnter={() => setHoverIdx(idx)} className="cursor-pointer">
                <text
                  x={getX(idx)}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-slate-400 text-[11px] font-mono font-medium"
                >
                  {String(row[xKey] ?? "")}
                </text>
                <rect
                  x={padL + (idx / Math.max(data.length, 1)) * plotW}
                  y={padT}
                  width={plotW / Math.max(data.length, 1)}
                  height={plotH}
                  fill="transparent"
                />
              </g>
            ))}
          </svg>

          {hoverIdx !== null && data[hoverIdx] && (
            <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {String(data[hoverIdx][xKey])}
              </span>
              <div className="flex flex-wrap items-center gap-4">
                {series.map((s) => {
                  const val = data[hoverIdx][s.key];
                  return (
                    <span key={s.key} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.label}:{" "}
                      <strong className="text-slate-900 dark:text-white">
                        {typeof val === "number" ? `${val.toFixed(2)}${unitSuffix}` : "—"}
                      </strong>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
