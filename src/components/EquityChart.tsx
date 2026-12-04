import React, { useMemo, useState } from 'react';
import { EquityPoint } from '../engine/backtestEngine';

interface EquityChartProps {
  equityCurve: EquityPoint[];
  initialBalance: number;
  currencySymbol: string;
  currencyCode: string;
}

export const EquityChart: React.FC<EquityChartProps> = ({
  equityCurve,
  initialBalance,
  currencySymbol,
  currencyCode,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 190;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 26;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const { minBal, maxBal } = useMemo(() => {
    let lo = initialBalance;
    let hi = initialBalance;
    for (const pt of equityCurve) {
      if (pt.balanceUsd < lo) lo = pt.balanceUsd;
      if (pt.balanceUsd > hi) hi = pt.balanceUsd;
    }
    const spread = Math.max(hi - lo, 200);
    return {
      minBal: lo - spread * 0.12,
      maxBal: hi + spread * 0.12,
    };
  }, [equityCurve, initialBalance]);

  const xForIdx = (i: number) =>
    padLeft + (i / Math.max(equityCurve.length - 1, 1)) * plotWidth;

  const yForBal = (bal: number) => {
    const ratio = (bal - minBal) / Math.max(maxBal - minBal, 1);
    return padTop + plotHeight - ratio * plotHeight;
  };

  const linePath = useMemo(() => {
    if (equityCurve.length === 0) return '';
    const maxPts = 600;
    const step = Math.max(1, Math.floor(equityCurve.length / maxPts));
    const parts: string[] = [];
    for (let i = 0; i < equityCurve.length; i += step) {
      parts.push(
        `${i === 0 ? 'M' : 'L'} ${xForIdx(i).toFixed(1)} ${yForBal(equityCurve[i].balanceUsd).toFixed(1)}`,
      );
    }
    const lastIdx = equityCurve.length - 1;
    if (lastIdx > 0 && lastIdx % step !== 0) {
      parts.push(
        `L ${xForIdx(lastIdx).toFixed(1)} ${yForBal(equityCurve[lastIdx].balanceUsd).toFixed(1)}`,
      );
    }
    return parts.join(' ');
  }, [equityCurve, minBal, maxBal]);

  const lastPoint = equityCurve[equityCurve.length - 1];
  const displayPoint =
    hoverIdx !== null && equityCurve[hoverIdx] ? equityCurve[hoverIdx] : lastPoint;
  const isPositive = (displayPoint?.balanceUsd ?? initialBalance) >= initialBalance;

  const yBaseline = yForBal(initialBalance);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Account Equity Curve ({currencyCode})
          </h2>
          <p className="text-xs text-slate-500">
            Tracks your {currencySymbol}{initialBalance.toLocaleString()} starting balance as trades win (+2R) or lose (-1R)
          </p>
        </div>

        {displayPoint && (
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-slate-500">{displayPoint.timestamp}</span>
            <span className="font-semibold text-slate-900">
              {currencySymbol}{displayPoint.balanceUsd.toLocaleString()}
            </span>
            <span
              className={`font-semibold ${
                isPositive ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {displayPoint.cumulativeR >= 0 ? '+' : ''}
              {displayPoint.cumulativeR.toFixed(2)} R
            </span>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          if (equityCurve.length === 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotWidth));
          const idx = Math.round(ratio * (equityCurve.length - 1));
          setHoverIdx(idx);
        }}
      >
        {/* Starting balance baseline */}
        <line
          x1={padLeft}
          y1={yBaseline}
          x2={width - padRight}
          y2={yBaseline}
          stroke="#CBD5E1"
          strokeDasharray="4 4"
        />
        <text
          x={padLeft - 8}
          y={yBaseline + 4}
          textAnchor="end"
          fontSize="10"
          fill="#64748B"
          className="font-mono tabular-nums"
        >
          {currencySymbol}{initialBalance.toLocaleString()}
        </text>

        {/* Top & bottom labels */}
        <text
          x={padLeft - 8}
          y={padTop + 8}
          textAnchor="end"
          fontSize="10"
          fill="#64748B"
          className="font-mono tabular-nums"
        >
          {currencySymbol}{Math.round(maxBal).toLocaleString()}
        </text>
        <text
          x={padLeft - 8}
          y={padTop + plotHeight}
          textAnchor="end"
          fontSize="10"
          fill="#64748B"
          className="font-mono tabular-nums"
        >
          {currencySymbol}{Math.round(minBal).toLocaleString()}
        </text>

        {/* Equity curve line */}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#0284C7"
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
        )}

        {/* Hover marker */}
        {hoverIdx !== null && equityCurve[hoverIdx] && (
          <g>
            <line
              x1={xForIdx(hoverIdx)}
              y1={padTop}
              x2={xForIdx(hoverIdx)}
              y2={padTop + plotHeight}
              stroke="#94A3B8"
              strokeDasharray="2 2"
            />
            <circle
              cx={xForIdx(hoverIdx)}
              cy={yForBal(equityCurve[hoverIdx].balanceUsd)}
              r={4.5}
              fill="#0284C7"
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          </g>
        )}
      </svg>
    </div>
  );
};
