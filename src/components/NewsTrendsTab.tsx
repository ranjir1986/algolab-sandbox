import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronRight,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  fetchNewsTrends,
  NewsTrendsResponse,
} from '../engine/assetClassFeeds';

type NewsViewMode = 'combined' | 'calendar' | 'trending';
type ImpactFilter = 'ALL' | 'High' | 'MediumPlus';
type CategoryFilter = 'ALL' | 'Crypto' | 'Forex' | 'Indian Stocks' | 'Macro';
type SentimentFilter = 'ALL' | 'Bullish' | 'Bearish' | 'Neutral';

function formatEventDate(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function NewsTrendsTab() {
  const [data, setData] = useState<NewsTrendsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<NewsViewMode>('combined');
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>('MediumPlus');
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [sentimentFilter, setSentimentFilter] = useState<SentimentFilter>('ALL');

  const loadFeeds = useCallback(async (force = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchNewsTrends(force);
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load News & Forex Factory calendar.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeeds(false);
  }, [loadFeeds]);

  const currencies = useMemo(() => {
    const set = new Set<string>();
    for (const ev of data?.forexFactory.events ?? []) {
      if (ev.country) set.add(ev.country);
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [data?.forexFactory.events]);

  const filteredEvents = useMemo(() => {
    const events = data?.forexFactory.events ?? [];
    return events.filter((ev) => {
      if (impactFilter === 'High' && ev.impact !== 'High') return false;
      if (impactFilter === 'MediumPlus' && ev.impact !== 'High' && ev.impact !== 'Medium') return false;
      if (currencyFilter !== 'ALL' && ev.country !== currencyFilter) return false;
      return true;
    });
  }, [data?.forexFactory.events, impactFilter, currencyFilter]);

  const filteredNews = useMemo(() => {
    const items = data?.trendingNews.items ?? [];
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (sentimentFilter !== 'ALL' && item.sentiment !== sentimentFilter) return false;
      return true;
    });
  }, [data?.trendingNews.items, categoryFilter, sentimentFilter]);

  const showCalendar = viewMode === 'combined' || viewMode === 'calendar';
  const showTrending = viewMode === 'combined' || viewMode === 'trending';

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header + Refresh */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
            <span>Home</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">News &amp; Trends</span>
          </nav>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Market News, Trends &amp; Forex Factory Calendar
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Dedicated news desk combining live Forex Factory high-impact economic announcements and multi-asset trending headlines with Bullish/Bearish bias.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadFeeds(true)}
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

      {/* Sub-Navigation Selector */}
      <section className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
        <div role="tablist" aria-label="News Views" className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['combined', 'All News & Economic Calendar'],
              ['calendar', 'Forex Factory Key Announcements'],
              ['trending', 'Trending Headlines & Bias'],
            ] as const
          ).map(([id, label]) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setViewMode(id)}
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
          {filteredEvents.length} scheduled events · {filteredNews.length} trending stories
        </span>
      </section>

      {/* Section 1: Forex Factory Key News Announcements */}
      {showCalendar && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-sky-700" />
                Forex Factory Key Economic Announcements (This Week)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Central bank decisions, CPI inflation, jobs data, and GDP releases that move USD/JPY, USD/GBP, Gold, and Crypto.
              </p>
            </div>
            <div className="text-xs text-slate-500 text-right">
              <span className="font-medium text-slate-800 block">
                {data?.forexFactory.source ?? 'Forex Factory'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="w-3 h-3" />
                {data?.forexFactory.timestamp ?? 'Loading...'} ({data?.forexFactory.status === 'stale' ? 'Stale' : 'Live'})
              </span>
            </div>
          </div>

          {/* Calendar Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['High', 'High Impact Only'],
                  ['MediumPlus', 'High + Medium'],
                  ['ALL', 'All Events'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setImpactFilter(id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    impactFilter === id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="ff-currency-select" className="text-slate-600 font-medium">
                Currency:
              </label>
              <select
                id="ff-currency-select"
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                {currencies.map((cur) => (
                  <option key={cur} value={cur}>
                    {cur === 'ALL' ? 'All Currencies' : cur}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {loading ? 'Loading Forex Factory calendar...' : 'No calendar events match the current filter.'}
            </p>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 pr-3">Date &amp; Time</th>
                    <th className="py-2.5 pr-3">Ccy</th>
                    <th className="py-2.5 pr-3">Impact</th>
                    <th className="py-2.5 pr-3">Announcement</th>
                    <th className="py-2.5 pr-3 text-right">Forecast</th>
                    <th className="py-2.5 pr-3 text-right">Previous</th>
                    <th className="py-2.5">Why It Matters</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEvents.map((ev, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 align-top">
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatEventDate(ev.date)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">
                        {ev.country}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            ev.impact === 'High'
                              ? 'text-rose-700'
                              : ev.impact === 'Medium'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {ev.impact === 'High' ? '● High' : ev.impact === 'Medium' ? '◐ Medium' : '○ Low'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 min-w-[200px]">
                        {ev.title}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {ev.forecast || '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {ev.previous || '—'}
                      </td>
                      <td className="py-2.5 text-slate-600 min-w-[220px] leading-relaxed">
                        {ev.whyItMatters}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Section 2: Trending News & Directional Bias */}
      {showTrending && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Trending Market Headlines &amp; Sentiment Bias
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live RSS news across Forex, Crypto, Indian Equities, and Central Bank policy tagged with Bullish/Bearish bias.
              </p>
            </div>
            <div className="text-xs text-slate-500 text-right">
              <span className="font-medium text-slate-800 block">
                {data?.trendingNews.source ?? 'Investing / Cointelegraph / ET / Fed'}
              </span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="w-3 h-3" />
                {data?.trendingNews.timestamp ?? 'Loading...'} ({data?.trendingNews.status === 'stale' ? 'Stale' : 'Live'})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Forex', 'Crypto', 'Indian Stocks', 'Macro'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat === 'ALL' ? 'All Markets' : cat}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Bullish', 'Bearish', 'Neutral'] as const).map((sent) => (
                <button
                  key={sent}
                  type="button"
                  onClick={() => setSentimentFilter(sent)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    sentimentFilter === sent
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sent === 'ALL' ? 'All Bias' : sent}
                </button>
              ))}
            </div>
          </div>

          {filteredNews.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {loading ? 'Loading trending news...' : 'No headlines match the selected filters.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredNews.map((item, idx) => (
                <article key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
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
                        ? '▲ Bullish'
                        : item.sentiment === 'Bearish'
                          ? '▼ Bearish'
                          : '• Neutral'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-700">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{item.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.source}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.whyItMatters}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
