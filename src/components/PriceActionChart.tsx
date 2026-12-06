import React, { useMemo, useState } from 'react';
import { Candle } from '../engine/backtestEngine';
import {
  analyzePriceAction,
  formatAssetPrice,
  PriceActionSignal,
} from '../engine/priceActionEngine';

interface PriceActionChartProps {
  candles: Candle[];
  title: string;
  currencySymbol: string;
  maxVisible?: number;
  loading?: boolean;
  emptyText?: string;
  headerRight?: React.ReactNode;
}

export const PriceActionChart: React.FC<PriceActionChartProps> = ({
  candles,
  title,
  currencySymbol,
  maxVisible = 80,
  loading = false,
  emptyText = 'No candles available.',
  headerRight,
}) => {
  const [hoveredLocalIdx, setHoveredLocalIdx] = useState<number | null>(null);
  const [selectedSignalIdx, setSelectedSignalIdx] = useState<number | null>(null);
  const [showSR, setShowSR] = useState<boolean>(true);
  const [showEma, setShowEma] = useState<boolean>(true);
  const [showSignals, setShowSignals] = useState<boolean>(true);

  const analysis = useMemo(() => analyzePriceAction(candles), [candles]);

  const startOffset = Math.max(0, candles.length - maxVisible);
  const visibleCandles = useMemo(
    () => candles.slice(startOffset),
    [candles, startOffset],
  );

  const visibleSignals = useMemo(
    () => analysis.signals.filter((s) => s.index >= startOffset),
    [analysis.signals, startOffset],
  );

  const width = 840;
  const height = 285;
  const padLeft = 74;
  const padRight = 84; // Room for S1/S2/R1/R2 level tags on the right axis
  const padTop = 20;
  const plotHeight = 236;
  const plotWidth = width - padLeft - padRight;

  const bounds = useMemo(() => {
    if (visibleCandles.length === 0) return { min: 0, max: 1 };
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of visibleCandles) {
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
    }
    if (showSR) {
      for (const z of [...analysis.supports, ...analysis.resistances]) {
        // Only expand chart slightly for nearby S/R levels so chart stays legible
        if (z.price >= lo * 0.85 && z.price <= hi * 1.15) {
          lo = Math.min(lo, z.bandLow);
          hi = Math.max(hi, z.bandHigh);
        }
      }
    }
    const pad = Math.max((hi - lo) * 0.12, hi * 0.002);
    return { min: lo - pad, max: hi + pad };
  }, [visibleCandles, analysis.supports, analysis.resistances, showSR]);

  const span = Math.max(bounds.max - bounds.min, 1e-9);
  const yFor = (val: number) => padTop + plotHeight - ((val - bounds.min) / span) * plotHeight;
  const xForLocal = (localIdx: number) => {
    const step = plotWidth / Math.max(visibleCandles.length, 1);
    return padLeft + localIdx * step + step / 2;
  };

  const ema20Points = useMemo(() => {
    if (visibleCandles.length < 2) return '';
    return visibleCandles
      .map((_, localIdx) => {
        const val = analysis.ema20[startOffset + localIdx];
        if (!Number.isFinite(val)) return null;
        return `${xForLocal(localIdx).toFixed(1)},${yFor(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  }, [visibleCandles, analysis.ema20, startOffset, bounds]);

  const ema50Points = useMemo(() => {
    if (visibleCandles.length < 2) return '';
    return visibleCandles
      .map((_, localIdx) => {
        const val = analysis.ema50[startOffset + localIdx];
        if (!Number.isFinite(val)) return null;
        return `${xForLocal(localIdx).toFixed(1)},${yFor(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  }, [visibleCandles, analysis.ema50, startOffset, bounds]);

  const hoveredCandle =
    hoveredLocalIdx !== null && visibleCandles[hoveredLocalIdx]
      ? visibleCandles[hoveredLocalIdx]
      : visibleCandles[visibleCandles.length - 1] ?? null;

  const activeSignal: PriceActionSignal | null = useMemo(() => {
    if (selectedSignalIdx !== null) {
      const found = visibleSignals.find((s) => s.index === selectedSignalIdx);
      if (found) return found;
    }
    return visibleSignals[visibleSignals.length - 1] ?? analysis.latestSignal;
  }, [selectedSignalIdx, visibleSignals, analysis.latestSignal]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      {/* Header + Hover OHLC + Overlay Toggles */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {hoveredCandle ? (
            <p className="text-xs font-mono tabular-nums text-slate-600 mt-0.5">
              {hoveredCandle.timestamp.slice(0, 16)} · O {formatAssetPrice(hoveredCandle.open, currencySymbol)} · H{' '}
              {formatAssetPrice(hoveredCandle.high, currencySymbol)} · L{' '}
              {formatAssetPrice(hoveredCandle.low, currencySymbol)} · C{' '}
              {formatAssetPrice(hoveredCandle.close, currencySymbol)}
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-0.5">
              Support, Resistance, EMA 20/50 trend &amp; Price Action signals
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setShowSR((v) => !v)}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                showSR ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              S/R Zones
            </button>
            <button
              type="button"
              onClick={() => setShowEma((v) => !v)}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                showEma ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              EMA 20/50
            </button>
            <button
              type="button"
              onClick={() => setShowSignals((v) => !v)}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                showSignals ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Buy/Sell PA
            </button>
          </div>
          {headerRight}
        </div>
      </div>

      {/* Interactive SVG Chart */}
      {visibleCandles.length === 0 ? (
        <div className="h-60 flex items-center justify-center text-xs text-slate-500">
          {loading ? 'Loading candles & price action structure...' : emptyText}
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-64 select-none"
          onMouseLeave={() => setHoveredLocalIdx(null)}
        >
          {/* Price Grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
            const p = bounds.min + span * frac;
            const y = padTop + plotHeight - frac * plotHeight;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + plotWidth}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 6}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#64748B"
                  className="font-mono tabular-nums"
                >
                  {formatAssetPrice(p, currencySymbol)}
                </text>
              </g>
            );
          })}

          {/* Support & Resistance Horizontal Zones */}
          {showSR &&
            [...analysis.supports, ...analysis.resistances].map((zone) => {
              if (zone.price < bounds.min || zone.price > bounds.max) return null;
              const yMid = yFor(zone.price);
              const yTop = yFor(Math.min(bounds.max, zone.bandHigh));
              const yBot = yFor(Math.max(bounds.min, zone.bandLow));
              const isSup = zone.kind === 'support';
              const stroke = isSup ? '#059669' : '#E11D48';

              return (
                <g key={zone.id}>
                  <rect
                    x={padLeft}
                    y={Math.min(yTop, yBot)}
                    width={plotWidth}
                    height={Math.max(3, Math.abs(yBot - yTop))}
                    fill={stroke}
                    fillOpacity={0.08}
                  />
                  <line
                    x1={padLeft}
                    y1={yMid}
                    x2={padLeft + plotWidth}
                    y2={yMid}
                    stroke={stroke}
                    strokeWidth={1.3}
                    strokeDasharray="5 4"
                  />
                  <text
                    x={padLeft + plotWidth + 5}
                    y={yMid + 3}
                    fontSize="9.5"
                    fontWeight="700"
                    fill={stroke}
                    className="font-mono tabular-nums"
                  >
                    {zone.label} {formatAssetPrice(zone.price, currencySymbol)}
                  </text>
                </g>
              );
            })}

          {/* Market Trend Lines (EMA 20 & EMA 50) */}
          {showEma && ema50Points && (
            <polyline
              fill="none"
              stroke="#D97706"
              strokeWidth="1.6"
              strokeDasharray="4 3"
              points={ema50Points}
            />
          )}
          {showEma && ema20Points && (
            <polyline
              fill="none"
              stroke="#0284C7"
              strokeWidth="1.8"
              points={ema20Points}
            />
          )}

          {/* Candlesticks */}
          {visibleCandles.map((c, localIdx) => {
            const step = plotWidth / Math.max(visibleCandles.length, 1);
            const x = xForLocal(localIdx);
            const cw = Math.max(2.5, Math.min(9, step * 0.65));
            const isUp = c.close >= c.open;
            const fill = isUp ? '#0284C7' : '#EA580C';
            const yO = yFor(c.open);
            const yC = yFor(c.close);

            return (
              <g
                key={localIdx}
                onMouseEnter={() => setHoveredLocalIdx(localIdx)}
                className="cursor-crosshair"
              >
                {hoveredLocalIdx === localIdx && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + plotHeight}
                    stroke="#CBD5E1"
                    strokeWidth={1}
                  />
                )}
                <line
                  x1={x}
                  y1={yFor(c.high)}
                  x2={x}
                  y2={yFor(c.low)}
                  stroke={fill}
                  strokeWidth={1.2}
                />
                <rect
                  x={x - cw / 2}
                  y={Math.min(yO, yC)}
                  width={cw}
                  height={Math.max(1.5, Math.abs(yC - yO))}
                  fill={fill}
                  rx={0.5}
                />
                <rect
                  x={x - step / 2}
                  y={padTop}
                  width={step}
                  height={plotHeight}
                  fill="transparent"
                />
              </g>
            );
          })}

          {/* Price Action Buy / Sell Signal Arrows */}
          {showSignals &&
            visibleSignals.map((sig) => {
              const localIdx = sig.index - startOffset;
              const candle = visibleCandles[localIdx];
              if (!candle) return null;
              const x = xForLocal(localIdx);
              const isBuy = sig.side === 'BUY';
              const isSelected = activeSignal?.index === sig.index;
              const sigColor = isBuy ? '#059669' : '#DC2626';

              if (isBuy) {
                const tipY = Math.min(yFor(candle.low) + 4, padTop + plotHeight - 20);
                return (
                  <g
                    key={`sig-${sig.index}`}
                    onClick={() => setSelectedSignalIdx(sig.index)}
                    className="cursor-pointer"
                  >
                    <title>{`${sig.side} · ${sig.pattern}: ${sig.reason}`}</title>
                    <polygon
                      points={`${x},${tipY} ${x - 5.5},${tipY + 8} ${x + 5.5},${tipY + 8}`}
                      fill={sigColor}
                      stroke="#FFFFFF"
                      strokeWidth={1}
                    />
                    <rect
                      x={x - 16}
                      y={tipY + 8}
                      width={32}
                      height={13}
                      rx={3}
                      fill={sigColor}
                      stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                      strokeWidth={isSelected ? 1.6 : 0.8}
                    />
                    <text
                      x={x}
                      y={tipY + 17}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      BUY
                    </text>
                  </g>
                );
              }

              const tipY = Math.max(yFor(candle.high) - 4, padTop + 20);
              return (
                <g
                  key={`sig-${sig.index}`}
                  onClick={() => setSelectedSignalIdx(sig.index)}
                  className="cursor-pointer"
                >
                  <title>{`${sig.side} · ${sig.pattern}: ${sig.reason}`}</title>
                  <polygon
                    points={`${x},${tipY} ${x - 5.5},${tipY - 8} ${x + 5.5},${tipY - 8}`}
                    fill={sigColor}
                    stroke="#FFFFFF"
                    strokeWidth={1}
                  />
                  <rect
                    x={x - 17}
                    y={tipY - 21}
                    width={34}
                    height={13}
                    rx={3}
                    fill={sigColor}
                    stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                    strokeWidth={isSelected ? 1.6 : 0.8}
                  />
                  <text
                    x={x}
                    y={tipY - 12}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight="700"
                    fill="#FFFFFF"
                  >
                    SELL
                  </text>
                </g>
              );
            })}

          {/* X-axis Start / Mid / End timestamps */}
          {visibleCandles.length > 1 && (
            <>
              <text x={padLeft} y={height - 8} fontSize="10" fill="#64748B" className="font-mono">
                {visibleCandles[0].timestamp.slice(0, 16)}
              </text>
              <text
                x={padLeft + plotWidth / 2}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill="#64748B"
                className="font-mono"
              >
                {visibleCandles[Math.floor(visibleCandles.length / 2)].timestamp.slice(0, 16)}
              </text>
              <text
                x={padLeft + plotWidth}
                y={height - 8}
                textAnchor="end"
                fontSize="10"
                fill="#64748B"
                className="font-mono"
              >
                {visibleCandles[visibleCandles.length - 1].timestamp.slice(0, 16)}
              </text>
            </>
          )}
        </svg>
      )}

      {/* Legend + Market Structure + Active Price Action Signal Breakdown */}
      {visibleCandles.length > 0 && (
        <div className="pt-2 border-t border-slate-100 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                <strong className="text-slate-900">Trend:</strong>{' '}
                <span
                  className={`font-semibold ${
                    analysis.trendBias === 'Bullish'
                      ? 'text-sky-700'
                      : analysis.trendBias === 'Bearish'
                        ? 'text-orange-700'
                        : 'text-slate-700'
                  }`}
                >
                  {analysis.structureLabel}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 border-t-2 border-[#0284C7]" />
                EMA 20
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 border-t-2 border-dashed border-[#D97706]" />
                EMA 50
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 border-t-2 border-dashed border-[#059669]" />
                Support ({analysis.supports.map((s) => `${s.label} ${formatAssetPrice(s.price, currencySymbol)}`).join(' · ') || '—'})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 border-t-2 border-dashed border-[#E11D48]" />
                Resistance ({analysis.resistances.map((r) => `${r.label} ${formatAssetPrice(r.price, currencySymbol)}`).join(' · ') || '—'})
              </span>
            </div>
          </div>

          {activeSignal ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-bold ${
                      activeSignal.side === 'BUY' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {activeSignal.side === 'BUY' ? '▲ BUY SIGNAL' : '▼ SELL SIGNAL'} · {activeSignal.pattern}
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums">
                    {activeSignal.timestamp.slice(0, 16)} · Trend: {activeSignal.trendAtSignal}
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed">{activeSignal.reason}</p>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-slate-700 shrink-0">
                <span>
                  Entry <strong className="text-slate-900">{formatAssetPrice(activeSignal.price, currencySymbol)}</strong>
                </span>
                <span>
                  SL <strong className="text-rose-700">{formatAssetPrice(activeSignal.stopLoss, currencySymbol)}</strong>
                </span>
                <span>
                  Target <strong className="text-emerald-700">{formatAssetPrice(activeSignal.targetPrice, currencySymbol)}</strong>
                </span>
              </div>
            </div>
          ) : (
            <p className="text-slate-500">
              No Price Action BUY/SELL trigger fired in this window — watching Support/Resistance &amp; EMA 20/50 reactions.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
