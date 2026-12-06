import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  CryptoBubbleEntry,
  CryptoBubblesResponse,
  fetchCryptoBubbles,
} from '../engine/assetClassFeeds';

type BubbleTimeframe = 'hour' | 'hour4' | 'day' | 'week' | 'month';

const TIMEFRAME_LABELS: Record<BubbleTimeframe, string> = {
  hour: '1 Hour',
  hour4: '4 Hours',
  day: '24 Hours',
  week: '7 Days',
  month: '30 Days',
};

function formatCompactUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0';
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPrice(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0.00';
  if (n < 0.001) return `$${n.toFixed(7)}`;
  if (n < 0.01) return `$${n.toFixed(6)}`;
  if (n < 1) return `$${n.toFixed(4)}`;
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface PositionedBubble {
  entry: CryptoBubbleEntry;
  perf: number;
  cx: number;
  cy: number;
  r: number;
}

function layoutBubbles(
  items: CryptoBubbleEntry[],
  timeframe: BubbleTimeframe,
  width: number,
  height: number,
): PositionedBubble[] {
  const maxAbs = Math.max(
    1,
    ...items.map((item) => Math.abs(item.performance[timeframe] ?? 0)),
  );
  const centerX = width / 2;
  const centerY = height / 2;

  const nodes: PositionedBubble[] = items.map((entry, idx) => {
    const perf = entry.performance[timeframe] ?? 0;
    const norm = Math.sqrt(Math.min(Math.abs(perf), maxAbs) / maxAbs);
    const r = Math.round(18 + norm * 32);
    const angle = idx * 2.3999632; // Golden angle
    const dist = 16 * Math.sqrt(idx + 1);
    return {
      entry,
      perf,
      r,
      cx: centerX + Math.cos(angle) * dist * 1.45,
      cy: centerY + Math.sin(angle) * dist * 0.92,
    };
  });

  // Gentle iterative collision resolution so bubbles pack cleanly without overlap
  for (let iter = 0; iter < 55; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.r + b.r + 5;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.45;
          const ux = dx / dist;
          const uy = dy / dist;
          a.cx -= ux * push;
          a.cy -= uy * push;
          b.cx += ux * push;
          b.cy += uy * push;
        }
      }
      // Pull gently toward elliptical center & clamp inside SVG bounds
      const n = nodes[i];
      n.cx += (centerX - n.cx) * 0.025;
      n.cy += (centerY - n.cy) * 0.025;
      n.cx = Math.max(n.r + 8, Math.min(width - n.r - 8, n.cx));
      n.cy = Math.max(n.r + 8, Math.min(height - n.r - 8, n.cy));
    }
  }

  return nodes;
}

