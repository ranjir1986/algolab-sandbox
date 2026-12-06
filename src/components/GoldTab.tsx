import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Info,
  RefreshCw,
} from 'lucide-react';
import { fetchGoldTab, GoldTabResponse } from '../engine/assetClassFeeds';
import { ContextPanelEnvelope, MomentumItem } from '../engine/marketContextFeed';
import { PriceActionChart } from './PriceActionChart';

interface GoldTabProps {
  goldMomentum?: MomentumItem | null;
  momentumMeta?: Pick<ContextPanelEnvelope<unknown>, 'source' | 'timestamp' | 'status'> | null;
}

export function GoldTab({ goldMomentum, momentumMeta }: GoldTabProps) {
  const [data, setData] = useState<GoldTabResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadGold = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchGoldTab();
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to fetch XAU/USD Gold reference price.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGold();
  }, [loadGold]);

  const xauCandles = useMemo(() => data?.xauCandles ?? [], [data?.xauCandles]);

  const xauPrice = data?.xauUsdPrice ?? data?.comexUsdPerOz ?? goldMomentum?.price ?? 0;
  const xauDayPct = data?.xauDayChangePct ?? data?.dayChangePct ?? 0;
  const xauRoc5d = data?.xauRoc5dPct ?? goldMomentum?.roc5dPct ?? 0;
  const xauSma20 = data?.xauSma20 ?? goldMomentum?.sma20 ?? 0;
  const xauBias = data?.xauBias ?? (goldMomentum ? `${goldMomentum.verdict} Bias` : 'Neutral');
  const isUp = xauDayPct >= 0;

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Title + Refresh */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
            <span>Home</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span>Gold</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">XAU/USD Spot Reference</span>
          </nav>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Gold (XAU/USD) Spot Reference
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Global XAU/USD troy-ounce benchmark with 90-day trend, 5-day ROC, 20-day moving average, and secondary INR/10g parity.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadGold()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </section>

      {/* Mandatory Reference-Only Notice */}
      <section className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs font-medium text-amber-950">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            {data?.referenceNotice ?? 'XAU/USD spot price reference — no large-player flow data available for free.'}
          </p>
          <p className="text-amber-900 mt-0.5">
            Unlike Coinbase crypto ticks or NSE post-market disclosures, free public feeds do not publish institutional gold order flow. Treat this tab as a price reference only.
          </p>
        </div>
      </section>

      {errorMsg && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-900">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Primary XAU/USD Card + 90-Day XAU/USD Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">
                XAU/USD Global Spot / Benchmark (per troy oz)
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {xauPrice > 0 ? `$${xauPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Loading...'}
              </p>
            </div>

            {data && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold font-mono tabular-nums ${
                  isUp ? 'text-sky-700' : 'text-orange-700'
                }`}
              >
                {isUp ? (
                  <>
                    <ArrowUpRight className="w-4 h-4" />
                    Up {xauDayPct.toFixed(2)}%
                  </>
                ) : (
                  <>
                    <ArrowDownRight className="w-4 h-4" />
                    Down {Math.abs(xauDayPct).toFixed(2)}%
                  </>
                )}
              </span>
            )}
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">
            XAU/USD is currently showing a <strong className="text-slate-900">{xauBias}</strong>. 5-day change is{' '}
            <strong className="font-mono text-slate-900">
              {xauRoc5d >= 0 ? '+' : ''}
              {xauRoc5d.toFixed(2)}%
            </strong>{' '}
            against a 20-day moving average of{' '}
            <strong className="font-mono text-slate-900">
              {xauSma20 > 0 ? `$${xauSma20.toLocaleString()}/oz` : '—'}
            </strong>
            .
          </p>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div>
              <span className="text-slate-500 block">5-Day ROC (XAU/USD)</span>
              <span
                className={`font-mono font-semibold text-sm tabular-nums ${
                  xauRoc5d >= 0 ? 'text-sky-700' : 'text-orange-700'
                }`}
              >
                {xauRoc5d >= 0 ? 'Up +' : 'Down '}
                {xauRoc5d.toFixed(2)}%
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">20-Day SMA (XAU/USD)</span>
              <span className="font-mono font-semibold text-slate-900 text-sm tabular-nums">
                {xauSma20 > 0 ? `$${xauSma20.toLocaleString()}` : '—'}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Freshness</span>
              <span className="font-semibold text-amber-800">
                {data?.status === 'stale' ? 'Stale cache · XAU/USD reference' : data?.freshnessBadge ?? 'XAU/USD reference'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span>Data source</span>
              <span className="font-medium text-slate-800 text-right max-w-[260px] truncate" title={data?.source}>
                {data?.source ?? 'Yahoo Finance GC=F (XAU/USD)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-500 font-mono tabular-nums">
              <span>Last updated</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {data?.timestamp ?? 'Loading...'}
              </span>
            </div>
          </div>
        </div>

        {/* 90-Day XAU/USD Candlestick Chart with S/R, EMA Trend & Price Action Signals */}
        <div className="lg:col-span-7">
          <PriceActionChart
            candles={xauCandles}
            title="XAU/USD Price Action Trend (90 Daily Sessions)"
            currencySymbol="$"
            maxVisible={90}
            loading={loading}
            emptyText="XAU/USD chart unavailable."
            headerRight={<span className="text-xs font-semibold text-amber-800">Reference only</span>}
          />
        </div>
      </section>

      {/* Secondary India Parity Reference (INR / 10g & GOLDBEES) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Secondary Conversion: India MCX Parity &amp; GOLDBEES Reference
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Derived from XAU/USD × USD/INR for Indian benchmark comparison — price reference only.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {momentumMeta?.source ?? 'Yahoo GC=F + INR=X'} · {momentumMeta?.timestamp ?? data?.timestamp ?? 'Cached'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-slate-500 block">India Spot Parity (per 10g, ex-tax)</span>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 block">
              {data ? `₹${data.spotInrPer10g.toLocaleString()}` : '—'}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-slate-500 block">Approx. MCX Retail (~6% basis)</span>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 block">
              {data ? `₹${data.mcxApproxImportInrPer10g.toLocaleString()}` : '—'}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-slate-500 block">USD / INR Exchange Rate</span>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 block">
              {data ? `₹${data.usdInr.toFixed(2)}` : '—'}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-slate-500 block">NSE Gold ETF (GOLDBEES)</span>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 block">
              {data ? `₹${data.goldBeesInr.toFixed(2)}` : '—'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
