import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Code2,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  FastForward,
  X,
} from 'lucide-react';
import {
  getCandleCountForSpan,
  HISTORY_SPAN_CONFIG,
  HistorySpanId,
  MARKET_PRESETS,
  MarketId,
  runBacktest,
  runBacktestOnCandles,
  SimulationParams,
  TIMEFRAME_CONFIG,
  TimeframeId,
  TradeRecord,
} from './engine/backtestEngine';
import {
  fetchOptionALiveCandles,
  LiveFeedResult,
} from './engine/liveMarketFeed';
import {
  fetchMarketContext,
  MarketContextBundle,
} from './engine/marketContextFeed';
import { CandlestickChart } from './components/CandlestickChart';
import { CryptoBubblesPanel } from './components/CryptoBubblesPanel';
import { CryptoTab } from './components/CryptoTab';
import { EquityChart } from './components/EquityChart';
import { ForexTab } from './components/ForexTab';
import { GoldTab } from './components/GoldTab';
import { IndianStocksTab } from './components/IndianStocksTab';
import { MarketContextPanel } from './components/MarketContextPanel';
import { NewsTrendsTab } from './components/NewsTrendsTab';
import { ProbabilityPanel } from './components/ProbabilityPanel';
import { PythonCodeViewer } from './components/PythonCodeViewer';
import { RiskCalculator } from './components/RiskCalculator';

type TopTabId = 'crypto' | 'indian' | 'gold' | 'forex' | 'news' | 'risk' | 'backtest';
type CryptoSubView = 'prices' | 'bubbles' | 'probability' | 'context';
type IndianSubView = 'watchlist' | 'probability' | 'context';
type ForexSubView = 'monitor' | 'probability';

const TOP_TABS: Array<{ id: TopTabId; label: string }> = [
  { id: 'crypto', label: 'Crypto' },
  { id: 'indian', label: 'Indian Stocks' },
  { id: 'gold', label: 'Gold' },
  { id: 'forex', label: 'Forex' },
  { id: 'news', label: 'News & Trends' },
  { id: 'risk', label: 'Risk Calculator' },
  { id: 'backtest', label: 'Backtest & Signals' },
];

const MARKET_ORDER: MarketId[] = ['indian', 'gold', 'crypto'];
const SPAN_ORDER: HistorySpanId[] = ['3y', '2y', '1y', '6m', '600b'];

function createDefaultParams(
  market: MarketId,
  timeframe: TimeframeId = '4h',
  historySpan: HistorySpanId = '3y',
): SimulationParams {
  const preset = MARKET_PRESETS[market];
  return {
    market,
    timeframe,
    historySpan,
    numCandles: getCandleCountForSpan(timeframe, historySpan),
    startPrice: preset.startPrice,
    seed: 42,
    initialBalance: preset.initialBalance,
    riskPerTradeUsd: preset.riskPerTrade,
    enableStrategyA: true,
    enableStrategyB: true,
    lookbackA: 20,
    volumeMultiplierA: 1.5,
    numSwingLowsB: 3,
    swingWindowB: 3,
  };
}

