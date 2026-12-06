import { Candle } from './backtestEngine';

export interface SupportResistanceZone {
  id: string;
  label: string;
  kind: 'support' | 'resistance';
  price: number;
  bandLow: number;
  bandHigh: number;
  touches: number;
  strength: 'Major' | 'Moderate';
}

export interface PriceActionSignal {
  index: number;
  timestamp: string;
  side: 'BUY' | 'SELL';
  pattern: string;
  price: number;
  stopLoss: number;
  targetPrice: number;
  trendAtSignal: 'Bullish' | 'Bearish' | 'Neutral';
  reason: string;
}

export interface PriceActionAnalysis {
  ema20: number[];
  ema50: number[];
  atr: number;
  trendBias: 'Bullish' | 'Bearish' | 'Neutral';
  structureLabel: string;
  trendSummary: string;
  supports: SupportResistanceZone[];
  resistances: SupportResistanceZone[];
  signals: PriceActionSignal[];
  latestSignal: PriceActionSignal | null;
}

export function formatAssetPrice(val: number, currencySymbol = '$'): string {
  if (!Number.isFinite(val) || val === 0) return `${currencySymbol}0.00`;
  const abs = Math.abs(val);
  if (abs < 0.001) return `${currencySymbol}${val.toFixed(7)}`;
  if (abs < 0.01) return `${currencySymbol}${val.toFixed(6)}`;
  if (abs < 1) return `${currencySymbol}${val.toFixed(4)}`;
  if (abs < 100) return `${currencySymbol}${val.toFixed(2)}`;
  return `${currencySymbol}${val.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function roundAdaptive(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const abs = Math.abs(val);
  if (abs >= 100) return Math.round(val * 100) / 100;
  if (abs >= 1) return Math.round(val * 10000) / 10000;
  return Number(val.toPrecision(6));
}

function computeEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let ema = values[0];
  out.push(ema);
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out.push(ema);
  }
  return out;
}

function computeAtr(candles: Candle[], period = 14): number {
  if (candles.length === 0) return 0;
  if (candles.length === 1) return Math.max(candles[0].high - candles[0].low, candles[0].close * 0.005);
  const start = Math.max(1, candles.length - period);
  let trSum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
    trSum += tr;
    count += 1;
  }
  return count > 0 ? trSum / count : candles[candles.length - 1].close * 0.01;
}

interface PivotCandidate {
  index: number;
  price: number;
  kind: 'low' | 'high';
}

function findPivots(candles: Candle[], window: number): PivotCandidate[] {
  const pivots: PivotCandidate[] = [];
  if (candles.length < window * 2 + 1) return pivots;

  for (let i = window; i < candles.length - window; i++) {
    let isLow = true;
    let isHigh = true;
    for (let j = i - window; j <= i + window; j++) {
      if (j === i) continue;
      if (candles[j].low < candles[i].low) isLow = false;
      if (candles[j].high > candles[i].high) isHigh = false;
      if (!isLow && !isHigh) break;
    }
    if (isLow) pivots.push({ index: i, price: candles[i].low, kind: 'low' });
    if (isHigh) pivots.push({ index: i, price: candles[i].high, kind: 'high' });
  }
  return pivots;
}

function countZoneTouches(candles: Candle[], level: number, tol: number): number {
  let touches = 0;
  let lastTouchIdx = -99;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const nearLevel = c.low <= level + tol && c.high >= level - tol;
    if (nearLevel && i - lastTouchIdx >= 3) {
      touches += 1;
      lastTouchIdx = i;
    }
  }
  return touches;
}

export function analyzePriceAction(candles: Candle[]): PriceActionAnalysis {
  if (candles.length === 0) {
    return {
      ema20: [],
      ema50: [],
      atr: 0,
      trendBias: 'Neutral',
      structureLabel: 'Waiting for data',
      trendSummary: 'Not enough candles loaded yet to detect Support, Resistance, or Price Action signals.',
      supports: [],
      resistances: [],
      signals: [],
      latestSignal: null,
    };
  }

  const closes = candles.map((c) => c.close);
  const ema20 = computeEmaSeries(closes, 20);
  const ema50 = computeEmaSeries(closes, 50);
  const atr = Math.max(computeAtr(candles, 14), closes[closes.length - 1] * 0.002);
  const latestClose = closes[closes.length - 1];
  const latestEma20 = ema20[ema20.length - 1];
  const latestEma50 = ema50[ema50.length - 1];

  const pivotWin = candles.length >= 90 ? 3 : 2;
  const pivots = findPivots(candles, pivotWin);
  const swingLows = pivots.filter((p) => p.kind === 'low');
  const swingHighs = pivots.filter((p) => p.kind === 'high');

  // 1. Market Structure & Multi-EMA Trend
  let structureLabel = 'Consolidation / Range';
  let trendBias: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';

  const lastTwoHighs = swingHighs.slice(-2);
  const lastTwoLows = swingLows.slice(-2);
  const hh = lastTwoHighs.length === 2 && lastTwoHighs[1].price > lastTwoHighs[0].price;
  const lh = lastTwoHighs.length === 2 && lastTwoHighs[1].price < lastTwoHighs[0].price;
  const hl = lastTwoLows.length === 2 && lastTwoLows[1].price > lastTwoLows[0].price;
  const ll = lastTwoLows.length === 2 && lastTwoLows[1].price < lastTwoLows[0].price;

  if ((hh && hl) || (latestClose > latestEma20 && latestEma20 > latestEma50 && (hh || hl))) {
    trendBias = 'Bullish';
    structureLabel = hh && hl ? 'Uptrend (Higher Highs & Higher Lows)' : 'Bullish Trend (Above EMA 20 & 50)';
  } else if ((lh && ll) || (latestClose < latestEma20 && latestEma20 < latestEma50 && (lh || ll))) {
    trendBias = 'Bearish';
    structureLabel = lh && ll ? 'Downtrend (Lower Highs & Lower Lows)' : 'Bearish Trend (Below EMA 20 & 50)';
  } else if (latestClose > latestEma20 && latestClose > latestEma50) {
    trendBias = 'Bullish';
    structureLabel = 'Emerging Uptrend (Price > EMA 20/50)';
  } else if (latestClose < latestEma20 && latestClose < latestEma50) {
    trendBias = 'Bearish';
    structureLabel = 'Emerging Downtrend (Price < EMA 20/50)';
  } else {
    trendBias = 'Neutral';
    structureLabel = 'Range-Bound / Sideways Structure';
  }

  // 2. Cluster Pivot Levels into Dynamic Support & Resistance Zones
  const clusterTol = Math.max(atr * 0.9, latestClose * 0.0065);
  const bandHalf = Math.max(atr * 0.25, latestClose * 0.0018);

  const clusters: Array<{ prices: number[]; lastIdx: number; score: number }> = [];
  for (const pv of pivots) {
    const recencyWeight = 1 + pv.index / Math.max(candles.length, 1);
    const match = clusters.find(
      (cl) => Math.abs(cl.prices.reduce((a, b) => a + b, 0) / cl.prices.length - pv.price) <= clusterTol,
    );
    if (match) {
      match.prices.push(pv.price);
      match.lastIdx = Math.max(match.lastIdx, pv.index);
      match.score += recencyWeight;
    } else {
      clusters.push({ prices: [pv.price], lastIdx: pv.index, score: recencyWeight });
    }
  }

  const scoredZones = clusters.map((cl) => {
    const mean = cl.prices.reduce((a, b) => a + b, 0) / cl.prices.length;
    const touches = Math.max(cl.prices.length, countZoneTouches(candles, mean, bandHalf * 1.4));
    return {
      price: roundAdaptive(mean),
      touches,
      lastIdx: cl.lastIdx,
      score: cl.score + touches * 0.9,
    };
  });

  // Fallback min/max boundaries if price broke all historical pivots
  let windowMin = Infinity;
  let windowMax = -Infinity;
  for (const c of candles) {
    if (c.low < windowMin) windowMin = c.low;
    if (c.high > windowMax) windowMax = c.high;
  }

  const supportCandidates = scoredZones
    .filter((z) => z.price <= latestClose * 1.0015)
    .sort((a, b) => b.price - a.price);

  const resistanceCandidates = scoredZones
    .filter((z) => z.price >= latestClose * 0.9985)
    .sort((a, b) => a.price - b.price);

  const pickDistinct = (
    candidates: typeof scoredZones,
    minGap: number,
  ): typeof scoredZones => {
    const picked: typeof scoredZones = [];
    // Sort nearby candidates slightly favoring major multi-touch zones while keeping nearest level accessible
    for (const cand of candidates) {
      if (picked.every((p) => Math.abs(p.price - cand.price) >= minGap)) {
        picked.push(cand);
      }
      if (picked.length >= 2) break;
    }
    return picked;
  };

  let pickedSupports = pickDistinct(supportCandidates, clusterTol * 1.15);
  if (pickedSupports.length === 0 && Number.isFinite(windowMin)) {
    pickedSupports = [{ price: roundAdaptive(windowMin), touches: 1, lastIdx: 0, score: 1 }];
  }

  let pickedResistances = pickDistinct(resistanceCandidates, clusterTol * 1.15);
  if (pickedResistances.length === 0 && Number.isFinite(windowMax)) {
    pickedResistances = [{ price: roundAdaptive(windowMax), touches: 1, lastIdx: 0, score: 1 }];
  }

  const supports: SupportResistanceZone[] = pickedSupports.map((z, idx) => ({
    id: `S${idx + 1}`,
    label: `S${idx + 1}`,
    kind: 'support',
    price: z.price,
    bandLow: roundAdaptive(z.price - bandHalf),
    bandHigh: roundAdaptive(z.price + bandHalf),
    touches: z.touches,
    strength: z.touches >= 3 ? 'Major' : 'Moderate',
  }));

  const resistances: SupportResistanceZone[] = pickedResistances.map((z, idx) => ({
    id: `R${idx + 1}`,
    label: `R${idx + 1}`,
    kind: 'resistance',
    price: z.price,
    bandLow: roundAdaptive(z.price - bandHalf),
    bandHigh: roundAdaptive(z.price + bandHalf),
    touches: z.touches,
    strength: z.touches >= 3 ? 'Major' : 'Moderate',
  }));

  // 3. Trend-Aligned Price Action Signals (Zero Look-Ahead across bars)
  const signals: PriceActionSignal[] = [];
  let lastBuyIdx = -10;
  let lastSellIdx = -10;

  const startBar = Math.max(6, pivotWin + 3);
  for (let i = startBar; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const barRange = Math.max(c.high - c.low, latestClose * 1e-6);
    const body = Math.abs(c.close - c.open);
    const upperWick = c.high - Math.max(c.open, c.close);
    const lowerWick = Math.min(c.open, c.close) - c.low;
    const isBullBar = c.close > c.open;
    const isBearBar = c.close < c.open;

    const e20 = ema20[i];
    const e50 = ema50[i];
    const localTrend: 'Bullish' | 'Bearish' | 'Neutral' =
      c.close > e20 && e20 >= e50
        ? 'Bullish'
        : c.close < e20 && e20 <= e50
          ? 'Bearish'
          : 'Neutral';

    // Only use pivots confirmed BEFORE bar i
    const confirmedBefore = pivots.filter((p) => p.index <= i - pivotWin - 1 && p.index >= i - 45);
    const localLows = confirmedBefore.filter((p) => p.kind === 'low' && p.price <= c.high);
    const localHighs = confirmedBefore.filter((p) => p.kind === 'high' && p.price >= c.low);

    const nearestSupport =
      localLows.length > 0
        ? localLows.reduce((best, cur) =>
            Math.abs(cur.price - c.low) < Math.abs(best.price - c.low) ? cur : best,
          ).price
        : supports[0]?.price;

    const nearestResistance =
      localHighs.length > 0
        ? localHighs.reduce((best, cur) =>
            Math.abs(cur.price - c.high) < Math.abs(best.price - c.high) ? cur : best,
          ).price
        : resistances[0]?.price;

    const tolBar = Math.max(atr * 0.75, c.close * 0.005);
    const nearSupport = nearestSupport !== undefined && Math.abs(c.low - nearestSupport) <= tolBar;
    const nearResistance = nearestResistance !== undefined && Math.abs(c.high - nearestResistance) <= tolBar;
    const nearEma20 = Math.abs(c.low - e20) <= tolBar || Math.abs(c.high - e20) <= tolBar;

    // --- BUY Signal Checks ---
    if (i - lastBuyIdx >= 5) {
      const bullContext = localTrend === 'Bullish' || c.close >= e50 * 0.996;
      const isHammer =
        lowerWick >= body * 1.65 &&
        lowerWick >= barRange * 0.44 &&
        c.close >= c.low + barRange * 0.56 &&
        nearSupport;
      const isBullEngulfing =
        isBullBar &&
        prev.close < prev.open &&
        c.close >= prev.open &&
        c.open <= prev.close &&
        body >= barRange * 0.42 &&
        (nearSupport || nearEma20) &&
        bullContext;
      const isResBreakout =
        nearestResistance !== undefined &&
        prev.close <= nearestResistance &&
        c.close > nearestResistance &&
        isBullBar &&
        body >= barRange * 0.48 &&
        c.close > e20;

      if (isResBreakout) {
        const sl = roundAdaptive(Math.min(c.low, c.close - atr * 1.1));
        const risk = Math.max(c.close - sl, atr * 0.5);
        signals.push({
          index: i,
          timestamp: c.timestamp,
          side: 'BUY',
          pattern: 'Resistance Breakout',
          price: roundAdaptive(c.close),
          stopLoss: sl,
          targetPrice: roundAdaptive(c.close + risk * 2),
          trendAtSignal: localTrend,
          reason: `Bullish close above ${formatAssetPrice(nearestResistance!, '')} resistance while holding above EMA20 (${formatAssetPrice(e20, '')}).`,
        });
        lastBuyIdx = i;
      } else if (isHammer) {
        const sl = roundAdaptive(c.low - atr * 0.35);
        const risk = Math.max(c.close - sl, atr * 0.5);
        signals.push({
          index: i,
          timestamp: c.timestamp,
          side: 'BUY',
          pattern: 'Pin Bar at Support',
          price: roundAdaptive(c.close),
          stopLoss: sl,
          targetPrice: roundAdaptive(
            nearestResistance && nearestResistance > c.close + risk * 1.2
              ? nearestResistance
              : c.close + risk * 2,
          ),
          trendAtSignal: localTrend,
          reason: `Long lower wick swept ${nearestSupport !== undefined ? formatAssetPrice(nearestSupport, '') : 'support'} and buyers pushed close back into the upper half.`,
        });
        lastBuyIdx = i;
      } else if (isBullEngulfing) {
        const sl = roundAdaptive(Math.min(c.low, prev.low) - atr * 0.25);
        const risk = Math.max(c.close - sl, atr * 0.5);
        signals.push({
          index: i,
          timestamp: c.timestamp,
          side: 'BUY',
          pattern: 'Bullish Engulfing',
          price: roundAdaptive(c.close),
          stopLoss: sl,
          targetPrice: roundAdaptive(
            nearestResistance && nearestResistance > c.close + risk * 1.2
              ? nearestResistance
              : c.close + risk * 2,
          ),
          trendAtSignal: localTrend,
          reason: `Bullish engulfing bar absorbed prior selling near ${nearSupport ? 'key support' : 'EMA20 trend support'}.`,
        });
        lastBuyIdx = i;
      }
    }

    // --- SELL Signal Checks ---
    if (i - lastSellIdx >= 5 && i !== lastBuyIdx) {
      const bearContext = localTrend === 'Bearish' || c.close <= e50 * 1.004;
      const isShootingStar =
        upperWick >= body * 1.65 &&
        upperWick >= barRange * 0.44 &&
        c.close <= c.low + barRange * 0.44 &&
        nearResistance;
      const isBearEngulfing =
        isBearBar &&
        prev.close > prev.open &&
        c.close <= prev.open &&
        c.open >= prev.close &&
        body >= barRange * 0.42 &&
        (nearResistance || nearEma20) &&
        bearContext;
      const isSupBreakdown =
        nearestSupport !== undefined &&
        prev.close >= nearestSupport &&
        c.close < nearestSupport &&
        isBearBar &&
        body >= barRange * 0.48 &&
        c.close < e20;

      if (isSupBreakdown) {
        const sl = roundAdaptive(Math.max(c.high, c.close + atr * 1.1));
        const risk = Math.max(sl - c.close, atr * 0.5);
        signals.push({
          index: i,
          timestamp: c.timestamp,
          side: 'SELL',
          pattern: 'Support Breakdown',
          price: roundAdaptive(c.close),
          stopLoss: sl,
          targetPrice: roundAdaptive(Math.max(0.000001, c.close - risk * 2)),
          trendAtSignal: localTrend,
          reason: `Bearish close broke below ${formatAssetPrice(nearestSupport!, '')} support under the falling EMA20 (${formatAssetPrice(e20, '')}).`,
        });
        lastSellIdx = i;
      } else if (isShootingStar) {
        const sl = roundAdaptive(c.high + atr * 0.35);
        const risk = Math.max(sl - c.close, atr * 0.5);
        signals.push({
          index: i,
          timestamp: c.timestamp,
          side: 'SELL',
          pattern: 'Shooting Star at Resistance',
          price: roundAdaptive(c.close),
          stopLoss: sl,
          targetPrice: roundAdaptive(
            nearestSupport && nearestSupport < c.close - risk * 1.2
              ? nearestSupport
              : Math.max(0.000001, c.close - risk * 2),
          ),
          trendAtSignal: localTrend,
          reason: `Upper wick rejected ${nearestResistance !== undefined ? formatAssetPrice(nearestResistance, '') : 'resistance'} and sellers forced a weak close.`,
        });
        lastSellIdx = i;
      } else if (isBearEngulfing) {
        const sl = roundAdaptive(Math.max(c.high, prev.high) + atr * 0.25);
        const risk = Math.max(sl - c.close, atr * 0.5);
        signals.push({
          index: i,
          timestamp: c.timestamp,
          side: 'SELL',
          pattern: 'Bearish Engulfing',
          price: roundAdaptive(c.close),
          stopLoss: sl,
          targetPrice: roundAdaptive(
            nearestSupport && nearestSupport < c.close - risk * 1.2
              ? nearestSupport
              : Math.max(0.000001, c.close - risk * 2),
          ),
          trendAtSignal: localTrend,
          reason: `Bearish engulfing bar rejected ${nearResistance ? 'overhead resistance' : 'EMA20 dynamic resistance'} in a weak trend.`,
        });
        lastSellIdx = i;
      }
    }
  }

  const latestSignal = signals.length > 0 ? signals[signals.length - 1] : null;
  const s1Txt = supports[0] ? `S1 ${formatAssetPrice(supports[0].price, '')}` : 'none';
  const r1Txt = resistances[0] ? `R1 ${formatAssetPrice(resistances[0].price, '')}` : 'none';
  const trendSummary = `${structureLabel} · Nearest ${s1Txt} / ${r1Txt}.`;

  return {
    ema20,
    ema50,
    atr: roundAdaptive(atr),
    trendBias,
    structureLabel,
    trendSummary,
    supports,
    resistances,
    signals,
    latestSignal,
  };
}
