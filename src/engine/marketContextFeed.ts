export interface ContextPanelEnvelope<T> {
  value: T;
  timestamp: string;
  source: string;
  status: 'live' | 'stale';
  errorNote?: string;
}

export interface MomentumItem {
  symbol: string;
  label: string;
  price: number;
  currency: string;
  roc5dPct: number;
  sma20: number;
  biasVsSma20Pct: number;
  verdict: 'Buy Bias' | 'Sell Bias' | 'Neutral';
}

export interface EtfFlowSummary {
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

export interface FearGreedData {
  score: number;
  label: string;
  previousScore: number;
  interpretation: string;
}

export interface NewsEventItem {
  date: string;
  title: string;
  category: string;
  whyItMatters: string;
  source: string;
}

export interface MarketContextBundle {
  momentum: ContextPanelEnvelope<MomentumItem[]>;
  etfFlow: ContextPanelEnvelope<EtfFlowSummary>;
  fearGreed: ContextPanelEnvelope<FearGreedData>;
  newsEvents: ContextPanelEnvelope<NewsEventItem[]>;
}

const STORAGE_KEY = 'algolab_market_context_v1';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function nowUtcLabel(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function loadLocalCache(): Partial<MarketContextBundle> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<MarketContextBundle>;
  } catch {
    return {};
  }
}

function saveLocalCache(bundle: MarketContextBundle): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors
  }
}

function mergePanelWithCache<T>(
  incoming: ContextPanelEnvelope<T> | undefined,
  cached: ContextPanelEnvelope<T> | undefined,
  hasData: (val: T) => boolean,
  emptyFallback: ContextPanelEnvelope<T>,
): ContextPanelEnvelope<T> {
  if (incoming && incoming.status === 'live' && hasData(incoming.value)) {
    return incoming;
  }
  if (incoming && hasData(incoming.value)) {
    return incoming;
  }
  if (cached && hasData(cached.value)) {
    return {
      ...cached,
      status: 'stale',
      errorNote: incoming?.errorNote ?? 'Using last cached browser value.',
    };
  }
  return incoming ?? emptyFallback;
}

async function fetchDirectBinanceMomentum(
  symbol: 'BTCUSDT' | 'ETHUSDT',
  label: string,
): Promise<MomentumItem> {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=25`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance ${symbol} HTTP ${res.status}`);
  const rows = (await res.json()) as Array<[number, string, string, string, string, ...unknown[]]>;
  const closes = rows.map((r) => Number(r[4])).filter((n) => Number.isFinite(n));
  if (closes.length < 21) throw new Error(`Insufficient daily bars for ${symbol}`);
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

async function fetchDirectFearGreed(): Promise<ContextPanelEnvelope<FearGreedData>> {
  const res = await fetch('https://api.alternative.me/fng/?limit=2');
  if (!res.ok) throw new Error(`Alternative.me HTTP ${res.status}`);
  const payload = (await res.json()) as {
    data?: Array<{ value: string; value_classification: string }>;
  };
  const latest = payload.data?.[0];
  const prev = payload.data?.[1];
  if (!latest) throw new Error('Empty Fear & Greed payload');
  const score = Number(latest.value);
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
  return {
    value: {
      score,
      label: latest.value_classification,
      previousScore: prev ? Number(prev.value) : score,
      interpretation,
    },
    timestamp: nowUtcLabel(),
    source: 'Alternative.me Fear & Greed API',
    status: 'live',
  };
}

/**
 * Fetch Market Context across all live sources with graceful per-panel caching.
 * Never throws or crashes the dashboard if one feed is rate-limited or offline.
 */
