import { Candle } from './backtestEngine';

export type ProbabilityAssetClass = 'crypto' | 'indian_stock' | 'forex';
export type ProbabilityHorizonId = '1h' | '4h' | '1D' | '1W';

export interface ProbabilitySymbolOption {
  symbol: string;
  name: string;
  assetClass: ProbabilityAssetClass;
  sourceName: 'Coinbase' | 'Screener.in' | 'MEXC Spot' | 'Yahoo Finance FX';
  currencySymbol: string;
  cadenceLabel: string;
  allowedHorizons: ProbabilityHorizonId[];
}

export const PROBABILITY_SYMBOLS: ProbabilitySymbolOption[] = [
  {
    symbol: 'BTC-USD',
    name: 'Bitcoin (BTC-USD)',
    assetClass: 'crypto',
    sourceName: 'Coinbase',
    currencySymbol: '$',
    cadenceLabel: '24/7 Crypto Market',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'ETH-USD',
    name: 'Ethereum (ETH-USD)',
    assetClass: 'crypto',
    sourceName: 'Coinbase',
    currencySymbol: '$',
    cadenceLabel: '24/7 Crypto Market',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'SOL-USD',
    name: 'Solana (SOL-USD)',
    assetClass: 'crypto',
    sourceName: 'Coinbase',
    currencySymbol: '$',
    cadenceLabel: '24/7 Crypto Market',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'XRP-USD',
    name: 'Ripple (XRP-USD)',
    assetClass: 'crypto',
    sourceName: 'Coinbase',
    currencySymbol: '$',
    cadenceLabel: '24/7 Crypto Market',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'RIVERUSDT',
    name: 'River (RIVER/USDT)',
    assetClass: 'crypto',
    sourceName: 'MEXC Spot',
    currencySymbol: '$',
    cadenceLabel: '24/7 Crypto Market',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'DOGE-USD',
    name: 'Dogecoin (DOGE-USD)',
    assetClass: 'crypto',
    sourceName: 'Coinbase',
    currencySymbol: '$',
    cadenceLabel: '24/7 Crypto Market',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'USD/JPY',
    name: 'US Dollar / Japanese Yen',
    assetClass: 'forex',
    sourceName: 'Yahoo Finance FX',
    currencySymbol: '¥',
    cadenceLabel: '24/5 Global Forex',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'USD/GBP',
    name: 'US Dollar / British Pound',
    assetClass: 'forex',
    sourceName: 'Yahoo Finance FX',
    currencySymbol: '£',
    cadenceLabel: '24/5 Global Forex',
    allowedHorizons: ['1h', '4h', '1D', '1W'],
  },
  {
    symbol: 'ETERNAL',
    name: 'Eternal Ltd (formerly Zomato · NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'SUZLON',
    name: 'Suzlon Energy (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'YESBANK',
    name: 'Yes Bank (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'IDEA',
    name: 'Vodafone Idea (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'NHPC',
    name: 'NHPC Ltd (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'IRFC',
    name: 'IRFC (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'RELIANCE',
    name: 'Reliance Industries (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'TCS',
    name: 'Tata Consultancy Services (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'INFY',
    name: 'Infosys (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'HDFCBANK',
    name: 'HDFC Bank (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
  {
    symbol: 'ICICIBANK',
    name: 'ICICI Bank (NSE)',
    assetClass: 'indian_stock',
    sourceName: 'Screener.in',
    currencySymbol: '₹',
    cadenceLabel: 'Daily / end-of-day',
    allowedHorizons: ['1D', '1W'],
  },
];

export interface HorizonSpec {
  id: ProbabilityHorizonId;
  interval: '1h' | '4h' | '1d';
  lookAheadPeriods: number;
  label: string;
}

export function getHorizonSpec(
  assetClass: ProbabilityAssetClass,
  horizonId: ProbabilityHorizonId,
): HorizonSpec {
  if (assetClass === 'indian_stock') {
    if (horizonId === '1W') {
      return {
        id: '1W',
        interval: '1d',
        lookAheadPeriods: 5,
        label: '1W (5 trading days ahead)',
      };
    }
    return {
      id: '1D',
      interval: '1d',
      lookAheadPeriods: 1,
      label: '1D (1 trading day ahead)',
    };
  }

  if (assetClass === 'forex') {
    switch (horizonId) {
      case '1h':
        return { id: '1h', interval: '1h', lookAheadPeriods: 1, label: '1h (1 hour ahead)' };
      case '4h':
        return { id: '4h', interval: '4h', lookAheadPeriods: 1, label: '4h (4 hours ahead)' };
      case '1W':
        return { id: '1W', interval: '1d', lookAheadPeriods: 5, label: '1W (5 FX trading days ahead)' };
      case '1D':
      default:
        return { id: '1D', interval: '1d', lookAheadPeriods: 1, label: '1D (1 trading day ahead)' };
    }
  }

  switch (horizonId) {
    case '1h':
      return { id: '1h', interval: '1h', lookAheadPeriods: 1, label: '1h (1 hour ahead)' };
    case '4h':
      return { id: '4h', interval: '4h', lookAheadPeriods: 1, label: '4h (4 hours ahead)' };
    case '1W':
      return { id: '1W', interval: '1d', lookAheadPeriods: 7, label: '1W (7 days ahead, 24/7)' };
    case '1D':
    default:
      return { id: '1D', interval: '1d', lookAheadPeriods: 1, label: '1D (24 hours ahead, 24/7)' };
  }
}

export interface HistogramBin {
  minPct: number;
  maxPct: number;
  midPct: number;
  count: number;
  hasMedian: boolean;
  isPositive: boolean;
}

export interface ScenarioRow {
  tier: 'Bullish' | 'Base' | 'Bearish';
  probabilityPct: number;
  expectedMovePct: number;
  targetLow: number;
  targetHigh: number;
  summary: string;
}

export interface ProbabilityAnalysis {
  sampleSize: number;
  smallSampleWarning: boolean;
  currentPrice: number;
  probUpPct: number;
  probDownPct: number;
  averagePct: number;
  medianPct: number;
  p25Pct: number;
  p75Pct: number;
  maxUpPct: number;
  maxDownPct: number;
  histogramBins: HistogramBin[];
  scenarios: ScenarioRow[];
}

export interface ScreenerFundamentals {
  companyId: string;
  name: string;
  marketCap?: string;
  stockPe?: string;
  roe?: string;
  dma50?: number;
  dma200?: number;
}

export interface ProbabilityDatasetResponse {
  symbol: string;
  assetClass: ProbabilityAssetClass;
  source: 'Coinbase' | 'Screener.in';
  cadence: string;
  currencySymbol: string;
  status: 'live' | 'stale';
  timestamp: string;
  note?: string;
  fundamentals?: ScreenerFundamentals;
  budgetUsed?: number;
  dailyBudgetMax?: number;
  candles: Candle[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

/**
 * Pure empirical historical frequency calculation.
 * Zero neural nets, zero forecasting tricks — counts exact historical N-period moves.
 */
export function computeProbabilityAnalysis(
  candles: Candle[],
  lookAheadPeriods: number,
  livePriceOverride?: number | null,
): ProbabilityAnalysis {
  if (candles.length <= lookAheadPeriods) {
    const fallbackPrice = livePriceOverride ?? candles[candles.length - 1]?.close ?? 0;
    return {
      sampleSize: 0,
      smallSampleWarning: true,
      currentPrice: round2(fallbackPrice),
      probUpPct: 50,
      probDownPct: 50,
      averagePct: 0,
      medianPct: 0,
      p25Pct: 0,
      p75Pct: 0,
      maxUpPct: 0,
      maxDownPct: 0,
      histogramBins: [],
      scenarios: [],
    };
  }

  const returns: number[] = [];
  let upCount = 0;

  for (let i = 0; i < candles.length - lookAheadPeriods; i++) {
    const startClose = candles[i].close;
    const futureClose = candles[i + lookAheadPeriods].close;
    if (startClose <= 0) continue;
    const pctMove = ((futureClose - startClose) / startClose) * 100;
    returns.push(pctMove);
    if (pctMove > 0) upCount += 1;
  }

  const sampleSize = returns.length;
  const sorted = [...returns].sort((a, b) => a - b);
  const currentPrice = round2(livePriceOverride ?? candles[candles.length - 1].close);

  const probUpPct = sampleSize > 0 ? round2((upCount / sampleSize) * 100) : 50;
  const probDownPct = round2(100 - probUpPct);
  const averagePct =
    sampleSize > 0 ? round2(returns.reduce((acc, v) => acc + v, 0) / sampleSize) : 0;
  const medianPct = round2(percentile(sorted, 50));
  const p10Pct = round2(percentile(sorted, 10));
  const p25Pct = round2(percentile(sorted, 25));
  const p75Pct = round2(percentile(sorted, 75));
  const p90Pct = round2(percentile(sorted, 90));
  const maxDownPct = sampleSize > 0 ? round2(sorted[0]) : 0;
  const maxUpPct = sampleSize > 0 ? round2(sorted[sorted.length - 1]) : 0;

  // Build 12 clean histogram bins
  const binCount = 12;
  const minBound = maxDownPct;
  const maxBound = maxUpPct === minBound ? minBound + 1 : maxUpPct;
  const binWidth = (maxBound - minBound) / binCount;
  const histogramBins: HistogramBin[] = [];

  for (let b = 0; b < binCount; b++) {
    const bMin = minBound + b * binWidth;
    const bMax = b === binCount - 1 ? maxBound + 1e-6 : minBound + (b + 1) * binWidth;
    const count = returns.filter((r) => r >= bMin && r < bMax).length;
    const mid = round2((bMin + bMax) / 2);
    histogramBins.push({
      minPct: round2(bMin),
      maxPct: round2(bMax),
      midPct: mid,
      count,
      hasMedian: medianPct >= bMin && medianPct < bMax,
      isPositive: mid >= 0,
    });
  }

  // Empirical Scenario Buckets (Bullish top ~25%, Base middle ~50%, Bearish bottom ~25%)
  const bullBucket = returns.filter((r) => r >= p75Pct);
  const baseBucket = returns.filter((r) => r > p25Pct && r < p75Pct);
  const bearBucket = returns.filter((r) => r <= p25Pct);

  const bullProb = sampleSize > 0 ? round2((bullBucket.length / sampleSize) * 100) : 25;
  const bearProb = sampleSize > 0 ? round2((bearBucket.length / sampleSize) * 100) : 25;
  const baseProb = round2(Math.max(0, 100 - bullProb - bearProb));

  const medianOf = (arr: number[], fallback: number) => {
    if (arr.length === 0) return fallback;
    const s = [...arr].sort((a, b) => a - b);
    return round2(percentile(s, 50));
  };

  const bullExpMove = medianOf(bullBucket, p75Pct);
  const baseExpMove = medianPct;
  const bearExpMove = medianOf(bearBucket, p25Pct);

  const scenarios: ScenarioRow[] = [
    {
      tier: 'Bullish',
      probabilityPct: bullProb,
      expectedMovePct: bullExpMove,
      targetLow: round2(currentPrice * (1 + p75Pct / 100)),
      targetHigh: round2(currentPrice * (1 + Math.max(p75Pct, p90Pct) / 100)),
      summary: `Best ~25% of past windows — strong upward push above the 75th percentile (${p75Pct >= 0 ? '+' : ''}${p75Pct}%).`,
    },
    {
      tier: 'Base',
      probabilityPct: baseProb,
      expectedMovePct: baseExpMove,
      targetLow: round2(currentPrice * (1 + p25Pct / 100)),
      targetHigh: round2(currentPrice * (1 + p75Pct / 100)),
      summary: `Middle ~50% of past windows — typical range between the 25th and 75th percentiles.`,
    },
    {
      tier: 'Bearish',
      probabilityPct: bearProb,
      expectedMovePct: bearExpMove,
      targetLow: round2(currentPrice * (1 + Math.min(p10Pct, p25Pct) / 100)),
      targetHigh: round2(currentPrice * (1 + p25Pct / 100)),
      summary: `Worst ~25% of past windows — downside pullback below the 25th percentile (${p25Pct >= 0 ? '+' : ''}${p25Pct}%).`,
    },
  ];

  return {
    sampleSize,
    smallSampleWarning: sampleSize < 30,
    currentPrice,
    probUpPct,
    probDownPct,
    averagePct,
    medianPct,
    p25Pct,
    p75Pct,
    maxUpPct,
    maxDownPct,
    histogramBins,
    scenarios,
  };
}

const PROB_STORAGE_KEY = 'algolab_probability_client_v1';

function saveClientCache(key: string, data: ProbabilityDatasetResponse): void {
  try {
    const raw = window.localStorage.getItem(PROB_STORAGE_KEY);
    const store = raw ? (JSON.parse(raw) as Record<string, ProbabilityDatasetResponse>) : {};
    store[key] = data;
    window.localStorage.setItem(PROB_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage limits
  }
}

function loadClientCache(key: string): ProbabilityDatasetResponse | null {
  try {
    const raw = window.localStorage.getItem(PROB_STORAGE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw) as Record<string, ProbabilityDatasetResponse>;
    return store[key] ?? null;
  } catch {
    return null;
  }
}

export async function fetchProbabilityDataset(
  symbolMeta: ProbabilitySymbolOption,
  horizonId: ProbabilityHorizonId,
  limit = 500,
  forceRefresh = false,
): Promise<ProbabilityDatasetResponse> {
  const spec = getHorizonSpec(symbolMeta.assetClass, horizonId);
  const cacheKey = `${symbolMeta.symbol}:${spec.interval}:${limit}`;

  try {
    const qs = new URLSearchParams({
      symbol: symbolMeta.symbol,
      interval: spec.interval,
      limit: String(limit),
      force: forceRefresh ? 'true' : 'false',
    });
    const res = await fetch(`/api/probability-data?${qs.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (!res.ok || !contentType.includes('application/json')) {
      const errBody = contentType.includes('application/json')
        ? ((await res.json()) as { error?: string }).error
        : `HTTP ${res.status}`;
      throw new Error(errBody ?? `HTTP ${res.status}`);
    }
    const payload = (await res.json()) as ProbabilityDatasetResponse;
    saveClientCache(cacheKey, payload);
    return payload;
  } catch (err) {
    const cached = loadClientCache(cacheKey);
    if (cached) {
      return {
        ...cached,
        status: 'stale',
        note: `${err instanceof Error ? err.message : 'Network error'} — showing saved browser cache.`,
      };
    }
    throw err instanceof Error ? err : new Error('Failed to load probability candles');
  }
}
