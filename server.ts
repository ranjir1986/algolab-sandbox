import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type TimeframeId = '5m' | '15m' | '1h' | '4h' | '1d';
type HistorySpanId = '3y' | '2y' | '1y' | '6m' | '600b';

interface OhlcvBar {
  index: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const SPAN_DAYS: Record<Exclude<HistorySpanId, '600b'>, number> = {
  '3y': 1095,
  '2y': 730,
  '1y': 365,
  '6m': 180,
};

const TF_MINUTES: Record<TimeframeId, number> = {
  '5m': 5,
  '15m': 15,
  '1h': 60,
  '4h': 240,
  '1d': 1440,
};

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

function resampleTo4h(rawBars: Array<OhlcvBar & { unixSec: number }>): OhlcvBar[] {
  const buckets = new Map<number, Array<OhlcvBar & { unixSec: number }>>();
  const fourHoursSec = 4 * 3600;

  for (const bar of rawBars) {
    const bucketStart = Math.floor(bar.unixSec / fourHoursSec) * fourHoursSec;
    const list = buckets.get(bucketStart);
    if (list) {
      list.push(bar);
    } else {
      buckets.set(bucketStart, [bar]);
    }
  }

  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  return sortedKeys.map((bucketSec, idx) => {
    const group = buckets.get(bucketSec)!;
    const open = group[0].open;
    const close = group[group.length - 1].close;
    let high = -Infinity;
    let low = Infinity;
    let volume = 0;
    for (const b of group) {
      if (b.high > high) high = b.high;
      if (b.low < low) low = b.low;
      volume += b.volume;
    }
    return {
      index: idx,
      timestamp: formatUtcFromUnixSeconds(bucketSec),
      open: round2(open),
      high: round2(high),
      low: round2(low),
      close: round2(close),
      volume: round2(volume),
    };
  });
}

async function fetchYahooCandles(
  symbol: string,
  timeframe: TimeframeId,
  span: HistorySpanId,
): Promise<{ candles: OhlcvBar[]; providerLimitNote?: string }> {
  const nowSec = Math.floor(Date.now() / 1000);
  let url = '';
  let providerLimitNote: string | undefined;

  if (timeframe === '1d') {
    const days = span === '600b' ? 920 : SPAN_DAYS[span];
    const period1 = nowSec - days * 86400;
    const encoded = encodeURIComponent(symbol);
    url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?interval=1d&period1=${period1}&period2=${nowSec}`;
  } else if (timeframe === '1h' || timeframe === '4h') {
    const range =
      span === '6m' ? '6mo' : span === '1y' ? '1y' : span === '600b' ? '1y' : '2y';
    if (span === '3y') {
      providerLimitNote =
        'Yahoo Finance caps free 1h/4h stock & gold history at 2 years (730 days). Switch to "1 day" for the full 3-year backtest, or use Mock Data for 3Y intraday.';
    }
    const encoded = encodeURIComponent(symbol);
    url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?interval=1h&range=${range}`;
  } else {
    const interval = timeframe === '5m' ? '5m' : '15m';
    const range = span === '600b' ? '1mo' : '60d';
    if (span !== '600b') {
      providerLimitNote = `Yahoo Finance caps free ${timeframe} candles at 60 days. Switch to "1 day" for full 3-year history, or use Mock Data.`;
    }
    const encoded = encodeURIComponent(symbol);
    url = `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?interval=${interval}&range=${range}`;
  }

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Yahoo Finance returned HTTP ${response.status} for ${symbol}`);
  }

  const payload = (await response.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) {
    throw new Error(`No candlestick data returned for ${symbol}`);
  }

  const rawBars: Array<OhlcvBar & { unixSec: number }> = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i] ?? 0;
    if (o == null || h == null || l == null || c == null) continue;
    if (v <= 0) continue;

    rawBars.push({
      index: 0,
      unixSec: timestamps[i],
      timestamp: formatUtcFromUnixSeconds(timestamps[i]),
      open: round2(o),
      high: round2(h),
      low: round2(l),
      close: round2(c),
      volume: round2(v),
    });
  }

  let outputBars: OhlcvBar[];
  if (timeframe === '4h') {
    outputBars = resampleTo4h(rawBars);
  } else {
    outputBars = rawBars.map((bar, idx) => ({
      index: idx,
      timestamp: bar.timestamp,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      volume: bar.volume,
    }));
  }

  if (span === '600b') {
    outputBars = outputBars.slice(-600);
  }

  return {
    candles: outputBars.map((bar, idx) => ({ ...bar, index: idx })),
    providerLimitNote,
  };
}

async function fetchBinanceCryptoCandles(
  timeframe: TimeframeId,
  span: HistorySpanId,
): Promise<{ candles: OhlcvBar[]; providerLimitNote?: string }> {
  const endMs = Date.now();
  const barMs = TF_MINUTES[timeframe] * 60 * 1000;
  let providerLimitNote: string | undefined;

  let targetBars: number;
  if (span === '600b') {
    targetBars = 600;
  } else {
    const days = SPAN_DAYS[span];
    const requestedBars = Math.round((days * 86400 * 1000) / barMs);
    const maxFastBars = timeframe === '5m' ? 8000 : timeframe === '15m' ? 8000 : 27000;
    if (requestedBars > maxFastBars) {
      targetBars = maxFastBars;
      const approxDays = Math.round((maxFastBars * barMs) / (86400 * 1000));
      providerLimitNote = `Live ${timeframe} Crypto fetches the latest ${maxFastBars.toLocaleString()} candles (~${approxDays} days) for instant loading. Switch to 1h, 4h, or 1d for the full 3 years.`;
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

  const chunkResults = await Promise.all(
    starts.map(async (chunkStart) => {
      const url = `https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=${timeframe}&startTime=${chunkStart}&endTime=${endMs}&limit=1000`;
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`Binance public data returned HTTP ${response.status}`);
      }
      return (await response.json()) as Array<
        [number, string, string, string, string, string, ...unknown[]]
      >;
    }),
  );

  const seen = new Set<number>();
  const rawRows: Array<[number, string, string, string, string, string]> = [];
  for (const chunk of chunkResults) {
    for (const row of chunk) {
      if (!seen.has(row[0])) {
        seen.add(row[0]);
        rawRows.push([row[0], row[1], row[2], row[3], row[4], row[5]]);
      }
    }
  }
  rawRows.sort((a, b) => a[0] - b[0]);

  if (rawRows.length === 0) {
    throw new Error('Binance returned empty kline data');
  }

  const candles: OhlcvBar[] = rawRows.slice(-targetBars).map((row, idx) => ({
    index: idx,
    timestamp: formatUtcFromUnixSeconds(Math.floor(row[0] / 1000)),
    open: round2(Number(row[1])),
    high: round2(Number(row[2])),
    low: round2(Number(row[3])),
    close: round2(Number(row[4])),
    volume: round2(Number(row[5])),
  }));

  return { candles, providerLimitNote };
}

async function fetchKrakenCryptoCandles(
  timeframe: TimeframeId,
  maxBars = 720,
): Promise<OhlcvBar[]> {
  const krakenInterval: Record<TimeframeId, number> = {
    '5m': 5,
    '15m': 15,
    '1h': 60,
    '4h': 240,
    '1d': 1440,
  };
  const url = `https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=${krakenInterval[timeframe]}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Kraken returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    error?: string[];
    result?: Record<string, Array<[number, string, string, string, string, string, string, number]>>;
  };