export function CryptoBubblesPanel() {
  const [data, setData] = useState<CryptoBubblesResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<BubbleTimeframe>('day');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTC');

  const loadBubbles = useCallback(async (force = false) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCryptoBubbles(force);
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load CryptoBubbles data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBubbles(false);
  }, [loadBubbles]);

  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const positioned = useMemo(
    () => layoutBubbles(items, timeframe, 980, 500),
    [items, timeframe],
  );

  const queryLower = searchQuery.trim().toLowerCase();

  const activeCoin = useMemo(() => {
    const found = items.find((c) => c.symbol === selectedSymbol);
    return found ?? items[0] ?? null;
  }, [items, selectedSymbol]);

  const sortedGainers = useMemo(
    () =>
      [...items]
        .sort((a, b) => (b.performance[timeframe] ?? 0) - (a.performance[timeframe] ?? 0))
        .slice(0, 8),
    [items, timeframe],
  );

  const sortedLosers = useMemo(
    () =>
      [...items]
        .sort((a, b) => (a.performance[timeframe] ?? 0) - (b.performance[timeframe] ?? 0))
        .slice(0, 8),
    [items, timeframe],
  );

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header + Controls */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
            <span>Home</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span>Crypto</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">Crypto Bubbles</span>
          </nav>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Crypto Bubbles Market Heatmap
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live bubble visualization powered by CryptoBubbles.net across Top 55 coins plus RIVER. Larger bubbles indicate bigger percentage moves.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadBubbles(true)}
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

      {/* Timeframe Switcher + Search + Active Coin Readout */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(Object.keys(TIMEFRAME_LABELS) as BubbleTimeframe[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeframe === tf
                    ? 'bg-sky-700 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {TIMEFRAME_LABELS[tf]}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Highlight coin (e.g. BTC, RIVER)..."
              aria-label="Highlight coin in bubble map"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>

        {/* Focused Coin Details Strip */}
        {activeCoin && (
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <div>
              <span className="text-slate-500 block">Selected Coin</span>
              <span className="font-bold text-slate-900 text-sm">
                #{activeCoin.rank} {activeCoin.symbol} ({activeCoin.name})
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Spot Price</span>
              <span className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                {formatPrice(activeCoin.price)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Market Cap</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatCompactUsd(activeCoin.marketcap)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">24h Volume</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatCompactUsd(activeCoin.volume)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">24h Change</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  activeCoin.performance.day >= 0 ? 'text-sky-700' : 'text-orange-700'
                }`}
              >
                {activeCoin.performance.day >= 0 ? 'Up +' : 'Down '}
                {activeCoin.performance.day.toFixed(2)}%
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">7d / 30d Trend</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {activeCoin.performance.week >= 0 ? '+' : ''}
                {activeCoin.performance.week.toFixed(1)}% /{' '}
                {activeCoin.performance.month >= 0 ? '+' : ''}
                {activeCoin.performance.month.toFixed(1)}%
              </span>
            </div>
          </div>
        )}

        {/* Interactive SVG Bubble Canvas */}
        {positioned.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-xs text-slate-500">
            {loading ? 'Loading CryptoBubbles market cluster...' : 'No bubble data available.'}
          </div>
        ) : (
          <div className="rounded-xl bg-slate-950 p-3 overflow-hidden">
            <svg viewBox="0 0 980 500" className="w-full h-[420px] select-none">
              {positioned.map((node) => {
                const isPos = node.perf >= 0;
                const isSelected = node.entry.symbol === selectedSymbol;
                const matchesSearch =
                  queryLower.length === 0 ||
                  node.entry.symbol.toLowerCase().includes(queryLower) ||
                  node.entry.name.toLowerCase().includes(queryLower);

                const fill = isPos ? '#0369A1' : '#C2410C';
                const stroke = isSelected ? '#F8FAFC' : isPos ? '#38BDF8' : '#FB923C';
                const opacity = matchesSearch ? 0.94 : 0.22;
                const showPct = node.r >= 20;

                return (
                  <g
                    key={node.entry.id}
                    onMouseEnter={() => setSelectedSymbol(node.entry.symbol)}
                    onClick={() => setSelectedSymbol(node.entry.symbol)}
                    className="cursor-pointer transition-opacity"
                    opacity={opacity}
                  >
                    <circle
                      cx={node.cx}
                      cy={node.cy}
                      r={node.r}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected ? 3 : 1.5}
                    />
                    <text
                      x={node.cx}
                      y={showPct ? node.cy - 2 : node.cy + 4}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={node.r >= 34 ? '12' : node.r >= 24 ? '10' : '9'}
                      fontWeight="700"
                    >
                      {node.entry.symbol.slice(0, 7)}
                    </text>
                    {showPct && (
                      <text
                        x={node.cx}
                        y={node.cy + 12}
                        textAnchor="middle"
                        fill="#E2E8F0"
                        fontSize={node.r >= 34 ? '10' : '9'}
                        className="font-mono tabular-nums"
                      >
                        {node.perf >= 0 ? '+' : ''}
                        {node.perf.toFixed(1)}%
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
          <span>
            Data source: <strong className="text-slate-800">{data?.source ?? 'CryptoBubbles.net'}</strong>
          </span>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Clock className="w-3 h-3" />
            Last updated: {data?.timestamp ?? 'Loading...'} ({data?.status === 'stale' ? 'Stale cache' : 'Live'})
          </span>
        </div>
      </section>

      {/* Top Gainers & Losers Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Top Gainers ({TIMEFRAME_LABELS[timeframe]})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Coin</th>
                  <th className="py-2 pr-3 text-right">Price</th>
                  <th className="py-2 text-right">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {sortedGainers.map((c) => {
                  const pct = c.performance[timeframe] ?? 0;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedSymbol(c.symbol)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="py-2 pr-3 text-slate-500">#{c.rank}</td>
                      <td className="py-2 pr-3 font-sans font-semibold text-slate-900">
                        {c.symbol} <span className="font-normal text-slate-500">· {c.name}</span>
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-900">{formatPrice(c.price)}</td>
                      <td className="py-2 text-right font-semibold text-sky-700 inline-flex items-center justify-end gap-0.5 w-full">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        +{pct.toFixed(2)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Top Losers ({TIMEFRAME_LABELS[timeframe]})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Coin</th>
                  <th className="py-2 pr-3 text-right">Price</th>
                  <th className="py-2 text-right">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {sortedLosers.map((c) => {
                  const pct = c.performance[timeframe] ?? 0;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedSymbol(c.symbol)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="py-2 pr-3 text-slate-500">#{c.rank}</td>
                      <td className="py-2 pr-3 font-sans font-semibold text-slate-900">
                        {c.symbol} <span className="font-normal text-slate-500">· {c.name}</span>
                      </td>
                      <td className="py-2 pr-3 text-right text-slate-900">{formatPrice(c.price)}</td>
                      <td className="py-2 text-right font-semibold text-orange-700 inline-flex items-center justify-end gap-0.5 w-full">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        {pct.toFixed(2)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
