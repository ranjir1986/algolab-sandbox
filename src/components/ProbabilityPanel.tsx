import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import {
  computeProbabilityAnalysis,
  fetchProbabilityDataset,
  getHorizonSpec,
  PROBABILITY_SYMBOLS,
  ProbabilityDatasetResponse,
  ProbabilityHorizonId,
} from '../engine/probabilityEngine';
import { ProbabilityChart } from './ProbabilityChart';

interface ProbabilityPanelProps {
  assetClassFilter?: 'all' | 'crypto' | 'indian_stock' | 'forex';
}

export function ProbabilityPanel({ assetClassFilter = 'all' }: ProbabilityPanelProps) {
  const availableSymbols = useMemo(() => {
    if (assetClassFilter === 'all') return PROBABILITY_SYMBOLS;
    return PROBABILITY_SYMBOLS.filter((s) => s.assetClass === assetClassFilter);
  }, [assetClassFilter]);

  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => (assetClassFilter === 'indian_stock' ? 'ETERNAL' : assetClassFilter === 'forex' ? 'USD/JPY' : 'BTC-USD'),
  );
  const [horizonId, setHorizonId] = useState<ProbabilityHorizonId>(
    () => (assetClassFilter === 'indian_stock' ? '1D' : assetClassFilter === 'forex' ? '1D' : '1h'),
  );
  const [candleCountM, setCandleCountM] = useState<number>(500);

  const [dataset, setDataset] = useState<ProbabilityDatasetResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wsLivePrice, setWsLivePrice] = useState<number | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);

  const symbolMeta = useMemo(
    () => availableSymbols.find((s) => s.symbol === selectedSymbol) ?? availableSymbols[0],
    [availableSymbols, selectedSymbol],
  );

  // Ensure Indian stocks stay locked to daily horizons (1D / 1W)
  const effectiveHorizon: ProbabilityHorizonId = symbolMeta.allowedHorizons.includes(horizonId)
    ? horizonId
    : symbolMeta.allowedHorizons[0];

  const horizonSpec = useMemo(
    () => getHorizonSpec(symbolMeta.assetClass, effectiveHorizon),
    [symbolMeta.assetClass, effectiveHorizon],
  );

  const loadData = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchProbabilityDataset(
          symbolMeta,
          effectiveHorizon,
          candleCountM,
          forceRefresh,
        );
        setDataset(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load symbol candles.');
      } finally {
        setLoading(false);
      }
    },
    [symbolMeta, effectiveHorizon, candleCountM],
  );

  // Fetch once on symbol/horizon/window change (zero auto-refresh loops)
  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Coinbase public Exchange WebSocket ticker stream for Coinbase-listed Crypto only
  useEffect(() => {
    setWsLivePrice(null);
    setWsConnected(false);
    if (symbolMeta.assetClass !== 'crypto' || symbolMeta.sourceName !== 'Coinbase') return;

    let active = true;
    let socket: WebSocket | null = null;
    try {
      socket = new WebSocket('wss://ws-feed.exchange.coinbase.com');
      socket.onopen = () => {
        if (!active || !socket) return;
        setWsConnected(true);
        socket.send(
          JSON.stringify({
            type: 'subscribe',
            product_ids: [symbolMeta.symbol],
            channels: ['ticker'],
          }),
        );
      };
      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as { type?: string; price?: string };
          if (msg.type === 'ticker' && msg.price) {
            const parsed = Number(msg.price);
            if (Number.isFinite(parsed) && parsed > 0) {
              setWsLivePrice(parsed);
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };
      socket.onerror = () => {
        if (active) setWsConnected(false);
      };
      socket.onclose = () => {
        if (active) setWsConnected(false);
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      active = false;
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [symbolMeta]);

  const analysis = useMemo(() => {
    const candles = dataset?.candles ?? [];
    return computeProbabilityAnalysis(candles, horizonSpec.lookAheadPeriods, wsLivePrice);
  }, [dataset, horizonSpec.lookAheadPeriods, wsLivePrice]);

  const maxBinCount = useMemo(
    () => Math.max(1, ...analysis.histogramBins.map((b) => b.count)),
    [analysis.histogramBins],
  );

  const cryptoSymbols = useMemo(
    () => availableSymbols.filter((s) => s.assetClass === 'crypto'),
    [availableSymbols],
  );
  const forexSymbols = useMemo(
    () => availableSymbols.filter((s) => s.assetClass === 'forex'),
    [availableSymbols],
  );
  const indianSymbols = useMemo(
    () => availableSymbols.filter((s) => s.assetClass === 'indian_stock'),
    [availableSymbols],
  );

  return (
    <div className="space-y-5">
      {/* Breadcrumbs + Title */}
      <section className="space-y-2">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500"
        >
          <span>Home</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span>
            {assetClassFilter === 'crypto'
              ? 'Crypto'
              : assetClassFilter === 'indian_stock'
                ? 'Indian Stocks'
                : assetClassFilter === 'forex'
                  ? 'Forex'
                  : 'Markets'}
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span>Probability</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-700">{symbolMeta.symbol}</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-900 font-semibold">{effectiveHorizon}</span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
              Probability &amp; Movement Analysis
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Measures how often price moved up or down over the same horizon in past candles — pure historical math, zero guessing.
            </p>
          </div>
          <p className="text-xs text-slate-500">
            {assetClassFilter === 'crypto'
              ? 'Crypto: Coinbase + MEXC Spot (24/7)'
              : assetClassFilter === 'indian_stock'
                ? 'Indian Stocks: Screener.in (Daily / end-of-day)'
                : assetClassFilter === 'forex'
                  ? 'Forex: Yahoo Finance FX (USD/JPY, USD/GBP)'
                  : 'Crypto: Coinbase/MEXC · Forex: Yahoo FX · Indian Stocks: Screener.in · Gold omitted'}
          </p>
        </div>
      </section>

      {/* Single-Row Selector Toolbar + One Refresh Button */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* Symbol Dropdown */}
          <div className="space-y-1">
            <label htmlFor="prob-symbol-select" className="block text-xs font-semibold text-slate-700">
              1. Pick One Symbol
            </label>
            <select
              id="prob-symbol-select"
              value={symbolMeta.symbol}
              onChange={(e) => {
                const nextSym = e.target.value;
                setSelectedSymbol(nextSym);
                const nextMeta = availableSymbols.find((s) => s.symbol === nextSym);
                if (nextMeta && !nextMeta.allowedHorizons.includes(effectiveHorizon)) {
                  setHorizonId(nextMeta.allowedHorizons[0]);
                }
              }}
              className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            >
              {cryptoSymbols.length > 0 && (
                <optgroup label="Crypto — Coinbase &amp; MEXC Spot (24/7)">
                  {cryptoSymbols.map((s) => (
                    <option key={s.symbol} value={s.symbol}>
                      {s.symbol} · {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {forexSymbols.length > 0 && (
                <optgroup label="Forex — USD/JPY &amp; USD/GBP">
                  {forexSymbols.map((s) => (
                    <option key={s.symbol} value={s.symbol}>
                      {s.symbol} · {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {indianSymbols.length > 0 && (
                <optgroup label="Indian Stocks — Screener.in (Daily / end-of-day)">
                  {indianSymbols.map((s) => (
                    <option key={s.symbol} value={s.symbol}>
                      {s.symbol} · {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Horizon Selector */}
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-700">
              2. Look-Ahead Horizon
              {symbolMeta.assetClass === 'indian_stock' && (
                <span className="ml-1.5 font-normal text-amber-800">(Daily / end-of-day only)</span>
              )}
            </span>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {symbolMeta.allowedHorizons.map((h) => {
                const active = effectiveHorizon === h;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizonId(h)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active ? 'bg-sky-700 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sample Window M */}
          <div className="space-y-1">
            <span className="block text-xs font-semibold text-slate-700">3. History Window (M)</span>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[250, 500, 750].map((mOpt) => {
                const active = candleCountM === mOpt;
                return (
                  <button
                    key={mOpt}
                    type="button"
                    onClick={() => setCandleCountM(mOpt)}
                    className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mOpt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Single Explicit Refresh Button */}
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadData(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Loading candles...' : 'Refresh'}
        </button>
      </section>

      {/* Screener Cadence / Error / Stale Notices */}
      {errorMsg && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-900">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {dataset?.note && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-medium text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>{dataset.note}</span>
        </div>
      )}

      {/* 2-Column Stage: Left = Chart + Histogram, Right = Probability + Stats + Scenario Table */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Zone (7 cols): Interactive Candlestick + Histogram */}
        <div className="lg:col-span-7 space-y-5">
          <ProbabilityChart
            candles={dataset?.candles ?? []}
            symbol={symbolMeta.symbol}
            currencySymbol={symbolMeta.currencySymbol}
            cadenceLabel={dataset?.cadence ?? symbolMeta.cadenceLabel}
            currentPrice={analysis.currentPrice}
            scenarios={analysis.scenarios}
            horizonLabel={horizonSpec.label}
          />

          {/* Movement Distribution Histogram */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Historical {effectiveHorizon} Return Distribution Histogram
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Each bar counts how many past {effectiveHorizon} windows landed in that % move bucket.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-700 tabular-nums">
                Median: {analysis.medianPct >= 0 ? '+' : ''}
                {analysis.medianPct.toFixed(2)}%
              </span>
            </div>

            {analysis.histogramBins.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Waiting for candle history to draw return histogram.
              </p>
            ) : (
              <div className="space-y-2">
                <svg
                  viewBox="0 0 600 132"
                  className="w-full h-36 border-b border-slate-200"
                  role="img"
                  aria-label="Histogram of historical N-period percentage returns"
                >
                  {analysis.histogramBins.map((bin, idx) => {
                    const slotW = 600 / analysis.histogramBins.length;
                    const barW = slotW * 0.76;
                    const x = idx * slotW + (slotW - barW) / 2;
                    const barH = Math.max(4, Math.round((bin.count / maxBinCount) * 102));
                    const y = 128 - barH;
                    return (
                      <g key={idx}>
                        <title>
                          {`${bin.minPct.toFixed(1)}% to ${bin.maxPct.toFixed(1)}%: ${bin.count} occurrences`}
                        </title>
                        {bin.hasMedian && (
                          <text
                            x={x + barW / 2}
                            y={Math.max(11, y - 4)}
                            textAnchor="middle"
                            className="fill-slate-900 text-[10px] font-semibold"
                          >
                            Median
                          </text>
                        )}
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx={2}
                          fill={bin.isPositive ? '#0284C7' : '#EA580C'}
                          stroke={bin.hasMedian ? '#0F172A' : 'none'}
                          strokeWidth={bin.hasMedian ? 2 : 0}
                        />
                      </g>
                    );
                  })}
                </svg>
                <div className="grid grid-cols-12 gap-1.5 text-[10px] font-mono text-slate-500 tabular-nums text-center">
                  {analysis.histogramBins.map((bin, idx) => (
                    <span key={idx} className="truncate">
                      {bin.midPct >= 0 ? '+' : ''}
                      {bin.midPct.toFixed(1)}%
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Zone (5 cols): Stacked Analytics Cards */}
        <aside className="lg:col-span-5 space-y-5">
          {/* Card 1: Probability Panel + Mandatory Honesty Notice */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Empirical Upward Frequency ({effectiveHorizon})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Checked across {analysis.sampleSize.toLocaleString()} past windows
                </p>
              </div>
              <p className="text-3xl font-bold font-mono tabular-nums text-sky-700">
                {analysis.probUpPct.toFixed(1)}%
              </p>
            </div>

            {/* Color-blind safe horizontal Up (Blue) vs Down (Orange) bar with explicit text */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1 text-sky-800">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Higher: {analysis.probUpPct.toFixed(1)}%
                </span>
                <span className="inline-flex items-center gap-1 text-orange-800">
                  <ArrowDownRight className="w-3.5 h-3.5" />
                  Lower / Flat: {analysis.probDownPct.toFixed(1)}%
                </span>
              </div>
              <svg
                viewBox="0 0 100 6"
                preserveAspectRatio="none"
                className="w-full h-4 rounded-md overflow-hidden border border-slate-200 bg-slate-100"
                role="img"
                aria-label={`Higher ${analysis.probUpPct.toFixed(1)} percent vs Lower or Flat ${analysis.probDownPct.toFixed(1)} percent`}
              >
                <rect
                  x={0}
                  y={0}
                  width={Math.max(2, Math.min(98, analysis.probUpPct))}
                  height={6}
                  fill="#0284C7"
                />
                <rect
                  x={Math.max(2, Math.min(98, analysis.probUpPct))}
                  y={0}
                  width={100 - Math.max(2, Math.min(98, analysis.probUpPct))}
                  height={6}
                  fill="#EA580C"
                />
              </svg>
            </div>

            {/* Mandatory Honesty Badge */}
            <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              <strong className="text-slate-900">Honesty Rule:</strong> Historical frequency, not a forecast. Past distributions do not guarantee future results.
            </div>

            {/* Small Sample Warning */}
            {analysis.smallSampleWarning && (
              <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Small sample — unreliable (fewer than 30 historical windows).</span>
              </div>
            )}
          </div>

          {/* Card 2: Movement Stats */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Movement Stats ({horizonSpec.label})
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="border-t border-slate-100 pt-2">
                <span className="text-slate-500 block">Average Move</span>
                <span className="font-mono font-semibold text-slate-900 text-sm tabular-nums">
                  {analysis.averagePct >= 0 ? '+' : ''}
                  {analysis.averagePct.toFixed(2)}%
                </span>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <span className="text-slate-500 block">Median (50th %ile)</span>
                <span className="font-mono font-semibold text-slate-900 text-sm tabular-nums">
                  {analysis.medianPct >= 0 ? '+' : ''}
                  {analysis.medianPct.toFixed(2)}%
                </span>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <span className="text-slate-500 block">25th Percentile</span>
                <span className="font-mono font-semibold text-orange-700 text-sm tabular-nums">
                  {analysis.p25Pct >= 0 ? '+' : ''}
                  {analysis.p25Pct.toFixed(2)}%
                </span>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <span className="text-slate-500 block">75th Percentile</span>
                <span className="font-mono font-semibold text-sky-700 text-sm tabular-nums">
                  {analysis.p75Pct >= 0 ? '+' : ''}
                  {analysis.p75Pct.toFixed(2)}%
                </span>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <span className="text-slate-500 block">Max Up Move</span>
                <span className="font-mono font-semibold text-sky-700 text-sm tabular-nums">
                  +{analysis.maxUpPct.toFixed(2)}%
                </span>
              </div>
              <div className="border-t border-slate-100 pt-2">
                <span className="text-slate-500 block">Max Down Move</span>
                <span className="font-mono font-semibold text-orange-700 text-sm tabular-nums">
                  {analysis.maxDownPct.toFixed(2)}%
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Scenario Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Scenario Table ({effectiveHorizon} Target Ranges)
            </h2>
            <div className="divide-y divide-slate-100">
              {analysis.scenarios.map((sc) => (
                <div key={sc.tier} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold inline-flex items-center gap-1 ${
                        sc.tier === 'Bullish'
                          ? 'text-sky-800'
                          : sc.tier === 'Bearish'
                            ? 'text-orange-800'
                            : 'text-slate-800'
                      }`}
                    >
                      {sc.tier === 'Bullish' && <ArrowUpRight className="w-3.5 h-3.5" />}
                      {sc.tier === 'Bearish' && <ArrowDownRight className="w-3.5 h-3.5" />}
                      {sc.tier} ({sc.probabilityPct.toFixed(1)}% share)
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {symbolMeta.currencySymbol}
                      {sc.targetLow.toLocaleString()} – {symbolMeta.currencySymbol}
                      {sc.targetHigh.toLocaleString()} ({sc.expectedMovePct >= 0 ? '+' : ''}
                      {sc.expectedMovePct.toFixed(2)}%)
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{sc.summary}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Card 4: Freshness, Coinbase WS Live Ticker & Screener Fundamentals */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Data source:{' '}
                <strong className="text-slate-900">
                  {dataset?.source ?? symbolMeta.sourceName}
                </strong>{' '}
                · {dataset?.cadence ?? symbolMeta.cadenceLabel}
              </span>

              {dataset?.status === 'stale' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Stale cache
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-sky-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  LIVE
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-slate-500 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>Last updated: {dataset?.timestamp ?? 'Loading...'}</span>
            </div>

            {symbolMeta.assetClass === 'crypto' && (
              <p className="text-slate-600 pt-1 border-t border-slate-100 font-mono tabular-nums">
                Coinbase WebSocket Ticker:{' '}
                {wsConnected && wsLivePrice
                  ? `Connected · $${wsLivePrice.toLocaleString()}`
                  : wsConnected
                    ? 'Connected (awaiting next tick)'
                    : 'Using Coinbase REST close'}
              </p>
            )}

            {symbolMeta.assetClass === 'indian_stock' && dataset?.fundamentals && (
              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 font-mono tabular-nums text-slate-700">
                <span>50 DMA: ₹{dataset.fundamentals.dma50?.toLocaleString() ?? 'N/A'}</span>
                <span>200 DMA: ₹{dataset.fundamentals.dma200?.toLocaleString() ?? 'N/A'}</span>
                <span>Stock P/E: {dataset.fundamentals.stockPe ?? 'N/A'}</span>
                <span>
                  Screener Quota: {dataset.budgetUsed ?? 0}/{dataset.dailyBudgetMax ?? 50} today
                </span>
              </div>
            )}
          </div>
        </aside>
      </section>

      {/* Bottom Beginner Expander */}
      <details className="bg-white border border-slate-200 rounded-xl p-5">
        <summary className="cursor-pointer font-semibold text-sm text-slate-900 flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-sky-700" />
          How to read this (Beginner Guide)
        </summary>
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 leading-relaxed">
          <p>
            <strong className="text-slate-900">1. What is a Horizon?</strong> Horizon is how far forward you look — like asking &quot;where was price 4 hours later?&quot; for Crypto or &quot;1 trading day later?&quot; for Indian stocks.
          </p>
          <p>
            <strong className="text-slate-900">2. What is Sample Size?</strong> Sample size is the number of past trips we checked. If fewer than 30 trips exist, the percentage can jump wildly, so we show a yellow warning.
          </p>
          <p>
            <strong className="text-slate-900">3. What is a Percentile (25th / Median / 75th)?</strong> Imagine lining up 100 past moves from worst to best. The 25th move is where the bottom quarter ends, the Median (50th) sits dead in the middle, and the 75th starts the best quarter.
          </p>
          <p>
            <strong className="text-slate-900">4. Why are Crypto &amp; Indian Stocks separate?</strong> Crypto runs 24 hours a day, 7 days a week on Coinbase. Indian stocks on Screener.in show daily end-of-day closes with 50/200-day moving averages (50/200 DMA).
          </p>
        </div>
      </details>
    </div>
  );
}
