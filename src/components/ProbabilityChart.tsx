import React, { useMemo, useState } from 'react';
import { Candle } from '../engine/backtestEngine';
import { ScenarioRow } from '../engine/probabilityEngine';
import {
  analyzePriceAction,
  formatAssetPrice,
  PriceActionSignal,
} from '../engine/priceActionEngine';

interface ProbabilityChartProps {
  candles: Candle[];
  symbol: string;
  currencySymbol: string;
  cadenceLabel: string;
  currentPrice: number;
  scenarios: ScenarioRow[];
  horizonLabel: string;
}

export const ProbabilityChart: React.FC<ProbabilityChartProps> = ({
  candles,
  symbol,
  currencySymbol,
  cadenceLabel,
  currentPrice,
  scenarios,
  horizonLabel,
}) => {
  const [windowSize, setWindowSize] = useState<number>(120);
  const [panRatio, setPanRatio] = useState<number>(100); // 100 = latest candles on the right
  const [hoveredLocalIdx, setHoveredLocalIdx] = useState<number | null>(null);
  const [selectedSignalIdx, setSelectedSignalIdx] = useState<number | null>(null);
  const [showSR, setShowSR] = useState<boolean>(true);
  const [showEma, setShowEma] = useState<boolean>(true);
  const [showSignals, setShowSignals] = useState<boolean>(true);

  const analysis = useMemo(() => analyzePriceAction(candles), [candles]);

  const width = 880;
  const height = 430;
  const padLeft = 76;
  const padRight = 92; // Extra room for scenario & current price labels
  const padTop = 26;
  const priceHeight = 258;
  const volTop = 316;
  const volHeight = 76;
  const plotWidth = width - padLeft - padRight;

  const effectiveCount = Math.min(windowSize, Math.max(candles.length, 1));
  const maxStart = Math.max(0, candles.length - effectiveCount);
  const startIdx = Math.round((panRatio / 100) * maxStart);

  const visibleCandles = useMemo(
    () => candles.slice(startIdx, startIdx + effectiveCount),
    [candles, startIdx, effectiveCount],
  );

  const visibleSignals = useMemo(
    () =>
      analysis.signals.filter(
        (s) => s.index >= startIdx && s.index < startIdx + effectiveCount,
      ),
    [analysis.signals, startIdx, effectiveCount],
  );

  const { minPrice, maxPrice, maxVol } = useMemo(() => {
    if (visibleCandles.length === 0) {
      return { minPrice: 0, maxPrice: 100, maxVol: 100 };
    }
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;
    for (const c of visibleCandles) {
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
      if (c.volume > mv) mv = c.volume;
    }
    if (currentPrice > 0) {
      lo = Math.min(lo, currentPrice);
      hi = Math.max(hi, currentPrice);
    }
    for (const sc of scenarios) {
      lo = Math.min(lo, sc.targetLow);
      hi = Math.max(hi, sc.targetHigh);
    }
    if (showSR) {
      for (const z of [...analysis.supports, ...analysis.resistances]) {
        if (z.price >= lo * 0.85 && z.price <= hi * 1.15) {
          lo = Math.min(lo, z.bandLow);
          hi = Math.max(hi, z.bandHigh);
        }
      }
    }
    const pad = Math.max((hi - lo) * 0.09, hi * 0.004);
    return { minPrice: lo - pad, maxPrice: hi + pad, maxVol: mv * 1.15 };
  }, [
    visibleCandles,
    currentPrice,
    scenarios,
    showSR,
    analysis.supports,
    analysis.resistances,
  ]);

  const yForPrice = (price: number) => {
    const ratio = (price - minPrice) / Math.max(maxPrice - minPrice, 1e-9);
    return padTop + priceHeight - ratio * priceHeight;
  };

  const yForVol = (vol: number) => {
    const ratio = vol / Math.max(maxVol, 1);
    return volTop + volHeight - ratio * volHeight;
  };

  const xForLocal = (localIdx: number) => {
    const step = plotWidth / Math.max(visibleCandles.length, 1);
    return padLeft + localIdx * step + step / 2;
  };

  const candleWidth = Math.max(
    2.5,
    Math.min(10, (plotWidth / Math.max(visibleCandles.length, 1)) * 0.62),
  );

  const priceTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let i = 0; i <= 4; i++) {
      ticks.push(minPrice + ((maxPrice - minPrice) * i) / 4);
    }
    return ticks;
  }, [minPrice, maxPrice]);

  const ema20Points = useMemo(() => {
    if (visibleCandles.length < 2) return '';
    return visibleCandles
      .map((_, localIdx) => {
        const val = analysis.ema20[startIdx + localIdx];
        if (!Number.isFinite(val)) return null;
        return `${xForLocal(localIdx).toFixed(1)},${yForPrice(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  }, [visibleCandles, analysis.ema20, startIdx, minPrice, maxPrice]);

  const ema50Points = useMemo(() => {
    if (visibleCandles.length < 2) return '';
    return visibleCandles
      .map((_, localIdx) => {
        const val = analysis.ema50[startIdx + localIdx];
        if (!Number.isFinite(val)) return null;
        return `${xForLocal(localIdx).toFixed(1)},${yForPrice(val).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(' ');
  }, [visibleCandles, analysis.ema50, startIdx, minPrice, maxPrice]);

  const hoveredCandle =
    hoveredLocalIdx !== null && visibleCandles[hoveredLocalIdx]
      ? visibleCandles[hoveredLocalIdx]
      : visibleCandles[visibleCandles.length - 1];

  const hoveredChangePct =
    hoveredCandle && hoveredCandle.open > 0
      ? ((hoveredCandle.close - hoveredCandle.open) / hoveredCandle.open) * 100
      : 0;

  const activeSignal: PriceActionSignal | null = useMemo(() => {
    if (selectedSignalIdx !== null) {
      const found = visibleSignals.find((s) => s.index === selectedSignalIdx);
      if (found) return found;
    }
    return visibleSignals[visibleSignals.length - 1] ?? analysis.latestSignal;
  }, [selectedSignalIdx, visibleSignals, analysis.latestSignal]);

  const bullScenario = scenarios.find((s) => s.tier === 'Bullish');
  const baseScenario = scenarios.find((s) => s.tier === 'Base');
  const bearScenario = scenarios.find((s) => s.tier === 'Bearish');

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      {/* Header + Overlay Toggles + Hover OHLC Readout */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {symbol} Price, S/R Zones &amp; {horizonLabel} Target Bands
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {cadenceLabel} · Blue = Up candle · Orange = Down candle · Click PA BUY/SELL markers to inspect
          </p>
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

          {hoveredCandle && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
              <span className="text-slate-500">{hoveredCandle.timestamp.slice(0, 16)}</span>
              <span>O {formatAssetPrice(hoveredCandle.open, currencySymbol)}</span>
              <span>H {formatAssetPrice(hoveredCandle.high, currencySymbol)}</span>
              <span>L {formatAssetPrice(hoveredCandle.low, currencySymbol)}</span>
              <span className="font-semibold text-slate-900">
                C {formatAssetPrice(hoveredCandle.close, currencySymbol)}
              </span>
              <span
                className={`font-semibold ${
                  hoveredChangePct >= 0 ? 'text-sky-700' : 'text-orange-700'
                }`}
              >
                {hoveredChangePct >= 0 ? 'Up +' : 'Down '}
                {hoveredChangePct.toFixed(2)}%
              </span>
            </div>
          )}
        </div>
      </div>

      {/* SVG Candlestick + Volume Subplot with Target Bands, S/R Zones, EMA 20/50 & PA Signals */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[620px] select-none"
          role="img"
          aria-label={`${symbol} candlestick and volume chart with support, resistance, EMA trend and scenario bands`}
          onMouseLeave={() => setHoveredLocalIdx(null)}
        >
          {/* Y Grid Lines */}
          {priceTicks.map((tick, idx) => {
            const y = yForPrice(tick);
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
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {formatAssetPrice(tick, currencySymbol)}
                </text>
              </g>
            );
          })}

          {/* Translucent Target Bands from Scenario Table */}
          {bullScenario && (
            <g>
              <rect
                x={padLeft}
                y={Math.min(yForPrice(bullScenario.targetHigh), yForPrice(bullScenario.targetLow))}
                width={plotWidth}
                height={Math.max(
                  2,
                  Math.abs(yForPrice(bullScenario.targetLow) - yForPrice(bullScenario.targetHigh)),
                )}
                fill="#0284C7"
                fillOpacity={0.09}
              />
              <text
                x={padLeft + plotWidth + 6}
                y={yForPrice((bullScenario.targetHigh + bullScenario.targetLow) / 2) + 3}
                className="fill-sky-700 text-[10px] font-semibold"
              >
                Bullish Band
              </text>
            </g>
          )}

          {baseScenario && (
            <g>
              <rect
                x={padLeft}
                y={Math.min(yForPrice(baseScenario.targetHigh), yForPrice(baseScenario.targetLow))}
                width={plotWidth}
                height={Math.max(
                  2,
                  Math.abs(yForPrice(baseScenario.targetLow) - yForPrice(baseScenario.targetHigh)),
                )}
                fill="#64748B"
                fillOpacity={0.08}
              />
              <text
                x={padLeft + plotWidth + 6}
                y={yForPrice((baseScenario.targetHigh + baseScenario.targetLow) / 2) + 3}
                className="fill-slate-600 text-[10px] font-semibold"
              >
                Base Band
              </text>
            </g>
          )}

          {bearScenario && (
            <g>
              <rect
                x={padLeft}
                y={Math.min(yForPrice(bearScenario.targetHigh), yForPrice(bearScenario.targetLow))}
                width={plotWidth}
                height={Math.max(
                  2,
                  Math.abs(yForPrice(bearScenario.targetLow) - yForPrice(bearScenario.targetHigh)),
                )}
                fill="#EA580C"
                fillOpacity={0.1}
              />
              <text
                x={padLeft + plotWidth + 6}
                y={yForPrice((bearScenario.targetHigh + bearScenario.targetLow) / 2) + 3}
                className="fill-orange-700 text-[10px] font-semibold"
              >
                Bearish Band
              </text>
            </g>
          )}

          {/* Support & Resistance Horizontal Zones (inside plot left edge to avoid right-margin scenario labels) */}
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
                    x2={padLeft + plotWidth}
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

          {/* Dashed Horizontal Line for Current Price */}
          {currentPrice > 0 && (
            <g>
              <line
                x1={padLeft}
                y1={yForPrice(currentPrice)}
                x2={padLeft + plotWidth}
                y2={yForPrice(currentPrice)}
                stroke="#0F172A"
                strokeWidth={1.4}
                strokeDasharray="6 4"
              />
              <text
                x={padLeft + plotWidth + 6}
                y={yForPrice(currentPrice) - 5}
                className="fill-slate-900 text-[10px] font-mono font-semibold tabular-nums"
              >
                Now {formatAssetPrice(currentPrice, currencySymbol)}
              </text>
            </g>
          )}

          {/* Color-blind safe Candlesticks (Blue Up / Orange Down) + Volume Bars */}
          {visibleCandles.map((candle, idx) => {
            const cx = xForLocal(idx);
            const isUp = candle.close >= candle.open;
            const strokeColor = isUp ? '#0284C7' : '#EA580C';
            const fillColor = isUp ? '#0EA5E9' : '#F97316';

            const yHigh = yForPrice(candle.high);
            const yLow = yForPrice(candle.low);
            const yOpen = yForPrice(candle.open);
            const yClose = yForPrice(candle.close);
            const bodyTop = Math.min(yOpen, yClose);
            const bodyHeight = Math.max(1.8, Math.abs(yClose - yOpen));

            const volBarY = yForVol(candle.volume);
            const volBarHeight = Math.max(1, volTop + volHeight - volBarY);
            const isHovered = hoveredLocalIdx === idx;

            return (
              <g key={candle.index}>
                {isHovered && (
                  <line
                    x1={cx}
                    y1={padTop}
                    x2={cx}
                    y2={volTop + volHeight}
                    stroke="#94A3B8"
                    strokeDasharray="2 2"
                  />
                )}
                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={strokeColor} strokeWidth={1.2} />
                <rect
                  x={cx - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyHeight}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={0.8}
                />
                <rect
                  x={cx - candleWidth / 2}
                  y={volBarY}
                  width={candleWidth}
                  height={volBarHeight}
                  fill={fillColor}
                  fillOpacity={0.45}
                />
                {/* Invisible hit strip for crisp hover tooltips */}
                <rect
                  x={cx - plotWidth / Math.max(visibleCandles.length, 1) / 2}
                  y={padTop}
                  width={plotWidth / Math.max(visibleCandles.length, 1)}
                  height={volTop + volHeight - padTop}
                  fill="transparent"
                  onMouseEnter={() => setHoveredLocalIdx(idx)}
                />
              </g>
            );
          })}

          {/* Price Action Buy / Sell Signal Arrows */}
          {showSignals &&
            visibleSignals.map((sig) => {
              const localIdx = sig.index - startIdx;
              const candle = visibleCandles[localIdx];
              if (!candle) return null;
              const x = xForLocal(localIdx);
              const isBuy = sig.side === 'BUY';
              const isSelected = activeSignal?.index === sig.index;
              const sigColor = isBuy ? '#059669' : '#DC2626';

              if (isBuy) {
                const tipY = Math.min(yForPrice(candle.low) + 4, padTop + priceHeight - 20);
                return (
                  <g
                    key={`prob-sig-${sig.index}`}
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

              const tipY = Math.max(yForPrice(candle.high) - 4, padTop + 20);
              return (
                <g
                  key={`prob-sig-${sig.index}`}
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

          {/* Volume Divider & Axis Label */}
          <line
            x1={padLeft}
            y1={volTop - 8}
            x2={padLeft + plotWidth}
            y2={volTop - 8}
            stroke="#E2E8F0"
          />
          <text x={padLeft - 8} y={volTop + 10} textAnchor="end" className="fill-slate-400 text-[10px]">
            Volume
          </text>

          {/* X-axis Start / Mid / End Dates */}
          {visibleCandles.length > 1 && (
            <>
              <text x={padLeft} y={height - 8} className="fill-slate-500 text-[10px] font-mono">
                {visibleCandles[0].timestamp.slice(0, 16)}
              </text>
              <text
                x={padLeft + plotWidth / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {visibleCandles[Math.floor(visibleCandles.length / 2)].timestamp.slice(0, 16)}
              </text>
              <text
                x={padLeft + plotWidth}
                y={height - 8}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {visibleCandles[visibleCandles.length - 1].timestamp.slice(0, 16)}
              </text>
            </>
          )}
        </svg>
      </div>

      {/* Market Structure, S/R Levels & Active Price Action Signal Breakdown */}
      {visibleCandles.length > 0 && (
        <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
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

          {activeSignal ? (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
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
                <p className="text-slate-700">{activeSignal.reason}</p>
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

      {/* Interactive Range Slider & Zoom Presets */}
      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <label htmlFor="prob-pan-slider" className="font-medium text-slate-600 whitespace-nowrap">
            Range Slider:
          </label>
          <input
            id="prob-pan-slider"
            type="range"
            min={0}
            max={100}
            value={panRatio}
            disabled={maxStart === 0}
            onChange={(e) => setPanRatio(Number(e.target.value))}
            className="w-full accent-sky-700"
          />
          <span className="font-mono text-slate-500 whitespace-nowrap tabular-nums">
            Bars {startIdx + 1}–{startIdx + visibleCandles.length} / {candles.length}
          </span>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[60, 120, 240, candles.length || 500].map((opt, i) => {
            const label = i === 3 ? 'All' : `${opt}b`;
            const active = windowSize === opt;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setWindowSize(opt);
                  setPanRatio(100);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

