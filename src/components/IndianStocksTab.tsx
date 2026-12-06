import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { fetchIndianTab, IndianTabResponse } from '../engine/assetClassFeeds';
import { Candle } from '../engine/backtestEngine';
import { PriceActionChart } from './PriceActionChart';

export function IndianStocksTab() {
  const [selectedSymbol, setSelectedSymbol] = useState<string>('ETERNAL');
  const [data, setData] = useState<IndianTabResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadIndian = useCallback(
    async (force = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchIndianTab(selectedSymbol, force);
        setData(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load Indian stock feeds.');
      } finally {
        setLoading(false);
      }
    },
    [selectedSymbol],
  );

  useEffect(() => {
    void loadIndian(false);
  }, [loadIndian]);

  const selected = data?.selected;
  const candles: Candle[] = useMemo(() => data?.candles ?? [], [data?.candles]);

  const sma20 = useMemo(() => {
    if (candles.length < 20) return null;
    const last20 = candles.slice(-20);
    return last20.reduce((sum, c) => sum + c.close, 0) / 20;
  }, [candles]);

  const institutionalTakeaway = useMemo(() => {
    const rows = data?.smartMoney.shareholding.rows ?? [];
    const fii = rows.find((r) => r.holder.toLowerCase().includes('fii'));
    const dii = rows.find((r) => r.holder.toLowerCase().includes('dii'));
    if (!fii && !dii) {
      return 'Shareholding data lets beginners see whether big funds (FIIs and Indian mutual funds) are buying or selling.';
    }
    const parts: string[] = [];
    if (fii) {
      parts.push(
        `Foreign institutions (FIIs) hold ${fii.latestPct.toFixed(2)}% (${fii.changePp >= 0 ? 'Up +' : 'Down '}${fii.changePp.toFixed(2)}pp vs prior quarter)`,
      );
    }
    if (dii) {
      parts.push(
        `Domestic institutions (DIIs) hold ${dii.latestPct.toFixed(2)}% (${dii.changePp >= 0 ? 'Up +' : 'Down '}${dii.changePp.toFixed(2)}pp)`,
      );
    }
    return parts.join(' · ') + '.';
  }, [data?.smartMoney.shareholding.rows]);

  const watchlistSymbols = useMemo(
    () => new Set((data?.watchlist ?? []).map((w) => w.symbol)),
    [data?.watchlist],
  );

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header + Refresh Button */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
            <span>Home</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span>Indian Stocks</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">{selectedSymbol}</span>
          </nav>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Indian Markets: Nifty, Bank Nifty, Sensex &amp; FII Flows
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Benchmark index trends, separate Top FII Inflow vs. FII Outflow stocks, NSE daily FII/DII activity, and Smart Money tracking for ETERNAL &amp; sub-₹100 prospects.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadIndian(true)}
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

      {/* 1. Benchmark Indices: Nifty 50, Bank Nifty, BSE Sensex */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Benchmark Indices (Nifty 50, Bank Nifty &amp; Sensex)
          </h2>
          <span className="text-xs text-slate-500">
            Source: Yahoo Finance NSE/BSE Indices · {data?.quoteFreshnessBadge ?? 'End-of-day'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(data?.indices ?? []).map((idxItem) => {
            const isUp = idxItem.changePct >= 0;
            return (
              <div
                key={idxItem.id}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{idxItem.name}</h3>
                    <p className="text-xs text-slate-500">{idxItem.subtitle}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      idxItem.bias === 'Bullish'
                        ? 'text-sky-700'
                        : idxItem.bias === 'Bearish'
                          ? 'text-orange-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {idxItem.bias === 'Bullish'
                      ? '▲ Bullish'
                      : idxItem.bias === 'Bearish'
                        ? '▼ Bearish'
                        : '• Neutral'}
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {idxItem.price > 0 ? idxItem.price.toLocaleString() : '—'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-mono font-semibold ${
                      isUp ? 'text-sky-700' : 'text-orange-700'
                    }`}
                  >
                    {isUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                    {isUp ? 'Up' : 'Down'} {Math.abs(idxItem.changePct).toFixed(2)}%
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                  <div>
                    <span className="font-sans text-slate-400 block">5d ROC</span>
                    <span className={idxItem.roc5dPct >= 0 ? 'text-sky-700 font-semibold' : 'text-orange-700 font-semibold'}>
                      {idxItem.roc5dPct >= 0 ? '+' : ''}
                      {idxItem.roc5dPct.toFixed(2)}%
                    </span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-400 block">20d SMA</span>
                    <span className="text-slate-800 font-medium">{idxItem.sma20 > 0 ? idxItem.sma20.toLocaleString() : '—'}</span>
                  </div>
                  <div>
                    <span className="font-sans text-slate-400 block">Range (L–H)</span>
                    <span className="text-slate-800">
                      {idxItem.dayLow > 0 ? `${Math.round(idxItem.dayLow).toLocaleString()}–${Math.round(idxItem.dayHigh).toLocaleString()}` : '—'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. FII Inflow vs FII Outflow (NSE Daily Cash + Separate Top Stocks) */}
      <section className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                NSE Daily Institutional Cash Activity (FII vs DII)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Session date: <strong className="text-slate-800">{data?.nseDailyFiiDii.date ?? 'Latest'}</strong> ·{' '}
                {data?.nseDailyFiiDii.source ?? 'NSE India (fiidiiTradeReact)'}
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-800">
              {data?.nseDailyFiiDii.status === 'stale' ? 'Stale cache' : 'Disclosed post-market'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
              <div>
                <span className="text-slate-500 block font-medium">Foreign Institutional Investors (FII / FPI)</span>
                <span className="text-xs text-slate-500 mt-1 block font-mono tabular-nums">
                  Buy ₹{data?.nseDailyFiiDii.fii?.buyCr.toLocaleString() ?? '—'} Cr · Sell ₹
                  {data?.nseDailyFiiDii.fii?.sellCr.toLocaleString() ?? '—'} Cr
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">Net FII Flow</span>
                <span
                  className={`text-lg font-bold font-mono tabular-nums ${
                    (data?.nseDailyFiiDii.fii?.netCr ?? 0) >= 0 ? 'text-sky-700' : 'text-orange-700'
                  }`}
                >
                  {data?.nseDailyFiiDii.fii
                    ? `${data.nseDailyFiiDii.fii.netCr >= 0 ? '+' : ''}₹${data.nseDailyFiiDii.fii.netCr.toLocaleString()} Cr`
                    : '—'}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
              <div>
                <span className="text-slate-500 block font-medium">Domestic Institutional Investors (DII)</span>
                <span className="text-xs text-slate-500 mt-1 block font-mono tabular-nums">
                  Buy ₹{data?.nseDailyFiiDii.dii?.buyCr.toLocaleString() ?? '—'} Cr · Sell ₹
                  {data?.nseDailyFiiDii.dii?.sellCr.toLocaleString() ?? '—'} Cr
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">Net DII Flow</span>
                <span
                  className={`text-lg font-bold font-mono tabular-nums ${
                    (data?.nseDailyFiiDii.dii?.netCr ?? 0) >= 0 ? 'text-sky-700' : 'text-orange-700'
                  }`}
                >
                  {data?.nseDailyFiiDii.dii
                    ? `${data.nseDailyFiiDii.dii.netCr >= 0 ? '+' : ''}₹${data.nseDailyFiiDii.dii.netCr.toLocaleString()} Cr`
                    : '—'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Separate FII Inflow vs FII Outflow Stock Lists */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Top FII Inflow Stocks */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  ▲ Top Stocks with FII Inflow (Stake Increased)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Stocks where Foreign Institutions added ownership quarter-over-quarter
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {data?.fiiFlows.universeScannedCount ?? 0}/{data?.fiiFlows.universeTotalCount ?? 12} scanned
              </span>
            </div>

            {(data?.fiiFlows.inflows ?? []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Scanning Screener.in FII universe (respecting 3s rate limit) — hit Refresh shortly for more stocks.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pr-3">Stock</th>
                      <th className="py-2 pr-3 text-right">Prev FII %</th>
                      <th className="py-2 pr-3 text-right">Latest FII %</th>
                      <th className="py-2 text-right">FII Inflow</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {(data?.fiiFlows.inflows ?? []).map((row) => {
                      const clickable = watchlistSymbols.has(row.symbol);
                      return (
                        <tr
                          key={row.symbol}
                          onClick={() => {
                            if (clickable) setSelectedSymbol(row.symbol);
                          }}
                          className={clickable ? 'cursor-pointer hover:bg-slate-50' : ''}
                        >
                          <td className="py-2.5 pr-3 font-sans">
                            <span className="font-semibold text-slate-900">{row.symbol}</span>
                            <span className="text-slate-500 block text-[11px]">{row.name}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-600">{row.fiiPrevPct.toFixed(2)}%</td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-slate-900">{row.fiiLatestPct.toFixed(2)}%</td>
                          <td className="py-2.5 text-right font-semibold text-sky-700">
                            ▲ +{row.fiiChangePp.toFixed(2)}pp
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Top FII Outflow Stocks */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  ▼ Top Stocks with FII Outflow (Stake Reduced)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Stocks where Foreign Institutions trimmed ownership quarter-over-quarter
                </p>
              </div>
              <span className="text-xs text-slate-500">Screener.in Quarterly SHP</span>
            </div>

            {(data?.fiiFlows.outflows ?? []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Scanning Screener.in FII universe (respecting 3s rate limit) — hit Refresh shortly for more stocks.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pr-3">Stock</th>
                      <th className="py-2 pr-3 text-right">Prev FII %</th>
                      <th className="py-2 pr-3 text-right">Latest FII %</th>
                      <th className="py-2 text-right">FII Outflow</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {(data?.fiiFlows.outflows ?? []).map((row) => {
                      const clickable = watchlistSymbols.has(row.symbol);
                      return (
                        <tr
                          key={row.symbol}
                          onClick={() => {
                            if (clickable) setSelectedSymbol(row.symbol);
                          }}
                          className={clickable ? 'cursor-pointer hover:bg-slate-50' : ''}
                        >
                          <td className="py-2.5 pr-3 font-sans">
                            <span className="font-semibold text-slate-900">{row.symbol}</span>
                            <span className="text-slate-500 block text-[11px]">{row.name}</span>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-600">{row.fiiPrevPct.toFixed(2)}%</td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-slate-900">{row.fiiLatestPct.toFixed(2)}%</td>
                          <td className="py-2.5 text-right font-semibold text-orange-700">
                            ▼ {row.fiiChangePp.toFixed(2)}pp
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Watchlist Selector Cards (ETERNAL + Low-Priced Prospects) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Select Stock (ETERNAL &amp; Sub-₹100 Prospects)
          </h2>
          <span className="text-xs text-slate-500">
            Quote freshness: <strong className="text-slate-800">{data?.quoteFreshnessBadge ?? 'End-of-day'}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {(data?.watchlist ?? []).map((stock) => {
            const active = stock.symbol === selectedSymbol;
            const isUp = stock.changePct >= 0;
            return (
              <button
                key={stock.symbol}
                type="button"
                onClick={() => setSelectedSymbol(stock.symbol)}
                className={`text-left p-4 rounded-xl border transition-colors space-y-2 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{stock.symbol}</span>
                  <span className={`text-[11px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {stock.tag}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xl font-bold font-mono tabular-nums">
                    {stock.priceInr > 0 ? `₹${stock.priceInr.toFixed(2)}` : '—'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 text-xs font-mono font-semibold ${
                      isUp
                        ? active
                          ? 'text-sky-300'
                          : 'text-sky-700'
                        : active
                          ? 'text-orange-300'
                          : 'text-orange-700'
                    }`}
                  >
                    {isUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                    {isUp ? 'Up' : 'Down'} {Math.abs(stock.changePct).toFixed(2)}%
                  </span>
                </div>
                <p className={`text-xs truncate ${active ? 'text-slate-300' : 'text-slate-600'}`}>
                  {stock.name}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Main Content: Quote + Daily Price Chart | Smart Money Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {selected?.name ?? selectedSymbol} · NSE ({selected?.yahooSymbol ?? `${selectedSymbol}.NS`})
                </p>
                <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {selected && selected.priceInr > 0 ? `₹${selected.priceInr.toFixed(2)}` : 'Loading...'}
                </p>
              </div>
              {selected && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold font-mono tabular-nums ${
                    selected.changePct >= 0 ? 'text-sky-700' : 'text-orange-700'
                  }`}
                >
                  {selected.changePct >= 0 ? (
                    <>
                      <ArrowUpRight className="w-4 h-4" />
                      Up {selected.changePct.toFixed(2)}%
                    </>
                  ) : (
                    <>
                      <ArrowDownRight className="w-4 h-4" />
                      Down {Math.abs(selected.changePct).toFixed(2)}%
                    </>
                  )}
                </span>
              )}
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">
              {selected?.thesis ?? 'NSE equity tracked with daily trend and institutional flow.'}{' '}
              {sma20 && selected?.priceInr
                ? selected.priceInr >= sma20
                  ? `Price sits above its 20-day average (₹${sma20.toFixed(2)}) — buyers hold short-term control.`
                  : `Price sits below its 20-day average (₹${sma20.toFixed(2)}) — sellers hold short-term pressure.`
                : ''}
            </p>

            <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Freshness</span>
                <span className="font-semibold text-amber-800">
                  {selected?.status === 'stale' ? 'Stale cache' : data?.quoteFreshnessBadge ?? 'End-of-day'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-500">
                <span>Data source</span>
                <span className="font-medium text-slate-800 text-right">{data?.quoteSource ?? 'Yahoo Finance NSE'}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-500 font-mono tabular-nums">
                <span>Last updated</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {selected?.timestamp ?? data?.timestamp ?? 'Loading...'}
                </span>
              </div>
            </div>
          </div>

          <PriceActionChart
            candles={candles}
            title={`${selectedSymbol} Daily Price Action Chart (90 Sessions)`}
            currencySymbol="₹"
            maxVisible={90}
            loading={loading}
            emptyText="No NSE daily candles available."
          />
        </div>

        {/* Right: Smart Money Card */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">
                Smart Money Tracker ({selectedSymbol})
              </h2>
              <span className="text-xs font-semibold text-amber-800">
                {data?.smartMoney.dealsBadge ?? 'Disclosed post-market'} · {data?.smartMoney.shareholdingBadge ?? 'End-of-day'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{institutionalTakeaway}</p>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Quarterly Shareholding Pattern (Promoters / FII / DII)
              </h3>
              <span className="text-xs text-slate-500">
                {data?.smartMoney.shareholding.quarters.slice(-2).join(' → ') || 'Latest Quarter'} · End-of-day
              </span>
            </div>

            {data?.smartMoney.shareholding.rows.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pr-3">Owner Group</th>
                      <th className="py-2 pr-3 text-right">Prev Qtr %</th>
                      <th className="py-2 pr-3 text-right">Latest Qtr %</th>
                      <th className="py-2 text-right">Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {data.smartMoney.shareholding.rows.map((row) => {
                      const up = row.changePp > 0;
                      const down = row.changePp < 0;
                      return (
                        <tr key={row.holder}>
                          <td className="py-2.5 pr-3 font-sans font-medium text-slate-900">{row.holder}</td>
                          <td className="py-2.5 pr-3 text-right text-slate-600">{row.prevPct.toFixed(2)}%</td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-slate-900">{row.latestPct.toFixed(2)}%</td>
                          <td
                            className={`py-2.5 text-right font-semibold ${
                              up ? 'text-sky-700' : down ? 'text-orange-700' : 'text-slate-600'
                            }`}
                          >
                            {up ? `▲ Up +${row.changePp.toFixed(2)}pp` : down ? `▼ Down ${row.changePp.toFixed(2)}pp` : '0.00pp'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 py-3">
                Loading quarterly shareholding pattern from Screener.in...
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Bulk &amp; Block Deals (30 Days)
              </h3>
              <span className="text-xs font-semibold text-amber-800">Disclosed post-market</span>
            </div>

            {data?.smartMoney.deals && data.smartMoney.deals.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pr-2">Date</th>
                      <th className="py-2 pr-2">Type</th>
                      <th className="py-2 pr-2">Client</th>
                      <th className="py-2 pr-2">Action</th>
                      <th className="py-2 text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {data.smartMoney.deals.map((d, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-2 text-slate-600">{d.date}</td>
                        <td className="py-2 pr-2 font-sans text-slate-800">{d.type}</td>
                        <td className="py-2 pr-2 font-sans text-slate-900 truncate max-w-[160px]">{d.clientName}</td>
                        <td className={`py-2 pr-2 font-semibold ${d.side === 'BUY' ? 'text-sky-700' : 'text-orange-700'}`}>
                          {d.side === 'BUY' ? '▲ BUY' : '▼ SELL'}
                        </td>
                        <td className="py-2 text-right text-slate-900">₹{d.price.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                {data?.smartMoney.dealsStatusNote ??
                  'Checking NSE bulk and block deal disclosures (Disclosed post-market)...'}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-500">
            <div className="flex items-center justify-between gap-2">
              <span>Data source</span>
              <span className="font-medium text-slate-800 text-right">
                {data?.smartMoney.shareholdingSource ?? 'Screener.in + NSE India'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
              <span>Last updated</span>
              <span>{data?.smartMoney.shareholding.timestamp ?? data?.timestamp ?? 'Loading...'}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
