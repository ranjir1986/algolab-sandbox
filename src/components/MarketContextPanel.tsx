import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Gauge,
  Minus,
  Newspaper,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  ContextPanelEnvelope,
  MarketContextBundle,
  MomentumItem,
} from '../engine/marketContextFeed';

interface MarketContextPanelProps {
  bundle: MarketContextBundle | null;
  loading: boolean;
  onRefresh: () => void;
  onGoToBacktest: () => void;
  assetFocus?: 'all' | 'crypto' | 'indian';
}

function Breadcrumb({ items }: { items: string[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[11px] font-medium text-slate-500">
      {items.map((item, idx) => (
        <span key={`${item}-${idx}`} className="inline-flex items-center gap-1">
          {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400" />}
          <span className={idx === items.length - 1 ? 'text-slate-800 font-semibold' : ''}>
            {item}
          </span>
        </span>
      ))}
    </nav>
  );
}

function FreshnessFooter({
  envelope,
}: {
  envelope: Pick<ContextPanelEnvelope<unknown>, 'timestamp' | 'source' | 'status' | 'errorNote'>;
}) {
  const isLive = envelope.status === 'live';
  return (
    <div className="pt-3 mt-auto border-t border-slate-100 space-y-1.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-500">
          Data source: <strong className="text-slate-700 font-medium">{envelope.source}</strong>
        </span>
        {isLive ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            LIVE
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 font-semibold border border-amber-200">
            <AlertTriangle className="w-3 h-3" />
            Stale — last good value from {envelope.timestamp}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1 text-slate-500 font-mono tabular-nums">
        <Clock className="w-3 h-3 text-slate-400 shrink-0" />
        <span>Last updated: {envelope.timestamp}</span>
      </div>
    </div>
  );
}

function VerdictBadge({ verdict }: { verdict: MomentumItem['verdict'] }) {
  if (verdict === 'Buy Bias') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold whitespace-nowrap">
        <TrendingUp className="w-3.5 h-3.5" />
        Bullish · Buy Bias
      </span>
    );
  }
  if (verdict === 'Sell Bias') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold whitespace-nowrap">
        <TrendingDown className="w-3.5 h-3.5" />
        Bearish · Sell Bias
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold whitespace-nowrap">
      <Minus className="w-3.5 h-3.5" />
      Neutral
    </span>
  );
}

