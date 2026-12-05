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

  // --- Market Context Endpoint with Per-Source Graceful Degradation & Disk Cache ---
  interface ContextPanelEnvelope<T> {
    value: T;
    timestamp: string;
    source: string;
    status: 'live' | 'stale';
    errorNote?: string;
  }

  interface MomentumItem {
    symbol: string;
    label: string;
    price: number;
    currency: string;
    roc5dPct: number;
    sma20: number;
    biasVsSma20Pct: number;
    verdict: 'Buy Bias' | 'Sell Bias' | 'Neutral';
  }

  interface EtfFlowSummary {
    btcNetFlowMillionUsd: number;
    ethNetFlowMillionUsd: number;
    flowDate: string;
    ibitPrice: number;
    ibitChangePct: number;
    ibitDollarVolMillion: number;
    ethaPrice: number;
    ethaChangePct: number;
    summaryLine: string;
    flowSourceNote: string;
  }

  interface FearGreedData {
    score: number;
    label: string;
    previousScore: number;
    interpretation: string;
  }

  interface NewsEventItem {
    date: string;
    title: string;
    category: string;
    whyItMatters: string;
    source: string;
  }

  interface MarketContextBundle {
    momentum: ContextPanelEnvelope<MomentumItem[]>;
    etfFlow: ContextPanelEnvelope<EtfFlowSummary>;
    fearGreed: ContextPanelEnvelope<FearGreedData>;
    newsEvents: ContextPanelEnvelope<NewsEventItem[]>;
  }

  const CONTEXT_CACHE_PATH = '/tmp/algolab_market_context_cache.json';

  function readContextCache(): Partial<MarketContextBundle> {
    try {
      if (fs.existsSync(CONTEXT_CACHE_PATH)) {
        return JSON.parse(fs.readFileSync(CONTEXT_CACHE_PATH, 'utf-8')) as Partial<MarketContextBundle>;
      }
    } catch {
      // Ignore corrupt cache
    }
    return {};
  }

  function writeContextCache(bundle: MarketContextBundle): void {
    try {
      fs.writeFileSync(CONTEXT_CACHE_PATH, JSON.stringify(bundle, null, 2), 'utf-8');
    } catch {
      // Ignore disk write failure on read-only fs
    }
  }

  function nowUtcLabel(): string {
    return new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  }

  function decodeXmlEntities(text: string): string {
    return text
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/<[^>]+>/g, '')
      .trim();
  }

  function parseRssItems(xml: string, sourceName: string, category: string, maxItems = 3): NewsEventItem[] {
    const items: NewsEventItem[] = [];
    const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
    for (const block of itemMatches.slice(0, maxItems)) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
      if (!rawTitle) continue;
      let dateStr = nowUtcLabel().slice(0, 10);
      if (dateMatch?.[1]) {
        const parsed = new Date(decodeXmlEntities(dateMatch[1]));
        if (!Number.isNaN(parsed.getTime())) {
          dateStr = parsed.toISOString().slice(0, 10);
        }
      }
      const lower = rawTitle.toLowerCase();
      let whyItMatters = 'Tracks broader market mood that can trigger sudden volatility spikes.';
      if (lower.includes('fomc') || lower.includes('rate') || lower.includes('inflation') || lower.includes('federal reserve') || lower.includes('monetary')) {
        whyItMatters = 'Interest-rate decisions directly steer investor appetite for crypto, gold, and stocks.';
      } else if (lower.includes('etf') || lower.includes('sec') || lower.includes('blackrock')) {
        whyItMatters = 'ETF and regulatory headlines shift institutional money moving into or out of crypto.';
      } else if (lower.includes('bitcoin') || lower.includes('btc') || lower.includes('eth')) {
        whyItMatters = 'Major headlines on leading coins often spill over into the rest of the market.';
      }
      items.push({
        date: dateStr,
        title: rawTitle.length > 110 ? rawTitle.slice(0, 107) + '...' : rawTitle,
        category,
        whyItMatters,
        source: sourceName,
      });
    }
    return items;
  }

  async function computeSymbolMomentumYahoo(
    symbol: string,
    label: string,
    currency: string,
  ): Promise<MomentumItem> {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=2mo`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
    });
    if (!res.ok) throw new Error(`Yahoo ${symbol} HTTP ${res.status}`);
    const payload = (await res.json()) as {
      chart?: { result?: Array<{ indicators?: { quote?: Array<{ close?: Array<number | null> }> } }> };
    };
    const closes = (payload.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? []).filter(
      (c): c is number => c != null && Number.isFinite(c),
    );
    if (closes.length < 21) throw new Error(`Insufficient daily bars for ${symbol}`);
    const latest = closes[closes.length - 1];
    const fiveDaysAgo = closes[closes.length - 6];
    const last20 = closes.slice(-20);
    const sma20 = last20.reduce((a, b) => a + b, 0) / 20;
    const roc5dPct = round2(((latest - fiveDaysAgo) / fiveDaysAgo) * 100);
    const biasVsSma20Pct = round2(((latest - sma20) / sma20) * 100);
    const verdict: MomentumItem['verdict'] =
      roc5dPct > 0.4 && latest > sma20
        ? 'Buy Bias'
        : roc5dPct < -0.4 && latest < sma20
          ? 'Sell Bias'
          : 'Neutral';
    return {
      symbol,
      label,
      price: round2(latest),
      currency,
      roc5dPct,
      sma20: round2(sma20),
      biasVsSma20Pct,
      verdict,
    };
  }

  async function computeCryptoMomentumBinance(
    symbol: string,
    label: string,
  ): Promise<MomentumItem> {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=25`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Binance ${symbol} HTTP ${res.status}`);
    const rows = (await res.json()) as Array<[number, string, string, string, string, ...unknown[]]>;
    const closes = rows.map((r) => Number(r[4])).filter((n) => Number.isFinite(n));
    if (closes.length < 21) throw new Error(`Insufficient Binance bars for ${symbol}`);
    const latest = closes[closes.length - 1];
    const fiveDaysAgo = closes[closes.length - 6];
    const last20 = closes.slice(-20);
    const sma20 = last20.reduce((a, b) => a + b, 0) / 20;
    const roc5dPct = round2(((latest - fiveDaysAgo) / fiveDaysAgo) * 100);
    const biasVsSma20Pct = round2(((latest - sma20) / sma20) * 100);
    const verdict: MomentumItem['verdict'] =
      roc5dPct > 0.5 && latest > sma20
        ? 'Buy Bias'
        : roc5dPct < -0.5 && latest < sma20
          ? 'Sell Bias'
          : 'Neutral';
    return {
      symbol: symbol === 'BTCUSDT' ? 'BTC/USDT' : 'ETH/USDT',
      label,
      price: round2(latest),
      currency: '$',
      roc5dPct,
      sma20: round2(sma20),
      biasVsSma20Pct,
      verdict,
    };
  }

  app.get('/api/market-context', async (_req: Request, res: Response) => {
    const cache = readContextCache();
    const fetchedTime = nowUtcLabel();

    // 1. Daily Momentum & Bias
    let momentumPanel: ContextPanelEnvelope<MomentumItem[]>;
    try {
      const results = await Promise.all([
        computeCryptoMomentumBinance('BTCUSDT', 'Bitcoin'),
        computeCryptoMomentumBinance('ETHUSDT', 'Ethereum'),
        computeSymbolMomentumYahoo('NIFTYBEES.NS', 'Nifty 50 ETF', '₹'),
        computeSymbolMomentumYahoo('GC=F', 'Gold Futures', '$'),
      ]);
      momentumPanel = {
        value: results,
        timestamp: fetchedTime,
        source: 'Binance Public + Yahoo Finance (Daily)',
        status: 'live',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Momentum fetch failed';
      momentumPanel = cache.momentum
        ? { ...cache.momentum, status: 'stale', errorNote: msg }
        : {
            value: [],
            timestamp: fetchedTime,
            source: 'Cache Unavailable',
            status: 'stale',
            errorNote: msg,
          };
    }

    // 2. Spot ETF Flow (Live IBIT/ETHA ETF volume & price change + local reference note)
    let etfPanel: ContextPanelEnvelope<EtfFlowSummary>;
    try {
      const [ibitRes, ethaRes] = await Promise.all([
        fetch('https://query1.finance.yahoo.com/v8/finance/chart/IBIT?interval=1d&range=5d', {
          headers: { 'User-Agent': 'Mozilla/5.0' },
        }),
        fetch('https://query1.finance.yahoo.com/v8/finance/chart/ETHA?interval=1d&range=5d', {
          headers: { 'User-Agent': 'Mozilla/5.0' },
        }),
      ]);
      if (!ibitRes.ok || !ethaRes.ok) {
        throw new Error(`Yahoo ETF HTTP ${ibitRes.status}/${ethaRes.status}`);
      }
      const ibitJson = (await ibitRes.json()) as {
        chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: Array<number | null>; volume?: Array<number | null> }> } }> };
      };
      const ethaJson = (await ethaRes.json()) as {
        chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: Array<number | null>; volume?: Array<number | null> }> } }> };
      };
      const iQuote = ibitJson.chart?.result?.[0]?.indicators?.quote?.[0];
      const iTs = ibitJson.chart?.result?.[0]?.timestamp ?? [];
      const eQuote = ethaJson.chart?.result?.[0]?.indicators?.quote?.[0];
      const iCloses = (iQuote?.close ?? []).filter((n): n is number => n != null);
      const iVols = (iQuote?.volume ?? []).filter((n): n is number => n != null);
      const eCloses = (eQuote?.close ?? []).filter((n): n is number => n != null);

      const ibitLast = iCloses[iCloses.length - 1] ?? 0;
      const ibitPrev = iCloses[iCloses.length - 2] ?? ibitLast;
      const ibitChangePct = ibitPrev > 0 ? round2(((ibitLast - ibitPrev) / ibitPrev) * 100) : 0;
      const ibitDollarVolMillion = round2(((iVols[iVols.length - 1] ?? 0) * ibitLast) / 1_000_000);

      const ethaLast = eCloses[eCloses.length - 1] ?? 0;
      const ethaPrev = eCloses[eCloses.length - 2] ?? ethaLast;
      const ethaChangePct = ethaPrev > 0 ? round2(((ethaLast - ethaPrev) / ethaPrev) * 100) : 0;
      const flowDate = iTs.length > 0 ? formatUtcFromUnixSeconds(iTs[iTs.length - 1]).slice(0, 10) : fetchedTime.slice(0, 10);

      // Estimate directional ETF pressure from IBIT/ETHA price move & turnover (official net creation/redemption CSV can be plugged in locally)
      const estBtcFlowM = round2(ibitDollarVolMillion * (ibitChangePct / 100) * 1.8);
      const estEthFlowM = round2(ibitDollarVolMillion * 0.22 * (ethaChangePct / 100) * 1.5);
      const summaryLine =
        estBtcFlowM >= 0
          ? `Spot BTC ETF (IBIT) closed ${ibitChangePct >= 0 ? '+' : ''}${ibitChangePct}% on $${ibitDollarVolMillion.toLocaleString()}M turnover — buyers showed mild demand.`
          : `Spot BTC ETF (IBIT) closed ${ibitChangePct}% on $${ibitDollarVolMillion.toLocaleString()}M turnover — historically a mild headwind.`;

      etfPanel = {
        value: {
          btcNetFlowMillionUsd: estBtcFlowM,
          ethNetFlowMillionUsd: estEthFlowM,
          flowDate,
          ibitPrice: round2(ibitLast),
          ibitChangePct,
          ibitDollarVolMillion,
          ethaPrice: round2(ethaLast),
          ethaChangePct,
          summaryLine,
          flowSourceNote: 'Live IBIT/ETHA market turnover proxy via Yahoo Finance (VERIFY external issuer net-inflow CSV for exact creations/redemptions)',
        },
        timestamp: fetchedTime,
        source: 'Yahoo Finance Spot ETFs (IBIT / ETHA)',
        status: 'live',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ETF feed failed';
      etfPanel = cache.etfFlow
        ? { ...cache.etfFlow, status: 'stale', errorNote: msg }
        : {
            value: {
              btcNetFlowMillionUsd: 0,
              ethNetFlowMillionUsd: 0,
              flowDate: fetchedTime.slice(0, 10),
              ibitPrice: 0,
              ibitChangePct: 0,
              ibitDollarVolMillion: 0,
              ethaPrice: 0,
              ethaChangePct: 0,
              summaryLine: 'ETF data temporarily unavailable — verify locally before trading.',
              flowSourceNote: 'Fallback cache empty',
            },
            timestamp: fetchedTime,
            source: 'Cache Unavailable',
            status: 'stale',
            errorNote: msg,
          };
    }

    // 3. Fear & Greed Index
    let fngPanel: ContextPanelEnvelope<FearGreedData>;
    try {
      const fngRes = await fetch('https://api.alternative.me/fng/?limit=2');
      if (!fngRes.ok) throw new Error(`Alternative.me HTTP ${fngRes.status}`);
      const fngJson = (await fngRes.json()) as {
        data?: Array<{ value: string; value_classification: string; timestamp: string }>;
      };
      const latest = fngJson.data?.[0];
      const prev = fngJson.data?.[1];
      if (!latest) throw new Error('Empty Fear & Greed response');
      const score = Number(latest.value);
      const label = latest.value_classification;
      let interpretation = 'Market mood is balanced — price action is driven more by trend than panic.';
      if (score <= 25) {
        interpretation = 'Investors are nervous ("Extreme Fear") — big drops can happen fast, though long-term buyers sometimes watch for bounces.';
      } else if (score <= 45) {
        interpretation = 'Cautious mood ("Fear") — buyers are picky, so wait for strong volume confirmation before entering.';
      } else if (score >= 75) {
        interpretation = 'Crowd is overly excited ("Extreme Greed") — chasing breakouts here is riskier because pullbacks happen suddenly.';
      } else if (score >= 55) {
        interpretation = 'Optimistic mood ("Greed") — uptrends work well, just stick strictly to your stop-loss.';
      }
      fngPanel = {
        value: {
          score,
          label,
          previousScore: prev ? Number(prev.value) : score,
          interpretation,
        },
        timestamp: fetchedTime,
        source: 'Alternative.me Fear & Greed API',
        status: 'live',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fear & Greed fetch failed';
      fngPanel = cache.fearGreed
        ? { ...cache.fearGreed, status: 'stale', errorNote: msg }
        : {
            value: {
              score: 50,
              label: 'Neutral (Fallback)',
              previousScore: 50,
              interpretation: 'Live sentiment could not load — avoid oversized trades until data returns.',
            },
            timestamp: fetchedTime,
            source: 'Cache Unavailable',
            status: 'stale',
            errorNote: msg,
          };
    }

    // 4. Major News & Macro Events (Federal Reserve RSS + Cointelegraph RSS)
    let newsPanel: ContextPanelEnvelope<NewsEventItem[]>;
    try {
      const [fedRes, ctRes] = await Promise.allSettled([
        fetch('https://www.federalreserve.gov/feeds/press_all.xml', {
          headers: { 'User-Agent': 'AlgoLab-Sandbox' },
        }),
        fetch('https://cointelegraph.com/rss', {
          headers: { 'User-Agent': 'Mozilla/5.0 (AlgoLab-Sandbox)' },
        }),
      ]);
      const combined: NewsEventItem[] = [];
      if (fedRes.status === 'fulfilled' && fedRes.value.ok) {
        const fedXml = await fedRes.value.text();
        combined.push(...parseRssItems(fedXml, 'Federal Reserve RSS', 'Macro / Central Bank', 2));
      }
      if (ctRes.status === 'fulfilled' && ctRes.value.ok) {
        const ctXml = await ctRes.value.text();
        combined.push(...parseRssItems(ctXml, 'Cointelegraph RSS', 'Crypto Market', 3));
      }
      if (combined.length === 0) {
        throw new Error('Both RSS news feeds returned empty or rate-limited responses');
      }
      newsPanel = {
        value: combined.slice(0, 5),
        timestamp: fetchedTime,
        source: 'Federal Reserve RSS + Cointelegraph RSS',
        status: 'live',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'RSS news fetch failed';
      newsPanel = cache.newsEvents
        ? { ...cache.newsEvents, status: 'stale', errorNote: msg }
        : {
            value: [],
            timestamp: fetchedTime,
            source: 'Cache Unavailable',
            status: 'stale',
            errorNote: msg,
          };
    }

    const bundle: MarketContextBundle = {
      momentum: momentumPanel,
      etfFlow: etfPanel,
      fearGreed: fngPanel,
      newsEvents: newsPanel,
    };
    writeContextCache(bundle);
    res.json(bundle);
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
