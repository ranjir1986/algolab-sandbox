export interface Candle {
  index: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SwingPoint {
  index: number;
  price: number;
}

export interface TradeSignalMeta {
  // Strategy A metadata
  prevHighestHigh?: number;
  prevAvgVolume?: number;
  currentVolume?: number;
  lookback?: number;
  // Strategy B metadata
  swingLowsUsed?: SwingPoint[];
  slope?: number;
  intercept?: number;
  trendlineAtEntry?: number;
  swingHighPrice?: number;
  entryOpen?: number;
}

export interface TradeRecord {
  id: number;
  strategy: 'Strategy A (Breakout)' | 'Strategy B (Trendline)';
  side: 'LONG' | 'SHORT';
  entryIndex: number;
  exitIndex: number;
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  exitPrice: number;
  result: 'WIN' | 'LOSS' | 'END_EXIT';
  rGained: number;
  meta: TradeSignalMeta;
}

export interface EquityPoint {
  index: number;
  timestamp: string;
  btcClose: number;
  balanceUsd: number;
  cumulativeR: number;
}

export type MarketId = 'indian' | 'gold' | 'crypto';
export type TimeframeId = '5m' | '15m' | '1h' | '4h' | '1d';
export type HistorySpanId = '3y' | '2y' | '1y' | '6m' | '600b';

export const HISTORY_SPAN_CONFIG: Record<
  HistorySpanId,
  { id: HistorySpanId; label: string; shortLabel: string; days: number | null }
> = {
  '3y': { id: '3y', label: '3 Years Back', shortLabel: '3Y', days: 1095 },
  '2y': { id: '2y', label: '2 Years Back', shortLabel: '2Y', days: 730 },
  '1y': { id: '1y', label: '1 Year Back', shortLabel: '1Y', days: 365 },
  '6m': { id: '6m', label: '6 Months Back', shortLabel: '6M', days: 180 },
  '600b': { id: '600b', label: '600 Bars', shortLabel: '600B', days: null },
};

export const TIMEFRAME_CONFIG: Record<
  TimeframeId,
  { id: TimeframeId; label: string; minutes: number }
> = {
  '5m': { id: '5m', label: '5 min', minutes: 5 },
  '15m': { id: '15m', label: '15 min', minutes: 15 },
  '1h': { id: '1h', label: '1 hour', minutes: 60 },
  '4h': { id: '4h', label: '4 hrs', minutes: 240 },
  '1d': { id: '1d', label: '1 day', minutes: 1440 },
};

export const MAX_MOCK_CANDLES = 30000;

export function getCandleCountForSpan(
  timeframe: TimeframeId,
  span: HistorySpanId,
): number {
  const days = HISTORY_SPAN_CONFIG[span].days;
  if (days === null) return 600;
  const barMinutes = TIMEFRAME_CONFIG[timeframe].minutes;
  const bars = Math.round((days * 24 * 60) / barMinutes);
  return Math.min(Math.max(bars, 200), MAX_MOCK_CANDLES);
}

export interface MarketPreset {
  id: MarketId;
  tabLabel: string;
  symbol: string;
  exchangeNote: string;
  currencySymbol: string;
  currencyCode: string;
  volumeUnit: string;
  startPrice: number;
  initialBalance: number;
  riskPerTrade: number;
  volatility: number;
  trendDrift: number;
  volMin: number;
  volMax: number;
}

export const MARKET_PRESETS: Record<MarketId, MarketPreset> = {
  indian: {
    id: 'indian',
    tabLabel: 'Indian Market',
    symbol: 'NIFTY 50',
    exchangeNote: 'Mock NSE Index Candles',
    currencySymbol: '₹',
    currencyCode: 'INR',
    volumeUnit: 'lots',
    startPrice: 24200,
    initialBalance: 100000,
    riskPerTrade: 1000,
    volatility: 0.0034,
    trendDrift: 0.001,
    volMin: 4000,
    volMax: 9000,
  },
  gold: {
    id: 'gold',
    tabLabel: 'Gold (XAU/USD)',
    symbol: 'XAU/USD',
    exchangeNote: 'Mock Spot Gold Candles',
    currencySymbol: '$',
    currencyCode: 'USD',
    volumeUnit: 'oz',
    startPrice: 2650,
    initialBalance: 10000,
    riskPerTrade: 100,
    volatility: 0.0038,
    trendDrift: 0.0011,
    volMin: 1200,
    volMax: 2800,
  },
  crypto: {
    id: 'crypto',
    tabLabel: 'Crypto (BTC/USDT)',
    symbol: 'BTC/USDT',
    exchangeNote: 'Mock Crypto Candles',
    currencySymbol: '$',
    currencyCode: 'USD',
    volumeUnit: 'BTC',
    startPrice: 60000,
    initialBalance: 10000,
    riskPerTrade: 100,
    volatility: 0.0055,
    trendDrift: 0.0014,
    volMin: 700,
    volMax: 1300,
  },
};

export interface SimulationParams {
  market: MarketId;
  timeframe: TimeframeId;
  historySpan: HistorySpanId;
  numCandles: number;
  startPrice: number;
  seed: number;
  initialBalance: number;
  riskPerTradeUsd: number;
  enableStrategyA: boolean;
  enableStrategyB: boolean;
  lookbackA: number;
  volumeMultiplierA: number;
  numSwingLowsB: number;
  swingWindowB: number;
}

export interface BacktestOutput {
  candles: Candle[];
  trades: TradeRecord[];
  equityCurve: EquityPoint[];
  swingLows: SwingPoint[];
  swingHighs: SwingPoint[];
}

/**
 * Deterministic PRNG (Mulberry32) so any chosen seed always produces
 * the exact same mock market candles.
 */
function createSeededRng(seed: number) {
  let state = (Math.floor(seed) >>> 0) || 1;

  function nextFloat(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function nextNormal(mean = 0, std = 1): number {
    const u1 = Math.max(nextFloat(), 1e-12);
    const u2 = nextFloat();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + z * std;
  }

  function nextUniform(min: number, max: number): number {
    return min + nextFloat() * (max - min);
  }

  return { nextNormal, nextUniform };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatUtcBar(startMs: number, barOffset: number, barMinutes: number): string {
  const d = new Date(startMs + barOffset * barMinutes * 60 * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

/**
 * Generates realistic fake OHLCV candles for 5m, 15m, 1h, 4h, or 1d anchored
 * backwards from 2026-12-04 so 3-year tests span 2023-12-05 -> 2026-12-04.
 */
export function generateMockOhlcv(
  numCandles = 6570,
  startPrice = 60000,
  seed = 42,
  market: MarketId = 'crypto',
  timeframe: TimeframeId = '4h',
): Candle[] {
  const preset = MARKET_PRESETS[market];
  const barMinutes = TIMEFRAME_CONFIG[timeframe].minutes;
  const tfScale = Math.sqrt(barMinutes / 60);
  const barVol = preset.volatility * tfScale;
  const barDrift = preset.trendDrift * tfScale;
  const volFactor = Math.max(0.25, barMinutes / 60);

  const rng = createSeededRng(seed);
  const endMs = Date.UTC(2026, 11, 4, 0, 0, 0);
  const startMs = endMs - Math.max(numCandles - 1, 0) * barMinutes * 60 * 1000;
  const candles: Candle[] = new Array(numCandles);
  let currentPrice = startPrice;
  const waveCycles = Math.max(6, Math.round((numCandles * barMinutes) / (60 * 100)));

  for (let i = 0; i < numCandles; i++) {
    const phase = (i / Math.max(numCandles - 1, 1)) * waveCycles * Math.PI;
    const trendDrift = barDrift * Math.sin(phase);
    const randomNoise = rng.nextNormal(0, barVol);
    const ret = trendDrift + randomNoise;

    const openPrice = currentPrice;
    const closePrice = openPrice * (1 + ret);
    const wickScale = barVol * 0.45;
    const wickUp = Math.abs(rng.nextNormal(0, wickScale)) * openPrice;
    const wickDown = Math.abs(rng.nextNormal(0, wickScale)) * openPrice;

    const highPrice = Math.max(openPrice, closePrice) + wickUp;
    const lowPrice = Math.max(1, Math.min(openPrice, closePrice) - wickDown);

    const baseVolume = rng.nextUniform(preset.volMin * volFactor, preset.volMax * volFactor);
    const moveBoost = 1 + (Math.abs(ret) / Math.max(barVol, 1e-6)) * 0.85;
    const volume = baseVolume * moveBoost;

    candles[i] = {
      index: i,
      timestamp: formatUtcBar(startMs, i, barMinutes),
      open: round2(openPrice),
      high: round2(highPrice),
      low: round2(lowPrice),
      close: round2(closePrice),
      volume: round2(volume),
    };

    currentPrice = closePrice;
  }

  return candles;
}

function isSwingLowAt(candles: Candle[], j: number, window: number): boolean {
  const centerLow = candles[j].low;
  for (let k = j - window; k <= j + window; k++) {
    if (k !== j && candles[k].low <= centerLow) {
      return false;
    }
  }
  return true;
}

function isSwingHighAt(candles: Candle[], j: number, window: number): boolean {
  const centerHigh = candles[j].high;
  for (let k = j - window; k <= j + window; k++) {
    if (k !== j && candles[k].high >= centerHigh) {
      return false;
    }
  }
  return true;
}

/**
 * Finds confirmed swing lows up to (currentIndex - window) so there is zero look-ahead bias.
 */
export function findSwingLows(
  candles: Candle[],
  currentIndex: number,
  window = 3,
): SwingPoint[] {
  const result: SwingPoint[] = [];
  const lastCheckable = currentIndex - window;
  if (lastCheckable < window) return result;

  for (let j = window; j <= lastCheckable; j++) {
    if (isSwingLowAt(candles, j, window)) {
      result.push({ index: j, price: candles[j].low });
    }
  }
  return result;
}

/**
 * Finds confirmed swing highs up to (currentIndex - window) so there is zero look-ahead bias.
 */
export function findSwingHighs(
  candles: Candle[],
  currentIndex: number,
  window = 3,
): SwingPoint[] {
  const result: SwingPoint[] = [];
  const lastCheckable = currentIndex - window;
  if (lastCheckable < window) return result;

  for (let j = window; j <= lastCheckable; j++) {
    if (isSwingHighAt(candles, j, window)) {
      result.push({ index: j, price: candles[j].high });
    }
  }
  return result;
}

/**
 * Ordinary least-squares linear regression (matches numpy.polyfit(x, y, 1)).
 */
function fitLinearTrendline(points: SwingPoint[]): { slope: number; intercept: number } {
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (const pt of points) {
    sumX += pt.index;
    sumY += pt.price;
    sumXY += pt.index * pt.price;
    sumXX += pt.index * pt.index;
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n };
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return { slope, intercept };
}

interface PendingTrade {
  strategy: 'Strategy A (Breakout)' | 'Strategy B (Trendline)';
  side: 'LONG' | 'SHORT';
  entryIndex: number;
  entryTime: string;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  meta: TradeSignalMeta;
}

function checkStrategyA(
  candles: Candle[],
  i: number,
  lookback: number,
  volumeMultiplier: number,
): PendingTrade | null {
  if (i < lookback) return null;

  let prevHighestHigh = -Infinity;
  let prevVolumeSum = 0;
  for (let k = i - lookback; k < i; k++) {
    if (candles[k].high > prevHighestHigh) {
      prevHighestHigh = candles[k].high;
    }
    prevVolumeSum += candles[k].volume;
  }
  const prevAvgVolume = prevVolumeSum / lookback;
  const current = candles[i];

  const priceBrokeOut = current.close > prevHighestHigh;
  const volumeConfirmed = current.volume > volumeMultiplier * prevAvgVolume;
  if (!priceBrokeOut || !volumeConfirmed) return null;

  const entryPrice = current.close;
  const stopLoss = current.low;
  const risk = entryPrice - stopLoss;
  if (risk <= 0) return null;

  const takeProfit = round2(entryPrice + risk * 2);

  return {
    strategy: 'Strategy A (Breakout)',
    side: 'LONG',
    entryIndex: i,
    entryTime: current.timestamp,
    entryPrice: round2(entryPrice),
    stopLoss: round2(stopLoss),
    takeProfit,
    meta: {
      prevHighestHigh: round2(prevHighestHigh),
      prevAvgVolume: round2(prevAvgVolume),
      currentVolume: round2(current.volume),
      lookback,
    },
  };
}

function checkStrategyB(
  candles: Candle[],
  i: number,
  numSwingLows: number,
  swingWindow: number,
  confirmedSwingLows: SwingPoint[],
  confirmedSwingHighs: SwingPoint[],
): PendingTrade | null {
  if (i < swingWindow * 2 + 1) return null;
  if (confirmedSwingLows.length < numSwingLows) return null;

  const recentLows = confirmedSwingLows.slice(-numSwingLows);
  const { slope, intercept } = fitLinearTrendline(recentLows);

  // Must be an uptrend line
  if (slope <= 0) return null;

  const trendlineNow = slope * i + intercept;
  const trendlinePrev = slope * (i - 1) + intercept;

  const current = candles[i];
  const prev = candles[i - 1];

  const closedBelowNow = current.close < trendlineNow;
  const wasAboveBefore = prev.close >= trendlinePrev;
  const isBearishCandle = current.close < current.open;

  if (!closedBelowNow || !wasAboveBefore || !isBearishCandle) return null;
  if (confirmedSwingHighs.length === 0) return null;

  const entryPrice = current.close;
  const stopLoss = confirmedSwingHighs[confirmedSwingHighs.length - 1].price;
  const risk = stopLoss - entryPrice;
  if (risk <= 0) return null;

  const takeProfit = round2(entryPrice - risk * 2);
  if (takeProfit <= 0) return null;

  return {
    strategy: 'Strategy B (Trendline)',
    side: 'SHORT',
    entryIndex: i,
    entryTime: current.timestamp,
    entryPrice: round2(entryPrice),
    stopLoss: round2(stopLoss),
    takeProfit,
    meta: {
      swingLowsUsed: recentLows,
      slope,
      intercept,
      trendlineAtEntry: round2(trendlineNow),
      swingHighPrice: round2(stopLoss),
      entryOpen: round2(current.open),
    },
  };
}

/**
 * Runs the full candle-by-candle backtest on any candle array (mock or real live feed)
 * up to `upToCandleIndex` (or all candles).
 */
export function runBacktest(
  params: SimulationParams,
  upToCandleIndex?: number,
): BacktestOutput {
  const allCandles = generateMockOhlcv(
    params.numCandles,
    params.startPrice,
    params.seed,
    params.market,
    params.timeframe,
  );
  return runBacktestOnCandles(allCandles, params, upToCandleIndex);
}

export function runBacktestOnCandles(
  sourceCandles: Candle[],
  params: SimulationParams,
  upToCandleIndex?: number,
): BacktestOutput {
  if (sourceCandles.length === 0) {
    return {
      candles: [],
      trades: [],
      equityCurve: [],
      swingLows: [],
      swingHighs: [],
    };
  }
  const limit =
    upToCandleIndex !== undefined
      ? Math.min(Math.max(upToCandleIndex + 1, 1), sourceCandles.length)
      : sourceCandles.length;
  const candles = sourceCandles.slice(0, limit);

  let openTrades: PendingTrade[] = [];
  const closedTrades: TradeRecord[] = [];
  const equityCurve: EquityPoint[] = new Array(candles.length);
  const confirmedSwingLows: SwingPoint[] = [];
  const confirmedSwingHighs: SwingPoint[] = [];

  let balance = params.initialBalance;
  let cumulativeR = 0;
  let nextTradeId = 1;

  for (let i = 0; i < candles.length; i++) {
    const candle = candles[i];

    // Incremental O(N) swing confirmation: bar j = i - swingWindowB just completed its right window
    const checkIdx = i - params.swingWindowB;
    if (checkIdx >= params.swingWindowB) {
      if (isSwingLowAt(candles, checkIdx, params.swingWindowB)) {
        confirmedSwingLows.push({ index: checkIdx, price: candles[checkIdx].low });
      }
      if (isSwingHighAt(candles, checkIdx, params.swingWindowB)) {
        confirmedSwingHighs.push({ index: checkIdx, price: candles[checkIdx].high });
      }
    }

    const stillOpen: PendingTrade[] = [];

    // Step 1: Check SL/TP hits on subsequent candles
    for (const trade of openTrades) {
      if (i <= trade.entryIndex) {
        stillOpen.push(trade);
        continue;
      }

      let exitPrice: number | null = null;
      let result: 'WIN' | 'LOSS' | null = null;
      let rGained = 0;

      if (trade.side === 'LONG') {
        const hitSl = candle.low <= trade.stopLoss;
        const hitTp = candle.high >= trade.takeProfit;
        if (hitSl) {
          exitPrice = trade.stopLoss;
          result = 'LOSS';
          rGained = -1;
        } else if (hitTp) {
          exitPrice = trade.takeProfit;
          result = 'WIN';
          rGained = 2;
        }
      } else {
        const hitSl = candle.high >= trade.stopLoss;
        const hitTp = candle.low <= trade.takeProfit;
        if (hitSl) {
          exitPrice = trade.stopLoss;
          result = 'LOSS';
          rGained = -1;
        } else if (hitTp) {
          exitPrice = trade.takeProfit;
          result = 'WIN';
          rGained = 2;
        }
      }

      if (result !== null && exitPrice !== null) {
        cumulativeR += rGained;
        balance += rGained * params.riskPerTradeUsd;
        closedTrades.push({
          id: nextTradeId++,
          strategy: trade.strategy,
          side: trade.side,
          entryIndex: trade.entryIndex,
          exitIndex: i,
          entryTime: trade.entryTime,
          exitTime: candle.timestamp,
          entryPrice: trade.entryPrice,
          stopLoss: trade.stopLoss,
          takeProfit: trade.takeProfit,
          exitPrice: round2(exitPrice),
          result,
          rGained: round2(rGained),
          meta: trade.meta,
        });
      } else {
        stillOpen.push(trade);
      }
    }

    openTrades = stillOpen;

    // Step 2: Check Strategy A & Strategy B signals at candle close
    const activeStrategies = new Set(openTrades.map((t) => t.strategy));

    if (params.enableStrategyA && !activeStrategies.has('Strategy A (Breakout)')) {
      const sigA = checkStrategyA(
        candles,
        i,
        params.lookbackA,
        params.volumeMultiplierA,
      );
      if (sigA) openTrades.push(sigA);
    }

    if (params.enableStrategyB && !activeStrategies.has('Strategy B (Trendline)')) {
      const sigB = checkStrategyB(
        candles,
        i,
        params.numSwingLowsB,
        params.swingWindowB,
        confirmedSwingLows,
        confirmedSwingHighs,
      );
      if (sigB) openTrades.push(sigB);
    }

    equityCurve[i] = {
      index: i,
      timestamp: candle.timestamp,
      btcClose: candle.close,
      balanceUsd: round2(balance),
      cumulativeR: round2(cumulativeR),
    };
  }

  // Close any lingering open trades at final close
  if (openTrades.length > 0) {
    const last = candles[candles.length - 1];
    for (const trade of openTrades) {
      const risk =
        trade.side === 'LONG'
          ? trade.entryPrice - trade.stopLoss
          : trade.stopLoss - trade.entryPrice;
      const rGained =
        trade.side === 'LONG'
          ? (last.close - trade.entryPrice) / risk
          : (trade.entryPrice - last.close) / risk;
      cumulativeR += rGained;
      balance += rGained * params.riskPerTradeUsd;
      closedTrades.push({
        id: nextTradeId++,
        strategy: trade.strategy,
        side: trade.side,
        entryIndex: trade.entryIndex,
        exitIndex: last.index,
        entryTime: trade.entryTime,
        exitTime: last.timestamp,
        entryPrice: trade.entryPrice,
        stopLoss: trade.stopLoss,
        takeProfit: trade.takeProfit,
        exitPrice: round2(last.close),
        result: 'END_EXIT',
        rGained: round2(rGained),
        meta: trade.meta,
      });
    }
    equityCurve[equityCurve.length - 1].balanceUsd = round2(balance);
    equityCurve[equityCurve.length - 1].cumulativeR = round2(cumulativeR);
  }

  return {
    candles,
    trades: closedTrades,
    equityCurve,
    swingLows: confirmedSwingLows,
    swingHighs: confirmedSwingHighs,
  };
}