  if (payload.error && payload.error.length > 0) {
    throw new Error(payload.error.join(', '));
  }

  const series = payload.result?.XXBTZUSD ?? [];
  if (series.length === 0) {
    throw new Error('Kraken returned empty OHLC series');
  }

  const sliced = series.slice(-maxBars);
  return sliced.map((row, idx) => ({
    index: idx,
    timestamp: formatUtcFromUnixSeconds(row[0]),
    open: round2(Number(row[1])),
    high: round2(Number(row[2])),
    low: round2(Number(row[3])),
    close: round2(Number(row[4])),
    volume: round2(Number(row[6])),
  }));
}

function parseTimeframe(raw: unknown): TimeframeId {
  const val = String(raw ?? '4h');
  if (val === '5m' || val === '15m' || val === '1h' || val === '4h' || val === '1d') {
    return val;
  }
  return '4h';
}

function parseHistorySpan(raw: unknown): HistorySpanId {
  const val = String(raw ?? '3y');
  if (val === '3y' || val === '2y' || val === '1y' || val === '6m' || val === '600b') {
    return val;
  }
  return '3y';
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/api/market-data', async (req: Request, res: Response) => {
    const market = String(req.query.market ?? 'indian');
    const timeframe = parseTimeframe(req.query.timeframe);
    const span = parseHistorySpan(req.query.span);

    try {
      if (market === 'indian') {
        const { candles, providerLimitNote } = await fetchYahooCandles(
          'NIFTYBEES.NS',
          timeframe,
          span,
        );
        res.json({
          market: 'indian',
          timeframe,
          span,
          liveSymbol: 'NIFTYBEES.NS (Nifty 50 ETF)',
          source: `Yahoo Finance (${timeframe} NSE)`,
          providerLimitNote,
          candles,
        });
        return;
      }

      if (market === 'gold') {
        const { candles, providerLimitNote } = await fetchYahooCandles(
          'GC=F',
          timeframe,
          span,
        );
        res.json({
          market: 'gold',
          timeframe,
          span,
          liveSymbol: 'GC=F (Gold Futures)',
          source: `Yahoo Finance (${timeframe} Gold)`,
          providerLimitNote,
          candles,
        });
        return;
      }

      if (market === 'crypto') {
        try {
          const { candles, providerLimitNote } = await fetchBinanceCryptoCandles(
            timeframe,
            span,
          );
          res.json({
            market: 'crypto',
            timeframe,
            span,
            liveSymbol: 'BTC/USDT',
            source: `Binance Public Data (${timeframe})`,
            providerLimitNote,
            candles,
          });
          return;
        } catch {
          const candles = await fetchKrakenCryptoCandles(timeframe, 720);
          res.json({
            market: 'crypto',
            timeframe,
            span,
            liveSymbol: 'BTC/USD',
            source: `Kraken Fallback (${timeframe})`,
            providerLimitNote: 'Fell back to Kraken public endpoint (latest 720 bars).',
            candles,
          });
          return;
        }
      }

      res.status(400).json({ error: 'Unsupported market parameter. Use indian, gold, or crypto.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch live market data';
      res.status(502).json({ error: message });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AlgoLab Sandbox server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
