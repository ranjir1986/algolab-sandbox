import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  fetchForexTab,
  ForexTabResponse,
} from '../engine/assetClassFeeds';
import { Candle } from '../engine/backtestEngine';
import { PriceActionChart } from './PriceActionChart';

function formatFxRate(pair: 'USD/JPY' | 'USD/GBP', value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (pair === 'USD/JPY') return `¥${value.toFixed(3)}`;
  return `£${value.toFixed(4)}`;
}

export function ForexTab() {
  const [selectedPair, setSelectedPair] = useState<'USD/JPY' | 'USD/GBP'>('USD/JPY');
  const [interval, setInterval] = useState<'1h' | '4h' | '1d'>('1h');
  const [data, setData] = useState<ForexTabResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadForex = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchForexTab(selectedPair, interval);
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Forex rates.');
    } finally {
      setLoading(false);
    }
  }, [selectedPair, interval]);

  useEffect(() => {
    void loadForex();
  }, [loadForex]);

  const candles: Candle[] = useMemo(() => data?.candles ?? [], [data?.candles]);

  const activeSummary = data?.activeSummary;
  const pairs = data?.pairs ?? [];

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header + Refresh */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
            <span>Home</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span>Forex</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">{selectedPair}</span>
          </nav>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Forex Live Monitor (USD/JPY &amp; USD/GBP)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Tracks live G10 currency rates, 5-day momentum, 20-day moving-average bias, and trending Forex headlines.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadForex()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </section>

      {errorMsg && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-medium text-rose-900">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Pair Selector Cards (USD/JPY & USD/GBP) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(['USD/JPY', 'USD/GBP'] as const).map((pairKey) => {
          const item = pairs.find((p) => p.pair === pairKey);
          const active = selectedPair === pairKey;
          const isUp = (item?.changePct ?? 0) >= 0;
          const bias = item?.bias ?? 'Neutral';
          return (
            <button
              key={pairKey}
              type="button"
              onClick={() => setSelectedPair(pairKey)}
              className={`text-left p-5 rounded-xl border transition-colors space-y-3 ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-base font-bold">{pairKey}</span>
                  <span className={`block text-xs mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {item?.unitLabel ?? (pairKey === 'USD/JPY' ? 'Japanese Yen per 1 USD' : 'British Pounds per 1 USD')}
                  </span>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    bias === 'Bullish'
                      ? active
                        ? 'text-sky-300'
                        : 'text-sky-700'
                      : bias === 'Bearish'
                        ? active
                          ? 'text-orange-300'
                          : 'text-orange-700'
                        : active
                          ? 'text-slate-300'
                          : 'text-slate-600'
                  }`}
                >
                  {bias === 'Bullish' ? '▲ Bullish Bias' : bias === 'Bearish' ? '▼ Bearish Bias' : '• Neutral Bias'}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <span className="text-3xl font-bold font-mono tabular-nums">
                  {item ? formatFxRate(pairKey, item.price) : 'Loading...'}
                </span>
                {item && (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono font-semibold ${
                      isUp
                        ? active
                          ? 'text-sky-300'
                          : 'text-sky-700'
                        : active
                          ? 'text-orange-300'
                          : 'text-orange-700'
                    }`}
                  >
                    {isUp ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                    {isUp ? 'Up' : 'Down'} {Math.abs(item.changePct).toFixed(2)}%
                  </span>
                )}
              </div>

              <div
                className={`pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums ${
                  active ? 'border-slate-700 text-slate-300' : 'border-slate-100 text-slate-600'
                }`}
              >
                <span>
                  5d ROC: {item ? `${item.roc5dPct >= 0 ? '+' : ''}${item.roc5dPct.toFixed(2)}%` : '—'}
                </span>
                <span>
                  20d SMA: {item ? formatFxRate(pairKey, item.sma20) : '—'}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Main Chart + Bias Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">
              Active Pair Overview · {selectedPair}
            </p>
            <h2 className="text-xl font-bold text-slate-900">
              {activeSummary?.bias === 'Bullish'
                ? '▲ Bullish Trend Bias'
                : activeSummary?.bias === 'Bearish'
                  ? '▼ Bearish Trend Bias'
                  : '• Neutral / Range-Bound'}
            </h2>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">
            {activeSummary ? (
              <>
                <strong>{selectedPair}</strong> trades at{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {formatFxRate(selectedPair, activeSummary.price)}
                </span>{' '}
                vs its 20-day moving average of{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {formatFxRate(selectedPair, activeSummary.sma20)}
                </span>
                . When price holds above the 20-day SMA with positive 5-day momentum ({activeSummary.roc5dPct >= 0 ? '+' : ''}
                {activeSummary.roc5dPct.toFixed(2)}%), the US Dollar carries short-term strength against the{' '}
                {selectedPair === 'USD/JPY' ? 'Japanese Yen' : 'British Pound'}.
              </>
            ) : (
              'Loading live Forex bias and moving-average stats...'
            )}
          </p>

          <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Status</span>
              <span className="font-semibold text-emerald-700">
                {activeSummary?.status === 'stale' ? 'Stale cache' : 'Live 24/5 FX Feed'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span>Data source</span>
              <span className="font-medium text-slate-800 text-right">{data?.source ?? 'Yahoo Finance FX'}</span>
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

        <div className="lg:col-span-8">
          <PriceActionChart
            candles={candles}
            title={`${selectedPair} Price Action Chart (${interval})`}
            currencySymbol={selectedPair === 'USD/JPY' ? '¥' : '£'}
            maxVisible={72}
            loading={loading}
            emptyText="No Forex candles available."
            headerRight={
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['1h', '4h', '1d'] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setInterval(tf)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      interval === tf
                        ? 'bg-sky-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            }
          />
        </div>
      </section>

      {/* Trending Forex News & Sentiment Bias */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Trending Forex News &amp; Directional Bias
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live currency headlines classified for Bullish or Bearish sentiment impact on USD, JPY, and GBP pairs.
            </p>
          </div>
          <span className="text-xs text-slate-500">
            Investing.com Forex RSS · {data?.newsStatus === 'stale' ? 'Stale cache' : 'Live feed'}
          </span>
        </div>

        {(data?.forexNews ?? []).length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            {loading ? 'Loading trending Forex headlines...' : 'No recent Forex headlines cached yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {(data?.forexNews ?? []).map((item, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        item.sentiment === 'Bullish'
                          ? 'text-sky-700'
                          : item.sentiment === 'Bearish'
                            ? 'text-orange-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {item.sentiment === 'Bullish'
                        ? '▲ Bullish Bias'
                        : item.sentiment === 'Bearish'
                          ? '▼ Bearish Bias'
                          : '• Neutral'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.source}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.whyItMatters}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