export function MarketContextPanel({
  bundle,
  loading,
  onRefresh,
  onGoToBacktest,
  assetFocus = 'all',
}: MarketContextPanelProps) {
  const allMomentumItems = bundle?.momentum.value ?? [];
  const momentumItems =
    assetFocus === 'crypto'
      ? allMomentumItems.filter((i) => i.symbol.includes('BTC') || i.symbol.includes('ETH'))
      : assetFocus === 'indian'
        ? allMomentumItems.filter((i) => i.symbol.includes('NIFTY') || i.currency === '₹')
        : allMomentumItems;
  const bullishCount = momentumItems.filter((i) => i.verdict === 'Buy Bias').length;
  const bearishCount = momentumItems.filter((i) => i.verdict === 'Sell Bias').length;
  const overallMomentumLabel =
    momentumItems.length === 0
      ? 'Waiting for data'
      : bullishCount > bearishCount
        ? 'Bullish Tailwind'
        : bearishCount > bullishCount
          ? 'Bearish Headwind'
          : 'Mixed / Sideways';

  const etf = bundle?.etfFlow.value;
  const etfPositive = (etf?.btcNetFlowMillionUsd ?? 0) >= 0;

  const fng = bundle?.fearGreed.value;
  const fngScore = fng?.score ?? 50;
  const fngVerdict =
    fngScore <= 30
      ? 'Fearful / Cautious'
      : fngScore >= 70
        ? 'Greed / Overheated'
        : 'Balanced Mood';

  const newsItems = bundle?.newsEvents.value ?? [];

  const livePanelCount = bundle
    ? (assetFocus === 'indian'
        ? [bundle.momentum, bundle.newsEvents]
        : [bundle.momentum, bundle.etfFlow, bundle.fearGreed, bundle.newsEvents]
      ).filter((p) => p.status === 'live').length
    : 0;
  const totalPanelCount = assetFocus === 'indian' ? 2 : 4;

  const rootBreadcrumb =
    assetFocus === 'crypto'
      ? ['Home', 'Crypto', 'Market Context']
      : assetFocus === 'indian'
        ? ['Home', 'Indian Stocks', 'Market Context']
        : ['Home', 'Market Context'];

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Header + Single Refresh Button */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <Breadcrumb items={rootBreadcrumb} />
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            {assetFocus === 'indian'
              ? 'Indian Market Context: Nifty Trend & Macro News'
              : 'Crypto Market Context: Check the Weather Before You Trade'}
          </h1>
          <p className="text-sm text-slate-600 max-w-3xl">
            {assetFocus === 'indian'
              ? 'Check Nifty 50 5-day momentum vs its 20-day moving average and global central-bank headlines that sway FII flows.'
              : 'Step 1 for beginners: check trend momentum, spot BTC/ETH ETF demand, crowd fear/greed, and major macro news before trusting any Buy or Sell signal.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing live feeds...' : 'Refresh all data'}
          </button>

          <button
            type="button"
            onClick={onGoToBacktest}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Next: Check Signals
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {loading && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-sky-50 border border-sky-200 rounded-xl text-xs font-medium text-sky-900">
          <RefreshCw className="w-4 h-4 animate-spin text-sky-700 shrink-0" />
          <span>
            Fetching live prices, ETF activity, Fear &amp; Greed Index, and macro RSS headlines...
          </span>
        </div>
      )}

      {/* 2-Column Responsive Card Layout */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Card 1: Daily Momentum & Bias */}
        <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
          <Breadcrumb items={['Home', 'Market Context', 'Daily Momentum & Bias']} />

          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Compass className="w-4 h-4 text-sky-700" />
                Daily Momentum &amp; Bias
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                5-Day Rate of Change (ROC) vs 20-Day Moving Average
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                {bullishCount}/{momentumItems.length || 0} Bullish
              </p>
              <p className="text-[11px] font-medium text-slate-600">{overallMomentumLabel}</p>
            </div>
          </div>

          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {bullishCount > bearishCount
              ? 'Most tracked markets sit above their 20-day average — upward breakouts have cleaner wind behind them.'
              : bearishCount > bullishCount
                ? 'Most markets are below their 20-day average — be extra picky with BUY signals and respect stop-losses.'
                : 'Watchlist trends are split — match each asset to its individual Buy/Sell bias below.'}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pr-2">Asset</th>
                  <th className="py-2 pr-2 text-right">Price</th>
                  <th className="py-2 pr-2 text-right">5d ROC</th>
                  <th className="py-2 pr-2 text-right">vs 20d Avg</th>
                  <th className="py-2 text-right">Verdict</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {momentumItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-500 font-sans">
                      {loading ? 'Loading watchlist...' : 'No watchlist data yet. Click Refresh all data.'}
                    </td>
                  </tr>
                ) : (
                  momentumItems.map((item) => (
                    <tr key={item.symbol}>
                      <td className="py-2 pr-2 font-sans">
                        <span className="font-semibold text-slate-900 block">{item.symbol}</span>
                        <span className="text-[11px] text-slate-500">{item.label}</span>
                      </td>
                      <td className="py-2 pr-2 text-right text-slate-900">
                        {item.currency}
                        {item.price.toLocaleString()}
                      </td>
                      <td
                        className={`py-2 pr-2 text-right font-semibold ${
                          item.roc5dPct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {item.roc5dPct >= 0 ? '+' : ''}
                        {item.roc5dPct.toFixed(2)}%
                      </td>
                      <td
                        className={`py-2 pr-2 text-right ${
                          item.biasVsSma20Pct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {item.biasVsSma20Pct >= 0 ? '+' : ''}
                        {item.biasVsSma20Pct.toFixed(2)}%
                      </td>
                      <td className="py-2 text-right font-sans">
                        <VerdictBadge verdict={item.verdict} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {bundle && <FreshnessFooter envelope={bundle.momentum} />}
        </article>

        {assetFocus !== 'indian' && (
          <>
            {/* Card 2: Spot ETF Flow */}
            <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
              <Breadcrumb items={['Home', 'Crypto', 'ETF Flow']} />

          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Spot BTC &amp; ETH ETF Activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Session date: <strong className="text-slate-700">{etf?.flowDate ?? 'Pending'}</strong>
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${
                etfPositive
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {etfPositive ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {etfPositive ? 'Bullish Flow Proxy' : 'Bearish Flow Proxy'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-[11px] font-medium text-slate-500">BTC ETF Pressure Est. (IBIT)</p>
              <p
                className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                  (etf?.btcNetFlowMillionUsd ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {(etf?.btcNetFlowMillionUsd ?? 0) >= 0 ? '+' : '-'}$
                {Math.abs(etf?.btcNetFlowMillionUsd ?? 0).toFixed(1)}M
              </p>
              <p className="text-[11px] text-slate-600 font-mono mt-1">
                IBIT ${etf?.ibitPrice?.toFixed(2) ?? '0.00'} ({(etf?.ibitChangePct ?? 0) >= 0 ? '+' : ''}
                {(etf?.ibitChangePct ?? 0).toFixed(2)}%)
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-[11px] font-medium text-slate-500">ETH ETF Pressure Est. (ETHA)</p>
              <p
                className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                  (etf?.ethNetFlowMillionUsd ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {(etf?.ethNetFlowMillionUsd ?? 0) >= 0 ? '+' : '-'}$
                {Math.abs(etf?.ethNetFlowMillionUsd ?? 0).toFixed(1)}M
              </p>
              <p className="text-[11px] text-slate-600 font-mono mt-1">
                ETHA ${etf?.ethaPrice?.toFixed(2) ?? '0.00'} ({(etf?.ethaChangePct ?? 0) >= 0 ? '+' : ''}
                {(etf?.ethaChangePct ?? 0).toFixed(2)}%)
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {etf?.summaryLine ?? 'Waiting for ETF session feed...'}
          </p>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {etf?.flowSourceNote ??
              'VERIFY external ETF issuer tables for official daily share creations/redemptions.'}
          </p>

          {bundle && <FreshnessFooter envelope={bundle.etfFlow} />}
        </article>

        {/* Card 3: Fear & Greed Index */}
        <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
          <Breadcrumb items={['Home', 'Market Context', 'Fear & Greed Index']} />

          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Gauge className="w-4 h-4 text-sky-700" />
                Crypto Fear &amp; Greed Index
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                0 = Extreme Fear (Panic) · 100 = Extreme Greed (Euphoria)
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${
                fngScore <= 30
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : fngScore >= 70
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              {fngScore <= 30 ? (
                <TrendingDown className="w-3.5 h-3.5" />
              ) : fngScore >= 70 ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : (
                <Minus className="w-3.5 h-3.5" />
              )}
              {fngVerdict}
            </span>
          </div>

          <div className="flex items-baseline gap-4">
            <p className="text-4xl font-bold font-mono tabular-nums text-slate-900">
              {fngScore}
              <span className="text-base font-normal text-slate-400"> / 100</span>
            </p>
            <div>
              <p className="text-sm font-semibold text-slate-900">{fng?.label ?? 'Neutral'}</p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Yesterday: {fng?.previousScore ?? fngScore} / 100
              </p>
            </div>
          </div>

          {/* Visual 0-100 segmented meter (pure Tailwind, zero inline styles) */}
          <div className="space-y-1">
            <div className="grid grid-cols-20 gap-0.5 h-2.5">
              {Array.from({ length: 20 }, (_, idx) => {
                const threshold = (idx + 1) * 5;
                const filled = fngScore >= threshold - 2;
                const fillClass =
                  fngScore <= 25
                    ? 'bg-rose-600'
                    : fngScore <= 45
                      ? 'bg-amber-500'
                      : fngScore >= 75
                        ? 'bg-emerald-600'
                        : 'bg-sky-600';
                return (
                  <div
                    key={idx}
                    className={`h-full rounded-xs ${filled ? fillClass : 'bg-slate-200'}`}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-[10px] font-medium text-slate-500">
              <span>0 Extreme Fear</span>
              <span>50 Neutral</span>
              <span>100 Extreme Greed</span>
            </div>
          </div>

          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {fng?.interpretation ?? 'Waiting for sentiment index...'}
          </p>

          {bundle && <FreshnessFooter envelope={bundle.fearGreed} />}
        </article>
          </>
        )}

        {/* Card 4: Major News Events */}
        <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
          <Breadcrumb items={[...rootBreadcrumb, 'Major News Events']} />

          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-sky-700" />
                Major News &amp; Macro Events
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Watch for central bank releases &amp; headlines before entering trades
              </p>
            </div>
            <span className="text-sm font-bold font-mono text-slate-900 tabular-nums">
              {newsItems.length} Alerts
            </span>
          </div>

          <ul className="space-y-2.5">
            {newsItems.length === 0 ? (
              <li className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                {loading
                  ? 'Loading Federal Reserve & market RSS feeds...'
                  : 'No headlines cached yet. Click Refresh all data on Node/Render or local Streamlit.'}
              </li>
            ) : (
              newsItems.map((item, idx) => (
                <li
                  key={`${item.date}-${idx}`}
                  className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-semibold text-slate-600">{item.date}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-medium">
                      {item.source}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 leading-snug">{item.title}</p>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    <strong className="text-slate-700">Why it matters:</strong> {item.whyItMatters}
                  </p>
                </li>
              ))
            )}
          </ul>

          {bundle && <FreshnessFooter envelope={bundle.newsEvents} />}
        </article>

        {/* Card 5: Data Freshness & Beginner Pre-Trade Checklist (spans full width on md+ for balanced 2-col bottom row) */}
        <article className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
          <Breadcrumb items={[...rootBreadcrumb, 'Data Freshness & Pre-Trade Checklist']} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Data Freshness &amp; How to Combine Context With Strategy Signals
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {livePanelCount} of {totalPanelCount} live feeds connected cleanly · Cached fallback protects the app if any feed rate-limits
              </p>
            </div>
            {livePanelCount === totalPanelCount ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                All Context Feeds Live
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                Partial Cache Mode ({livePanelCount}/{totalPanelCount} Live)
              </span>
            )}
          </div>

          <div className={`grid grid-cols-1 sm:grid-cols-2 ${assetFocus === 'indian' ? 'lg:grid-cols-2' : 'lg:grid-cols-4'} gap-3 text-xs`}>
            {bundle &&
              (assetFocus === 'indian'
                ? ([
                    ['Daily Momentum (Nifty)', bundle.momentum],
                    ['Macro & Fed Events', bundle.newsEvents],
                  ] as const)
                : ([
                    ['Daily Momentum', bundle.momentum],
                    ['Spot ETF Activity', bundle.etfFlow],
                    ['Fear & Greed', bundle.fearGreed],
                    ['News Events', bundle.newsEvents],
                  ] as const)
              ).map(([title, env]) => (
                <div
                  key={title}
                  className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{title}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        env.status === 'live' ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {env.status === 'live' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          LIVE
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5" />
                          STALE
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate" title={env.source}>
                    {env.source}
                  </p>
                  <p className="text-[11px] font-mono text-slate-600 tabular-nums">{env.timestamp}</p>
                </div>
              ))}
          </div>
        </article>
      </section>
    </div>
  );
}
