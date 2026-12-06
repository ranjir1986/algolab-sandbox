import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import {
  Candle,
  SwingPoint,
  TIMEFRAME_CONFIG,
  TimeframeId,
  TradeRecord,
} from '../engine/backtestEngine';
import {
  analyzePriceAction,
  formatAssetPrice,
  PriceActionSignal,
} from '../engine/priceActionEngine';

interface CandlestickChartProps {
  candles: Candle[];
  trades: TradeRecord[];
  swingLows: SwingPoint[];
  swingHighs: SwingPoint[];
  selectedTrade: TradeRecord | null;
  onSelectTrade: (trade: TradeRecord) => void;
  viewStart: number;
  viewCount: number;
  onChangeView: (newStart: number, newCount: number) => void;
  timeframe: TimeframeId;
  onChangeTimeframe: (tf: TimeframeId) => void;
  volumeMultiplierA: number;
  symbolLabel: string;
  currencySymbol: string;
  volumeUnit: string;
}

const TIMEFRAMES: TimeframeId[] = ['5m', '15m', '1h', '4h', '1d'];

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  candles,
  trades,
  swingLows,
  swingHighs,
  selectedTrade,
  onSelectTrade,
  viewStart,
  viewCount,
  onChangeView,
  timeframe,
  onChangeTimeframe,
  volumeMultiplierA,
  symbolLabel,
  currencySymbol,
  volumeUnit,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedPaSignalIdx, setSelectedPaSignalIdx] = useState<number | null>(null);
  const [showSR, setShowSR] = useState<boolean>(true);
  const [showEma, setShowEma] = useState<boolean>(true);
  const [showPaSignals, setShowPaSignals] = useState<boolean>(true);

  const analysis = useMemo(() => analyzePriceAction(candles), [candles]);

  const width = 920;
  const height = 420;
  const padLeft = 74;
  const padRight = 24;
  const padTop = 30;
  const priceHeight = 252;
  const volTop = 312;
  const volHeight = 72;
  const plotWidth = width - padLeft - padRight;

  const safeCount = Math.min(Math.max(viewCount, 40), Math.max(candles.length, 40));
  const safeStart = Math.max(0, Math.min(viewStart, Math.max(0, candles.length - safeCount)));
  const visibleCandles = useMemo(
    () => candles.slice(safeStart, safeStart + safeCount),
    [candles, safeStart, safeCount],
  );

  const visiblePaSignals = useMemo(
    () =>
      analysis.signals.filter(
        (s) => s.index >= safeStart && s.index < safeStart + safeCount,
      ),
    [analysis.signals, safeStart, safeCount],
  );

  const activePaSignal: PriceActionSignal | null = useMemo(() => {
    if (selectedPaSignalIdx !== null) {
      const found = visiblePaSignals.find((s) => s.index === selectedPaSignalIdx);
      if (found) return found;
    }
    return visiblePaSignals[visiblePaSignals.length - 1] ?? analysis.latestSignal;
  }, [selectedPaSignalIdx, visiblePaSignals, analysis.latestSignal]);

  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    if (visibleCandles.length === 0) {
      return { minPrice: 59000, maxPrice: 61000, maxVol: 2000 };
    }
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;
    for (const c of visibleCandles) {
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
      if (c.volume > mv) mv = c.volume;
    }

    if (
      selectedTrade &&
      selectedTrade.entryIndex >= safeStart &&
      selectedTrade.entryIndex < safeStart + safeCount
    ) {
      lo = Math.min(lo, selectedTrade.stopLoss, selectedTrade.takeProfit);
      hi = Math.max(hi, selectedTrade.stopLoss, selectedTrade.takeProfit);
    }

    if (showSR) {
      for (const z of [...analysis.supports, ...analysis.resistances]) {
        if (z.price >= lo * 0.85 && z.price <= hi * 1.15) {
          lo = Math.min(lo, z.bandLow);
          hi = Math.max(hi, z.bandHigh);
        }
      }
    }

    const pad = Math.max((hi - lo) * 0.12, hi * 0.003);
    return { minPrice: lo - pad, maxPrice: hi + pad, maxVol: mv * 1.15 };
  }, [
    visibleCandles,
    selectedTrade,
    safeStart,
    safeCount,
    showSR,
    analysis.supports,
    analysis.resistances,
  ]);

  const xForIndex = (globalIdx: number) => {
    const localIdx = globalIdx - safeStart;
    const step = plotWidth / Math.max(visibleCandles.length, 1);
    return padLeft + localIdx * step + step / 2;
  };

  const yForPrice = (price: number) => {
    const ratio = (price - minPrice) / Math.max(maxPrice - minPrice, 1e-9);
    return padTop + priceHeight - ratio * priceHeight;
  };

  const yForVol = (vol: number) => {
    const ratio = vol / Math.max(maxVol, 1);
    return volTop + volHeight - ratio * volHeight;
  };

  const candleWidth = Math.max(
    2.5,
    Math.min(11, (plotWidth / Math.max(visibleCandles.length, 1)) * 0.65),
  );

  const priceTicks = useMemo(() => {
    const ticks: number[] = [];
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      ticks.push(minPrice + ((maxPrice - minPrice) * i) / steps);
    }
    return ticks;
  }, [minPrice, maxPrice]);

  const ema20Points = useMemo(() => {
    if (visibleCandles.length < 2) return '';
    return visibleCandles
      .map((c) => {
        const val = analysis.ema20[c.index];
        if (!Number.isFinite(val)) return null;
        return `${xForIndex(c.index).toFixed(1)},${yForPrice(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  }, [visibleCandles, analysis.ema20, safeStart, minPrice, maxPrice]);

  const ema50Points = useMemo(() => {
    if (visibleCandles.length < 2) return '';
    return visibleCandles
      .map((c) => {
        const val = analysis.ema50[c.index];
        if (!Number.isFinite(val)) return null;
        return `${xForIndex(c.index).toFixed(1)},${yForPrice(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  }, [visibleCandles, analysis.ema50, safeStart, minPrice, maxPrice]);

  const visibleTrades = useMemo(
    () =>
      trades.filter(
        (t) =>
          (t.entryIndex >= safeStart && t.entryIndex < safeStart + safeCount) ||
          (t.exitIndex >= safeStart && t.exitIndex < safeStart + safeCount),
      ),
    [trades, safeStart, safeCount],
  );

  const visibleSwingLows = useMemo(
    () => swingLows.filter((s) => s.index >= safeStart && s.index < safeStart + safeCount),
    [swingLows, safeStart, safeCount],
  );

  const visibleSwingHighs = useMemo(
    () => swingHighs.filter((s) => s.index >= safeStart && s.index < safeStart + safeCount),
    [swingHighs, safeStart, safeCount],
  );

  const hoveredCandle =
    hoveredIdx !== null && candles[hoveredIdx]
      ? candles[hoveredIdx]
      : visibleCandles[visibleCandles.length - 1] ?? null;

  const canStepLeft = safeStart > 0;
  const canStepRight = safeStart + safeCount < candles.length;

  const selectedTradePos = selectedTrade
    ? trades.findIndex((t) => t.id === selectedTrade.id)
    : -1;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      {/* Header Row: Chart Title + Overlay Toggles + Timeframe + Pan/Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {symbolLabel} · {TIMEFRAME_CONFIG[timeframe].label} Chart, S/R Zones &amp; Buy/Sell Signals
          </h2>
          <p className="text-xs text-slate-500">
            Candles {safeStart + 1}–{Math.min(safeStart + safeCount, candles.length)} of{' '}
            {candles.length.toLocaleString()}
            {candles.length > 1 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="font-mono">
                  {candles[0].timestamp.slice(0, 10)} →{' '}
                  {candles[candles.length - 1].timestamp.slice(0, 10)}
                </span>
              </>
            )}
            <span className="mx-1.5" aria-hidden="true">·</span>
            Click any Strategy or PA signal marker to inspect
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Price Action / S&R / EMA Overlay Toggles */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setShowSR((v) => !v)}
              className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                showSR ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              S/R Zones
            </button>
            <button
              type="button"
              onClick={() => setShowEma((v) => !v)}
              className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                showEma ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              EMA 20/50
            </button>
            <button
              type="button"
              onClick={() => setShowPaSignals((v) => !v)}
              className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
                showPaSignals ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              PA Signals
            </button>
          </div>

          {/* Requested Timeframes: 5m, 15m, 1h, 4h, 1d */}
          <div
            role="group"
            aria-label="Chart Timeframe"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {TIMEFRAMES.map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onChangeTimeframe(tf)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-700 text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {TIMEFRAME_CONFIG[tf].label}
                </button>
              );
            })}
          </div>

          {/* Zoom & Pan */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Zoom in"
              disabled={safeCount <= 50}
              onClick={() => {
                const nextCount = Math.max(50, Math.round(safeCount * 0.65));
                const nextStart = Math.min(
                  Math.max(0, safeStart + Math.floor((safeCount - nextCount) / 2)),
                  Math.max(0, candles.length - nextCount),
                );
                onChangeView(nextStart, nextCount);
              }}
              className="p-1.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Zoom out"
              disabled={safeCount >= candles.length}
              onClick={() => {
                const nextCount = Math.min(candles.length, Math.round(safeCount * 1.45));
                const nextStart = Math.max(0, candles.length - nextCount);
                onChangeView(nextStart, nextCount);
              }}
              className="p-1.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canStepLeft}
              onClick={() => onChangeView(0, safeCount)}
              className="px-2 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              First
            </button>
            <button
              type="button"
              disabled={!canStepLeft}
              onClick={() =>
                onChangeView(Math.max(0, safeStart - Math.floor(safeCount / 2)), safeCount)
              }
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Earlier
            </button>
            <button
              type="button"
              disabled={!canStepRight}
              onClick={() =>
                onChangeView(
                  Math.min(
                    Math.max(0, candles.length - safeCount),
                    safeStart + Math.floor(safeCount / 2),
                  ),
                  safeCount,
                )
              }
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Later
            </button>
            <button
              type="button"
              disabled={!canStepRight}
              onClick={() =>
                onChangeView(Math.max(0, candles.length - safeCount), safeCount)
              }
              className="px-2 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Latest
            </button>
          </div>
        </div>
      </div>

      {/* Live Hover OHLCV Readout */}
      {hoveredCandle && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 px-2.5 py-1.5 bg-slate-50 rounded-lg font-mono tabular-nums">
          <span className="text-slate-900 font-medium">{hoveredCandle.timestamp}</span>
          <span>O: {formatAssetPrice(hoveredCandle.open, currencySymbol)}</span>
          <span>H: {formatAssetPrice(hoveredCandle.high, currencySymbol)}</span>
          <span>L: {formatAssetPrice(hoveredCandle.low, currencySymbol)}</span>
          <span
            className={
              hoveredCandle.close >= hoveredCandle.open
                ? 'text-emerald-700 font-medium'
                : 'text-rose-700 font-medium'
            }
          >
            C: {formatAssetPrice(hoveredCandle.close, currencySymbol)}
          </span>
          <span>Vol: {hoveredCandle.volume.toLocaleString()} {volumeUnit}</span>
        </div>
      )}

      {/* Main Candlestick + Volume SVG */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Price horizontal grid lines */}
          {priceTicks.map((tick, idx) => {
            const y = yForPrice(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#64748B"
                  className="font-mono tabular-nums"
                >
                  {formatAssetPrice(tick, currencySymbol)}
                </text>
              </g>
            );
          })}

          {/* Support & Resistance Horizontal Zones */}
          {showSR &&
            [...analysis.supports, ...analysis.resistances].map((zone) => {
              if (zone.price < minPrice || zone.price > maxPrice) return null;
              const yMid = yForPrice(zone.price);
              const yTop = yForPrice(Math.min(maxPrice, zone.bandHigh));
              const yBot = yForPrice(Math.max(minPrice, zone.bandLow));
              const isSup = zone.kind === 'support';
              const stroke = isSup ? '#059669' : '#E11D48';
              const labelY = isSup
                ? Math.min(padTop + priceHeight - 4, yMid + 11)
                : Math.max(padTop + 10, yMid - 4);

              return (
                <g key={zone.id}>
                  <rect
                    x={padLeft}
                    y={Math.min(yTop, yBot)}
                    width={plotWidth}
                    height={Math.max(3, Math.abs(yBot - yTop))}
                    fill={stroke}
                    fillOpacity={0.075}
                  />
                  <line
                    x1={padLeft}
                    y1={yMid}
                    x2={width - padRight}
                    y2={yMid}
                    stroke={stroke}
                    strokeWidth={1.3}
                    strokeDasharray="5 4"
                  />
                  <text
                    x={padLeft + 6}
                    y={labelY}
                    fontSize="9.5"
                    fontWeight="700"
                    fill={stroke}
                    className="font-mono tabular-nums"
                  >
                    {zone.label} {formatAssetPrice(zone.price, currencySymbol)} ({zone.touches}t)
                  </text>
                </g>
              );
            })}

          {/* Market Trend Moving Averages (EMA 20 & EMA 50) */}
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

          {/* Volume baseline */}
          <line
            x1={padLeft}
            y1={volTop + volHeight}
            x2={width - padRight}
            y2={volTop + volHeight}
            stroke="#CBD5E1"
          />
          <text
            x={padLeft - 8}
            y={volTop + 10}
            textAnchor="end"
            fontSize="10"
            fill="#64748B"
          >
            Vol
          </text>

          {/* Selected trade risk/reward zones & strategy overlays */}
          {selectedTrade &&
            selectedTrade.entryIndex >= safeStart - 25 &&
            selectedTrade.entryIndex < safeStart + safeCount + 5 && (
              <g>
                {(() => {
                  const xStart = Math.max(padLeft, xForIndex(selectedTrade.entryIndex));
                  const xEnd = Math.min(width - padRight, xForIndex(selectedTrade.exitIndex));
                  const boxWidth = Math.max(xEnd - xStart, 24);
                  const yEntry = yForPrice(selectedTrade.entryPrice);
                  const yTp = yForPrice(selectedTrade.takeProfit);
                  const ySl = yForPrice(selectedTrade.stopLoss);

                  return (
                    <>
                      <rect
                        x={xStart}
                        y={Math.min(yEntry, yTp)}
                        width={boxWidth}
                        height={Math.max(Math.abs(yTp - yEntry), 2)}
                        fill="#059669"
                        opacity={0.12}
                      />
                      <rect
                        x={xStart}
                        y={Math.min(yEntry, ySl)}
                        width={boxWidth}
                        height={Math.max(Math.abs(ySl - yEntry), 2)}
                        fill="#DC2626"
                        opacity={0.12}
                      />
                      {/* Connector from Entry to Exit */}
                      {selectedTrade.exitIndex >= safeStart &&
                        selectedTrade.exitIndex < safeStart + safeCount && (
                          <line
                            x1={xStart}
                            y1={yEntry}
                            x2={xEnd}
                            y2={yForPrice(selectedTrade.exitPrice)}
                            stroke={selectedTrade.rGained > 0 ? '#059669' : '#DC2626'}
                            strokeWidth={1.6}
                            strokeDasharray="3 3"
                          />
                        )}
                      <line
                        x1={xStart}
                        y1={yTp}
                        x2={Math.max(xEnd, xStart + 46)}
                        y2={yTp}
                        stroke="#059669"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                      />
                      <line
                        x1={xStart}
                        y1={ySl}
                        x2={Math.max(xEnd, xStart + 46)}
                        y2={ySl}
                        stroke="#DC2626"
                        strokeWidth={1.5}
                        strokeDasharray="4 3"
                      />
                      <text
                        x={xStart + 4}
                        y={yTp - 4}
                        fontSize="10"
                        fontWeight="600"
                        fill="#059669"
                      >
                        TP {formatAssetPrice(selectedTrade.takeProfit, currencySymbol)}
                      </text>
                      <text
                        x={xStart + 4}
                        y={ySl + 11}
                        fontSize="10"
                        fontWeight="600"
                        fill="#DC2626"
                      >
                        SL {formatAssetPrice(selectedTrade.stopLoss, currencySymbol)}
                      </text>
                    </>
                  );
                })()}

                {/* Strategy A resistance breakout line */}
                {selectedTrade.meta.prevHighestHigh !== undefined &&
                  selectedTrade.meta.lookback !== undefined && (
                    <line
                      x1={Math.max(
                        padLeft,
                        xForIndex(selectedTrade.entryIndex - selectedTrade.meta.lookback),
                      )}
                      y1={yForPrice(selectedTrade.meta.prevHighestHigh)}
                      x2={xForIndex(selectedTrade.entryIndex)}
                      y2={yForPrice(selectedTrade.meta.prevHighestHigh)}
                      stroke="#0284C7"
                      strokeWidth={1.8}
                      strokeDasharray="5 3"
                    />
                  )}

                {/* Strategy B fitted uptrend line across swing lows */}
                {selectedTrade.meta.swingLowsUsed &&
                  selectedTrade.meta.swingLowsUsed.length >= 2 &&
                  selectedTrade.meta.slope !== undefined &&
                  selectedTrade.meta.intercept !== undefined && (
                    <g>
                      {(() => {
                        const firstPt = selectedTrade.meta.swingLowsUsed![0];
                        const startI = Math.max(safeStart, firstPt.index);
                        const endI = Math.min(
                          safeStart + safeCount - 1,
                          selectedTrade.entryIndex + 2,
                        );
                        const y1 =
                          selectedTrade.meta.slope! * startI +
                          selectedTrade.meta.intercept!;
                        const y2 =
                          selectedTrade.meta.slope! * endI +
                          selectedTrade.meta.intercept!;
                        return (
                          <line
                            x1={xForIndex(startI)}
                            y1={yForPrice(y1)}
                            x2={xForIndex(endI)}
                            y2={yForPrice(y2)}
                            stroke="#D97706"
                            strokeWidth={2}
                          />
                        );
                      })()}
                      {selectedTrade.meta.swingLowsUsed.map((pt) =>
                        pt.index >= safeStart && pt.index < safeStart + safeCount ? (
                          <circle
                            key={pt.index}
                            cx={xForIndex(pt.index)}
                            cy={yForPrice(pt.price)}
                            r={4.5}
                            fill="#D97706"
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                        ) : null,
                      )}
                    </g>
                  )}
              </g>
            )}

          {/* Subtle swing markers */}
          {visibleSwingLows.map((pt) => (
            <circle
              key={`sl-${pt.index}`}
              cx={xForIndex(pt.index)}
              cy={yForPrice(pt.price) + 6}
              r={2}
              fill="#94A3B8"
            />
          ))}
          {visibleSwingHighs.map((pt) => (
            <circle
              key={`sh-${pt.index}`}
              cx={xForIndex(pt.index)}
              cy={yForPrice(pt.price) - 6}
              r={2}
              fill="#94A3B8"
            />
          ))}

          {/* Candlesticks + Volume Bars */}
          {visibleCandles.map((c) => {
            const x = xForIndex(c.index);
            const isUp = c.close >= c.open;
            const color = isUp ? '#059669' : '#DC2626';
            const yHigh = yForPrice(c.high);
            const yLow = yForPrice(c.low);
            const yOpen = yForPrice(c.open);
            const yClose = yForPrice(c.close);
            const bodyTop = Math.min(yOpen, yClose);
            const bodyHeight = Math.max(Math.abs(yClose - yOpen), 1.5);

            const vTop = yForVol(c.volume);
            const vHeight = Math.max(volTop + volHeight - vTop, 1);
            const isHovered = hoveredIdx === c.index;

            return (
              <g
                key={c.index}
                onMouseEnter={() => setHoveredIdx(c.index)}
                className="cursor-crosshair"
              >
                {isHovered && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={volTop + volHeight}
                    stroke="#CBD5E1"
                    strokeWidth={1}
                  />
                )}
                <line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth={1.2} />
                <rect
                  x={x - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyHeight}
                  fill={color}
                  rx={0.5}
                />
                <rect
                  x={x - candleWidth / 2}
                  y={vTop}
                  width={candleWidth}
                  height={vHeight}
                  fill={color}
                  opacity={0.35}
                />
              </g>
            );
          })}

          {/* Price Action Confluence Buy / Sell Markers (Sky PA ▲ / Orange PA ▼) */}
          {showPaSignals &&
            visiblePaSignals.map((sig) => {
              const c = candles[sig.index];
              if (!c) return null;
              const x = xForIndex(sig.index);
              const isBuy = sig.side === 'BUY';
              const isSelected = activePaSignal?.index === sig.index;
              const hasSameCandleTrade = visibleTrades.some(
                (t) =>
                  t.entryIndex === sig.index &&
                  ((isBuy && t.side === 'LONG') || (!isBuy && t.side === 'SHORT')),
              );
              const paColor = isBuy ? '#0284C7' : '#EA580C';

              if (isBuy) {
                const offset = hasSameCandleTrade ? 26 : 3;
                const tipY = Math.min(yForPrice(c.low) + offset, volTop - 22);
                return (
                  <g
                    key={`pa-sig-${sig.index}`}
                    onClick={() => setSelectedPaSignalIdx(sig.index)}
                    className="cursor-pointer"
                  >
                    <title>{`PA ${sig.side} · ${sig.pattern}: ${sig.reason}`}</title>
                    <polygon
                      points={`${x},${tipY} ${x - 4.5},${tipY + 7} ${x + 4.5},${tipY + 7}`}
                      fill={paColor}
                      stroke="#FFFFFF"
                      strokeWidth={0.9}
                    />
                    <rect
                      x={x - 16}
                      y={tipY + 7}
                      width={32}
                      height={12}
                      rx={3}
                      fill={paColor}
                      stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                      strokeWidth={isSelected ? 1.5 : 0.8}
                    />
                    <text
                      x={x}
                      y={tipY + 15.5}
                      textAnchor="middle"
                      fontSize="7.8"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      PA ▲
                    </text>
                  </g>
                );
              }

              const offset = hasSameCandleTrade ? 26 : 3;
              const tipY = Math.max(yForPrice(c.high) - offset, padTop + 19);
              return (
                <g
                  key={`pa-sig-${sig.index}`}
                  onClick={() => setSelectedPaSignalIdx(sig.index)}
                  className="cursor-pointer"
                >
                  <title>{`PA ${sig.side} · ${sig.pattern}: ${sig.reason}`}</title>
                  <polygon
                    points={`${x},${tipY} ${x - 4.5},${tipY - 7} ${x + 4.5},${tipY - 7}`}
                    fill={paColor}
                    stroke="#FFFFFF"
                    strokeWidth={0.9}
                  />
                  <rect
                    x={x - 16}
                    y={tipY - 19}
                    width={32}
                    height={12}
                    rx={3}
                    fill={paColor}
                    stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                    strokeWidth={isSelected ? 1.5 : 0.8}
                  />
                  <text
                    x={x}
                    y={tipY - 10.5}
                    textAnchor="middle"
                    fontSize="7.8"
                    fontWeight="700"
                    fill="#FFFFFF"
                  >
                    PA ▼
                  </text>
                </g>
              );
            })}

          {/* Clear Strategy A/B BUY / SELL Arrows + EXIT Markers */}
          {visibleTrades.map((trade) => {
            const isSelected = selectedTrade?.id === trade.id;
            const entryVisible =
              trade.entryIndex >= safeStart && trade.entryIndex < safeStart + safeCount;
            const exitVisible =
              trade.exitIndex >= safeStart && trade.exitIndex < safeStart + safeCount;
            const entryX = xForIndex(trade.entryIndex);
            const exitX = xForIndex(trade.exitIndex);
            const entryCandle = candles[trade.entryIndex];
            const exitCandle = candles[trade.exitIndex];
            const isBuy = trade.side === 'LONG';
            const entryColor = isBuy ? '#059669' : '#DC2626';

            return (
              <g
                key={trade.id}
                onClick={() => onSelectTrade(trade)}
                className="cursor-pointer"
              >
                {entryVisible && entryCandle && (
                  <>
                    {isBuy ? (
                      /* Upward BUY arrow + crisp BUY badge below candle */
                      <g>
                        {(() => {
                          const tipY = Math.min(
                            yForPrice(entryCandle.low) + 4,
                            volTop - 26,
                          );
                          return (
                            <>
                              <polygon
                                points={`${entryX},${tipY} ${entryX - 6},${tipY + 9} ${entryX + 6},${tipY + 9}`}
                                fill={entryColor}
                                stroke="#FFFFFF"
                                strokeWidth={1}
                              />
                              <rect
                                x={entryX - 18}
                                y={tipY + 9}
                                width={36}
                                height={15}
                                rx={3}
                                fill={entryColor}
                                stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                                strokeWidth={isSelected ? 1.8 : 1}
                              />
                              <text
                                x={entryX}
                                y={tipY + 19.5}
                                textAnchor="middle"
                                fontSize="9.5"
                                fontWeight="700"
                                fill="#FFFFFF"
                              >
                                BUY
                              </text>
                            </>
                          );
                        })()}
                      </g>
                    ) : (
                      /* Downward SELL arrow + crisp SELL badge above candle */
                      <g>
                        {(() => {
                          const tipY = Math.max(
                            yForPrice(entryCandle.high) - 4,
                            padTop + 16,
                          );
                          return (
                            <>
                              <polygon
                                points={`${entryX},${tipY} ${entryX - 6},${tipY - 9} ${entryX + 6},${tipY - 9}`}
                                fill={entryColor}
                                stroke="#FFFFFF"
                                strokeWidth={1}
                              />
                              <rect
                                x={entryX - 19}
                                y={tipY - 24}
                                width={38}
                                height={15}
                                rx={3}
                                fill={entryColor}
                                stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                                strokeWidth={isSelected ? 1.8 : 1}
                              />
                              <text
                                x={entryX}
                                y={tipY - 13.5}
                                textAnchor="middle"
                                fontSize="9.5"
                                fontWeight="700"
                                fill="#FFFFFF"
                              >
                                SELL
                              </text>
                            </>
                          );
                        })()}
                      </g>
                    )}
                  </>
                )}

                {/* Clear EXIT badge on the exit candle for the selected trade */}
                {isSelected && exitVisible && exitCandle && (
                  <g>
                    {(() => {
                      const exitY = yForPrice(trade.exitPrice);
                      const exitBg = trade.rGained > 0 ? '#059669' : '#DC2626';
                      const label =
                        trade.rGained > 0
                          ? `EXIT +${trade.rGained.toFixed(1)}R`
                          : `EXIT ${trade.rGained.toFixed(1)}R`;
                      return (
                        <>
                          <circle
                            cx={exitX}
                            cy={exitY}
                            r={4.5}
                            fill={exitBg}
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                          <rect
                            x={exitX - 28}
                            y={Math.max(padTop, exitY - 22)}
                            width={56}
                            height={15}
                            rx={3}
                            fill="#0F172A"
                          />
                          <text
                            x={exitX}
                            y={Math.max(padTop, exitY - 22) + 10.5}
                            textAnchor="middle"
                            fontSize="8.5"
                            fontWeight="700"
                            fill="#FFFFFF"
                            className="font-mono"
                          >
                            {label}
                          </text>
                        </>
                      );
                    })()}
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block px-1.5 py-0.5 rounded bg-[#059669] text-[10px] font-bold text-white leading-none">
            ▲ BUY
          </span>
          Strategy A: Long Breakout
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block px-1.5 py-0.5 rounded bg-[#DC2626] text-[10px] font-bold text-white leading-none">
            ▼ SELL
          </span>
          Strategy B: Short Trendline Break
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block px-1.5 py-0.5 rounded bg-[#0284C7] text-[10px] font-bold text-white leading-none">
            PA ▲
          </span>
          /
          <span className="inline-block px-1.5 py-0.5 rounded bg-[#EA580C] text-[10px] font-bold text-white leading-none">
            PA ▼
          </span>
          Price Action Signal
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

      {/* Market Structure & Price Action Confluence Panel */}
      {visibleCandles.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="text-slate-900">Market Structure Trend:</strong>{' '}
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
            </div>
            <span className="text-slate-500 font-mono tabular-nums">
              14-bar ATR: {formatAssetPrice(analysis.atr, currencySymbol)}
            </span>
          </div>

          {activePaSignal ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-bold ${
                      activePaSignal.side === 'BUY' ? 'text-sky-700' : 'text-orange-700'
                    }`}
                  >
                    {activePaSignal.side === 'BUY' ? 'PA ▲ BUY' : 'PA ▼ SELL'} · {activePaSignal.pattern}
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums">
                    {activePaSignal.timestamp.slice(0, 16)} · Trend: {activePaSignal.trendAtSignal}
                  </span>
                </div>
                <p className="text-slate-700">{activePaSignal.reason}</p>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-slate-700 shrink-0">
                <span>
                  Entry <strong className="text-slate-900">{formatAssetPrice(activePaSignal.price, currencySymbol)}</strong>
                </span>
                <span>
                  SL <strong className="text-rose-700">{formatAssetPrice(activePaSignal.stopLoss, currencySymbol)}</strong>
                </span>
                <span>
                  Target <strong className="text-emerald-700">{formatAssetPrice(activePaSignal.targetPrice, currencySymbol)}</strong>
                </span>
              </div>
            </div>
          ) : (
            <p className="text-slate-500 pt-1 border-t border-slate-200">
              No Price Action BUY/SELL pattern fired in this window — watching Support/Resistance &amp; EMA 20/50 reactions.
            </p>
          )}
        </div>
      )}

      {/* Always-Visible On-Screen Trade Entry Reason Panel */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5">
        {selectedTrade ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`px-2 py-0.5 rounded font-bold text-white ${
                    selectedTrade.side === 'LONG' ? 'bg-emerald-600' : 'bg-rose-600'
                  }`}
                >
                  {selectedTrade.side === 'LONG' ? '▲ BUY (LONG)' : '▼ SELL (SHORT)'}
                </span>
                <span className="font-semibold text-slate-900">
                  Trade #{selectedTrade.id} · {selectedTrade.strategy}
                </span>
                <span className="text-slate-500 font-mono">{selectedTrade.entryTime}</span>
                <span
                  className={`font-mono font-semibold ${
                    selectedTrade.rGained > 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {selectedTrade.result} ({selectedTrade.rGained >= 0 ? '+' : ''}
                  {selectedTrade.rGained.toFixed(1)}R)
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={selectedTradePos <= 0}
                  onClick={() => {
                    if (selectedTradePos > 0) {
                      onSelectTrade(trades[selectedTradePos - 1]);
                    }
                  }}
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev Trade
                </button>
                <button
                  type="button"
                  disabled={selectedTradePos < 0 || selectedTradePos >= trades.length - 1}
                  onClick={() => {
                    if (selectedTradePos >= 0 && selectedTradePos < trades.length - 1) {
                      onSelectTrade(trades[selectedTradePos + 1]);
                    }
                  }}
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  Next Trade
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="text-xs text-slate-700 space-y-1">
              <p className="font-semibold text-slate-900">Why the bot took this trade:</p>
              {selectedTrade.side === 'LONG' ? (
                <ul className="space-y-0.5 pl-4 list-disc">
                  <li>
                    <strong>Breakout Confirmation:</strong> Candle closed at{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {formatAssetPrice(selectedTrade.entryPrice, currencySymbol)}
                    </span>
                    , breaking above the highest high of the previous{' '}
                    {selectedTrade.meta.lookback} candles (
                    <span className="font-mono">
                      {selectedTrade.meta.prevHighestHigh !== undefined
                        ? formatAssetPrice(selectedTrade.meta.prevHighestHigh, currencySymbol)
                        : '—'}
                    </span>
                    ).
                  </li>
                  <li>
                    <strong>Volume Confirmation:</strong> Volume spiked to{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {selectedTrade.meta.currentVolume?.toLocaleString()} {volumeUnit}
                    </span>{' '}
                    (
                    {selectedTrade.meta.prevAvgVolume && selectedTrade.meta.currentVolume
                      ? (
                          selectedTrade.meta.currentVolume /
                          selectedTrade.meta.prevAvgVolume
                        ).toFixed(2)
                      : volumeMultiplierA.toFixed(1)}
                    x the {selectedTrade.meta.lookback}-candle average of{' '}
                    {selectedTrade.meta.prevAvgVolume?.toLocaleString()} — clearing the{' '}
                    {volumeMultiplierA.toFixed(1)}x rule).
                  </li>
                  <li>
                    <strong>1:2 Risk-Reward Plan:</strong> Stop-Loss at candle low (
                    <span className="font-mono text-rose-700">
                      {formatAssetPrice(selectedTrade.stopLoss, currencySymbol)}
                    </span>
                    ) · Take-Profit at{' '}
                    <span className="font-mono text-emerald-700">
                      {formatAssetPrice(selectedTrade.takeProfit, currencySymbol)}
                    </span>{' '}
                    · Closed at{' '}
                    <span className="font-mono font-semibold">
                      {formatAssetPrice(selectedTrade.exitPrice, currencySymbol)}
                    </span>
                    .
                  </li>
                </ul>
              ) : (
                <ul className="space-y-0.5 pl-4 list-disc">
                  <li>
                    <strong>Trendline Breakdown:</strong> Price closed at{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {formatAssetPrice(selectedTrade.entryPrice, currencySymbol)}
                    </span>
                    , breaking below the rising uptrend line (
                    <span className="font-mono">
                      {selectedTrade.meta.trendlineAtEntry !== undefined
                        ? formatAssetPrice(selectedTrade.meta.trendlineAtEntry, currencySymbol)
                        : '—'}
                    </span>
                    ) drawn across the last {selectedTrade.meta.swingLowsUsed?.length ?? 3}{' '}
                    swing lows.
                  </li>
                  <li>
                    <strong>Bearish Candle Confirmation:</strong> Breakdown candle was red
                    (Close{' '}
                    <span className="font-mono">
                      {formatAssetPrice(selectedTrade.entryPrice, currencySymbol)}
                    </span>{' '}
                    &lt; Open{' '}
                    <span className="font-mono">
                      {selectedTrade.meta.entryOpen !== undefined
                        ? formatAssetPrice(selectedTrade.meta.entryOpen, currencySymbol)
                        : '—'}
                    </span>
                    ).
                  </li>
                  <li>
                    <strong>1:2 Risk-Reward Plan:</strong> Stop-Loss at recent swing high (
                    <span className="font-mono text-rose-700">
                      {formatAssetPrice(selectedTrade.stopLoss, currencySymbol)}
                    </span>
                    ) · Take-Profit at{' '}
                    <span className="font-mono text-emerald-700">
                      {formatAssetPrice(selectedTrade.takeProfit, currencySymbol)}
                    </span>{' '}
                    · Closed at{' '}
                    <span className="font-mono font-semibold">
                      {formatAssetPrice(selectedTrade.exitPrice, currencySymbol)}
                    </span>
                    .
                  </li>
                </ul>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            No BUY or SELL trades fired in this candle window yet. Try switching timeframes (5m, 15m, 1h, 4h) or adjusting strategy parameters.
          </p>
        )}
      </div>
    </div>
  );
};

