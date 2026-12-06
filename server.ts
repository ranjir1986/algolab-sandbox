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
      .replace(/&nbsp;/g, ' ')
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

  // --- Probability & Movement Analysis Endpoint (Coinbase + Screener.in) ---
  const PROB_CACHE_PATH = '/tmp/algolab_probability_cache.json';
  const SCREENER_PRICE_TTL_MS = 3 * 3600 * 1000; // 3 hours
  const SCREENER_COMPANY_TTL_MS = 6 * 3600 * 1000; // 6 hours
  const SCREENER_MIN_DELAY_MS = 3000; // Minimum 3 seconds between Screener requests
  const SCREENER_DAILY_BUDGET = 50; // Anonymous page-view budget per day

  const COINBASE_GRANULARITY: Record<string, { enumName: string; seconds: number }> = {
    '1m': { enumName: 'ONE_MINUTE', seconds: 60 },
    '5m': { enumName: 'FIVE_MINUTE', seconds: 300 },
    '15m': { enumName: 'FIFTEEN_MINUTE', seconds: 900 },
    '30m': { enumName: 'THIRTY_MINUTE', seconds: 1800 },
    '1h': { enumName: 'ONE_HOUR', seconds: 3600 },
    '2h': { enumName: 'TWO_HOUR', seconds: 7200 },
    '4h': { enumName: 'FOUR_HOUR', seconds: 14400 },
    '6h': { enumName: 'SIX_HOUR', seconds: 21600 },
    '1d': { enumName: 'ONE_DAY', seconds: 86400 },
  };

  interface ScreenerFundamentals {
    companyId: string;
    name: string;
    marketCap?: string;
    stockPe?: string;
    roe?: string;
    dma50?: number;
    dma200?: number;
  }

  interface ProbabilityCacheStore {
    screenerBudget?: { date: string; count: number };
    companies?: Record<string, { fetchedAtMs: number; data: ScreenerFundamentals }>;
    series?: Record<
      string,
      {
        fetchedAtMs: number;
        timestamp: string;
        source: 'Coinbase' | 'Screener.in' | 'MEXC' | 'Yahoo Finance';
        cadence: string;
        currencySymbol: string;
        candles: OhlcvBar[];
        fundamentals?: ScreenerFundamentals;
      }
    >;
  }

  let lastScreenerRequestMs = 0;

  function readProbCache(): ProbabilityCacheStore {
    try {
      if (fs.existsSync(PROB_CACHE_PATH)) {
        return JSON.parse(fs.readFileSync(PROB_CACHE_PATH, 'utf-8')) as ProbabilityCacheStore;
      }
    } catch {
      // Ignore corrupt cache
    }
    return {};
  }

  function writeProbCache(store: ProbabilityCacheStore): void {
    try {
      fs.writeFileSync(PROB_CACHE_PATH, JSON.stringify(store, null, 2), 'utf-8');
    } catch {
      // Ignore read-only fs
    }
  }

  async function waitScreenerPoliteness(): Promise<void> {
    const elapsed = Date.now() - lastScreenerRequestMs;
    if (elapsed < SCREENER_MIN_DELAY_MS) {
      await new Promise((resolve) => setTimeout(resolve, SCREENER_MIN_DELAY_MS - elapsed));
    }
    lastScreenerRequestMs = Date.now();
  }

  function getScreenerBudgetCount(store: ProbabilityCacheStore): { date: string; count: number } {
    const today = new Date().toISOString().slice(0, 10);
    if (store.screenerBudget?.date === today) {
      return store.screenerBudget;
    }
    return { date: today, count: 0 };
  }

  function roundPrice(n: number): number {
    if (!Number.isFinite(n)) return 0;
    if (n >= 100) return round2(n);
    if (n >= 1) return Math.round(n * 10000) / 10000;
    return Number(n.toPrecision(6));
  }

  async function fetchMexcCandles(
    symbol: string,
    intervalKey: string,
    desiredCount: number,
  ): Promise<OhlcvBar[]> {
    const mexcInterval =
      intervalKey === '1h' ? '60m' : intervalKey === '4h' ? '4h' : intervalKey === '1d' ? '1d' : '60m';
    const cappedCount = Math.min(Math.max(desiredCount, 60), 750);
    const url = `https://api.mexc.com/api/v3/klines?symbol=${encodeURIComponent(
      symbol,
    )}&interval=${mexcInterval}&limit=${cappedCount}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'AlgoLab-Sandbox/1.0', Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error(`MEXC REST returned HTTP ${resp.status} for ${symbol}`);
    }
    const rows = (await resp.json()) as Array<[number, string, string, string, string, string, ...unknown[]]>;
    return rows.map((r, idx) => ({
      index: idx,
      timestamp: formatUtcFromUnixSeconds(Math.floor(Number(r[0]) / 1000)),
      open: roundPrice(Number(r[1])),
      high: roundPrice(Number(r[2])),
      low: roundPrice(Number(r[3])),
      close: roundPrice(Number(r[4])),
      volume: round2(Number(r[5])),
    }));
  }

  async function fetchYahooGenericCandles(
    symbol: string,
    interval: '1h' | '1d',
    range: '1mo' | '3mo' | '6mo' | '1y' | '2y',
  ): Promise<OhlcvBar[]> {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol,
    )}?interval=${interval}&range=${range}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
    });
    if (!res.ok) {
      throw new Error(`Yahoo Finance returned HTTP ${res.status} for ${symbol}`);
    }
    const payload = (await res.json()) as {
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
      throw new Error(`No data returned for ${symbol}`);
    }

    const bars: OhlcvBar[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;
      bars.push({
        index: bars.length,
        timestamp: formatUtcFromUnixSeconds(timestamps[i]),
        open: roundPrice(o),
        high: roundPrice(h),
        low: roundPrice(l),
        close: roundPrice(c),
        volume: round2(v),
      });
    }
    return bars;
  }

  async function fetchCoinbasePaginatedCandles(
    productId: string,
    intervalKey: string,
    desiredCount: number,
  ): Promise<OhlcvBar[]> {
    const spec = COINBASE_GRANULARITY[intervalKey];
    if (!spec) {
      throw new Error(
        `Unsupported Coinbase interval "${intervalKey}". Supported: ${Object.keys(COINBASE_GRANULARITY).join(', ')}`,
      );
    }

    const cappedCount = Math.min(Math.max(desiredCount, 60), 750);
    const nowSec = Math.floor(Date.now() / 1000);
    const byStart = new Map<number, OhlcvBar>();
    let cursorEnd = nowSec;
    let guard = 0;

    while (byStart.size < cappedCount && guard < 4) {
      guard += 1;
      const batchSpan = spec.seconds * 340; // Strictly under Coinbase's 350-candle max
      const cursorStart = cursorEnd - batchSpan;
      const url = `https://api.coinbase.com/api/v3/brokerage/market/products/${encodeURIComponent(
        productId,
      )}/candles?start=${cursorStart}&end=${cursorEnd}&granularity=${spec.enumName}&limit=350`;

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'AlgoLab-Sandbox/1.0',
          Accept: 'application/json',
        },
      });
      if (!response.ok) {
        throw new Error(`Coinbase REST returned HTTP ${response.status} for ${productId}`);
      }

      const payload = (await response.json()) as {
        candles?: Array<{
          start: string;
          low: string;
          high: string;
          open: string;
          close: string;
          volume: string;
        }>;
      };

      const rows = payload.candles ?? [];
      if (rows.length === 0) break;

      for (const r of rows) {
        const startSec = Number(r.start);
        if (!Number.isFinite(startSec) || byStart.has(startSec)) continue;
        byStart.set(startSec, {
          index: 0,
          timestamp: formatUtcFromUnixSeconds(startSec),
          open: roundPrice(Number(r.open)),
          high: roundPrice(Number(r.high)),
          low: roundPrice(Number(r.low)),
          close: roundPrice(Number(r.close)),
          volume: round2(Number(r.volume)),
        });
      }

      cursorEnd = cursorStart - spec.seconds;
    }

    const sortedKeys = Array.from(byStart.keys()).sort((a, b) => a - b);
    return sortedKeys.slice(-cappedCount).map((ts, idx) => ({
      ...byStart.get(ts)!,
      index: idx,
    }));
  }

  function parseScreenerRatios(html: string, symbol: string, companyId: string): ScreenerFundamentals {
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const name = titleMatch ? decodeXmlEntities(titleMatch[1]) : symbol;

    const extractMetric = (labelPattern: string): string | undefined => {
      const re = new RegExp(
        `<span class="name">[^<]*${labelPattern}[^<]*<\\/span>[\\s\\S]*?<span class="number">([\\d.,-]+)<\\/span>`,
        'i',
      );
      const m = html.match(re);
      return m?.[1]?.trim();
    };

    return {
      companyId,
      name,
      marketCap: extractMetric('Market Cap'),
      stockPe: extractMetric('Stock P\\/E'),
      roe: extractMetric('ROE'),
    };
  }

  async function fetchScreenerCompanyAndPrices(
    symbol: string,
    desiredCount: number,
    forceRefresh: boolean,
  ): Promise<{
    candles: OhlcvBar[];
    fundamentals: ScreenerFundamentals;
    status: 'live' | 'stale';
    timestamp: string;
    note?: string;
    budgetUsed: number;
  }> {
    const store = readProbCache();
    store.companies = store.companies ?? {};
    store.series = store.series ?? {};

    const budget = getScreenerBudgetCount(store);
    const seriesKey = `screener:${symbol}`;
    const existingSeries = store.series[seriesKey];
    const existingCompany = store.companies[symbol];

    // Serve 3h price cache if fresh and user did not force refresh
    if (
      !forceRefresh &&
      existingSeries &&
      Date.now() - existingSeries.fetchedAtMs < SCREENER_PRICE_TTL_MS &&
      existingSeries.candles.length >= 30
    ) {
      return {
        candles: existingSeries.candles.slice(-desiredCount).map((c, idx) => ({ ...c, index: idx })),
        fundamentals: existingSeries.fundamentals ?? { companyId: '', name: symbol },
        status: 'live',
        timestamp: existingSeries.timestamp,
        note: 'Served from 3-hour Screener.in price cache to protect your 50/day anonymous quota.',
        budgetUsed: budget.count,
      };
    }

    // Check daily budget before hitting Screener.in
    if (budget.count >= SCREENER_DAILY_BUDGET) {
      if (existingSeries) {
        return {
          candles: existingSeries.candles.slice(-desiredCount).map((c, idx) => ({ ...c, index: idx })),
          fundamentals: existingSeries.fundamentals ?? { companyId: '', name: symbol },
          status: 'stale',
          timestamp: existingSeries.timestamp,
          note: `Screener.in daily anonymous limit (${SCREENER_DAILY_BUDGET}/day) reached — serving cached data. Log in on Screener.in to raise limit.`,
          budgetUsed: budget.count,
        };
      }
      throw new Error(`Screener.in daily anonymous budget (${SCREENER_DAILY_BUDGET}/day) exhausted.`);
    }

    try {
      let fundamentals: ScreenerFundamentals | undefined =
        existingCompany && Date.now() - existingCompany.fetchedAtMs < SCREENER_COMPANY_TTL_MS
          ? existingCompany.data
          : undefined;

      let consolidated = true;
      if (!fundamentals) {
        await waitScreenerPoliteness();
        budget.count += 1;
        store.screenerBudget = budget;

        let pageRes = await fetch(`https://www.screener.in/company/${encodeURIComponent(symbol)}/consolidated/`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
        });
        if (!pageRes.ok) {
          consolidated = false;
          await waitScreenerPoliteness();
          budget.count += 1;
          store.screenerBudget = budget;
          pageRes = await fetch(`https://www.screener.in/company/${encodeURIComponent(symbol)}/`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
          });
        }
        if (!pageRes.ok) {
          throw new Error(`Screener.in returned HTTP ${pageRes.status} for ${symbol}`);
        }
        const html = await pageRes.text();
        const idMatch = html.match(/data-company-id="(\d+)"/);
        if (!idMatch?.[1]) {
          throw new Error(`Could not locate Screener.in company ID for ${symbol}`);
        }
        fundamentals = parseScreenerRatios(html, symbol, idMatch[1]);
        store.companies[symbol] = { fetchedAtMs: Date.now(), data: fundamentals };
      }

      // Fetch daily prices (~246 trading days per 365 calendar days; if user wants 500, merge 365d + 1095d or use 365d daily)
      await waitScreenerPoliteness();
      budget.count += 1;
      store.screenerBudget = budget;

      const chartUrl = `https://www.screener.in/api/company/${fundamentals.companyId}/chart/?q=Price-DMA50-DMA200-Volume&days=365&consolidated=${consolidated}`;
      let chartRes = await fetch(chartUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', Accept: 'application/json' },
      });
      if (!chartRes.ok && consolidated) {
        chartRes = await fetch(
          `https://www.screener.in/api/company/${fundamentals.companyId}/chart/?q=Price-DMA50-DMA200-Volume&days=365&consolidated=false`,
          {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', Accept: 'application/json' },
          },
        );
      }
      if (!chartRes.ok) {
        throw new Error(`Screener.in chart API returned HTTP ${chartRes.status}`);
      }

      const chartJson = (await chartRes.json()) as {
        datasets?: Array<{ metric: string; values: Array<[string, string | number, ...unknown[]]> }>;
      };
      const priceSeries = chartJson.datasets?.find((d) => d.metric === 'Price')?.values ?? [];
      const volSeries = chartJson.datasets?.find((d) => d.metric === 'Volume')?.values ?? [];
      const dma50Series = chartJson.datasets?.find((d) => d.metric === 'DMA50')?.values ?? [];
      const dma200Series = chartJson.datasets?.find((d) => d.metric === 'DMA200')?.values ?? [];

      if (priceSeries.length === 0) {
        throw new Error(`Screener.in returned empty price history for ${symbol}`);
      }

      const volByDate = new Map<string, number>();
      for (const row of volSeries) {
        volByDate.set(String(row[0]), Number(row[1]) || 0);
      }

      const candles: OhlcvBar[] = [];
      let prevClose: number | null = null;
      for (let i = 0; i < priceSeries.length; i++) {
        const dt = String(priceSeries[i][0]);
        const c = Number(priceSeries[i][1]);
        if (!Number.isFinite(c) || c <= 0) continue;
        const o = prevClose ?? c;
        const h = Math.max(o, c);
        const l = Math.min(o, c);
        candles.push({
          index: candles.length,
          timestamp: `${dt} 15:30`,
          open: round2(o),
          high: round2(h),
          low: round2(l),
          close: round2(c),
          volume: round2(volByDate.get(dt) ?? 0),
        });
        prevClose = c;
      }

      const latestDma50 = dma50Series.length > 0 ? Number(dma50Series[dma50Series.length - 1][1]) : undefined;
      const latestDma200 = dma200Series.length > 0 ? Number(dma200Series[dma200Series.length - 1][1]) : undefined;
      const enrichedFundamentals: ScreenerFundamentals = {
        ...fundamentals,
        dma50: latestDma50 && Number.isFinite(latestDma50) ? round2(latestDma50) : undefined,
        dma200: latestDma200 && Number.isFinite(latestDma200) ? round2(latestDma200) : undefined,
      };

      const timestamp = nowUtcLabel();
      store.series[seriesKey] = {
        fetchedAtMs: Date.now(),
        timestamp,
        source: 'Screener.in',
        cadence: 'Daily / end-of-day',
        currencySymbol: '₹',
        candles,
        fundamentals: enrichedFundamentals,
      };
      writeProbCache(store);

      return {
        candles: candles.slice(-desiredCount).map((c, idx) => ({ ...c, index: idx })),
        fundamentals: enrichedFundamentals,
        status: 'live',
        timestamp,
        budgetUsed: budget.count,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screener fetch failed';
      if (existingSeries) {
        return {
          candles: existingSeries.candles.slice(-desiredCount).map((c, idx) => ({ ...c, index: idx })),
          fundamentals: existingSeries.fundamentals ?? { companyId: '', name: symbol },
          status: 'stale',
          timestamp: existingSeries.timestamp,
          note: `${msg} — serving cached Screener.in snapshot.`,
          budgetUsed: budget.count,
        };
      }
      throw new Error(msg);
    }
  }

  app.get('/api/probability-data', async (req: Request, res: Response) => {
    const symbol = String(req.query.symbol ?? 'BTC-USD').toUpperCase();
    const interval = String(req.query.interval ?? '1h');
    const desiredCount = Math.min(Math.max(Number(req.query.limit ?? 500) || 500, 60), 750);
    const forceRefresh = String(req.query.force ?? 'false') === 'true';

    const store = readProbCache();
    store.series = store.series ?? {};

    if (symbol === 'RIVERUSDT') {
      const cacheKey = `mexc:${symbol}:${interval}:${desiredCount}`;
      try {
        const candles = await fetchMexcCandles('RIVERUSDT', interval, desiredCount);
        const timestamp = nowUtcLabel();
        store.series[cacheKey] = {
          fetchedAtMs: Date.now(),
          timestamp,
          source: 'MEXC',
          cadence: `MEXC Spot (${interval})`,
          currencySymbol: '$',
          candles,
        };
        writeProbCache(store);
        res.json({
          symbol,
          assetClass: 'crypto',
          source: 'MEXC Public Spot API',
          cadence: `24/7 Crypto / ${interval} candles`,
          currencySymbol: '$',
          status: 'live',
          timestamp,
          candles,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'MEXC REST failed';
        const cached = store.series[cacheKey];
        if (cached) {
          res.json({
            symbol,
            assetClass: 'crypto',
            source: 'MEXC Public Spot API',
            cadence: cached.cadence,
            currencySymbol: '$',
            status: 'stale',
            timestamp: cached.timestamp,
            note: `${msg} — serving cached MEXC candles.`,
            candles: cached.candles,
          });
          return;
        }
        res.status(502).json({ error: msg });
        return;
      }
    }

    if (symbol === 'USD/JPY' || symbol === 'USD/GBP') {
      const yahooSym = symbol === 'USD/JPY' ? 'USDJPY=X' : 'USDGBP=X';
      const yInterval: '1h' | '1d' = interval === '1h' || interval === '4h' ? '1h' : '1d';
      const yRange: '1mo' | '2y' = yInterval === '1h' ? '1mo' : '2y';
      const cacheKey = `fx:${symbol}:${interval}:${desiredCount}`;
      try {
        const rawCandles = await fetchYahooGenericCandles(yahooSym, yInterval, yRange);
        const candles =
          interval === '4h'
            ? rawCandles
                .filter((_, idx) => idx % 4 === 0)
                .map((c, idx) => ({ ...c, index: idx }))
                .slice(-desiredCount)
            : rawCandles.slice(-desiredCount).map((c, idx) => ({ ...c, index: idx }));
        const timestamp = nowUtcLabel();
        store.series[cacheKey] = {
          fetchedAtMs: Date.now(),
          timestamp,
          source: 'Yahoo Finance',
          cadence: `Forex (${interval})`,
          currencySymbol: symbol === 'USD/JPY' ? '¥' : '£',
          candles,
        };
        writeProbCache(store);
        res.json({
          symbol,
          assetClass: 'forex',
          source: 'Yahoo Finance FX',
          cadence: `Forex 24/5 / ${interval} candles`,
          currencySymbol: symbol === 'USD/JPY' ? '¥' : '£',
          status: 'live',
          timestamp,
          candles,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Forex feed failed';
        const cached = store.series[cacheKey];
        if (cached) {
          res.json({
            symbol,
            assetClass: 'forex',
            source: 'Yahoo Finance FX',
            cadence: cached.cadence,
            currencySymbol: cached.currencySymbol,
            status: 'stale',
            timestamp: cached.timestamp,
            note: `${msg} — serving cached FX candles.`,
            candles: cached.candles,
          });
          return;
        }
        res.status(502).json({ error: msg });
        return;
      }
    }

    const isCrypto = new Set([
      'BTC-USD',
      'ETH-USD',
      'SOL-USD',
      'XRP-USD',
      'DOGE-USD',
      'SHIB-USD',
      'PEPE-USD',
      'WIF-USD',
      'BONK-USD',
      'FLOKI-USD',
      'POPCAT-USD',
      'MOG-USD',
    ]).has(symbol);

    if (isCrypto) {
      const cacheKey = `coinbase:${symbol}:${interval}:${desiredCount}`;
      try {
        const candles = await fetchCoinbasePaginatedCandles(symbol, interval, desiredCount);
        const timestamp = nowUtcLabel();
        store.series[cacheKey] = {
          fetchedAtMs: Date.now(),
          timestamp,
          source: 'Coinbase',
          cadence: `Coinbase Advanced Trade (${interval})`,
          currencySymbol: '$',
          candles,
        };
        writeProbCache(store);
        res.json({
          symbol,
          assetClass: 'crypto',
          source: 'Coinbase',
          cadence: `Real-time / ${interval} candles`,
          currencySymbol: '$',
          status: 'live',
          timestamp,
          candles,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Coinbase REST failed';
        const cached = store.series[cacheKey];
        if (cached) {
          res.json({
            symbol,
            assetClass: 'crypto',
            source: 'Coinbase',
            cadence: cached.cadence,
            currencySymbol: '$',
            status: 'stale',
            timestamp: cached.timestamp,
            note: `${msg} — serving cached Coinbase candles.`,
            candles: cached.candles,
          });
          return;
        }
        res.status(502).json({ error: msg });
        return;
      }
    }

    // Indian Stocks via Screener.in (Daily / end-of-day only)
    const allowedStocks = new Set([
      'ETERNAL',
      'SUZLON',
      'YESBANK',
      'IDEA',
      'NHPC',
      'IRFC',
      'RELIANCE',
      'TCS',
      'INFY',
      'HDFCBANK',
      'ICICIBANK',
      'SBIN',
      'ITC',
    ]);
    if (!allowedStocks.has(symbol)) {
      res.status(400).json({
        error: 'Unsupported symbol for Probability Analysis. Choose a supported crypto pair, Forex pair, or NSE stock. Gold is omitted.',
      });
      return;
    }

    try {
      const result = await fetchScreenerCompanyAndPrices(symbol, desiredCount, forceRefresh);
      res.json({
        symbol,
        assetClass: 'indian_stock',
        source: 'Screener.in',
        cadence: 'Daily / end-of-day',
        currencySymbol: '₹',
        status: result.status,
        timestamp: result.timestamp,
        note: result.note,
        fundamentals: result.fundamentals,
        budgetUsed: result.budgetUsed,
        dailyBudgetMax: SCREENER_DAILY_BUDGET,
        candles: result.candles,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screener.in fetch failed';
      res.status(502).json({ error: msg });
    }
  });

  // --- Asset-Class-First Endpoints (/api/crypto-tab, /api/crypto-bubbles, /api/indian-tab, /api/gold-tab, /api/forex-tab, /api/news-trends) ---
  const ASSET_CACHE_PATH = '/tmp/algolab_asset_tabs_cache.json';

  interface CryptoCoinInfo {
    symbol: string;
    productId: string;
    name: string;
    group: 'core' | 'memecoin';
    exchangeSource: 'Coinbase' | 'MEXC Spot';
    listedOnCoinbase: boolean;
    priceUsd?: number;
    change24hPct?: number;
  }

  interface ShareholdingRow {
    holder: string;
    latestPct: number;
    prevPct: number;
    changePp: number;
  }

  interface IndianDealRow {
    date: string;
    type: 'Bulk Deal' | 'Block Deal';
    clientName: string;
    side: 'BUY' | 'SELL';
    quantity: number;
    price: number;
  }

  interface CryptoBubbleEntry {
    id: string;
    symbol: string;
    name: string;
    rank: number;
    price: number;
    marketcap: number;
    volume: number;
    performance: {
      hour: number;
      hour4: number;
      day: number;
      week: number;
      month: number;
    };
  }

  interface ForexFactoryEvent {
    title: string;
    country: string;
    date: string;
    impact: 'High' | 'Medium' | 'Low' | 'Holiday';
    forecast: string;
    previous: string;
    whyItMatters: string;
  }

  interface TrendingNewsItem {
    date: string;
    title: string;
    category: 'Crypto' | 'Forex' | 'Indian Stocks' | 'Macro';
    sentiment: 'Bullish' | 'Bearish' | 'Neutral';
    source: string;
    whyItMatters: string;
  }

  interface AssetTabsCache {
    coinbaseProducts?: { fetchedAtMs: number; ids: string[] };
    cryptoCandles?: Record<string, { timestamp: string; candles: OhlcvBar[] }>;
    cryptoBubbles?: { fetchedAtMs: number; timestamp: string; items: CryptoBubbleEntry[] };
    indianQuotes?: Record<string, { timestamp: string; price: number; prevClose: number; changePct: number; candles: OhlcvBar[] }>;
    indianShareholding?: Record<string, { fetchedAtMs: number; timestamp: string; quarters: string[]; rows: ShareholdingRow[]; name: string }>;
    goldSnapshot?: {
      timestamp: string;
      xauUsdPrice: number;
      xauDayChangePct: number;
      xauRoc5dPct: number;
      xauSma20: number;
      xauBias: 'Bullish Bias' | 'Bearish Bias' | 'Neutral';
      spotInrPer10g: number;
      mcxApproxImportInrPer10g: number;
      comexUsdPerOz: number;
      usdInr: number;
      goldBeesInr: number;
      dayChangePct: number;
      source: string;
      candles: OhlcvBar[];
      xauCandles: OhlcvBar[];
    };
    forexSnapshot?: Record<string, { timestamp: string; candles: OhlcvBar[]; price: number; changePct: number; roc5dPct: number; sma20: number; bias: 'Bullish' | 'Bearish' | 'Neutral' }>;
    forexFactory?: { fetchedAtMs: number; timestamp: string; events: ForexFactoryEvent[] };
    trendingNews?: { fetchedAtMs: number; timestamp: string; items: TrendingNewsItem[] };
  }

  function readAssetCache(): AssetTabsCache {
    try {
      if (fs.existsSync(ASSET_CACHE_PATH)) {
        return JSON.parse(fs.readFileSync(ASSET_CACHE_PATH, 'utf-8')) as AssetTabsCache;
      }
    } catch {
      // Ignore corrupt cache
    }
    return {};
  }

  function writeAssetCache(cache: AssetTabsCache): void {
    try {
      fs.writeFileSync(ASSET_CACHE_PATH, JSON.stringify(cache, null, 2), 'utf-8');
    } catch {
      // Ignore read-only fs
    }
  }

  const CRYPTO_CATALOG: Array<{
    symbol: string;
    productId: string;
    name: string;
    group: 'core' | 'memecoin';
    exchangeSource: 'Coinbase' | 'MEXC Spot';
  }> = [
    { symbol: 'BTC', productId: 'BTC-USD', name: 'Bitcoin', group: 'core', exchangeSource: 'Coinbase' },
    { symbol: 'ETH', productId: 'ETH-USD', name: 'Ethereum', group: 'core', exchangeSource: 'Coinbase' },
    { symbol: 'SOL', productId: 'SOL-USD', name: 'Solana', group: 'core', exchangeSource: 'Coinbase' },
    { symbol: 'XRP', productId: 'XRP-USD', name: 'XRP', group: 'core', exchangeSource: 'Coinbase' },
    { symbol: 'RIVER', productId: 'RIVERUSDT', name: 'River (RIVER/USDT)', group: 'core', exchangeSource: 'MEXC Spot' },
    { symbol: 'DOGE', productId: 'DOGE-USD', name: 'Dogecoin', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'SHIB', productId: 'SHIB-USD', name: 'Shiba Inu', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'PEPE', productId: 'PEPE-USD', name: 'Pepe', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'WIF', productId: 'WIF-USD', name: 'dogwifhat', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'BONK', productId: 'BONK-USD', name: 'Bonk', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'FLOKI', productId: 'FLOKI-USD', name: 'Floki', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'POPCAT', productId: 'POPCAT-USD', name: 'Popcat', group: 'memecoin', exchangeSource: 'Coinbase' },
    { symbol: 'MOG', productId: 'MOG-USD', name: 'Mog Coin', group: 'memecoin', exchangeSource: 'Coinbase' },
  ];

  async function getCoinbaseProductSet(forceRefresh: boolean): Promise<{ ids: Set<string>; status: 'live' | 'stale'; timestamp: string }> {
    const cache = readAssetCache();
    const fresh = cache.coinbaseProducts && Date.now() - cache.coinbaseProducts.fetchedAtMs < 15 * 60 * 1000;
    if (!forceRefresh && fresh && cache.coinbaseProducts) {
      return {
        ids: new Set(cache.coinbaseProducts.ids),
        status: 'live',
        timestamp: nowUtcLabel(),
      };
    }
    try {
      const resp = await fetch('https://api.exchange.coinbase.com/products', {
        headers: { 'User-Agent': 'AlgoLab-Sandbox/1.0', Accept: 'application/json' },
      });
      if (!resp.ok) throw new Error(`Coinbase products HTTP ${resp.status}`);
      const rows = (await resp.json()) as Array<{ id?: string; status?: string }>;
      const ids = rows
        .filter((r) => r.id && r.status !== 'delisted')
        .map((r) => String(r.id).toUpperCase());
      cache.coinbaseProducts = { fetchedAtMs: Date.now(), ids };
      writeAssetCache(cache);
      return { ids: new Set(ids), status: 'live', timestamp: nowUtcLabel() };
    } catch {
      if (cache.coinbaseProducts) {
        return { ids: new Set(cache.coinbaseProducts.ids), status: 'stale', timestamp: nowUtcLabel() };
      }
      return {
        ids: new Set(['BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD', 'DOGE-USD', 'SHIB-USD']),
        status: 'stale',
        timestamp: nowUtcLabel(),
      };
    }
  }

  app.get('/api/crypto-tab', async (req: Request, res: Response) => {
    const product = String(req.query.product ?? 'BTC-USD').toUpperCase();
    const interval = String(req.query.interval ?? '1h');
    const force = String(req.query.force ?? 'false') === 'true';

    const { ids: listedSet } = await getCoinbaseProductSet(force);

    // Filter out any coin that is not available (user requested removing unavailable coins)
    const catalog: CryptoCoinInfo[] = CRYPTO_CATALOG.filter(
      (item) => item.exchangeSource === 'MEXC Spot' || listedSet.has(item.productId),
    ).map((item) => ({
      ...item,
      listedOnCoinbase: item.exchangeSource === 'Coinbase',
    }));

    const selectedEntry = catalog.find((c) => c.productId === product) ?? catalog[0];
    const cache = readAssetCache();
    cache.cryptoCandles = cache.cryptoCandles ?? {};
    const cKey = `${selectedEntry.productId}:${interval}`;

    try {
      let candles: OhlcvBar[];
      let tickerPriceUsd: number | undefined;
      let tickerChange24h: number | undefined;
      let sourceLabel: string;

      if (selectedEntry.exchangeSource === 'MEXC Spot') {
        const [klineBars, tickResp] = await Promise.all([
          fetchMexcCandles(selectedEntry.productId, interval, 180),
          fetch(`https://api.mexc.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(selectedEntry.productId)}`),
        ]);
        candles = klineBars;
        if (tickResp.ok) {
          const tickJson = (await tickResp.json()) as { lastPrice?: string; priceChangePercent?: string };
          const lp = Number(tickJson.lastPrice);
          const cp = Number(tickJson.priceChangePercent);
          if (Number.isFinite(lp) && lp > 0) tickerPriceUsd = roundPrice(lp);
          if (Number.isFinite(cp)) tickerChange24h = round2(cp * 100);
        }
        sourceLabel = `MEXC Public Spot API (${interval})`;
      } else {
        candles = await fetchCoinbasePaginatedCandles(selectedEntry.productId, interval, 180);
        sourceLabel = `Coinbase Exchange WebSocket + Advanced Trade REST (${interval})`;
      }

      const ts = nowUtcLabel();
      cache.cryptoCandles[cKey] = { timestamp: ts, candles };
      writeAssetCache(cache);

      const lastClose = tickerPriceUsd ?? candles[candles.length - 1]?.close ?? 0;
      const refIdx = Math.max(0, candles.length - (interval === '1d' ? 2 : interval === '4h' ? 7 : 25));
      const refClose = candles[refIdx]?.close ?? lastClose;
      const fallbackChangePct = refClose > 0 ? round2(((lastClose - refClose) / refClose) * 100) : 0;

      res.json({
        selected: {
          ...selectedEntry,
          priceUsd: lastClose,
          change24hPct: tickerChange24h ?? fallbackChangePct,
        },
        catalog,
        listedOnCoinbase: selectedEntry.listedOnCoinbase,
        source: sourceLabel,
        status: 'live',
        timestamp: ts,
        candles,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Crypto candle fetch failed';
      const cached = cache.cryptoCandles[cKey];
      if (cached) {
        const lastClose = cached.candles[cached.candles.length - 1]?.close ?? 0;
        res.json({
          selected: { ...selectedEntry, priceUsd: lastClose, change24hPct: 0 },
          catalog,
          listedOnCoinbase: selectedEntry.listedOnCoinbase,
          source: `${selectedEntry.exchangeSource} Cached Fallback`,
          status: 'stale',
          timestamp: cached.timestamp,
          note: `${msg} — showing stale cached candles.`,
          candles: cached.candles,
        });
        return;
      }
      res.status(502).json({ error: msg, catalog });
    }
  });

  app.get('/api/crypto-bubbles', async (req: Request, res: Response) => {
    const force = String(req.query.force ?? 'false') === 'true';
    const cache = readAssetCache();
    const fresh = cache.cryptoBubbles && Date.now() - cache.cryptoBubbles.fetchedAtMs < 5 * 60 * 1000;
    if (!force && fresh && cache.cryptoBubbles) {
      res.json({
        ...cache.cryptoBubbles,
        source: 'CryptoBubbles.net (backend/data/bubbles1000.usd.json)',
        status: 'live',
      });
      return;
    }

    try {
      const resp = await fetch('https://cryptobubbles.net/backend/data/bubbles1000.usd.json', {
        headers: { 'User-Agent': 'Mozilla/5.0 (AlgoLab-Sandbox/1.0)', Accept: 'application/json' },
      });
      if (!resp.ok) throw new Error(`CryptoBubbles HTTP ${resp.status}`);
      const raw = (await resp.json()) as Array<{
        id?: string;
        symbol?: string;
        name?: string;
        rank?: number;
        price?: number;
        marketcap?: number;
        volume?: number;
        stable?: boolean;
        performance?: { hour?: number; hour4?: number; day?: number; week?: number; month?: number };
      }>;

      const filtered = raw.filter((c) => !c.stable && c.symbol && Number(c.price) > 0);
      const top = filtered.slice(0, 55);
      const river = filtered.find((c) => String(c.symbol).toUpperCase() === 'RIVER');
      const combined = river && !top.some((c) => c.symbol === 'RIVER') ? [...top, river] : top;

      const items: CryptoBubbleEntry[] = combined.map((c) => ({
        id: String(c.id ?? c.symbol),
        symbol: String(c.symbol ?? '').toUpperCase(),
        name: String(c.name ?? c.symbol),
        rank: Number(c.rank ?? 999),
        price: roundPrice(Number(c.price ?? 0)),
        marketcap: Math.round(Number(c.marketcap ?? 0)),
        volume: Math.round(Number(c.volume ?? 0)),
        performance: {
          hour: round2(Number(c.performance?.hour ?? 0)),
          hour4: round2(Number(c.performance?.hour4 ?? 0)),
          day: round2(Number(c.performance?.day ?? 0)),
          week: round2(Number(c.performance?.week ?? 0)),
          month: round2(Number(c.performance?.month ?? 0)),
        },
      }));

      const snapshot = {
        fetchedAtMs: Date.now(),
        timestamp: nowUtcLabel(),
        items,
      };
      cache.cryptoBubbles = snapshot;
      writeAssetCache(cache);
      res.json({
        ...snapshot,
        source: 'CryptoBubbles.net (backend/data/bubbles1000.usd.json)',
        status: 'live',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CryptoBubbles unreachable';
      if (cache.cryptoBubbles) {
        res.json({
          ...cache.cryptoBubbles,
          source: 'CryptoBubbles.net (Cached)',
          status: 'stale',
          note: `${msg} — serving cached CryptoBubbles snapshot.`,
        });
        return;
      }
      res.status(502).json({ error: msg, items: [] });
    }
  });

  const INDIAN_WATCHLIST: Array<{ symbol: string; yahooSymbol: string; name: string; tag: string; thesis: string }> = [
    { symbol: 'ETERNAL', yahooSymbol: 'ETERNAL.NS', name: 'Eternal Ltd (formerly Zomato)', tag: 'Tracked Watchlist', thesis: 'Food delivery & quick-commerce leader tracked for institutional FII/DII flows.' },
    { symbol: 'SUZLON', yahooSymbol: 'SUZLON.NS', name: 'Suzlon Energy Ltd', tag: 'Low-Priced Prospect', thesis: 'Renewable wind-turbine manufacturer with debt turnaround and strong order book.' },
    { symbol: 'YESBANK', yahooSymbol: 'YESBANK.NS', name: 'Yes Bank Ltd', tag: 'Low-Priced Prospect', thesis: 'Private sector bank in multi-year balance sheet recovery.' },
    { symbol: 'IDEA', yahooSymbol: 'IDEA.NS', name: 'Vodafone Idea Ltd', tag: 'Low-Priced Prospect', thesis: 'High-beta telecom turnaround stock sensitive to tariff & funding updates.' },
    { symbol: 'NHPC', yahooSymbol: 'NHPC.NS', name: 'NHPC Ltd', tag: 'Low-Priced Prospect', thesis: 'State-backed hydro & solar power generator trading under ₹100.' },
    { symbol: 'IRFC', yahooSymbol: 'IRFC.NS', name: 'Indian Railway Finance Corp', tag: 'Low-Priced Prospect', thesis: 'Dedicated railway infrastructure financier backed by Government of India.' },
  ];

  const FII_UNIVERSE: Array<{ symbol: string; name: string }> = [
    { symbol: 'ETERNAL', name: 'Eternal Ltd (Zomato)' },
    { symbol: 'RELIANCE', name: 'Reliance Industries' },
    { symbol: 'HDFCBANK', name: 'HDFC Bank' },
    { symbol: 'ICICIBANK', name: 'ICICI Bank' },
    { symbol: 'INFY', name: 'Infosys' },
    { symbol: 'TCS', name: 'Tata Consultancy Services' },
    { symbol: 'SBIN', name: 'State Bank of India' },
    { symbol: 'BHARTIARTL', name: 'Bharti Airtel' },
    { symbol: 'AXISBANK', name: 'Axis Bank' },
    { symbol: 'SUZLON', name: 'Suzlon Energy' },
    { symbol: 'IRFC', name: 'IRFC' },
    { symbol: 'ITC', name: 'ITC Ltd' },
  ];

  function isNseMarketHoursIst(): boolean {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
    if (weekday === 'Sat' || weekday === 'Sun') return false;
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const mins = hour * 60 + minute;
    return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
  }

  function parseScreenerShareholding(html: string): {
    quarters: string[];
    rows: ShareholdingRow[];
    name: string;
  } {
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const name = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
    const shpIdx = html.indexOf('id="quarterly-shp"');
    if (shpIdx < 0) return { quarters: [], rows: [], name };

    const slice = html.slice(shpIdx, shpIdx + 12000);
    const tableEnd = slice.indexOf('</table>');
    const tableHtml = tableEnd > 0 ? slice.slice(0, tableEnd) : slice;

    const quarters: string[] = [];
    const thMatches = tableHtml.match(/<th[^>]*>([\s\S]*?)<\/th>/gi) ?? [];
    for (const th of thMatches) {
      const txt = decodeXmlEntities(th);
      if (txt) quarters.push(txt);
    }

    const rows: ShareholdingRow[] = [];
    const trMatches = tableHtml.match(/<tbody[\s\S]*?<\/tbody>/i)?.[0]?.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    for (const tr of trMatches) {
      const tdMatches = tr.match(/<td[\s\S]*?<\/td>/gi) ?? [];
      if (tdMatches.length < 3) continue;
      const rawHolder = decodeXmlEntities(tdMatches[0] ?? '').replace(/\+/g, '').trim();
      const values = tdMatches
        .slice(1)
        .map((td) => parseFloat(decodeXmlEntities(td).replace(/%/g, '').trim()))
        .filter((n) => Number.isFinite(n));
      if (!rawHolder || values.length === 0) continue;
      if (!/(Promoter|FII|DII|Government|Public)/i.test(rawHolder)) continue;

      const latestPct = round2(values[values.length - 1]);
      const prevPct = values.length >= 2 ? round2(values[values.length - 2]) : latestPct;
      rows.push({
        holder: rawHolder,
        latestPct,
        prevPct,
        changePp: round2(latestPct - prevPct),
      });
    }

    return { quarters: quarters.slice(-4), rows, name };
  }

  async function fetchScreenerShareholdingForSymbol(
    symbol: string,
    defaultName: string,
    cache: AssetTabsCache,
    force = false,
  ): Promise<{ fetchedAtMs: number; timestamp: string; quarters: string[]; rows: ShareholdingRow[]; name: string } | undefined> {
    cache.indianShareholding = cache.indianShareholding ?? {};
    const existing = cache.indianShareholding[symbol];
    const ageMs = existing ? Date.now() - existing.fetchedAtMs : Infinity;
    if (!force && existing && ageMs < SCREENER_COMPANY_TTL_MS) {
      return existing;
    }
    try {
      await waitScreenerPoliteness();
      let pageRes = await fetch(`https://www.screener.in/company/${encodeURIComponent(symbol)}/consolidated/`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      });
      if (!pageRes.ok) {
        await waitScreenerPoliteness();
        pageRes = await fetch(`https://www.screener.in/company/${encodeURIComponent(symbol)}/`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
        });
      }
      if (!pageRes.ok) return existing;
      const html = await pageRes.text();
      const parsed = parseScreenerShareholding(html);
      if (parsed.rows.length > 0) {
        const entry = {
          fetchedAtMs: Date.now(),
          timestamp: nowUtcLabel(),
          quarters: parsed.quarters,
          rows: parsed.rows,
          name: parsed.name || defaultName,
        };
        cache.indianShareholding[symbol] = entry;
        return entry;
      }
    } catch {
      // Fallback to cached
    }
    return existing;
  }

  app.get('/api/indian-tab', async (req: Request, res: Response) => {
    const rawSymbol = String(req.query.symbol ?? 'ETERNAL').toUpperCase();
    const force = String(req.query.force ?? 'false') === 'true';
    const meta = INDIAN_WATCHLIST.find((w) => w.symbol === rawSymbol) ?? INDIAN_WATCHLIST[0];

    const cache = readAssetCache();
    cache.indianQuotes = cache.indianQuotes ?? {};
    cache.indianShareholding = cache.indianShareholding ?? {};

    const nseOpen = isNseMarketHoursIst();
    const quoteFreshnessBadge = nseOpen ? 'Live quote' : 'End-of-day';

    // 1. Fetch Nifty 50, Bank Nifty, and Sensex Index details
    const indexDefs = [
      { id: 'NIFTY50', yahoo: '^NSEI', name: 'Nifty 50', subtitle: 'NSE Top 50 Benchmark' },
      { id: 'BANKNIFTY', yahoo: '^NSEBANK', name: 'Bank Nifty', subtitle: 'NSE Banking Sector Index' },
      { id: 'SENSEX', yahoo: '^BSESN', name: 'BSE Sensex', subtitle: 'BSE Top 30 Blue-Chips' },
    ];
    const indices = await Promise.all(
      indexDefs.map(async (idxDef) => {
        try {
          const bars = await fetchYahooGenericCandles(idxDef.yahoo, '1d', '3mo');
          const last = bars[bars.length - 1];
          const prev = bars[bars.length - 2] ?? last;
          const fiveAgo = bars[Math.max(0, bars.length - 6)] ?? prev;
          const last20 = bars.slice(-20);
          const sma20 = last20.reduce((s, b) => s + b.close, 0) / Math.max(last20.length, 1);
          const changePct = prev.close > 0 ? round2(((last.close - prev.close) / prev.close) * 100) : 0;
          const roc5dPct = fiveAgo.close > 0 ? round2(((last.close - fiveAgo.close) / fiveAgo.close) * 100) : 0;
          const bias: 'Bullish' | 'Bearish' | 'Neutral' =
            last.close > sma20 && roc5dPct > 0.3
              ? 'Bullish'
              : last.close < sma20 && roc5dPct < -0.3
                ? 'Bearish'
                : 'Neutral';
          return {
            id: idxDef.id,
            symbol: idxDef.yahoo,
            name: idxDef.name,
            subtitle: idxDef.subtitle,
            price: round2(last.close),
            changePct,
            roc5dPct,
            sma20: round2(sma20),
            bias,
            dayHigh: round2(last.high),
            dayLow: round2(last.low),
            status: 'live' as const,
            timestamp: nowUtcLabel(),
          };
        } catch {
          return {
            id: idxDef.id,
            symbol: idxDef.yahoo,
            name: idxDef.name,
            subtitle: idxDef.subtitle,
            price: 0,
            changePct: 0,
            roc5dPct: 0,
            sma20: 0,
            bias: 'Neutral' as const,
            dayHigh: 0,
            dayLow: 0,
            status: 'stale' as const,
            timestamp: nowUtcLabel(),
          };
        }
      }),
    );

    // 2. Fetch NSE Daily FII / DII Cash Flow (Buy / Sell / Net in INR Crores)
    let nseDailyFiiDii: {
      date: string;
      fii?: { buyCr: number; sellCr: number; netCr: number };
      dii?: { buyCr: number; sellCr: number; netCr: number };
      source: string;
      status: 'live' | 'stale';
    } = {
      date: 'Latest session',
      source: 'NSE India (fiidiiTradeReact)',
      status: 'stale',
    };
    try {
      const fiiRes = await fetch('https://www.nseindia.com/api/fiidiiTradeReact', {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', Accept: 'application/json' },
      });
      if (fiiRes.ok) {
        const arr = (await fiiRes.json()) as Array<{
          category?: string;
          date?: string;
          buyValue?: string;
          sellValue?: string;
          netValue?: string;
        }>;
        const fiiRow = arr.find((r) => String(r.category).toUpperCase().includes('FII'));
        const diiRow = arr.find((r) => String(r.category).toUpperCase().includes('DII'));
        nseDailyFiiDii = {
          date: fiiRow?.date ?? diiRow?.date ?? 'Latest session',
          fii: fiiRow
            ? {
                buyCr: round2(Number(fiiRow.buyValue ?? 0)),
                sellCr: round2(Number(fiiRow.sellValue ?? 0)),
                netCr: round2(Number(fiiRow.netValue ?? 0)),
              }
            : undefined,
          dii: diiRow
            ? {
                buyCr: round2(Number(diiRow.buyValue ?? 0)),
                sellCr: round2(Number(diiRow.sellValue ?? 0)),
                netCr: round2(Number(diiRow.netValue ?? 0)),
              }
            : undefined,
          source: 'NSE India Daily Cash Activity',
          status: 'live',
        };
      }
    } catch {
      // Handled gracefully
    }

    // 3. Fetch Watchlist Quotes + Selected Stock Candles (Yahoo Finance NSE)
    const watchlistQuotes = await Promise.all(
      INDIAN_WATCHLIST.map(async (item) => {
        try {
          const { candles } = await fetchYahooCandles(item.yahooSymbol, '1d', '6m');
          const last = candles[candles.length - 1];
          const prev = candles[candles.length - 2] ?? last;
          const changePct = prev.close > 0 ? round2(((last.close - prev.close) / prev.close) * 100) : 0;
          const ts = nowUtcLabel();
          cache.indianQuotes![item.symbol] = {
            timestamp: ts,
            price: last.close,
            prevClose: prev.close,
            changePct,
            candles,
          };
          return {
            ...item,
            priceInr: last.close,
            prevCloseInr: prev.close,
            changePct,
            status: 'live' as const,
            timestamp: ts,
          };
        } catch {
          const cached = cache.indianQuotes?.[item.symbol];
          return {
            ...item,
            priceInr: cached?.price ?? 0,
            prevCloseInr: cached?.prevClose ?? 0,
            changePct: cached?.changePct ?? 0,
            status: 'stale' as const,
            timestamp: cached?.timestamp ?? nowUtcLabel(),
          };
        }
      }),
    );

    const selectedQuote = watchlistQuotes.find((w) => w.symbol === meta.symbol) ?? watchlistQuotes[0];
    const selectedCandles = cache.indianQuotes[meta.symbol]?.candles ?? [];

    // 4. Fetch Quarterly Shareholding for selected stock + warm up Top FII Inflow/Outflow universe politely
    const shareholding = await fetchScreenerShareholdingForSymbol(meta.symbol, meta.name, cache, force);
    const shareholdingStatus: 'live' | 'stale' = shareholding ? 'live' : 'stale';

    // Warm up uncached stocks in FII_UNIVERSE sequentially (max 3 uncached per request so page loads stay fast)
    let fetchedThisReq = 0;
    for (const stItem of FII_UNIVERSE) {
      const existing = cache.indianShareholding[stItem.symbol];
      const fresh = existing && Date.now() - existing.fetchedAtMs < SCREENER_COMPANY_TTL_MS;
      if (!fresh && fetchedThisReq < 3) {
        await fetchScreenerShareholdingForSymbol(stItem.symbol, stItem.name, cache, false);
        fetchedThisReq += 1;
      }
    }

    const fiiRanked: Array<{
      symbol: string;
      name: string;
      fiiLatestPct: number;
      fiiPrevPct: number;
      fiiChangePp: number;
      quarterLabel: string;
    }> = [];
    for (const stItem of FII_UNIVERSE) {
      const shp = cache.indianShareholding[stItem.symbol];
      if (!shp) continue;
      const fiiRow = shp.rows.find((r) => r.holder.toLowerCase().includes('fii'));
      if (!fiiRow) continue;
      fiiRanked.push({
        symbol: stItem.symbol,
        name: stItem.name,
        fiiLatestPct: fiiRow.latestPct,
        fiiPrevPct: fiiRow.prevPct,
        fiiChangePp: fiiRow.changePp,
        quarterLabel: shp.quarters[shp.quarters.length - 1] ?? 'Latest Qtr',
      });
    }

    const fiiInflows = fiiRanked
      .filter((r) => r.fiiChangePp > 0)
      .sort((a, b) => b.fiiChangePp - a.fiiChangePp);
    const fiiOutflows = fiiRanked
      .filter((r) => r.fiiChangePp < 0)
      .sort((a, b) => a.fiiChangePp - b.fiiChangePp);

    // 5. Check NSE Post-Market Bulk/Block Deals
    const deals: IndianDealRow[] = [];
    let dealsStatusNote =
      'NSE direct bulk & block deal endpoints block cloud server IPs (HTTP 403). Run data_indian.py locally with dalal.bulk_deals() / dalal.block_deals() to pull live post-market disclosures.';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const nseRes = await fetch('https://www.nseindia.com/api/snapshot-capital-market-largedeal', {
        headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (nseRes.ok) {
        const json = (await nseRes.json()) as {
          BULK_DEALS_DATA?: Array<Record<string, string>>;
          BLOCK_DEALS_DATA?: Array<Record<string, string>>;
        };
        for (const row of json.BULK_DEALS_DATA ?? []) {
          if (String(row.symbol ?? '').toUpperCase() === meta.symbol) {
            deals.push({
              date: String(row.dt ?? ''),
              type: 'Bulk Deal',
              clientName: String(row.clientName ?? 'Institutional Client'),
              side: String(row.buySell ?? '').toUpperCase().includes('SELL') ? 'SELL' : 'BUY',
              quantity: Number(row.qty ?? 0),
              price: Number(row.watp ?? 0),
            });
          }
        }
        for (const row of json.BLOCK_DEALS_DATA ?? []) {
          if (String(row.symbol ?? '').toUpperCase() === meta.symbol) {
            deals.push({
              date: String(row.dt ?? ''),
              type: 'Block Deal',
              clientName: String(row.clientName ?? 'Institutional Client'),
              side: String(row.buySell ?? '').toUpperCase().includes('SELL') ? 'SELL' : 'BUY',
              quantity: Number(row.qty ?? 0),
              price: Number(row.watp ?? 0),
            });
          }
        }
        dealsStatusNote =
          deals.length > 0
            ? `Loaded ${deals.length} recent NSE post-market deal disclosure(s) for ${meta.symbol}.`
            : `No NSE bulk or block deals reported in today's session for ${meta.symbol}.`;
      }
    } catch {
      // Cloud IP 403 / timeout handled gracefully via honest note
    }

    writeAssetCache(cache);

    res.json({
      selected: selectedQuote,
      watchlist: watchlistQuotes,
      indices,
      nseDailyFiiDii,
      fiiFlows: {
        inflows: fiiInflows,
        outflows: fiiOutflows,
        universeScannedCount: fiiRanked.length,
        universeTotalCount: FII_UNIVERSE.length,
        source: 'Screener.in Quarterly FII Shareholding Change (QoQ pp)',
      },
      quoteFreshnessBadge,
      quoteSource: 'Yahoo Finance NSE (live/EOD proxy for dalal.quote())',
      candles: selectedCandles,
      smartMoney: {
        dealsBadge: 'Disclosed post-market',
        shareholdingBadge: 'End-of-day',
        deals,
        dealsStatusNote,
        shareholding: shareholding ?? {
          fetchedAtMs: Date.now(),
          timestamp: nowUtcLabel(),
          quarters: [],
          rows: [],
          name: meta.name,
        },
        shareholdingStatus,
        shareholdingSource: 'Screener.in Quarterly Shareholding (web parity for dalal.shareholding())',
      },
      timestamp: nowUtcLabel(),
    });
  });

  app.get('/api/gold-tab', async (_req: Request, res: Response) => {
    const cache = readAssetCache();
    try {
      const [goldData, fxData, beesData] = await Promise.all([
        fetchYahooCandles('GC=F', '1d', '6m'),
        fetchYahooCandles('INR=X', '1d', '6m'),
        fetchYahooCandles('GOLDBEES.NS', '1d', '6m'),
      ]);

      const goldBars = goldData.candles;
      const latestGold = goldBars[goldBars.length - 1];
      const prevGold = goldBars[goldBars.length - 2] ?? latestGold;
      const fiveAgoGold = goldBars[Math.max(0, goldBars.length - 6)] ?? prevGold;
      const last20Gold = goldBars.slice(-20);
      const xauSma20 = round2(last20Gold.reduce((s, b) => s + b.close, 0) / Math.max(last20Gold.length, 1));
      const xauRoc5dPct =
        fiveAgoGold.close > 0 ? round2(((latestGold.close - fiveAgoGold.close) / fiveAgoGold.close) * 100) : 0;
      const xauBias: 'Bullish Bias' | 'Bearish Bias' | 'Neutral' =
        latestGold.close > xauSma20 && xauRoc5dPct > 0.3
          ? 'Bullish Bias'
          : latestGold.close < xauSma20 && xauRoc5dPct < -0.3
            ? 'Bearish Bias'
            : 'Neutral';

      const usdInr = fxData.candles[fxData.candles.length - 1]?.close ?? 85;
      const goldBeesInr = beesData.candles[beesData.candles.length - 1]?.close ?? 0;

      // Global Troy Oz -> 10 Grams INR base parity + typical ~6% Indian import/MCX basis reference
      const rawInr10g = (latestGold.close * usdInr) / 31.1034768 * 10;
      const spotInrPer10g = round2(rawInr10g);
      const mcxApproxImportInrPer10g = round2(rawInr10g * 1.06);
      const dayChangePct =
        prevGold.close > 0 ? round2(((latestGold.close - prevGold.close) / prevGold.close) * 100) : 0;

      const snapshot = {
        timestamp: nowUtcLabel(),
        xauUsdPrice: round2(latestGold.close),
        xauDayChangePct: dayChangePct,
        xauRoc5dPct,
        xauSma20,
        xauBias,
        spotInrPer10g,
        mcxApproxImportInrPer10g,
        comexUsdPerOz: latestGold.close,
        usdInr: round2(usdInr),
        goldBeesInr: round2(goldBeesInr),
        dayChangePct,
        source: 'Yahoo Finance GC=F (XAU/USD Spot Benchmark) + INR=X',
        candles: beesData.candles.slice(-90),
        xauCandles: goldBars.slice(-90),
      };

      cache.goldSnapshot = snapshot;
      writeAssetCache(cache);

      res.json({
        ...snapshot,
        status: 'live',
        freshnessBadge: 'XAU/USD · Delayed',
        referenceNotice: 'XAU/USD spot price reference — no large-player flow data available for free.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gold feed failed';
      if (cache.goldSnapshot) {
        res.json({
          ...cache.goldSnapshot,
          status: 'stale',
          freshnessBadge: 'XAU/USD · Delayed',
          note: `${msg} — serving cached reference quote.`,
          referenceNotice: 'XAU/USD spot price reference — no large-player flow data available for free.',
        });
        return;
      }
      res.status(502).json({ error: msg });
    }
  });

  function scoreHeadlineSentiment(title: string): 'Bullish' | 'Bearish' | 'Neutral' {
    const low = title.toLowerCase();
    const bullWords = ['surge', 'rally', 'gain', 'rise', 'higher', 'climb', 'jump', 'breakout', 'inflow', 'soar', 'strong', 'hawkish', 'rebound', 'bull'];
    const bearWords = ['fall', 'drop', 'slip', 'slump', 'plunge', 'lower', 'weak', 'outflow', 'selloff', 'crash', 'decline', 'cut', 'dovish', 'bear', 'tumble'];
    let score = 0;
    for (const w of bullWords) if (low.includes(w)) score += 1;
    for (const w of bearWords) if (low.includes(w)) score -= 1;
    return score > 0 ? 'Bullish' : score < 0 ? 'Bearish' : 'Neutral';
  }

  function buildTrendingNewsFromXml(
    xml: string,
    sourceName: string,
    category: TrendingNewsItem['category'],
    maxItems: number,
  ): TrendingNewsItem[] {
    const rawItems = parseRssItems(xml, sourceName, category, maxItems);
    return rawItems.map((it) => ({
      date: it.date,
      title: it.title,
      category,
      sentiment: scoreHeadlineSentiment(it.title),
      source: sourceName,
      whyItMatters: it.whyItMatters,
    }));
  }

  app.get('/api/forex-tab', async (req: Request, res: Response) => {
    const pairParam = String(req.query.pair ?? 'USD/JPY').toUpperCase();
    const pair: 'USD/JPY' | 'USD/GBP' = pairParam === 'USD/GBP' ? 'USD/GBP' : 'USD/JPY';
    const intervalParam = String(req.query.interval ?? '1d');
    const interval: '1h' | '4h' | '1d' =
      intervalParam === '1h' ? '1h' : intervalParam === '4h' ? '4h' : '1d';

    const cache = readAssetCache();
    cache.forexSnapshot = cache.forexSnapshot ?? {};

    const pairsConfig: Array<{ pair: 'USD/JPY' | 'USD/GBP'; yahoo: string; unitLabel: string }> = [
      { pair: 'USD/JPY', yahoo: 'USDJPY=X', unitLabel: '¥ per $1 USD' },
      { pair: 'USD/GBP', yahoo: 'USDGBP=X', unitLabel: '£ per $1 USD' },
    ];

    const pairSummaries = await Promise.all(
      pairsConfig.map(async (cfg) => {
        const yInt: '1h' | '1d' = interval === '1d' ? '1d' : '1h';
        const yRange: '1mo' | '6mo' = yInt === '1h' ? '1mo' : '6mo';
        try {
          const rawBars = await fetchYahooGenericCandles(cfg.yahoo, yInt, yRange);
          const dailyBars = yInt === '1d' ? rawBars : await fetchYahooGenericCandles(cfg.yahoo, '1d', '3mo');
          const chartCandles =
            interval === '4h'
              ? rawBars.filter((_, idx) => idx % 4 === 0).map((c, idx) => ({ ...c, index: idx })).slice(-120)
              : rawBars.slice(-120).map((c, idx) => ({ ...c, index: idx }));

          const latest = dailyBars[dailyBars.length - 1];
          const prev = dailyBars[dailyBars.length - 2] ?? latest;
          const fiveAgo = dailyBars[Math.max(0, dailyBars.length - 6)] ?? prev;
          const last20 = dailyBars.slice(-20);
          const sma20 = roundPrice(last20.reduce((s, b) => s + b.close, 0) / Math.max(last20.length, 1));
          const changePct = prev.close > 0 ? round2(((latest.close - prev.close) / prev.close) * 100) : 0;
          const roc5dPct = fiveAgo.close > 0 ? round2(((latest.close - fiveAgo.close) / fiveAgo.close) * 100) : 0;
          const bias: 'Bullish' | 'Bearish' | 'Neutral' =
            latest.close > sma20 && roc5dPct > 0.15
              ? 'Bullish'
              : latest.close < sma20 && roc5dPct < -0.15
                ? 'Bearish'
                : 'Neutral';

          const snap = {
            timestamp: nowUtcLabel(),
            candles: chartCandles,
            price: latest.close,
            changePct,
            roc5dPct,
            sma20,
            bias,
          };
          cache.forexSnapshot![`${cfg.pair}:${interval}`] = snap;
          return { ...cfg, ...snap, status: 'live' as const };
        } catch {
          const cached = cache.forexSnapshot?.[`${cfg.pair}:${interval}`];
          return {
            ...cfg,
            timestamp: cached?.timestamp ?? nowUtcLabel(),
            candles: cached?.candles ?? [],
            price: cached?.price ?? 0,
            changePct: cached?.changePct ?? 0,
            roc5dPct: cached?.roc5dPct ?? 0,
            sma20: cached?.sma20 ?? 0,
            bias: cached?.bias ?? ('Neutral' as const),
            status: 'stale' as const,
          };
        }
      }),
    );

    // Forex Trending News via Investing.com Forex RSS
    let forexNews: TrendingNewsItem[] = [];
    let newsStatus: 'live' | 'stale' = 'live';
    try {
      const rssRes = await fetch('https://www.investing.com/rss/news_1.rss', {
        headers: { 'User-Agent': 'Mozilla/5.0 (AlgoLab-Sandbox/1.0)' },
      });
      if (!rssRes.ok) throw new Error(`Investing FX RSS HTTP ${rssRes.status}`);
      const xml = await rssRes.text();
      forexNews = buildTrendingNewsFromXml(xml, 'Investing.com Forex', 'Forex', 6);
    } catch {
      newsStatus = 'stale';
      forexNews = (cache.trendingNews?.items ?? []).filter((n) => n.category === 'Forex');
    }

    writeAssetCache(cache);
    const activeSummary = pairSummaries.find((p) => p.pair === pair) ?? pairSummaries[0];

    res.json({
      selectedPair: pair,
      interval,
      activeSummary,
      pairs: pairSummaries.map(({ candles: _c, ...meta }) => meta),
      candles: activeSummary.candles,
      forexNews,
      newsStatus,
      source: 'Yahoo Finance FX (USDJPY=X, USDGBP=X) + Investing.com Forex RSS',
      timestamp: nowUtcLabel(),
    });
  });

  app.get('/api/news-trends', async (req: Request, res: Response) => {
    const force = String(req.query.force ?? 'false') === 'true';
    const cache = readAssetCache();

    // 1. Forex Factory Key Economic Calendar Announcements
    let ffEvents: ForexFactoryEvent[] = cache.forexFactory?.events ?? [];
    let ffStatus: 'live' | 'stale' = 'live';
    let ffTimestamp = cache.forexFactory?.timestamp ?? nowUtcLabel();
    const ffFresh = cache.forexFactory && Date.now() - cache.forexFactory.fetchedAtMs < 15 * 60 * 1000;

    if (force || !ffFresh || ffEvents.length === 0) {
      try {
        const ffRes = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
          headers: { 'User-Agent': 'Mozilla/5.0 (AlgoLab-Sandbox/1.0)', Accept: 'application/json' },
        });
        if (!ffRes.ok) throw new Error(`ForexFactory HTTP ${ffRes.status}`);
        const raw = (await ffRes.json()) as Array<{
          title?: string;
          country?: string;
          date?: string;
          impact?: string;
          forecast?: string;
          previous?: string;
        }>;
        ffEvents = raw.slice(0, 80).map((ev) => {
          const title = String(ev.title ?? 'Economic Release');
          const country = String(ev.country ?? 'USD').toUpperCase();
          const low = title.toLowerCase();
          let whyItMatters = `Scheduled ${country} release that can move ${country} Forex pairs and risk assets.`;
          if (low.includes('rate') || low.includes('fomc') || low.includes('boj') || low.includes('boe') || low.includes('ecb')) {
            whyItMatters = `Central bank rate signals directly drive ${country} currency strength, Gold (XAU/USD), and Crypto.`;
          } else if (low.includes('cpi') || low.includes('inflation') || low.includes('ppi') || low.includes('pce')) {
            whyItMatters = `Inflation surprise shifts rate-cut expectations and often sparks sharp spikes across USD/JPY, USD/GBP, and BTC.`;
          } else if (low.includes('payroll') || low.includes('employment') || low.includes('unemployment') || low.includes('gdp')) {
            whyItMatters = `Growth and jobs data shapes investor risk appetite across Forex, stocks, and crypto.`;
          }
          const imp = ev.impact === 'High' || ev.impact === 'Medium' || ev.impact === 'Low' || ev.impact === 'Holiday'
            ? ev.impact
            : 'Low';
          return {
            title,
            country,
            date: String(ev.date ?? ''),
            impact: imp,
            forecast: String(ev.forecast ?? ''),
            previous: String(ev.previous ?? ''),
            whyItMatters,
          };
        });
        ffTimestamp = nowUtcLabel();
        cache.forexFactory = { fetchedAtMs: Date.now(), timestamp: ffTimestamp, events: ffEvents };
      } catch {
        ffStatus = 'stale';
      }
    }

    // 2. Multi-Asset Trending News Feeds
    let newsItems: TrendingNewsItem[] = cache.trendingNews?.items ?? [];
    let newsStatus: 'live' | 'stale' = 'live';
    let newsTimestamp = cache.trendingNews?.timestamp ?? nowUtcLabel();
    const newsFresh = cache.trendingNews && Date.now() - cache.trendingNews.fetchedAtMs < 10 * 60 * 1000;

    if (force || !newsFresh || newsItems.length === 0) {
      const feedSpecs: Array<{ url: string; source: string; category: TrendingNewsItem['category']; limit: number }> = [
        { url: 'https://www.investing.com/rss/news_1.rss', source: 'Investing.com Forex', category: 'Forex', limit: 5 },
        { url: 'https://cointelegraph.com/rss', source: 'Cointelegraph RSS', category: 'Crypto', limit: 5 },
        { url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', source: 'Economic Times Markets', category: 'Indian Stocks', limit: 5 },
        { url: 'https://www.federalreserve.gov/feeds/press_all.xml', source: 'Federal Reserve RSS', category: 'Macro', limit: 4 },
      ];

      const collected: TrendingNewsItem[] = [];
      await Promise.all(
        feedSpecs.map(async (spec) => {
          try {
            const r = await fetch(spec.url, {
              headers: { 'User-Agent': 'Mozilla/5.0 (AlgoLab-Sandbox/1.0)' },
            });
            if (!r.ok) return;
            const xml = await r.text();
            collected.push(...buildTrendingNewsFromXml(xml, spec.source, spec.category, spec.limit));
          } catch {
            // Keep partial results
          }
        }),
      );

      if (collected.length > 0) {
        newsItems = collected;
        newsTimestamp = nowUtcLabel();
        cache.trendingNews = { fetchedAtMs: Date.now(), timestamp: newsTimestamp, items: newsItems };
      } else {
        newsStatus = 'stale';
      }
    }

    writeAssetCache(cache);

    res.json({
      forexFactory: {
        events: ffEvents,
        status: ffStatus,
        timestamp: ffTimestamp,
        source: 'Forex Factory Weekly Calendar (nfs.faireconomy.media)',
      },
      trendingNews: {
        items: newsItems,
        status: newsStatus,
        timestamp: newsTimestamp,
        source: 'Investing.com FX + Cointelegraph + Economic Times + Federal Reserve RSS',
      },
    });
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
