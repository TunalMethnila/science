import { useState } from 'react';
import { BudgetPoint } from '../utils/clubService';

interface BudgetChartProps {
  points: BudgetPoint[];
}

/**
 * Interactive SVG line graph displaying club budget balance over time.
 */
export function BudgetChart({ points }: BudgetChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#0A0D14] text-sm text-slate-500">
        No budget transactions recorded yet. Add an entry to plot the budget graph.
      </div>
    );
  }

  const width = 760;
  const height = 240;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 38;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const balances = points.map((p) => p.runningBalance);
  const rawMin = Math.min(0, ...balances);
  const rawMax = Math.max(100, ...balances);
  const range = rawMax - rawMin || 1;
  const minVal = rawMin;
  const maxVal = rawMax + range * 0.1;
  const totalSpan = maxVal - minVal || 1;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (points.length - 1)) * innerW;
    const y =
      padTop + innerH - ((p.runningBalance - minVal) / totalSpan) * innerH;
    return { x, y, point: p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = minVal + totalSpan * t;
    const y = padTop + innerH - t * innerH;
    return { val, y };
  });

  const active = hoveredIndex !== null ? coords[hoveredIndex] : null;
  const peakBalance = Math.max(...balances);
  const latestPoint = points[points.length - 1];
  const latestDelta =
    latestPoint.type === 'add' ? latestPoint.amount : -latestPoint.amount;

  return (
    <div className="relative w-full space-y-3">
      {/* Compact Metric Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0C1019] px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums">
          <div>
            <span className="text-slate-400">Peak: </span>
            <span className="text-slate-100 font-medium">
              LKR {peakBalance.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Entries: </span>
            <span className="text-slate-100 font-medium">{points.length}</span>
          </div>
          <div>
            <span className="text-slate-400">Latest: </span>
            <span
              className={
                latestDelta >= 0 ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'
              }
            >
              {latestDelta >= 0 ? '+' : '-'}
              LKR {Math.abs(latestDelta).toLocaleString()}
            </span>
          </div>
        </div>
        <span className="text-[11px] text-slate-500">
          Hover or focus nodes to inspect ledger entry
        </span>
      </div>

      {active && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/35 bg-[#07090E]/90 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-mono tabular-nums text-slate-400">
              {active.point.date}
            </span>
            <span className="text-slate-200 font-medium">
              {active.point.description}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono tabular-nums">
            <span
              className={
                active.point.type === 'add'
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }
            >
              {active.point.type === 'add' ? '+' : '-'}
              {active.point.amount.toLocaleString()}
            </span>
            <span className="text-cyan-300 font-semibold">
              Balance: {active.point.runningBalance.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Budget over time line graph"
          className="h-60 w-full min-w-[460px] select-none"
        >
          <defs>
            <linearGradient id="budgetAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-axis Labels */}
          {yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={width - padRight}
                y2={tick.y}
                stroke="#1E293B"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {Math.round(tick.val).toLocaleString()}
              </text>
            </g>
          ))}

          {/* Area under line */}
          {areaPath && <path d={areaPath} fill="url(#budgetAreaGrad)" />}

          {/* Primary Budget Line */}
          {coords.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#22D3EE"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Crosshair guide */}
          {active && (
            <line
              x1={active.x}
              y1={padTop}
              x2={active.x}
              y2={padTop + innerH}
              stroke="#475569"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
          )}

          {/* Data points & X-axis Date Labels */}
          {coords.map((c, idx) => {
            const isHovered = hoveredIndex === idx;
            const showDateLabel =
              points.length <= 7 ||
              idx === 0 ||
              idx === points.length - 1 ||
              idx % Math.ceil(points.length / 6) === 0;

            return (
              <g key={c.point.id}>
                {showDateLabel && (
                  <text
                    x={c.x}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-slate-400 font-mono text-[10px]"
                  >
                    {c.point.date}
                  </text>
                )}

                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isHovered ? 6 : 4}
                  fill={c.point.type === 'add' ? '#06B6D4' : '#F43F5E'}
                  stroke="#07090E"
                  strokeWidth="2"
                  className="transition-all duration-150"
                />

                {/* Invisible wider hit target for hover/focus */}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={16}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onFocus={() => setHoveredIndex(idx)}
                  onBlur={() => setHoveredIndex(null)}
                  tabIndex={0}
                  aria-label={`${c.point.date}: Balance ${c.point.runningBalance}`}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