export default function App() {
  const [params, setParams] = useState<SimulationParams>(() =>
    createDefaultParams('indian', '4h', '3y'),
  );
  const [cursorIndex, setCursorIndex] = useState<number>(
    () => getCandleCountForSpan('4h', '3y') - 1,
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [viewStart, setViewStart] = useState<number>(
    () => Math.max(0, getCandleCountForSpan('4h', '3y') - 140),
  );
  const [viewCount, setViewCount] = useState<number>(140);
  const [selectedTradeId, setSelectedTradeId] = useState<number | null>(null);
  const [strategyFilter, setStrategyFilter] = useState<'ALL' | 'A' | 'B'>('ALL');

  const [activeTab, setActiveTab] = useState<TopTabId>('crypto');
  const [cryptoSubView, setCryptoSubView] = useState<CryptoSubView>('prices');
  const [indianSubView, setIndianSubView] = useState<IndianSubView>('watchlist');
  const [forexSubView, setForexSubView] = useState<ForexSubView>('monitor');
  const [showPythonModal, setShowPythonModal] = useState<boolean>(false);

  const [marketContext, setMarketContext] = useState<MarketContextBundle | null>(null);
  const [contextLoading, setContextLoading] = useState<boolean>(false);

  const [dataSource, setDataSource] = useState<'mock' | 'live'>('mock');
  const [liveFeed, setLiveFeed] = useState<LiveFeedResult | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const activePreset = MARKET_PRESETS[params.market];

  const loadMarketContext = useCallback(async () => {
    setContextLoading(true);
    try {
      const bundle = await fetchMarketContext();
      setMarketContext(bundle);
    } finally {
      setContextLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarketContext();
  }, [loadMarketContext]);

  const loadLiveData = useCallback(
    async (marketId: MarketId, timeframe: TimeframeId, span: HistorySpanId) => {
      setLiveLoading(true);
      setLiveError(null);
      try {
        const result = await fetchOptionALiveCandles(marketId, timeframe, span);
        setLiveFeed(result);
        const maxIdx = Math.max(0, result.candles.length - 1);
        setCursorIndex(maxIdx);
        setViewStart(Math.max(0, maxIdx - viewCount + 1));
        setSelectedTradeId(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load live feed.';
        setLiveError(msg);
      } finally {
        setLiveLoading(false);
      }
    },
    [viewCount],
  );

  useEffect(() => {
    if (dataSource === 'live') {
      void loadLiveData(params.market, params.timeframe, params.historySpan);
    }
  }, [dataSource, params.market, params.timeframe, params.historySpan, loadLiveData]);

  const totalCandles =
    dataSource === 'live' && liveFeed && liveFeed.candles.length > 0
      ? liveFeed.candles.length
      : params.numCandles;

  const backtest = useMemo(() => {
    if (dataSource === 'live' && liveFeed && liveFeed.candles.length > 0) {
      return runBacktestOnCandles(liveFeed.candles, params, cursorIndex);
    }
    return runBacktest(params, cursorIndex);
  }, [dataSource, liveFeed, params, cursorIndex]);

  // Auto-select latest trade when none selected or selection vanishes
  const selectedTrade: TradeRecord | null = useMemo(() => {
    if (backtest.trades.length === 0) return null;
    const found = backtest.trades.find((t) => t.id === selectedTradeId);
    return found ?? backtest.trades[backtest.trades.length - 1];
  }, [backtest.trades, selectedTradeId]);

  // Step-by-step playback loop (scales step size for 3-year datasets)
  useEffect(() => {
    if (!isPlaying) return;
    if (cursorIndex >= totalCandles - 1) {
      setIsPlaying(false);
      return;
    }
    const stepSize = totalCandles > 2000 ? Math.max(6, Math.round(totalCandles / 220)) : 3;
    const timer = window.setInterval(() => {
      setCursorIndex((prev) => {
        const next = Math.min(prev + stepSize, totalCandles - 1);
        setViewStart(Math.max(0, next - viewCount + 1));
        if (next >= totalCandles - 1) {
          setIsPlaying(false);
        }
        return next;
      });
    }, 60);
    return () => window.clearInterval(timer);
  }, [isPlaying, cursorIndex, totalCandles, viewCount]);

  const stats = useMemo(() => {
    const trades = backtest.trades;
    const total = trades.length;
    const wins = trades.filter((t) => t.rGained > 0).length;
    const losses = trades.filter((t) => t.rGained <= 0).length;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    const totalR = trades.reduce((acc, t) => acc + t.rGained, 0);
    const endingBalance = params.initialBalance + totalR * params.riskPerTradeUsd;
    const netUsd = endingBalance - params.initialBalance;

    const tradesA = trades.filter((t) => t.strategy === 'Strategy A (Breakout)');
    const tradesB = trades.filter((t) => t.strategy === 'Strategy B (Trendline)');
    const rA = tradesA.reduce((acc, t) => acc + t.rGained, 0);
    const rB = tradesB.reduce((acc, t) => acc + t.rGained, 0);

    const byYearMap = new Map<string, { trades: number; wins: number; r: number }>();
    for (const t of trades) {
      const yr = t.entryTime.slice(0, 4);
      const curr = byYearMap.get(yr) ?? { trades: 0, wins: 0, r: 0 };
      curr.trades += 1;
      if (t.rGained > 0) curr.wins += 1;
      curr.r += t.rGained;
      byYearMap.set(yr, curr);
    }
    const yearlyBreakdown = Array.from(byYearMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, val]) => ({ year, ...val }));

    return {
      total,
      wins,
      losses,
      winRate,
      totalR,
      endingBalance,
      netUsd,
      countA: tradesA.length,
      countB: tradesB.length,
      rA,
      rB,
      yearlyBreakdown,
    };
  }, [backtest.trades, params.initialBalance, params.riskPerTradeUsd]);

  const filteredTrades = useMemo(() => {
    if (strategyFilter === 'A') {
      return backtest.trades.filter((t) => t.strategy === 'Strategy A (Breakout)');
    }
    if (strategyFilter === 'B') {
      return backtest.trades.filter((t) => t.strategy === 'Strategy B (Trendline)');
    }
    return backtest.trades;
  }, [backtest.trades, strategyFilter]);

  const handleSelectTrade = (trade: TradeRecord) => {
    setSelectedTradeId(trade.id);
    const targetStart = Math.max(
      0,
      Math.min(
        trade.entryIndex - Math.floor(viewCount * 0.35),
        Math.max(0, backtest.candles.length - viewCount),
      ),
    );
    setViewStart(targetStart);
  };

  const handleDownloadCsv = () => {
    const header = `timestamp,close_price,balance_${activePreset.currencyCode.toLowerCase()},cumulative_r`;
    const lines = backtest.equityCurve.map(
      (pt) => `${pt.timestamp},${pt.btcClose},${pt.balanceUsd},${pt.cumulativeR}`,
    );
    const csv = [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `equity_curve_${activePreset.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectMarket = (marketId: MarketId) => {
    const preset = MARKET_PRESETS[marketId];
    setIsPlaying(false);
    setSelectedTradeId(null);
    setLiveError(null);
    setParams((prev) => ({
      ...prev,
      market: marketId,
      startPrice: preset.startPrice,
      initialBalance: preset.initialBalance,
      riskPerTradeUsd: preset.riskPerTrade,
    }));
    if (dataSource === 'mock') {
      const maxIdx = params.numCandles - 1;
      setCursorIndex(maxIdx);
      setViewStart(Math.max(0, maxIdx - viewCount + 1));
    }
  };

  const handleUpdateParams = (patch: Partial<SimulationParams>) => {
    setIsPlaying(false);
    setParams((prev) => {
      const next = { ...prev, ...patch };
      if (patch.timeframe !== undefined || patch.historySpan !== undefined) {
        next.numCandles = getCandleCountForSpan(next.timeframe, next.historySpan);
      }
      const maxIdx =
        dataSource === 'live' && liveFeed && liveFeed.candles.length > 0
          ? liveFeed.candles.length - 1
          : next.numCandles - 1;
      setCursorIndex(maxIdx);
      setViewStart(Math.max(0, maxIdx - viewCount + 1));
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* 3-Zone Top Bar Contract (Brand — 5 Asset-Class-First Tabs — 1 Action) */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setShowPythonModal(false);
              setActiveTab('crypto');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            AlgoLab Sandbox
          </button>

          <nav
            role="tablist"
            aria-label="Primary Asset-Class Navigation"
            className="hidden lg:flex items-center gap-5 text-sm font-medium"
          >
            {TOP_TABS.map((tab) => {
              const active = !showPythonModal && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => {
                    setShowPythonModal(false);
                    setActiveTab(tab.id);
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-sky-700 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowPythonModal((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {showPythonModal ? <X className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
              {showPythonModal ? 'Close Python Files' : 'Python Files'}
            </button>
          </div>
        </div>
      </header>

      {/* Top Educational & Risk Disclaimer Banner */}
      <div className="bg-amber-50 border-b border-amber-200">
        <div className="max-w-[1400px] mx-auto px-6 py-2.5 flex items-center gap-2.5 text-xs font-medium text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>Disclaimer:</strong> This is an educational mock-up only. Not financial advice. Trading with leverage carries high risk of loss.
          </span>
        </div>
      </div>

      {/* Mobile / Tablet Compact Tab Bar (hidden on lg desktop where header nav shows) */}
      <div className="lg:hidden bg-white border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-4 py-2 overflow-x-auto">
          <div role="tablist" aria-label="Dashboard Sections" className="flex items-center gap-2">
            {TOP_TABS.map((tab) => {
              const active = !showPythonModal && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => {
                    setShowPythonModal(false);
                    setActiveTab(tab.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <main className="max-w-[1400px] mx-auto px-6 py-6 space-y-6">
        {showPythonModal ? (
          <div className="space-y-4">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span>Home</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-900 font-semibold">Python &amp; Streamlit Source Files</span>
            </nav>
            <PythonCodeViewer
              market={activePreset}
              timeframe={params.timeframe}
              historySpan={params.historySpan}
            />
          </div>
        ) : (
          <>
            {activeTab === 'crypto' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
                  <div role="tablist" aria-label="Crypto Workspace Views" className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['prices', 'Live Prices & Memecoins'],
                        ['bubbles', 'Crypto Bubbles'],
                        ['probability', 'Probability & Movement Odds'],
                        ['context', 'Market Context (ETF, Sentiment & Macro)'],
                      ] as const
                    ).map(([viewId, label]) => {
                      const active = cryptoSubView === viewId;
                      return (
                        <button
                          key={viewId}
                          role="tab"
                          aria-selected={active}
                          type="button"
                          onClick={() => setCryptoSubView(viewId)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-sky-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs text-slate-500 px-2">
                    Coinbase + MEXC RIVERUSDT · CryptoBubbles · Empirical odds
                  </span>
                </div>

                {cryptoSubView === 'prices' && <CryptoTab />}
                {cryptoSubView === 'bubbles' && <CryptoBubblesPanel />}
                {cryptoSubView === 'probability' && <ProbabilityPanel assetClassFilter="crypto" />}
                {cryptoSubView === 'context' && (
                  <MarketContextPanel
                    bundle={marketContext}
                    loading={contextLoading}
                    assetFocus="crypto"
                    onRefresh={() => void loadMarketContext()}
                    onGoToBacktest={() => {
                      handleSelectMarket('crypto');
                      setActiveTab('backtest');
                    }}
                  />
                )}
              </div>
            )}

            {activeTab === 'indian' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
                  <div role="tablist" aria-label="Indian Stocks Workspace Views" className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['watchlist', 'Indices, FII Flows & Smart Money'],
                        ['probability', 'Probability & Movement Odds (Daily EOD)'],
                        ['context', 'Market Context (Nifty Trend & Macro)'],
                      ] as const
                    ).map(([viewId, label]) => {
                      const active = indianSubView === viewId;
                      return (
                        <button
                          key={viewId}
                          role="tab"
                          aria-selected={active}
                          type="button"
                          onClick={() => setIndianSubView(viewId)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-sky-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs text-slate-500 px-2">
                    Nifty / Bank Nifty / Sensex · FII Inflow/Outflow · Smart Money
                  </span>
                </div>

                {indianSubView === 'watchlist' && <IndianStocksTab />}
                {indianSubView === 'probability' && <ProbabilityPanel assetClassFilter="indian_stock" />}
                {indianSubView === 'context' && (
                  <MarketContextPanel
                    bundle={marketContext}
                    loading={contextLoading}
                    assetFocus="indian"
                    onRefresh={() => void loadMarketContext()}
                    onGoToBacktest={() => {
                      handleSelectMarket('indian');
                      setActiveTab('backtest');
                    }}
                  />
                )}
              </div>
            )}

            {activeTab === 'gold' && (
              <GoldTab
                goldMomentum={
                  marketContext?.momentum.value.find((m) => m.symbol === 'GC=F') ?? null
                }
                momentumMeta={marketContext?.momentum ?? null}
              />
            )}

            {activeTab === 'forex' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
                  <div role="tablist" aria-label="Forex Workspace Views" className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['monitor', 'USD/JPY & USD/GBP Monitor'],
                        ['probability', 'Probability & Movement Odds'],
                      ] as const
                    ).map(([viewId, label]) => {
                      const active = forexSubView === viewId;
                      return (
                        <button
                          key={viewId}
                          role="tab"
                          aria-selected={active}
                          type="button"
                          onClick={() => setForexSubView(viewId)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-sky-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs text-slate-500 px-2">
                    USD/JPY &amp; USD/GBP live rates · Trending Forex news &amp; bias
                  </span>
                </div>

                {forexSubView === 'monitor' && <ForexTab />}
                {forexSubView === 'probability' && <ProbabilityPanel assetClassFilter="forex" />}
              </div>
            )}

            {activeTab === 'news' && <NewsTrendsTab />}

            {activeTab === 'backtest' && (
              <div className="space-y-6">
        {/* Intro Strip + 3 Market Tabs + Data Source Toggle */}
        <section id="simulator" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
                <span>Home</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-slate-900 font-semibold">Backtest &amp; Signals</span>
              </nav>
              <p className="text-xs font-medium text-slate-500">
                {dataSource === 'live' && liveFeed
                  ? `Real Market Feed (Option A) · ${liveFeed.liveSymbol} · ${liveFeed.source} · Updated ${liveFeed.fetchedAt}`
                  : `Local Mock Sandbox · ${activePreset.exchangeNote} · Fixed 1:2 Risk-Reward`}
              </p>
              <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight mt-1 text-balance">
                Backtest &amp; Strategy Signals
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {backtest.candles.length > 1
                  ? `${backtest.candles[0].timestamp.slice(0, 10)} → ${backtest.candles[backtest.candles.length - 1].timestamp.slice(0, 10)} · `
                  : ''}
                {Math.min(cursorIndex + 1, totalCandles).toLocaleString()} / {totalCandles.toLocaleString()} bars ·{' '}
                {TIMEFRAME_CONFIG[params.timeframe].label}
                {dataSource === 'mock' ? ` · Seed ${params.seed}` : ' · Live Feed'}
              </p>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* 3-Market Tab Bar */}
            <div
              role="tablist"
              aria-label="Select Market"
              className="inline-flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl"
            >
              {MARKET_ORDER.map((mId) => {
                const preset = MARKET_PRESETS[mId];
                const isActive = params.market === mId;
                return (
                  <button
                    key={mId}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => handleSelectMarket(mId)}
                    className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset.tabLabel}
                    <span className="ml-2 text-xs font-mono text-slate-500">
                      {preset.symbol}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* History Span + Data Source Toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Backtest History Span"
                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl"
              >
                {SPAN_ORDER.map((spanId) => {
                  const active = params.historySpan === spanId;
                  return (
                    <button
                      key={spanId}
                      type="button"
                      onClick={() => {
                        setSelectedTradeId(null);
                        handleUpdateParams({ historySpan: spanId });
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {HISTORY_SPAN_CONFIG[spanId].shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setDataSource('mock');
                    setLiveError(null);
                    setCursorIndex(params.numCandles - 1);
                    setViewStart(Math.max(0, params.numCandles - viewCount));
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    dataSource === 'mock'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mock Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setDataSource('live');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    dataSource === 'live'
                      ? 'bg-sky-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Real Market Data (Option A)
                </button>
              </div>

              {dataSource === 'live' && (
                <button
                  type="button"
                  disabled={liveLoading}
                  onClick={() =>
                    void loadLiveData(params.market, params.timeframe, params.historySpan)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${liveLoading ? 'animate-spin' : ''}`} />
                  {liveLoading ? 'Fetching...' : 'Refresh Feed'}
                </button>
              )}
            </div>
          </div>

          {dataSource === 'live' && liveFeed?.providerLimitNote && !liveError && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
              <span>{liveFeed.providerLimitNote}</span>
              {params.timeframe !== '1d' && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTradeId(null);
                    handleUpdateParams({ timeframe: '1d', historySpan: '3y' });
                  }}
                  className="px-3 py-1.5 font-medium bg-white border border-amber-300 rounded-lg text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
                >
                  Switch to 1 day (Full 3 Years)
                </button>
              )}
            </div>
          )}

          {liveError && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
              <span>{liveError}</span>
              <button
                type="button"
                onClick={() => {
                  setDataSource('mock');
                  setLiveError(null);
                }}
                className="px-3 py-1.5 font-medium bg-white border border-rose-200 rounded-lg text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                Switch to Mock Data
              </button>
            </div>
          )}
        </section>

        {/* Two-Zone Sandbox Stage */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Zone (68%): Charts */}
          <div className="lg:col-span-8 space-y-5">
            <CandlestickChart
              candles={backtest.candles}
              trades={backtest.trades}
              swingLows={backtest.swingLows}
              swingHighs={backtest.swingHighs}
              selectedTrade={selectedTrade}
              onSelectTrade={handleSelectTrade}
              viewStart={viewStart}
              viewCount={viewCount}
              onChangeView={(start, count) => {
                setViewStart(start);
                setViewCount(count);
              }}
              timeframe={params.timeframe}
              onChangeTimeframe={(tf) => {
                setSelectedTradeId(null);
                handleUpdateParams({ timeframe: tf });
              }}
              volumeMultiplierA={params.volumeMultiplierA}
              symbolLabel={
                dataSource === 'live' && liveFeed
                  ? liveFeed.liveSymbol
                  : activePreset.symbol
              }
              currencySymbol={activePreset.currencySymbol}
              volumeUnit={activePreset.volumeUnit}
            />
            <EquityChart
              equityCurve={backtest.equityCurve}
              initialBalance={params.initialBalance}
              currencySymbol={activePreset.currencySymbol}
              currencyCode={activePreset.currencyCode}
            />
          </div>

          {/* Right Zone (32%): Control & Concept Deck */}
          <aside className="lg:col-span-4 space-y-5">
            {/* Playback & Experiment Controls */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  Simulation Controls
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const reset = createDefaultParams(params.market, '4h', '3y');
                    setIsPlaying(false);
                    setParams(reset);
                    const maxIdx =
                      dataSource === 'live' && liveFeed && liveFeed.candles.length > 0
                        ? liveFeed.candles.length - 1
                        : reset.numCandles - 1;
                    setCursorIndex(maxIdx);
                    setViewCount(140);
                    setViewStart(Math.max(0, maxIdx - 139));
                    setSelectedTradeId(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              </div>

              {/* Playback buttons */}
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (cursorIndex >= totalCandles - 1) {
                      setCursorIndex(Math.min(25, totalCandles - 1));
                      setViewStart(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium bg-sky-700 text-white rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Play
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    const next = Math.min(cursorIndex + 1, totalCandles - 1);
                    setCursorIndex(next);
                    setViewStart(Math.max(0, next - viewCount + 1));
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Step +1
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setCursorIndex(totalCandles - 1);
                    setViewStart(Math.max(0, totalCandles - viewCount));
                  }}
                  className="col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  Run All Candles
                </button>
              </div>

              {/* Strategy Picker Dropdown */}
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <label
                  htmlFor="strategy-select"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Pick a Trading Strategy
                </label>
                <select
                  id="strategy-select"
                  value={
                    params.enableStrategyA && params.enableStrategyB
                      ? 'BOTH'
                      : params.enableStrategyA
                        ? 'A'
                        : 'B'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedTradeId(null);
                    if (val === 'BOTH') {
                      handleUpdateParams({ enableStrategyA: true, enableStrategyB: true });
                    } else if (val === 'A') {
                      handleUpdateParams({ enableStrategyA: true, enableStrategyB: false });
                    } else {
                      handleUpdateParams({ enableStrategyA: false, enableStrategyB: true });
                    }
                  }}
                  className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                >
                  <option value="BOTH">Both Strategies (Breakout Buy + Trendline Sell)</option>
                  <option value="A">Strategy A: Breakout + High Volume (Buy Only)</option>
                  <option value="B">Strategy B: Rising Trendline Break (Sell Only)</option>
                </select>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {params.enableStrategyA && params.enableStrategyB
                    ? 'Shows green BUY flags on strong upward breakouts and red SELL flags when an uptrend snaps.'
                    : params.enableStrategyA
                      ? 'Buys when price closes above its recent high on strong trading volume (1.5x+ average).'
                      : 'Sells short when a red candle closes below an upward-sloping support trendline.'}
                </p>
              </div>

              {/* Experiment Sliders */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <p className="text-xs font-semibold text-slate-700">Experiment Parameters</p>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Random Market Seed</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      #{params.seed}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[42, 99, 7, 123].map((seedOpt) => (
                      <button
                        key={seedOpt}
                        type="button"
                        onClick={() => handleUpdateParams({ seed: seedOpt })}
                        className={`flex-1 py-1 text-xs font-mono rounded border transition-colors ${
                          params.seed === seedOpt
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {seedOpt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Backtest History Span</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {HISTORY_SPAN_CONFIG[params.historySpan].label} ({totalCandles.toLocaleString()} bars)
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {SPAN_ORDER.map((spanId) => (
                      <button
                        key={spanId}
                        type="button"
                        onClick={() => {
                          setSelectedTradeId(null);
                          handleUpdateParams({ historySpan: spanId });
                        }}
                        className={`py-1 text-xs font-mono rounded border transition-colors ${
                          params.historySpan === spanId
                            ? 'bg-sky-700 text-white border-sky-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {HISTORY_SPAN_CONFIG[spanId].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Strategy A Lookback</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {params.lookbackA} candles
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    step={5}
                    value={params.lookbackA}
                    onChange={(e) =>
                      handleUpdateParams({ lookbackA: Number(e.target.value) })
                    }
                    className="w-full accent-sky-700"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Strategy A Volume Filter</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {params.volumeMultiplierA.toFixed(1)}x avg
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.1}
                    max={2.5}
                    step={0.1}
                    value={params.volumeMultiplierA}
                    onChange={(e) =>
                      handleUpdateParams({ volumeMultiplierA: Number(e.target.value) })
                    }
                    className="w-full accent-sky-700"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600">Strategy B Swing Lows</span>
                    <span className="font-mono font-medium text-slate-900 tabular-nums">
                      {params.numSwingLowsB} points
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={5}
                    step={1}
                    value={params.numSwingLowsB}
                    onChange={(e) =>
                      handleUpdateParams({ numSwingLowsB: Number(e.target.value) })
                    }
                    className="w-full accent-amber-600"
                  />
                </div>
              </div>
            </div>

            {/* Selected Trade Inspector */}
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h2 className="text-base font-semibold text-slate-900 mb-2">
                Trade Inspector
              </h2>
              {selectedTrade ? (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      Trade #{selectedTrade.id} · {selectedTrade.strategy}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        selectedTrade.rGained > 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {selectedTrade.result} ({selectedTrade.rGained >= 0 ? '+' : ''}
                      {selectedTrade.rGained.toFixed(1)}R)
                    </span>
                  </div>

                  <p className="text-slate-600 leading-relaxed">
                    {selectedTrade.side === 'LONG' ? (
                      <>
                        Bought at <strong className="text-slate-900">{activePreset.currencySymbol}{selectedTrade.entryPrice.toLocaleString()}</strong> because price closed above the previous {selectedTrade.meta.lookback}-candle high (<strong className="text-slate-900">{activePreset.currencySymbol}{selectedTrade.meta.prevHighestHigh?.toLocaleString()}</strong>) with volume of <strong className="text-slate-900">{selectedTrade.meta.currentVolume?.toLocaleString()}</strong> (above {params.volumeMultiplierA.toFixed(1)}x the {selectedTrade.meta.prevAvgVolume?.toLocaleString()} average).
                      </>
                    ) : (
                      <>
                        Shorted at <strong className="text-slate-900">{activePreset.currencySymbol}{selectedTrade.entryPrice.toLocaleString()}</strong> after a bearish candle closed below the uptrend line (<strong className="text-slate-900">{activePreset.currencySymbol}{selectedTrade.meta.trendlineAtEntry?.toLocaleString()}</strong>) fitted through the last {selectedTrade.meta.swingLowsUsed?.length} swing lows.
                      </>
                    )}
                  </p>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 font-mono tabular-nums">
                    <div>
                      <span className="text-slate-500 block font-sans">Entry</span>
                      <span className="font-semibold text-slate-900">
                        {activePreset.currencySymbol}{selectedTrade.entryPrice.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block font-sans">Exit</span>
                      <span className="font-semibold text-slate-900">
                        {activePreset.currencySymbol}{selectedTrade.exitPrice.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block font-sans">Stop-Loss (-1R)</span>
                      <span className="font-semibold text-rose-700">
                        {activePreset.currencySymbol}{selectedTrade.stopLoss.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block font-sans">Take-Profit (+2R)</span>
                      <span className="font-semibold text-emerald-700">
                        {activePreset.currencySymbol}{selectedTrade.takeProfit.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No trades triggered yet. Press Play or Run All Candles to simulate.
                </p>
              )}
            </div>
          </aside>
        </section>

        {/* 4-Column KPI Summary Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total Trades</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {stats.total}
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              A: {stats.countA} · B: {stats.countB}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Win Rate (Break-even: 33.3%)</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {stats.winRate.toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              {stats.wins} Wins · {stats.losses} Losses
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total R Gained / Lost</p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                stats.totalR >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {stats.totalR >= 0 ? '+' : ''}
              {stats.totalR.toFixed(2)} R
            </p>
            <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
              A: {stats.rA >= 0 ? '+' : ''}{stats.rA.toFixed(1)}R · B: {stats.rB >= 0 ? '+' : ''}{stats.rB.toFixed(1)}R
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">
              Ending Balance ({activePreset.currencySymbol}{params.riskPerTradeUsd.toLocaleString()} / 1R)
            </p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {activePreset.currencySymbol}{stats.endingBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p
              className={`text-xs mt-1 font-mono tabular-nums ${
                stats.netUsd >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {stats.netUsd >= 0 ? '+' : '-'}{activePreset.currencySymbol}{Math.abs(stats.netUsd).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} net
            </p>
          </div>
        </section>

        {/* Per-Trade Log Table (inside Backtest & Signals tab) */}
        <section id="trade-log" className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">
                Per-Trade Log ({filteredTrades.length} trades)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any row to jump directly to that trade on the candlestick chart.
              </p>
            </div>

            {stats.yearlyBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
                {stats.yearlyBreakdown.map((yr) => (
                  <span key={yr.year}>
                    <strong className="text-slate-900">{yr.year}:</strong>{' '}
                    <span className={yr.r >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {yr.r >= 0 ? '+' : ''}
                      {yr.r.toFixed(1)}R
                    </span>{' '}
                    ({yr.trades})
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['ALL', 'All Trades'],
                  ['A', 'Strategy A'],
                  ['B', 'Strategy B'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStrategyFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    strategyFilter === key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 pr-4">#</th>
                  <th className="py-2.5 pr-4">Entry Time</th>
                  <th className="py-2.5 pr-4">Strategy</th>
                  <th className="py-2.5 pr-4">Side</th>
                  <th className="py-2.5 pr-4 text-right">Entry Price</th>
                  <th className="py-2.5 pr-4 text-right">Stop-Loss</th>
                  <th className="py-2.5 pr-4 text-right">Take-Profit</th>
                  <th className="py-2.5 pr-4 text-right">Exit Price</th>
                  <th className="py-2.5 text-right">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {filteredTrades.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-slate-500 font-sans">
                      No closed trades match this filter yet.
                    </td>
                  </tr>
                ) : (
                  filteredTrades.map((trade) => {
                    const isSelected = selectedTrade?.id === trade.id;
                    return (
                      <tr
                        key={trade.id}
                        onClick={() => handleSelectTrade(trade)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 pr-4 text-slate-500">{trade.id}</td>
                        <td className="py-2.5 pr-4 text-slate-700 whitespace-nowrap">
                          {trade.entryTime}
                        </td>
                        <td className="py-2.5 pr-4 font-sans font-medium text-slate-900 whitespace-nowrap">
                          {trade.strategy}
                        </td>
                        <td
                          className={`py-2.5 pr-4 font-semibold whitespace-nowrap ${
                            trade.side === 'LONG' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {trade.side === 'LONG' ? '▲ BUY' : '▼ SELL'}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-slate-900">
                          {activePreset.currencySymbol}{trade.entryPrice.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-rose-700">
                          {activePreset.currencySymbol}{trade.stopLoss.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-emerald-700">
                          {activePreset.currencySymbol}{trade.takeProfit.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 text-right text-slate-900">
                          {activePreset.currencySymbol}{trade.exitPrice.toLocaleString()}
                        </td>
                        <td
                          className={`py-2.5 text-right font-semibold whitespace-nowrap ${
                            trade.rGained > 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {trade.result} ({trade.rGained >= 0 ? '+' : ''}
                          {trade.rGained.toFixed(1)}R)
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
          </div>
        )}

        {!showPythonModal && activeTab === 'risk' && (
          <div className="space-y-6">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <span>Home</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-900 font-semibold">Risk Calculator</span>
            </nav>

            <RiskCalculator
              currencySymbol={activePreset.currencySymbol}
              currencyCode={activePreset.currencyCode}
              symbolLabel={
                dataSource === 'live' && liveFeed ? liveFeed.liveSymbol : activePreset.symbol
              }
              accountBalance={params.initialBalance}
              defaultEntryPrice={
                backtest.candles.length > 0
                  ? backtest.candles[backtest.candles.length - 1].close
                  : activePreset.startPrice
              }
              selectedTrade={selectedTrade}
            />

            {/* Beginner Guide: Reading Risk Calculator + Top 5 Leverage Mistakes */}
            <section id="learn" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <h2 className="text-lg font-semibold text-slate-900">
                  How to Read the Risk Calculator Output (Plain English)
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Think of leverage like buying a house with a down payment. Here is what each output box means:
                </p>
                <ul className="space-y-2 text-sm text-slate-600">
                  <li>
                    <strong className="text-slate-900">Position Size (Units):</strong> How many coins or contracts you control (Trade Amount ÷ Entry Price).
                  </li>
                  <li>
                    <strong className="text-emerald-700">Required Margin:</strong> Your real cash locked up as a security deposit (Trade Amount ÷ Leverage).
                  </li>
                  <li>
                    <strong className="text-rose-700">Maximum Loss ($ and %):</strong> The exact cash you lose if price hits your Stop-Loss safety net.
                  </li>
                  <li>
                    <strong className="text-slate-900">Estimated Liquidation Price:</strong> Game-over price where your deposit hits zero and the exchange closes your trade by force.
                  </li>
                  <li>
                    <strong className="text-slate-900">1:2 Backtest Break-Even:</strong> Because winners pay +2R and losers cost -1R, winning 34%+ of trades keeps you profitable before fees.
                  </li>
                </ul>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <h2 className="text-lg font-semibold text-slate-900">
                  Top 5 Leverage Mistakes (And How This App Prevents Them)
                </h2>
                <ul className="space-y-2 text-sm text-slate-600">
                  <li>
                    <strong className="text-slate-900">1. Placing Stop-Loss past Liquidation:</strong> Our red warning banner blocks this immediately so you never get liquidated first.
                  </li>
                  <li>
                    <strong className="text-slate-900">2. Confusing Trade Size with Margin:</strong> We show Required Margin separately in green so you always know your real deposit.
                  </li>
                  <li>
                    <strong className="text-slate-900">3. Betting too much on one trade:</strong> A yellow alert warns whenever one trade risks more than 5% of your account.
                  </li>
                  <li>
                    <strong className="text-slate-900">4. Using 20x–50x without realizing the math:</strong> Sliding leverage higher updates Liquidation Price live so you see the cushion shrink.
                  </li>
                  <li>
                    <strong className="text-slate-900">5. Trading without testing first:</strong> Look-ahead-safe 3-year mock &amp; real history lets you check win rate before risking money.
                  </li>
                </ul>
              </div>
            </section>
          </div>
        )}
          </>
        )}
      </main>
    </div>
  );
}
