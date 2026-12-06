import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  CryptoTabResponse,
  fetchCryptoTab,
} from '../engine/assetClassFeeds';
import { Candle } from '../engine/backtestEngine';
import { PriceActionChart } from './PriceActionChart';

interface LiveTickInfo {
  price: number;
  open24h?: number;
  receivedAtMs: number;
}

function formatUsdPrice(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0.00';
  if (val < 0.001) return `$${val.toFixed(7)}`;
  if (val < 0.01) return `$${val.toFixed(6)}`;
  if (val < 1) return `$${val.toFixed(4)}`;
  return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CryptoTab() {
  const [selectedProduct, setSelectedProduct] = useState<string>('BTC-USD');
  const [interval, setInterval] = useState<'1h' | '4h' | '1d'>('1h');
  const [data, setData] = useState<CryptoTabResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [ticksByProduct, setTicksByProduct] = useState<Record<string, LiveTickInfo>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const loadCrypto = useCallback(
    async (force = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchCryptoTab(selectedProduct, interval, force);
        setData(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load crypto market feed.');
      } finally {
        setLoading(false);
      }
    },
    [selectedProduct, interval],
  );

  useEffect(() => {
    void loadCrypto(false);
  }, [loadCrypto]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const coinbaseProductIds = useMemo(() => {
    const list = (data?.catalog ?? [])
      .filter((c) => c.exchangeSource === 'Coinbase' && c.listedOnCoinbase)
      .map((c) => c.productId);
    return list.length > 0 ? list : ['BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD', 'DOGE-USD', 'SHIB-USD'];
  }, [data?.catalog]);

  useEffect(() => {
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
            product_ids: coinbaseProductIds,
            channels: ['ticker'],
          }),
        );
      };
      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            product_id?: string;
            price?: string;
            open_24h?: string;
          };
          if (msg.type === 'ticker' && msg.product_id && msg.price) {
            const parsedPrice = Number(msg.price);
            const parsedOpen = msg.open_24h ? Number(msg.open_24h) : undefined;
            if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
              setTicksByProduct((prev) => ({
                ...prev,
                [msg.product_id!]: {
                  price: parsedPrice,
                  open24h: parsedOpen && Number.isFinite(parsedOpen) ? parsedOpen : prev[msg.product_id!]?.open24h,
                  receivedAtMs: Date.now(),
                },
              }));
            }
          }
        } catch {
          // Ignore malformed WS frame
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
  }, [coinbaseProductIds]);

  const selectedCatalogItem = useMemo(
    () =>
      data?.catalog.find((c) => c.productId === selectedProduct) ??
      data?.selected ?? {
        symbol: selectedProduct.replace('-USD', '').replace('USDT', ''),
        productId: selectedProduct,
        name: selectedProduct,
        group: 'core' as const,
        exchangeSource: selectedProduct === 'RIVERUSDT' ? ('MEXC Spot' as const) : ('Coinbase' as const),
        listedOnCoinbase: selectedProduct !== 'RIVERUSDT',
      },
    [data, selectedProduct],
  );

  const isMexcPair = selectedCatalogItem.exchangeSource === 'MEXC Spot';
  const selectedTick = !isMexcPair ? ticksByProduct[selectedProduct] : undefined;
  const secondsSinceTick = selectedTick
    ? Math.max(0, Math.floor((nowMs - selectedTick.receivedAtMs) / 1000))
    : null;

  const isWsLive = !isMexcPair && wsConnected && secondsSinceTick !== null && secondsSinceTick < 10;
  const isFeedHealthy = isMexcPair ? data?.status === 'live' : isWsLive || wsConnected;

  const freshnessText = isMexcPair
    ? data?.status === 'stale'
      ? 'Stale — cached MEXC feed'
      : 'Live (MEXC Spot REST)'
    : isWsLive
      ? 'Live (WebSocket)'
      : secondsSinceTick !== null
        ? `Stale — last tick ${secondsSinceTick}s ago`
        : wsConnected
          ? 'Live (WebSocket)'
          : 'Stale — waiting for WebSocket tick';

  const candles: Candle[] = data?.candles ?? [];
  const latestCandle = candles[candles.length - 1];
  const displayPrice =
    selectedTick?.price ??
    (data?.selected?.productId === selectedProduct ? data.selected.priceUsd : undefined) ??
    latestCandle?.close ??
    0;

  const changePct = useMemo(() => {
    if (selectedTick?.open24h && selectedTick.open24h > 0) {
      return ((selectedTick.price - selectedTick.open24h) / selectedTick.open24h) * 100;
    }
    return data?.selected?.productId === selectedProduct ? data.selected.change24hPct ?? 0 : 0;
  }, [selectedTick, data?.selected, selectedProduct]);

  const sma20 = useMemo(() => {
    if (candles.length < 20) return null;
    const last20 = candles.slice(-20);
    return last20.reduce((sum, c) => sum + c.close, 0) / 20;
  }, [candles]);

  const trendSummary = useMemo(() => {
    if (!sma20 || displayPrice <= 0) {
      return 'Live price history loaded. Watch whether price holds above recent support before sizing a trade.';
    }
    if (displayPrice > sma20 && changePct >= 0) {
      return `${selectedCatalogItem.symbol} is trading above its 20-candle average (${formatUsdPrice(sma20)}) — short-term momentum is Up.`;
    }
    if (displayPrice < sma20 && changePct < 0) {
      return `${selectedCatalogItem.symbol} is trading below its 20-candle average (${formatUsdPrice(sma20)}) — short-term momentum is Down.`;
    }
    return `${selectedCatalogItem.symbol} is hovering near its 20-candle average (${formatUsdPrice(sma20)}) — mixed direction.`;
  }, [selectedCatalogItem, sma20, displayPrice, changePct]);

  const coreCoins = (data?.catalog ?? []).filter((c) => c.group === 'core');
  const memeCoins = (data?.catalog ?? []).filter((c) => c.group === 'memecoin');

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header + Refresh Button */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
            <span>Home</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span>Crypto</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-900 font-semibold">{selectedCatalogItem.productId}</span>
          </nav>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Crypto Live Monitor (Coinbase &amp; MEXC Spot)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Tracks BTC, ETH, SOL, XRP, RIVERUSDT, and live Coinbase-listed memecoins with zero unavailable placeholders.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadCrypto(true)}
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

      {/* Primary Price & Freshness Card + Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Selected Coin Spotlight Card */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {selectedCatalogItem.name} · {selectedCatalogItem.productId}
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {displayPrice > 0 ? formatUsdPrice(displayPrice) : 'Loading...'}
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold font-mono tabular-nums ${
                changePct >= 0 ? 'text-sky-700' : 'text-orange-700'
              }`}
            >
              {changePct >= 0 ? (
                <>
                  <ArrowUpRight className="w-4 h-4" />
                  Up {changePct.toFixed(2)}%
                </>
              ) : (
                <>
                  <ArrowDownRight className="w-4 h-4" />
                  Down {Math.abs(changePct).toFixed(2)}%
                </>
              )}
            </span>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{trendSummary}</p>

          <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Status</span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  isFeedHealthy ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                {isFeedHealthy ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {freshnessText}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span>Data source</span>
              <span className="font-medium text-slate-800 text-right">
                {data?.source ?? (isMexcPair ? 'MEXC Public Spot API' : 'Coinbase Exchange WS + REST')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-500 font-mono tabular-nums">
              <span>Last snapshot</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {data?.timestamp ?? 'Loading...'}
              </span>
            </div>
          </div>
        </div>

        {/* Candlestick Chart with S/R, EMA Trend & Price Action Signals */}
        <div className="lg:col-span-8">
          <PriceActionChart
            candles={candles}
            title={`${selectedCatalogItem.productId} Price Action Chart (${interval})`}
            currencySymbol="$"
            maxVisible={72}
            loading={loading}
            emptyText={`No ${selectedCatalogItem.productId} candles available.`}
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

      {/* Core Pairs Row (BTC, ETH, SOL, XRP, RIVERUSDT) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Core Pairs (BTC, ETH, SOL, XRP &amp; RIVERUSDT)
          </h2>
          <span className="text-xs text-slate-500">
            Click any pair to focus live price and candlestick chart
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {coreCoins.map((coin) => {
            const active = selectedProduct === coin.productId;
            const isCoinMexc = coin.exchangeSource === 'MEXC Spot';
            const tick = !isCoinMexc ? ticksByProduct[coin.productId] : undefined;
            const px =
              tick?.price ??
              (active && displayPrice > 0 ? displayPrice : coin.priceUsd);
            const delta =
              tick?.open24h && tick.open24h > 0
                ? ((tick.price - tick.open24h) / tick.open24h) * 100
                : active && data?.selected.productId === coin.productId
                  ? changePct
                  : coin.change24hPct ?? null;
            return (
              <button
                key={coin.productId}
                type="button"
                onClick={() => setSelectedProduct(coin.productId)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{coin.productId}</span>
                  <span className={`text-xs truncate ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {coin.name}
                  </span>
                </div>
                <p className="text-xl font-bold font-mono tabular-nums mt-2">
                  {px ? formatUsdPrice(px) : isCoinMexc ? 'Click to load' : 'Waiting tick...'}
                </p>
                <div className="flex items-center justify-between gap-2 mt-2 text-xs">
                  {delta !== null ? (
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono font-semibold ${
                        delta >= 0
                          ? active
                            ? 'text-sky-300'
                            : 'text-sky-700'
                          : active
                            ? 'text-orange-300'
                            : 'text-orange-700'
                      }`}
                    >
                      {delta >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                      {delta >= 0 ? 'Up' : 'Down'} {Math.abs(delta).toFixed(2)}%
                    </span>
                  ) : (
                    <span className={active ? 'text-slate-300' : 'text-slate-500'}>
                      {isCoinMexc ? 'MEXC Spot' : 'Coinbase USD'}
                    </span>
                  )}
                  <span className={active ? 'text-slate-300' : 'text-slate-500'}>
                    {isCoinMexc ? 'MEXC REST' : tick ? 'Live WS' : 'Subscribed'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Listed Memecoins Grid (Unavailable coins removed) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Live Memecoins ({memeCoins.length} Active Pairs)
          </h2>
          <span className="text-xs text-slate-500">
            Only actively listed, live-priced Coinbase memecoins are displayed
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {memeCoins.map((coin) => {
            const active = selectedProduct === coin.productId;
            const tick = ticksByProduct[coin.productId];
            const px = tick?.price ?? (active && displayPrice > 0 ? displayPrice : coin.priceUsd);
            return (
              <button
                key={coin.productId}
                type="button"
                onClick={() => setSelectedProduct(coin.productId)}
                className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{coin.symbol}</span>
                  <span className={`text-[11px] truncate ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {coin.name}
                  </span>
                </div>

                <div>
                  <p className="text-base font-bold font-mono tabular-nums">
                    {px ? formatUsdPrice(px) : 'Click to load'}
                  </p>
                  <p className={`text-[11px] mt-1 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {tick ? 'Live (WebSocket)' : 'Coinbase listed'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
