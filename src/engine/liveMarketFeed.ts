import {
  Candle,
  HISTORY_SPAN_CONFIG,
  HistorySpanId,
  MarketId,
  TIMEFRAME_CONFIG,
  TimeframeId,
} from './backtestEngine';

export interface LiveFeedResult {
  market: MarketId;
  timeframe: TimeframeId;
  span: HistorySpanId;
  liveSymbol: string;
  source: string;
  providerLimitNote?: string;
  candles: Candle[];
  fetchedAt: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatUtcFromUnixSeconds(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

async function fetchBinanceDirectFallback(
  timeframe: TimeframeId,
  span: HistorySpanId,
  fetchedAt: string,
): Promise<LiveFeedResult> {
  const endMs = Date.now();
  const barMs = TIMEFRAME_CONFIG[timeframe].minutes * 60 * 1000;
  let providerLimitNote: string | undefined;

  let targetBars: number;
  const days = HISTORY_SPAN_CONFIG[span].days;
  if (days === null) {
    targetBars = 600;
  } else {
    const requestedBars = Math.round((days * 86400 * 1000) / barMs);
    const maxFastBars = timeframe === '5m' || timeframe === '15m' ? 8000 : 27000;
    if (requestedBars > maxFastBars) {
      targetBars = maxFastBars;
      const approxDays = Math.round((maxFastBars * barMs) / (86400 * 1000));
      providerLimitNote = `Live ${timeframe} Crypto loads latest ${maxFastBars.toLocaleString()} candles (~${approxDays} days). Switch to 1h, 4h, or 1d for the full 3 years.`;
    } else {
      targetBars = requestedBars;
    }
  }

  const startMs = endMs - targetBars * barMs;
  const chunkSpanMs = 1000 * barMs;
  const starts: number[] = [];
  for (let s = startMs; s < endMs; s += chunkSpanMs) {
    starts.push(s);
  }

  const chunks = await Promise.all(
    starts.map(async (chunkStart) => {
      const url = `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=${timeframe}&startTime=${chunkStart}&endTime=${endMs}&limit=1000`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Binance returned HTTP ${res.status}`);
      }
      return (await res.json()) as Array<
        [number, string, string, string, string, string, ...unknown[]]
      >;
    }),
  );

  const seen = new Set<number>();
  const rows: Array<[number, string, string, string, string, string]> = [];
  for (const chunk of chunks) {
    for (const row of chunk) {
      if (!seen.has(row[0])) {
        seen.add(row[0]);
        rows.push([row[0], row[1], row[2], row[3], row[4], row[5]]);
      }
    }
  }
  rows.sort((a, b) => a[0] - b[0]);

  const candles: Candle[] = rows.slice(-targetBars).map((row, idx) => ({
    index: idx,
    timestamp: formatUtcFromUnixSeconds(Math.floor(row[0] / 1000)),
    open: round2(Number(row[1])),
    high: round2(Number(row[2])),
    low: round2(Number(row[3])),
    close: round2(Number(row[4])),
    volume: round2(Number(row[5])),
  }));

  return {
    market: 'crypto',
    timeframe,
    span,
    liveSymbol: 'BTC/USDT',
    source: `Binance Direct Public Feed (${timeframe})`,
    providerLimitNote,
    candles,
    fetchedAt,
  };
}

/**
 * Fetches Option A free real-market candles up to 3 years back.
 * 1. Primary: Calls our Express backend `/api/market-data` (AI Studio & Local Mac).
 * 2. Static GitHub Pages fallback for Crypto: Calls Binance Public Data directly (CORS *).
 */
export async function fetchOptionALiveCandles(
  market: MarketId,
  timeframe: TimeframeId,
  span: HistorySpanId = '3y',
): Promise<LiveFeedResult> {
  const fetchedAt = new Date().toLocaleTimeString();

  try {
    const res = await fetch(
      `/api/market-data?market=${market}&timeframe=${timeframe}&span=${span}`,
    );
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        market: MarketId;
        timeframe: TimeframeId;
        span: HistorySpanId;
        liveSymbol: string;
        source: string;
        providerLimitNote?: string;
        candles: Candle[];
      };
      if (Array.isArray(data.candles) && data.candles.length > 0) {
        return {
          ...data,
          fetchedAt,
        };
      }
    }
    if (!res.ok && contentType.includes('application/json')) {
      const errBody = (await res.json()) as { error?: string };
      throw new Error(errBody.error || `Server returned HTTP ${res.status}`);
    }
  } catch (err) {
    if (market === 'crypto') {
      try {
        return await fetchBinanceDirectFallback(timeframe, span, fetchedAt);
      } catch {
        // Fallback if Binance unavailable
      }
    }

    if (err instanceof Error && err.message) {
      throw new Error(
        market === 'crypto'
          ? err.message
          : `${err.message}. Note: Indian Market and Gold live Yahoo feeds require running the local Mac/Node server (static GitHub Pages supports 3-year Crypto live feeds + Mock mode).`,
      );
    }
    throw new Error('Could not reach live market feed.');
  }

  if (market === 'crypto') {
    return await fetchBinanceDirectFallback(timeframe, span, fetchedAt);
  }

  throw new Error(
    'Live Yahoo feed requires the local server (`npm run dev`). Static HTML hosting supports 3-year Crypto live feeds and Mock mode.',
  );
}