export async function fetchMarketContext(): Promise<MarketContextBundle> {
  const cached = loadLocalCache();
  const nowStr = nowUtcLabel();

  try {
    const response = await fetch('/api/market-context', {
      headers: { Accept: 'application/json' },
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (response.ok && contentType.includes('application/json')) {
      const serverData = (await response.json()) as Partial<MarketContextBundle>;
      const merged: MarketContextBundle = {
        momentum: mergePanelWithCache(
          serverData.momentum,
          cached.momentum,
          (v) => Array.isArray(v) && v.length > 0,
          {
            value: [],
            timestamp: nowStr,
            source: 'Cache Unavailable',
            status: 'stale',
            errorNote: 'No momentum data cached yet.',
          },
        ),
        etfFlow: mergePanelWithCache(
          serverData.etfFlow,
          cached.etfFlow,
          (v) => Boolean(v && v.ibitPrice > 0),
          {
            value: {
              btcNetFlowMillionUsd: 0,
              ethNetFlowMillionUsd: 0,
              flowDate: nowStr.slice(0, 10),
              ibitPrice: 0,
              ibitChangePct: 0,
              ibitDollarVolMillion: 0,
              ethaPrice: 0,
              ethaChangePct: 0,
              summaryLine: 'ETF feed unavailable right now — verify locally before trading.',
              flowSourceNote: 'No cached ETF snapshot yet.',
            },
            timestamp: nowStr,
            source: 'Cache Unavailable',
            status: 'stale',
          },
        ),
        fearGreed: mergePanelWithCache(
          serverData.fearGreed,
          cached.fearGreed,
          (v) => Boolean(v && typeof v.score === 'number' && !v.label.includes('Fallback')),
          {
            value: {
              score: 50,
              label: 'Neutral (Fallback)',
              previousScore: 50,
              interpretation: 'Live sentiment could not load — avoid oversized trades until data returns.',
            },
            timestamp: nowStr,
            source: 'Cache Unavailable',
            status: 'stale',
          },
        ),
        newsEvents: mergePanelWithCache(
          serverData.newsEvents,
          cached.newsEvents,
          (v) => Array.isArray(v) && v.length > 0,
          {
            value: [],
            timestamp: nowStr,
            source: 'Cache Unavailable',
            status: 'stale',
          },
        ),
      };

      saveLocalCache(merged);
      return merged;
    }
  } catch {
    // Fall through to CORS browser fallback (useful for static HTML hosting)
  }

  // Browser CORS fallback when running without Node backend
  let momentumPanel: ContextPanelEnvelope<MomentumItem[]>;
  try {
    const items = await Promise.all([
      fetchDirectBinanceMomentum('BTCUSDT', 'Bitcoin'),
      fetchDirectBinanceMomentum('ETHUSDT', 'Ethereum'),
    ]);
    momentumPanel = {
      value: items,
      timestamp: nowStr,
      source: 'Binance Public Data (Browser CORS)',
      status: 'live',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Browser momentum fetch failed';
    momentumPanel = cached.momentum
      ? { ...cached.momentum, status: 'stale', errorNote: msg }
      : {
          value: [],
          timestamp: nowStr,
          source: 'Cache Unavailable',
          status: 'stale',
          errorNote: msg,
        };
  }

  let fearGreedPanel: ContextPanelEnvelope<FearGreedData>;
  try {
    fearGreedPanel = await fetchDirectFearGreed();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Browser sentiment fetch failed';
    fearGreedPanel = cached.fearGreed
      ? { ...cached.fearGreed, status: 'stale', errorNote: msg }
      : {
          value: {
            score: 50,
            label: 'Neutral (Fallback)',
            previousScore: 50,
            interpretation: 'Live sentiment unavailable — keep risk small until data reconnects.',
          },
          timestamp: nowStr,
          source: 'Cache Unavailable',
          status: 'stale',
          errorNote: msg,
        };
  }

  const etfPanel: ContextPanelEnvelope<EtfFlowSummary> = cached.etfFlow
    ? {
        ...cached.etfFlow,
        status: 'stale',
        errorNote: 'Requires Node/Render or local Python backend for live Yahoo ETF feed.',
      }
    : {
        value: {
          btcNetFlowMillionUsd: 0,
          ethNetFlowMillionUsd: 0,
          flowDate: nowStr.slice(0, 10),
          ibitPrice: 0,
          ibitChangePct: 0,
          ibitDollarVolMillion: 0,
          ethaPrice: 0,
          ethaChangePct: 0,
          summaryLine: 'Run on Render or local Streamlit to load Yahoo Finance spot ETF feeds.',
          flowSourceNote: 'Static HTML host cannot bypass Yahoo CORS directly.',
        },
        timestamp: nowStr,
        source: 'Offline / Static Fallback',
        status: 'stale',
      };

  const newsPanel: ContextPanelEnvelope<NewsEventItem[]> = cached.newsEvents
    ? {
        ...cached.newsEvents,
        status: 'stale',
        errorNote: 'Requires Node/Render or local Python backend for live RSS feeds.',
      }
    : {
        value: [],
        timestamp: nowStr,
        source: 'Offline / Static Fallback',
        status: 'stale',
      };

  const fallbackBundle: MarketContextBundle = {
    momentum: momentumPanel,
    etfFlow: etfPanel,
    fearGreed: fearGreedPanel,
    newsEvents: newsPanel,
  };
  saveLocalCache(fallbackBundle);
  return fallbackBundle;
}
