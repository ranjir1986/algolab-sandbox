import { Candle } from './backtestEngine';

export interface CryptoCoinInfo {
  symbol: string;
  productId: string;
  name: string;
  group: 'core' | 'memecoin';
  exchangeSource: 'Coinbase' | 'MEXC Spot';
  listedOnCoinbase: boolean;
  priceUsd?: number;
  change24hPct?: number;
}

export interface CryptoTabResponse {
  selected: CryptoCoinInfo;
  catalog: CryptoCoinInfo[];
  listedOnCoinbase: boolean;
  source: string;
  status: 'live' | 'stale';
  timestamp: string;
  note?: string;
  candles: Candle[];
}

export interface CryptoBubbleEntry {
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

export interface CryptoBubblesResponse {
  fetchedAtMs: number;
  timestamp: string;
  items: CryptoBubbleEntry[];
  source: string;
  status: 'live' | 'stale';
  note?: string;
}

export interface IndianIndexItem {
  id: string;
  symbol: string;
  name: string;
  subtitle: string;
  price: number;
  changePct: number;
  roc5dPct: number;
  sma20: number;
  bias: 'Bullish' | 'Bearish' | 'Neutral';
  dayHigh: number;
  dayLow: number;
  status: 'live' | 'stale';
  timestamp: string;
}

export interface FiiFlowStockItem {
  symbol: string;
  name: string;
  fiiLatestPct: number;
  fiiPrevPct: number;
  fiiChangePp: number;
  quarterLabel: string;
}

export interface IndianWatchlistItem {
  symbol: string;
  yahooSymbol: string;
  name: string;
  tag: string;
  thesis: string;
  priceInr: number;
  prevCloseInr: number;
  changePct: number;
  status: 'live' | 'stale';
  timestamp: string;
}

export interface ShareholdingRow {
  holder: string;
  latestPct: number;
  prevPct: number;
  changePp: number;
}

export interface IndianDealRow {
  date: string;
  type: 'Bulk Deal' | 'Block Deal';
  clientName: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
}

export interface IndianTabResponse {
  selected: IndianWatchlistItem;
  watchlist: IndianWatchlistItem[];
  indices: IndianIndexItem[];
  nseDailyFiiDii: {
    date: string;
    fii?: { buyCr: number; sellCr: number; netCr: number };
    dii?: { buyCr: number; sellCr: number; netCr: number };
    source: string;
    status: 'live' | 'stale';
  };
  fiiFlows: {
    inflows: FiiFlowStockItem[];
    outflows: FiiFlowStockItem[];
    universeScannedCount: number;
    universeTotalCount: number;
    source: string;
  };
  quoteFreshnessBadge: 'Live quote' | 'End-of-day';
  quoteSource: string;
  candles: Candle[];
  smartMoney: {
    dealsBadge: 'Disclosed post-market';
    shareholdingBadge: 'End-of-day';
    deals: IndianDealRow[];
    dealsStatusNote: string;
    shareholding: {
      fetchedAtMs: number;
      timestamp: string;
      quarters: string[];
      rows: ShareholdingRow[];
      name: string;
    };
    shareholdingStatus: 'live' | 'stale';
    shareholdingSource: string;
  };
  timestamp: string;
}

export interface GoldTabResponse {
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
  status: 'live' | 'stale';
  freshnessBadge: string;
  referenceNotice: string;
  note?: string;
  candles: Candle[];
  xauCandles: Candle[];
}

export interface ForexPairSummary {
  pair: 'USD/JPY' | 'USD/GBP';
  yahoo: string;
  unitLabel: string;
  timestamp: string;
  price: number;
  changePct: number;
  roc5dPct: number;
  sma20: number;
  bias: 'Bullish' | 'Bearish' | 'Neutral';
  status: 'live' | 'stale';
}

export interface TrendingNewsItem {
  date: string;
  title: string;
  category: 'Crypto' | 'Forex' | 'Indian Stocks' | 'Macro';
  sentiment: 'Bullish' | 'Bearish' | 'Neutral';
  source: string;
  whyItMatters: string;
}

export interface ForexTabResponse {
  selectedPair: 'USD/JPY' | 'USD/GBP';
  interval: '1h' | '4h' | '1d';
  activeSummary: ForexPairSummary;
  pairs: ForexPairSummary[];
  candles: Candle[];
  forexNews: TrendingNewsItem[];
  newsStatus: 'live' | 'stale';
  source: string;
  timestamp: string;
}

export interface ForexFactoryEvent {
  title: string;
  country: string;
  date: string;
  impact: 'High' | 'Medium' | 'Low' | 'Holiday';
  forecast: string;
  previous: string;
  whyItMatters: string;
}

export interface NewsTrendsResponse {
  forexFactory: {
    events: ForexFactoryEvent[];
    status: 'live' | 'stale';
    timestamp: string;
    source: string;
  };
  trendingNews: {
    items: TrendingNewsItem[];
    status: 'live' | 'stale';
    timestamp: string;
    source: string;
  };
}

function readLocal<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchCryptoTab(
  productId: string,
  interval: string,
  force = false,
): Promise<CryptoTabResponse> {
  const key = `algolab_crypto_tab_v2_${productId}_${interval}`;
  try {
    const res = await fetch(
      `/api/crypto-tab?product=${encodeURIComponent(productId)}&interval=${encodeURIComponent(interval)}&force=${force}`,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as CryptoTabResponse;
    writeLocal(key, data);
    return data;
  } catch (err) {
    const cached = readLocal<CryptoTabResponse>(key);
    if (cached) {
      return {
        ...cached,
        status: 'stale',
        note: `Offline fallback (${err instanceof Error ? err.message : 'network error'})`,
      };
    }
    throw err;
  }
}

export async function fetchCryptoBubbles(force = false): Promise<CryptoBubblesResponse> {
  const key = 'algolab_crypto_bubbles_v1';
  try {
    const res = await fetch(`/api/crypto-bubbles?force=${force}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as CryptoBubblesResponse;
    writeLocal(key, data);
    return data;
  } catch (err) {
    const cached = readLocal<CryptoBubblesResponse>(key);
    if (cached) {
      return {
        ...cached,
        status: 'stale',
        note: `Offline fallback (${err instanceof Error ? err.message : 'network error'})`,
      };
    }
    throw err;
  }
}

export async function fetchIndianTab(
  symbol: string,
  force = false,
): Promise<IndianTabResponse> {
  const key = `algolab_indian_tab_v2_${symbol}`;
  try {
    const res = await fetch(
      `/api/indian-tab?symbol=${encodeURIComponent(symbol)}&force=${force}`,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as IndianTabResponse;
    writeLocal(key, data);
    return data;
  } catch (err) {
    const cached = readLocal<IndianTabResponse>(key);
    if (cached) {
      return cached;
    }
    throw err;
  }
}

export async function fetchGoldTab(): Promise<GoldTabResponse> {
  const key = 'algolab_gold_tab_v2';
  try {
    const res = await fetch('/api/gold-tab');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as GoldTabResponse;
    writeLocal(key, data);
    return data;
  } catch (err) {
    const cached = readLocal<GoldTabResponse>(key);
    if (cached) {
      return {
        ...cached,
        status: 'stale',
        note: `Offline fallback (${err instanceof Error ? err.message : 'network error'})`,
      };
    }
    throw err;
  }
}

export async function fetchForexTab(
  pair: 'USD/JPY' | 'USD/GBP',
  interval: '1h' | '4h' | '1d',
): Promise<ForexTabResponse> {
  const key = `algolab_forex_tab_${pair}_${interval}`;
  try {
    const res = await fetch(
      `/api/forex-tab?pair=${encodeURIComponent(pair)}&interval=${encodeURIComponent(interval)}`,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ForexTabResponse;
    writeLocal(key, data);
    return data;
  } catch (err) {
    const cached = readLocal<ForexTabResponse>(key);
    if (cached) return cached;
    throw err;
  }
}

export async function fetchNewsTrends(force = false): Promise<NewsTrendsResponse> {
  const key = 'algolab_news_trends_v1';
  try {
    const res = await fetch(`/api/news-trends?force=${force}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as NewsTrendsResponse;
    writeLocal(key, data);
    return data;
  } catch (err) {
    const cached = readLocal<NewsTrendsResponse>(key);
    if (cached) return cached;
    throw err;
  }
}
