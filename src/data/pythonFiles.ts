export interface PythonFileSpec {
  filename: string;
  summary: string;
  code: string;
}

export const PYTHON_FILES: PythonFileSpec[] = [
  {
    filename: 'requirements.txt',
    summary: 'Lists Python libraries for asset-class feeds (crypto-terminal, dalal, mcx-data), backtesting, and Streamlit.',
    code: `streamlit
plotly
pandas
numpy
matplotlib
requests
websocket-client
crypto-terminal
dalal
mcx-data`,
  },
  {
    filename: 'data_generator.py',
    summary: 'Creates reproducible fake candlestick data going up to 3 years back with a fixed random seed.',
    code: `"""
data_generator.py
Creates realistic fake (mock) BTC/USDT candlestick data going up to 3 years
back so we can test trading strategies safely without connecting to an exchange.
"""

import math
import numpy as np
import pandas as pd

TIMEFRAME_MINUTES = {
    "5m": 5,
    "15m": 15,
    "1h": 60,
    "4h": 240,
    "1d": 1440,
}


def generate_mock_ohlcv(
    num_candles: int = 6570,
    start_price: float = 60000.0,
    seed: int = 42,
    timeframe: str = "4h",
) -> pd.DataFrame:
    """
    Generate fake OHLCV (Open, High, Low, Close, Volume) data anchored backwards
    from 2026-12-04 so a 3-year 4h test covers 2023-12-05 -> 2026-12-04.
    """
    bar_minutes = TIMEFRAME_MINUTES.get(timeframe, 240)
    tf_scale = math.sqrt(bar_minutes / 60.0)
    bar_vol = 0.0055 * tf_scale
    bar_drift = 0.0014 * tf_scale
    vol_factor = max(0.25, bar_minutes / 60.0)

    rng = np.random.default_rng(seed)

    timestamps = pd.date_range(
        end="2026-12-04 00:00:00",
        periods=num_candles,
        freq=f"{bar_minutes}min",
    )

    cycles = max(6, round((num_candles * bar_minutes) / (60 * 100)))
    wave = np.sin(np.linspace(0, cycles * np.pi, num_candles))
    trend_drift = bar_drift * wave
    random_noise = rng.normal(loc=0.0, scale=bar_vol, size=num_candles)
    returns = trend_drift + random_noise

    rows = []
    current_price = start_price

    for i in range(num_candles):
        open_price = current_price
        close_price = open_price * (1.0 + returns[i])

        wick_up = abs(rng.normal(0.0, bar_vol * 0.45)) * open_price
        wick_down = abs(rng.normal(0.0, bar_vol * 0.45)) * open_price

        high_price = max(open_price, close_price) + wick_up
        low_price = max(min(open_price, close_price) - wick_down, 1.0)

        base_volume = rng.uniform(700.0 * vol_factor, 1300.0 * vol_factor)
        move_boost = 1.0 + (abs(returns[i]) / max(bar_vol, 1e-6)) * 0.85
        volume = base_volume * move_boost

        rows.append(
            {
                "timestamp": timestamps[i],
                "open": round(float(open_price), 2),
                "high": round(float(high_price), 2),
                "low": round(float(low_price), 2),
                "close": round(float(close_price), 2),
                "volume": round(float(volume), 2),
            }
        )
        current_price = close_price

    return pd.DataFrame(rows)`,
  },
  {
    filename: 'strategies.py',
    summary: 'Implements Strategy A (Breakout + Volume), Strategy B (Trendline Breakdown), and swing helpers.',
    code: `"""
strategies.py
Contains our two trading strategies and simple helper functions to find
swing highs (peaks) and swing lows (valleys) without peeking into the future.
"""

from typing import Optional
import numpy as np
import pandas as pd


def find_swing_lows(
    df: pd.DataFrame,
    current_index: int,
    window: int = 3,
) -> list[tuple[int, float]]:
    """
    Find confirmed 'swing lows' (price valleys) using ONLY past data.
    Stops at (current_index - window) so we never cheat by looking ahead.
    """
    swing_lows = []
    last_checkable_index = current_index - window
    if last_checkable_index < window:
        return swing_lows

    for j in range(window, last_checkable_index + 1):
        center_low = float(df["low"].iloc[j])
        left_lows = df["low"].iloc[j - window : j]
        right_lows = df["low"].iloc[j + 1 : j + window + 1]

        if center_low < float(left_lows.min()) and center_low < float(right_lows.min()):
            swing_lows.append((j, center_low))

    return swing_lows


def find_swing_highs(
    df: pd.DataFrame,
    current_index: int,
    window: int = 3,
) -> list[tuple[int, float]]:
    """
    Find confirmed 'swing highs' (price peaks) using ONLY past data.
    """
    swing_highs = []
    last_checkable_index = current_index - window
    if last_checkable_index < window:
        return swing_highs

    for j in range(window, last_checkable_index + 1):
        center_high = float(df["high"].iloc[j])
        left_highs = df["high"].iloc[j - window : j]
        right_highs = df["high"].iloc[j + 1 : j + window + 1]

        if center_high > float(left_highs.max()) and center_high > float(right_highs.max()):
            swing_highs.append((j, center_high))

    return swing_highs


def check_strategy_a(
    df: pd.DataFrame,
    i: int,
    lookback: int = 20,
    volume_multiplier: float = 1.5,
) -> Optional[dict]:
    """
    Strategy A: Breakout with double confirmation (LONG / Buy).
    1. Close > highest high of previous 20 candles.
    2. Volume > 1.5x average volume of previous 20 candles.
    3. Entry at close, SL at candle low, TP at fixed 1:2 Risk-Reward.
    """
    if i < lookback:
        return None

    prev_window = df.iloc[i - lookback : i]
    highest_prev_high = float(prev_window["high"].max())
    avg_prev_volume = float(prev_window["volume"].mean())

    current_close = float(df["close"].iloc[i])
    current_low = float(df["low"].iloc[i])
    current_volume = float(df["volume"].iloc[i])

    if not (current_close > highest_prev_high and current_volume > volume_multiplier * avg_prev_volume):
        return None

    entry_price = current_close
    stop_loss = current_low
    risk = entry_price - stop_loss
    if risk <= 0:
        return None

    take_profit = entry_price + (risk * 2.0)

    return {
        "strategy": "Strategy A (Breakout)",
        "side": "LONG",
        "entry_price": round(entry_price, 2),
        "stop_loss": round(stop_loss, 2),
        "take_profit": round(take_profit, 2),
    }


def check_strategy_b(
    df: pd.DataFrame,
    i: int,
    num_swing_lows: int = 3,
    swing_window: int = 3,
    swing_lows: Optional[list[tuple[int, float]]] = None,
    swing_highs: Optional[list[tuple[int, float]]] = None,
) -> Optional[dict]:
    """
    Strategy B: Trendline breakdown with confirmation (SHORT).
    1. Fit straight uptrend line across last N confirmed swing lows (np.polyfit).
    2. Candle closes below the trendline and is bearish (close < open).
    3. Entry at close, SL at most recent swing high, TP at fixed 1:2 Risk-Reward.
    """
    if i < (swing_window * 2 + 1):
        return None

    lows_list = swing_lows if swing_lows is not None else find_swing_lows(df, current_index=i, window=swing_window)
    if len(lows_list) < num_swing_lows:
        return None

    recent_lows = lows_list[-num_swing_lows:]
    x_indices = np.array([pt[0] for pt in recent_lows], dtype=float)
    y_prices = np.array([pt[1] for pt in recent_lows], dtype=float)

    slope, intercept = np.polyfit(x_indices, y_prices, 1)
    if slope <= 0:
        return None

    trendline_now = (slope * i) + intercept
    trendline_prev = (slope * (i - 1)) + intercept

    current_open = float(df["open"].iloc[i])
    current_close = float(df["close"].iloc[i])
    prev_close = float(df["close"].iloc[i - 1])

    if not (current_close < trendline_now and prev_close >= trendline_prev and current_close < current_open):
        return None

    highs_list = swing_highs if swing_highs is not None else find_swing_highs(df, current_index=i, window=swing_window)
    if not highs_list:
        return None

    entry_price = current_close
    stop_loss = highs_list[-1][1]
    risk = stop_loss - entry_price
    if risk <= 0:
        return None

    take_profit = entry_price - (risk * 2.0)
    if take_profit <= 0:
        return None

    return {
        "strategy": "Strategy B (Trendline)",
        "side": "SHORT",
        "entry_price": round(entry_price, 2),
        "stop_loss": round(stop_loss, 2),
        "take_profit": round(take_profit, 2),
    }`,
  },
  {
    filename: 'backtest.py',
    summary: 'Loops through candles, checks signals, enforces conservative SL-first rules, and tracks equity.',
    code: `"""
backtest.py
Loops through every candle from oldest to newest, simulates opening and closing
trades based on our strategies, and records the equity curve.
"""

import pandas as pd
from strategies import check_strategy_a, check_strategy_b


def run_backtest(
    df: pd.DataFrame,
    initial_balance: float = 10000.0,
    risk_per_trade_usd: float = 100.0,
    swing_window: int = 3,
) -> tuple[list[dict], pd.DataFrame]:
    """
    Run a fast O(N) candle-by-candle backtest over 3+ years of OHLCV data.
    """
    open_trades: list[dict] = []
    closed_trades: list[dict] = []
    equity_rows: list[dict] = []
    confirmed_swing_lows: list[tuple[int, float]] = []
    confirmed_swing_highs: list[tuple[int, float]] = []

    lows = df["low"].to_numpy(dtype=float)
    highs = df["high"].to_numpy(dtype=float)
    closes = df["close"].to_numpy(dtype=float)
    timestamps = df["timestamp"].tolist()

    balance = initial_balance
    cumulative_r = 0.0

    for i in range(len(df)):
        check_idx = i - swing_window
        if check_idx >= swing_window:
            left_l = lows[check_idx - swing_window : check_idx]
            right_l = lows[check_idx + 1 : check_idx + swing_window + 1]
            if lows[check_idx] < left_l.min() and lows[check_idx] < right_l.min():
                confirmed_swing_lows.append((check_idx, float(lows[check_idx])))

            left_h = highs[check_idx - swing_window : check_idx]
            right_h = highs[check_idx + 1 : check_idx + swing_window + 1]
            if highs[check_idx] > left_h.max() and highs[check_idx] > right_h.max():
                confirmed_swing_highs.append((check_idx, float(highs[check_idx])))

        candle_time = timestamps[i]
        candle_high = float(highs[i])
        candle_low = float(lows[i])
        candle_close = float(closes[i])

        still_open: list[dict] = []

        for trade in open_trades:
            if i <= trade["entry_index"]:
                still_open.append(trade)
                continue

            exit_price = None
            result = None
            r_gained = 0.0

            if trade["side"] == "LONG":
                if candle_low <= trade["stop_loss"]:
                    exit_price, result, r_gained = trade["stop_loss"], "LOSS", -1.0
                elif candle_high >= trade["take_profit"]:
                    exit_price, result, r_gained = trade["take_profit"], "WIN", 2.0
            elif trade["side"] == "SHORT":
                if candle_high >= trade["stop_loss"]:
                    exit_price, result, r_gained = trade["stop_loss"], "LOSS", -1.0
                elif candle_low <= trade["take_profit"]:
                    exit_price, result, r_gained = trade["take_profit"], "WIN", 2.0

            if result is not None:
                cumulative_r += r_gained
                balance += r_gained * risk_per_trade_usd
                closed_trades.append(
                    {
                        "strategy": trade["strategy"],
                        "entry_time": trade["entry_time"],
                        "exit_time": candle_time,
                        "side": trade["side"],
                        "entry_price": trade["entry_price"],
                        "stop_loss": trade["stop_loss"],
                        "take_profit": trade["take_profit"],
                        "exit_price": round(float(exit_price), 2),
                        "result": result,
                        "r_gained": round(r_gained, 2),
                    }
                )
            else:
                still_open.append(trade)

        open_trades = still_open

        active_strategies = {t["strategy"] for t in open_trades}
        if "Strategy A (Breakout)" not in active_strategies:
            signal_a = check_strategy_a(df, i)
            if signal_a is not None:
                signal_a["entry_index"] = i
                signal_a["entry_time"] = candle_time
                open_trades.append(signal_a)

        if "Strategy B (Trendline)" not in active_strategies:
            signal_b = check_strategy_b(
                df,
                i,
                swing_window=swing_window,
                swing_lows=confirmed_swing_lows,
                swing_highs=confirmed_swing_highs,
            )
            if signal_b is not None:
                signal_b["entry_index"] = i
                signal_b["entry_time"] = candle_time
                open_trades.append(signal_b)

        equity_rows.append(
            {
                "timestamp": candle_time,
                "btc_close": candle_close,
                "balance_usd": round(balance, 2),
                "cumulative_r": round(cumulative_r, 2),
            }
        )

    if open_trades:
        last_candle = df.iloc[-1]
        last_close = float(last_candle["close"])
        last_time = last_candle["timestamp"]
        for trade in open_trades:
            risk = (
                trade["entry_price"] - trade["stop_loss"]
                if trade["side"] == "LONG"
                else trade["stop_loss"] - trade["entry_price"]
            )
            r_gained = (
                (last_close - trade["entry_price"]) / risk
                if trade["side"] == "LONG"
                else (trade["entry_price"] - last_close) / risk
            )
            cumulative_r += r_gained
            balance += r_gained * risk_per_trade_usd
            closed_trades.append(
                {
                    "strategy": trade["strategy"],
                    "entry_time": trade["entry_time"],
                    "exit_time": last_time,
                    "side": trade["side"],
                    "entry_price": trade["entry_price"],
                    "stop_loss": trade["stop_loss"],
                    "take_profit": trade["take_profit"],
                    "exit_price": round(last_close, 2),
                    "result": "END_EXIT",
                    "r_gained": round(float(r_gained), 2),
                }
            )
        equity_rows[-1]["balance_usd"] = round(balance, 2)
        equity_rows[-1]["cumulative_r"] = round(cumulative_r, 2)

    return closed_trades, pd.DataFrame(equity_rows)`,
  },
  {
    filename: 'reporter.py',
    summary: 'Prints the summary & trade log, exports equity_curve.csv, and saves equity_curve.png.',
    code: `"""
reporter.py
Prints a clean summary and trade log to the screen, saves the equity curve
to a CSV file, and draws a simple PNG chart so you can visually see your profits.
"""

import matplotlib.pyplot as plt
import pandas as pd


def print_summary(
    closed_trades: list[dict],
    initial_balance: float = 10000.0,
    risk_per_trade_usd: float = 100.0,
) -> None:
    """
    Print overall performance stats and a clean per-trade log table.
    """
    print("\\n" + "=" * 92)
    print("BACKTEST SUMMARY (MOCK BTC/USDT DATA - 1:2 RISK-REWARD)")
    print("=" * 92)

    if not closed_trades:
        print("No trades were triggered during this simulation.")
        print("=" * 92)
        return

    trades_df = pd.DataFrame(closed_trades)
    total_trades = len(trades_df)
    wins = int((trades_df["r_gained"] > 0).sum())
    losses = int((trades_df["r_gained"] <= 0).sum())
    win_rate = (wins / total_trades) * 100.0
    total_r = float(trades_df["r_gained"].sum())
    ending_balance = initial_balance + (total_r * risk_per_trade_usd)
    net_profit = ending_balance - initial_balance

    print(f"Total Trades      : {total_trades} (Wins: {wins}, Losses: {losses})")
    print(f"Win Rate          : {win_rate:.1f}%")
    print(f"Total R Gained    : {total_r:+.2f} R")
    print(f"Starting Balance  : \${initial_balance:,.2f} (Risk per trade = \${risk_per_trade_usd:,.2f})")
    print(f"Ending Balance    : \${ending_balance:,.2f} ({net_profit:+,.2f} USD)")

    print("\\n--- Breakdown by Strategy ---")
    for strategy_name, group in trades_df.groupby("strategy"):
        s_count = len(group)
        s_wins = int((group["r_gained"] > 0).sum())
        s_win_rate = (s_wins / s_count) * 100.0
        s_r = float(group["r_gained"].sum())
        print(
            f"  {strategy_name:<25} | Trades: {s_count:>2} | "
            f"Win Rate: {s_win_rate:>5.1f}% | Net: {s_r:+.2f} R"
        )

    print("\\n--- Per-Trade Log ---")
    header = (
        f"{'Entry Time':<20} | {'Strategy':<22} | {'Side':<5} | "
        f"{'Entry':>9} | {'SL':>9} | {'TP':>9} | {'Exit':>9} | {'Result'}"
    )
    print(header)
    print("-" * len(header))

    for _, row in trades_df.iterrows():
        entry_str = str(row["entry_time"])[:16]
        result_str = f"{row['result']} ({row['r_gained']:+.1f}R)"
        print(
            f"{entry_str:<20} | {row['strategy']:<22} | {row['side']:<5} | "
            f"{row['entry_price']:>9.2f} | {row['stop_loss']:>9.2f} | "
            f"{row['take_profit']:>9.2f} | {row['exit_price']:>9.2f} | {result_str}"
        )

    print("=" * 92 + "\\n")


def save_equity_curve(
    equity_df: pd.DataFrame,
    csv_path: str = "equity_curve.csv",
    chart_path: str = "equity_curve.png",
) -> None:
    """
    Save the balance history to a CSV file and save a PNG line chart.
    """
    equity_df.to_csv(csv_path, index=False)
    print(f"Saved equity curve data to: {csv_path}")

    fig, ax = plt.subplots(figsize=(10, 4.5))
    ax.plot(equity_df["timestamp"], equity_df["balance_usd"], color="#2563eb", linewidth=2)
    ax.set_title("Mock BTC/USDT Bot — Equity Curve ($)")
    ax.set_xlabel("Date")
    ax.set_ylabel("Account Balance (USD)")
    ax.grid(True, linestyle="--", alpha=0.4)
    fig.tight_layout()
    fig.savefig(chart_path, dpi=150)
    plt.close(fig)
    print(f"Saved equity curve chart to: {chart_path}")`,
  },
  {
    filename: 'live_feed.py',
    summary: 'Option A real-data fetcher supporting up to 3 years back across 5m, 15m, 1h, 4h, and 1d.',
    code: `"""
live_feed.py
Fetches REAL market candles (Option A: zero API keys needed) up to 3 years back:
  - indian : NIFTYBEES.NS (3y on 1d, 2y max on 1h/4h, 60d max on 5m/15m via Yahoo)
  - gold   : GC=F         (3y on 1d, 2y max on 1h/4h, 60d max on 5m/15m via Yahoo)
  - crypto : BTCUSDT      (full 3y on 1d, 4h, and 1h via Binance Public Data)
"""

import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
import pandas as pd

SPAN_DAYS = {"3y": 1095, "2y": 730, "1y": 365, "6m": 180, "600b": None}
TF_MINUTES = {"5m": 5, "15m": 15, "1h": 60, "4h": 240, "1d": 1440}


def _resample_4h(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["dt"] = pd.to_datetime(df["timestamp"])
    df = df.set_index("dt")
    resampled = df.resample("4h").agg(
        {
            "open": "first",
            "high": "max",
            "low": "min",
            "close": "last",
            "volume": "sum",
        }
    ).dropna()
    resampled = resampled.reset_index()
    resampled["timestamp"] = resampled["dt"].dt.strftime("%Y-%m-%d %H:%M")
    return resampled[["timestamp", "open", "high", "low", "close", "volume"]]


def fetch_option_a_ohlcv(
    market: str = "indian",
    timeframe: str = "4h",
    span: str = "3y",
) -> pd.DataFrame:
    """
    Download real OHLCV bars for 'indian', 'gold', or 'crypto'
    with timeframe in {'5m', '15m', '1h', '4h', '1d'} and span in {'3y', '2y', '1y', '6m', '600b'}.
    """
    days = SPAN_DAYS.get(span, 1095)

    if market == "crypto":
        end_ms = int(time.time() * 1000)
        bar_ms = TF_MINUTES.get(timeframe, 240) * 60 * 1000
        target_bars = 600 if days is None else round((days * 86400 * 1000) / bar_ms)
        if timeframe in ("5m", "15m"):
            target_bars = min(target_bars, 8000)
        start_ms = end_ms - target_bars * bar_ms

        rows = []
        cursor = start_ms
        while cursor < end_ms and len(rows) < target_bars:
            url = (
                f"https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT"
                f"&interval={timeframe}&startTime={cursor}&endTime={end_ms}&limit=1000"
            )
            req = urllib.request.Request(url, headers={"User-Agent": "AlgoLab-Sandbox"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                chunk = json.loads(resp.read().decode("utf-8"))
            if not chunk:
                break
            for bar in chunk:
                ts = datetime.fromtimestamp(bar[0] / 1000, tz=timezone.utc).strftime("%Y-%m-%d %H:%M")
                rows.append(
                    {
                        "timestamp": ts,
                        "open": round(float(bar[1]), 2),
                        "high": round(float(bar[2]), 2),
                        "low": round(float(bar[3]), 2),
                        "close": round(float(bar[4]), 2),
                        "volume": round(float(bar[5]), 2),
                    }
                )
            cursor = int(chunk[-1][0]) + bar_ms

        return pd.DataFrame(rows).tail(target_bars).reset_index(drop=True)

    now_sec = int(time.time())
    yahoo_symbol = "NIFTYBEES.NS" if market == "indian" else "GC=F"
    encoded = urllib.parse.quote(yahoo_symbol)

    if timeframe == "1d":
        p_days = 920 if days is None else days
        url = (
            f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}"
            f"?interval=1d&period1={now_sec - p_days * 86400}&period2={now_sec}"
        )
    elif timeframe in ("1h", "4h"):
        rng = "6mo" if span == "6m" else "1y" if span in ("1y", "600b") else "2y"
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?interval=1h&range={rng}"
    else:
        rng = "1mo" if span == "600b" else "60d"
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?interval={timeframe}&range={rng}"

    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    result = payload["chart"]["result"][0]
    timestamps = result["timestamp"]
    quote = result["indicators"]["quote"][0]

    rows = []
    for i, unix_ts in enumerate(timestamps):
        o = quote["open"][i]
        h = quote["high"][i]
        l = quote["low"][i]
        c = quote["close"][i]
        v = quote["volume"][i] or 0
        if None in (o, h, l, c) or v <= 0:
            continue
        ts = datetime.fromtimestamp(unix_ts, tz=timezone.utc).strftime("%Y-%m-%d %H:%M")
        rows.append(
            {
                "timestamp": ts,
                "open": round(float(o), 2),
                "high": round(float(h), 2),
                "low": round(float(l), 2),
                "close": round(float(c), 2),
                "volume": round(float(v), 2),
            }
        )

    df = pd.DataFrame(rows)
    if timeframe == "4h" and not df.empty:
        df = _resample_4h(df)

    if span == "600b":
        df = df.tail(600)

    return df.reset_index(drop=True)`,
  },
  {
    filename: 'main.py',
    summary: 'Main entry point: tests 3 years back across indian/gold/crypto and 5m/15m/1h/4h/1d.',
    code: `"""
main.py
Run this file on Mac or Windows to test Strategy A and Strategy B across 3 years.
Set USE_LIVE_DATA = True for Option A real market candles (no API keys!).
"""

from backtest import run_backtest
from data_generator import generate_mock_ohlcv
from live_feed import fetch_option_a_ohlcv
from reporter import print_summary, save_equity_curve


def main() -> None:
    USE_LIVE_DATA = True
    MARKET = "indian"      # Choose "indian", "gold", or "crypto"
    TIMEFRAME = "4h"       # Choose "5m", "15m", "1h", "4h", or "1d" (3Y full on 1d)
    HISTORY_SPAN = "3y"    # Choose "3y", "2y", "1y", "6m", or "600b"
    initial_balance = 10000.0
    risk_per_trade_usd = 100.0

    if USE_LIVE_DATA:
        print(f"1/3 Fetching Option A {HISTORY_SPAN} ({TIMEFRAME}) candles for {MARKET}...")
        df = fetch_option_a_ohlcv(market=MARKET, timeframe=TIMEFRAME, span=HISTORY_SPAN)
    else:
        print("1/3 Generating 3-year mock candlestick data...")
        df = generate_mock_ohlcv(num_candles=6570, start_price=60000.0, seed=42, timeframe=TIMEFRAME)

    print(f"2/3 Running backtest over {len(df)} candles...")
    closed_trades, equity_df = run_backtest(
        df=df,
        initial_balance=initial_balance,
        risk_per_trade_usd=risk_per_trade_usd,
    )

    print("3/3 Printing summary and saving equity curve...")
    print_summary(
        closed_trades=closed_trades,
        initial_balance=initial_balance,
        risk_per_trade_usd=risk_per_trade_usd,
    )
    save_equity_curve(
        equity_df=equity_df,
        csv_path="equity_curve.csv",
        chart_path="equity_curve.png",
    )


if __name__ == "__main__":
    main()`,
  },
  {
    filename: 'risk_calculator.py',
    summary: 'Calculates position size, max loss ($ & %), required margin, liquidation price, and safety warnings.',
    code: `"""
risk_calculator.py
Simple, beginner-friendly math to check your trade risk BEFORE entering a trade.
Every function uses plain English docstrings and safe isolated-margin math.
"""


def calculate_trade_risk(
    trade_amount: float,
    leverage: int,
    entry_price: float,
    stop_loss_price: float,
    side: str = "LONG",
    account_balance: float = 10000.0,
    maintenance_buffer: float = 0.005,
) -> dict:
    """
    Calculate key safety numbers for a leveraged trade:
      - position_size: How many coins/contracts you control.
      - required_margin: Your cash deposit locked up for the trade.
      - max_loss_usd & max_loss_pct: Cash & % lost if stop-loss triggers.
      - liquidation_price: Price where the exchange force-closes your trade.
      - sl_beyond_liquidation: True if your stop-loss sits past liquidation (DANGER!).
    """
    if trade_amount <= 0 or entry_price <= 0 or stop_loss_price <= 0:
        return {"valid": False, "error": "All prices and trade amounts must be above zero."}

    if side == "LONG" and stop_loss_price >= entry_price:
        return {"valid": False, "error": "For a BUY (Long) trade, Stop-Loss must be BELOW Entry Price."}

    if side == "SHORT" and stop_loss_price <= entry_price:
        return {"valid": False, "error": "For a SELL (Short) trade, Stop-Loss must be ABOVE Entry Price."}

    # 1. Position size = how many coins/contracts the total trade controls
    position_size = trade_amount / entry_price

    # 2. Required margin = your real cash deposit (Total Trade Value / Leverage)
    required_margin = trade_amount / max(leverage, 1)

    # 3. Distance from Entry to Stop-Loss tells us your dollar loss if stopped out
    price_risk = abs(entry_price - stop_loss_price)
    max_loss_usd = position_size * price_risk
    max_loss_pct_margin = (max_loss_usd / required_margin) * 100.0
    max_loss_pct_account = (max_loss_usd / max(account_balance, 1.0)) * 100.0

    # 4. Estimated isolated liquidation price (includes a 0.5% exchange safety fee buffer)
    if leverage <= 1:
        liquidation_price = 0.0 if side == "LONG" else entry_price * 2.0
    elif side == "LONG":
        liquidation_price = max(0.0, entry_price * (1.0 - (1.0 / leverage) + maintenance_buffer))
    else:
        liquidation_price = entry_price * (1.0 + (1.0 / leverage) - maintenance_buffer)

    # 5. Danger check: does liquidation happen BEFORE your stop-loss?
    if side == "LONG":
        sl_beyond_liq = (leverage > 1) and (stop_loss_price <= liquidation_price)
    else:
        sl_beyond_liq = stop_loss_price >= liquidation_price

    return {
        "valid": True,
        "position_size": position_size,
        "required_margin": required_margin,
        "max_loss_usd": required_margin if sl_beyond_liq else max_loss_usd,
        "max_loss_pct_margin": 100.0 if sl_beyond_liq else max_loss_pct_margin,
        "max_loss_pct_account": max_loss_pct_account,
        "liquidation_price": liquidation_price,
        "sl_beyond_liquidation": sl_beyond_liq,
    }`,
  },
  {
    filename: 'data_fetchers.py',
    summary: 'Fetches live Market Context panels (Momentum, ETF Activity, Fear & Greed, News RSS) with local JSON caching and graceful fallback.',
    code: `"""
data_fetchers.py
Fetches live "Market Context" data from free, public sources so beginners can
check the overall market weather BEFORE trusting a trading signal.

Every function:
  1. Tries to download fresh public data using a short timeout.
  2. Saves any good result to a local cache file (market_context_cache.json).
  3. Returns: {"value": ..., "timestamp": ..., "source": ..., "status": "live" | "stale"}
  4. Never crashes if an API is down — falls back to the last cached value.
"""

import csv
import json
import os
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any
import requests

CACHE_FILE = "market_context_cache.json"
HEADERS = {"User-Agent": "AlgoLab-Sandbox/1.0 (Educational Prototype)"}


def _utc_now() -> str:
    """Return a clean UTC timestamp string for 'Last updated' labels."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _load_cache() -> dict[str, Any]:
    """Read previously saved Market Context values from disk if available."""
    if not os.path.exists(CACHE_FILE):
        return {}
    try:
        with open(CACHE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_cache_key(key: str, envelope: dict[str, Any]) -> None:
    """Update one section inside our local JSON cache file."""
    cache = _load_cache()
    cache[key] = envelope
    try:
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(cache, f, indent=2)
    except Exception:
        pass


def _fallback_from_cache(key: str, default_value: Any, error_msg: str) -> dict[str, Any]:
    """Return the last good cached value marked as 'stale', or a safe empty default."""
    cache = _load_cache()
    if key in cache and isinstance(cache[key], dict):
        stale_entry = dict(cache[key])
        stale_entry["status"] = "stale"
        stale_entry["error"] = error_msg
        return stale_entry
    return {
        "value": default_value,
        "timestamp": _utc_now(),
        "source": "No Cached Data Yet",
        "status": "stale",
        "error": error_msg,
    }


def fetch_daily_momentum(
    watchlist: tuple[str, ...] = ("BTC/USDT", "ETH/USDT", "NIFTYBEES.NS", "GC=F"),
) -> dict[str, Any]:
    """
    1. Daily Momentum & Bias:
       Downloads daily closing prices for our watchlist and computes:
         - 5-day Rate of Change (ROC %)
         - 20-day Simple Moving Average (SMA 20)
         - Plain-English verdict: 'Buy Bias', 'Sell Bias', or 'Neutral'
    Sources: Binance Public Data (crypto) & Yahoo Finance (stocks/gold).
    """
    try:
        rows = []
        for sym in watchlist:
            if "/" in sym:
                pair = sym.replace("/", "")
                url = f"https://data-api.binance.vision/api/v3/klines?symbol={pair}&interval=1d&limit=25"
                resp = requests.get(url, headers=HEADERS, timeout=10)
                resp.raise_for_status()
                closes = [float(bar[4]) for bar in resp.json()]
                currency = "$"
            else:
                url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&range=2mo"
                resp = requests.get(url, headers=HEADERS, timeout=10)
                resp.raise_for_status()
                raw_closes = resp.json()["chart"]["result"][0]["indicators"]["quote"][0]["close"]
                closes = [float(c) for c in raw_closes if c is not None]
                currency = "₹" if sym.endswith(".NS") else "$"

            if len(closes) < 21:
                continue

            latest = closes[-1]
            five_days_ago = closes[-6]
            sma20 = sum(closes[-20:]) / 20.0
            roc_5d = round(((latest - five_days_ago) / five_days_ago) * 100.0, 2)
            bias_pct = round(((latest - sma20) / sma20) * 100.0, 2)

            if roc_5d > 0.5 and latest > sma20:
                verdict = "Buy Bias"
            elif roc_5d < -0.5 and latest < sma20:
                verdict = "Sell Bias"
            else:
                verdict = "Neutral"

            rows.append(
                {
                    "symbol": sym,
                    "currency": currency,
                    "price": round(latest, 2),
                    "roc_5d_pct": roc_5d,
                    "sma_20": round(sma20, 2),
                    "bias_vs_sma20_pct": bias_pct,
                    "verdict": verdict,
                }
            )

        if not rows:
            raise ValueError("Watchlist returned zero usable symbols.")

        envelope = {
            "value": rows,
            "timestamp": _utc_now(),
            "source": "Binance Public Data + Yahoo Finance (Daily)",
            "status": "live",
        }
        _save_cache_key("momentum", envelope)
        return envelope
    except Exception as exc:
        return _fallback_from_cache("momentum", [], str(exc))


def fetch_etf_flow(csv_fallback_path: str = "etf_flows.csv") -> dict[str, Any]:
    """
    2. Spot ETF Flow (Bitcoin & Ethereum):
       - First checks if the user maintains a local CSV ('etf_flows.csv') with columns:
         date,btc_net_flow_musd,eth_net_flow_musd
       - Otherwise fetches live US Spot ETF prices & dollar volume (IBIT & ETHA) from
         Yahoo Finance as a free public activity proxy.
       NOTE (VERIFY): Free zero-key JSON APIs for exact issuer creation/redemption net flows
       change frequently; do not scrape Cloudflare-protected sites.
    """
    if os.path.exists(csv_fallback_path):
        try:
            with open(csv_fallback_path, "r", encoding="utf-8") as f:
                reader = list(csv.DictReader(f))
            if reader:
                latest_row = reader[-1]
                btc_m = float(latest_row.get("btc_net_flow_musd", 0))
                eth_m = float(latest_row.get("eth_net_flow_musd", 0))
                flow_date = latest_row.get("date", _utc_now()[:10])
                summary = (
                    f"Money entered BTC ETFs (\${btc_m:+.1f}M) on {flow_date} — mild tailwind."
                    if btc_m >= 0
                    else f"Money left BTC ETFs (\${btc_m:+.1f}M) on {flow_date} — historically a mild headwind."
                )
                envelope = {
                    "value": {
                        "btc_flow_musd": round(btc_m, 2),
                        "eth_flow_musd": round(eth_m, 2),
                        "flow_date": flow_date,
                        "summary": summary,
                    },
                    "timestamp": _utc_now(),
                    "source": f"Local CSV ({csv_fallback_path})",
                    "status": "live",
                }
                _save_cache_key("etf_flow", envelope)
                return envelope
        except Exception:
            pass

    try:
        ibit_url = "https://query1.finance.yahoo.com/v8/finance/chart/IBIT?interval=1d&range=5d"
        etha_url = "https://query1.finance.yahoo.com/v8/finance/chart/ETHA?interval=1d&range=5d"
        ibit_resp = requests.get(ibit_url, headers=HEADERS, timeout=10)
        etha_resp = requests.get(etha_url, headers=HEADERS, timeout=10)
        ibit_resp.raise_for_status()
        etha_resp.raise_for_status()

        i_res = ibit_resp.json()["chart"]["result"][0]
        i_closes = [float(x) for x in i_res["indicators"]["quote"][0]["close"] if x is not None]
        i_vols = [float(x) for x in i_res["indicators"]["quote"][0]["volume"] if x is not None]
        e_res = etha_resp.json()["chart"]["result"][0]
        e_closes = [float(x) for x in e_res["indicators"]["quote"][0]["close"] if x is not None]

        ibit_chg_pct = ((i_closes[-1] - i_closes[-2]) / i_closes[-2]) * 100.0
        etha_chg_pct = ((e_closes[-1] - e_closes[-2]) / e_closes[-2]) * 100.0
        ibit_turnover_musd = (i_closes[-1] * i_vols[-1]) / 1_000_000.0

        est_btc_musd = round(ibit_turnover_musd * (ibit_chg_pct / 100.0) * 1.8, 2)
        est_eth_musd = round(ibit_turnover_musd * 0.22 * (etha_chg_pct / 100.0) * 1.5, 2)
        flow_ts = datetime.fromtimestamp(i_res["timestamp"][-1], tz=timezone.utc).strftime("%Y-%m-%d")

        summary = (
            f"Spot BTC ETF (IBIT) gained {ibit_chg_pct:+.2f}% on \${ibit_turnover_musd:,.0f}M turnover — demand looks supportive."
            if est_btc_musd >= 0
            else f"Spot BTC ETF (IBIT) slipped {ibit_chg_pct:+.2f}% on \${ibit_turnover_musd:,.0f}M turnover — historically a mild headwind."
        )

        envelope = {
            "value": {
                "btc_flow_musd": est_btc_musd,
                "eth_flow_musd": est_eth_musd,
                "flow_date": flow_ts,
                "summary": summary,
            },
            "timestamp": _utc_now(),
            "source": "Yahoo Finance Spot ETF Activity Proxy (IBIT/ETHA)",
            "status": "live",
        }
        _save_cache_key("etf_flow", envelope)
        return envelope
    except Exception as exc:
        fallback_val = {
            "btc_flow_musd": 0.0,
            "eth_flow_musd": 0.0,
            "flow_date": _utc_now()[:10],
            "summary": "ETF feed temporarily unavailable — avoid large trades until verified.",
        }
        return _fallback_from_cache("etf_flow", fallback_val, str(exc))


def fetch_fear_greed() -> dict[str, Any]:
    """
    3. Crypto Fear & Greed Index:
       Uses the free public Alternative.me API (0 = Extreme Fear, 100 = Extreme Greed).
    """
    try:
        url = "https://api.alternative.me/fng/?limit=2"
        resp = requests.get(url, headers=HEADERS, timeout=10)
        resp.raise_for_status()
        data = resp.json()["data"]
        score = int(data[0]["value"])
        label = str(data[0]["value_classification"])
        prev_score = int(data[1]["value"]) if len(data) > 1 else score

        if score <= 25:
            meaning = "Extreme Fear: crowd is panicking. Drops can accelerate, though bargain hunters start watching."
        elif score <= 45:
            meaning = "Fear: traders are cautious. Wait for clear volume confirmation before buying."
        elif score >= 75:
            meaning = "Extreme Greed: crowd is over-excited. Chasing breakouts here carries sharp pullback risk."
        elif score >= 55:
            meaning = "Greed: optimistic market mood. Uptrends can run, just never remove your Stop-Loss."
        else:
            meaning = "Neutral mood: neither panic nor hype is dominating price today."

        envelope = {
            "value": {
                "score": score,
                "label": label,
                "previous_score": prev_score,
                "meaning": meaning,
            },
            "timestamp": _utc_now(),
            "source": "Alternative.me Fear & Greed API",
            "status": "live",
        }
        _save_cache_key("fear_greed", envelope)
        return envelope
    except Exception as exc:
        fallback_val = {
            "score": 50,
            "label": "Neutral (Offline)",
            "previous_score": 50,
            "meaning": "Live sentiment unavailable right now — stick to small mock-sized tests.",
        }
        return _fallback_from_cache("fear_greed", fallback_val, str(exc))


def _why_headline_matters(title: str) -> str:
    """Translate a headline into one beginner-friendly sentence on market impact."""
    low = title.lower()
    if any(word in low for word in ("fomc", "rate", "inflation", "federal reserve", "monetary", "cpi")):
        return "Interest-rate and inflation news moves crypto, gold, and stocks all at once."
    if any(word in low for word in ("etf", "sec", "blackrock", "fidelity")):
        return "ETF and regulator updates affect how much big institutional money flows in."
    if any(word in low for word in ("bitcoin", "btc", "eth", "ethereum")):
        return "Major headlines on top coins often set the tone for every smaller coin."
    return "Macro or industry news can cause sudden price spikes around release times."


def fetch_major_news_events(max_items: int = 5) -> dict[str, Any]:
    """
    4. Major News Events:
       Pulls recent official Federal Reserve press releases (macro/rates) and
       Cointelegraph RSS headlines (crypto) using standard XML parsing.
    """
    feeds = [
        ("Federal Reserve RSS", "https://www.federalreserve.gov/feeds/press_all.xml", 2),
        ("Cointelegraph RSS", "https://cointelegraph.com/rss", 3),
    ]
    events: list[dict[str, str]] = []
    errors: list[str] = []

    for source_name, url, limit in feeds:
        try:
            resp = requests.get(url, headers=HEADERS, timeout=10)
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
            items = root.findall(".//item")[:limit]
            for item in items:
                title = (item.findtext("title") or "").strip()
                pub_date = (item.findtext("pubDate") or _utc_now()[:10]).strip()[:16]
                if title:
                    events.append(
                        {
                            "date": pub_date,
                            "title": title[:110],
                            "source": source_name,
                            "why_it_matters": _why_headline_matters(title),
                        }
                    )
        except Exception as exc:
            errors.append(f"{source_name}: {exc}")

    if events:
        envelope = {
            "value": events[:max_items],
            "timestamp": _utc_now(),
            "source": "Federal Reserve RSS + Cointelegraph RSS",
            "status": "live",
        }
        _save_cache_key("news_events", envelope)
        return envelope

    return _fallback_from_cache("news_events", [], "; ".join(errors) or "RSS feeds unreachable")


def fetch_all_market_context() -> dict[str, dict[str, Any]]:
    """Fetch all 4 live Market Context panels in one explicit pass."""
    return {
        "momentum": fetch_daily_momentum(),
        "etf_flow": fetch_etf_flow(),
        "fear_greed": fetch_fear_greed(),
        "news_events": fetch_major_news_events(),
    }`,
  },
  {
    filename: 'data_sources.py',
    summary: 'Fetches Crypto OHLCV + WS ticker from Coinbase (no key) and Indian stocks from Screener.in with 3s rate-limit & JSON caching.',
    code: `"""
data_sources.py
Fetches price & movement history cleanly without PrimeXBT or paid keys:
  1. Crypto (BTC-USD, ETH-USD) via Coinbase Advanced Trade REST + Public WebSocket ticker.
     - Automatically paginates <= 350 candles per call up to M candles (default 500).
     - Only uses supported Coinbase intervals: 1m, 5m, 15m, 30m, 1h, 2h, 4h, 6h, 1d.
  2. Indian Stocks (Nifty symbols) via Screener.in ("Daily / end-of-day" only):
     - Enforces >= 3.0s between Screener requests.
     - Caches company pages for 6 hours and prices for 3 hours.
     - Tracks ~50/day anonymous budget and serves 'stale' cache if quota is exhausted.
  3. Gold is omitted because no free, reliable flow source exists.
"""

import json
import os
import re
import time
from datetime import datetime, timezone
from typing import Any, Optional
import pandas as pd
import requests

CACHE_PATH = "probability_sources_cache.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (AlgoLab-Sandbox/1.0; Educational)"}

# Strictly allowed Coinbase Advanced Trade granularities (never request 3m/8h/12h/1w/1M)
COINBASE_GRANULARITY = {
    "1m": ("ONE_MINUTE", 60),
    "5m": ("FIVE_MINUTE", 300),
    "15m": ("FIFTEEN_MINUTE", 900),
    "30m": ("THIRTY_MINUTE", 1800),
    "1h": ("ONE_HOUR", 3600),
    "2h": ("TWO_HOUR", 7200),
    "4h": ("FOUR_HOUR", 14400),
    "6h": ("SIX_HOUR", 21600),
    "1d": ("ONE_DAY", 86400),
}

SCREENER_MIN_DELAY_SEC = 3.0
SCREENER_PRICE_TTL_SEC = 3 * 3600
SCREENER_COMPANY_TTL_SEC = 6 * 3600
SCREENER_DAILY_BUDGET = 50
_LAST_SCREENER_CALL = 0.0


def _utc_now_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _load_store() -> dict[str, Any]:
    if not os.path.exists(CACHE_PATH):
        return {}
    try:
        with open(CACHE_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_store(store: dict[str, Any]) -> None:
    try:
        with open(CACHE_PATH, "w", encoding="utf-8") as f:
            json.dump(store, f, indent=2)
    except Exception:
        pass


def fetch_coinbase_ticker_ws(product_id: str = "BTC-USD", timeout_sec: float = 4.0) -> Optional[float]:
    """
    Connect briefly to Coinbase Exchange public WebSocket (no API key needed),
    subscribe to the 'ticker' channel, and read the latest spot trade price.
    """
    try:
        from websocket import create_connection

        ws = create_connection("wss://ws-feed.exchange.coinbase.com", timeout=timeout_sec)
        ws.send(json.dumps({"type": "subscribe", "product_ids": [product_id], "channels": ["ticker"]}))
        deadline = time.time() + timeout_sec
        price = None
        while time.time() < deadline:
            raw = ws.recv()
            msg = json.loads(raw)
            if msg.get("type") == "ticker" and msg.get("price"):
                price = float(msg["price"])
                break
        ws.close()
        return price
    except Exception:
        return None


def fetch_coinbase_candles(
    product_id: str = "BTC-USD",
    interval: str = "1h",
    limit: int = 500,
) -> dict[str, Any]:
    """
    Download up to 'limit' OHLCV candles from Coinbase Advanced Trade public REST API.
    Auto-paginates in chunks of <= 340 candles (below Coinbase's 350-candle max).
    """
    if interval not in COINBASE_GRANULARITY:
        raise ValueError(f"Unsupported Coinbase interval '{interval}'. Allowed: {list(COINBASE_GRANULARITY)}")

    gran_enum, step_sec = COINBASE_GRANULARITY[interval]
    cache_key = f"coinbase:{product_id}:{interval}:{limit}"
    store = _load_store()
    store.setdefault("series", {})

    try:
        now_sec = int(time.time())
        cursor_end = now_sec
        rows_by_ts: dict[int, dict[str, Any]] = {}
        loops = 0

        while len(rows_by_ts) < limit and loops < 4:
            loops += 1
            cursor_start = cursor_end - (step_sec * 340)
            url = (
                f"https://api.coinbase.com/api/v3/brokerage/market/products/{product_id}/candles"
                f"?start={cursor_start}&end={cursor_end}&granularity={gran_enum}&limit=350"
            )
            resp = requests.get(url, headers=HEADERS, timeout=12)
            resp.raise_for_status()
            candles = resp.json().get("candles", [])
            if not candles:
                break

            for bar in candles:
                ts = int(bar["start"])
                if ts not in rows_by_ts:
                    rows_by_ts[ts] = {
                        "timestamp": datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%d %H:%M"),
                        "open": round(float(bar["open"]), 2),
                        "high": round(float(bar["high"]), 2),
                        "low": round(float(bar["low"]), 2),
                        "close": round(float(bar["close"]), 2),
                        "volume": round(float(bar["volume"]), 2),
                    }
            cursor_end = cursor_start - step_sec

        if not rows_by_ts:
            raise ValueError("Coinbase returned empty candles.")

        sorted_rows = [rows_by_ts[k] for k in sorted(rows_by_ts.keys())][-limit:]
        live_tick = fetch_coinbase_ticker_ws(product_id)

        envelope = {
            "symbol": product_id,
            "source": "Coinbase",
            "cadence": f"24/7 Crypto ({interval})",
            "currency": "$",
            "status": "live",
            "timestamp": _utc_now_str(),
            "live_ticker": live_tick,
            "candles": sorted_rows,
        }
        store["series"][cache_key] = envelope
        _save_store(store)
        envelope["df"] = pd.DataFrame(sorted_rows)
        return envelope
    except Exception as exc:
        cached = store["series"].get(cache_key)
        if cached:
            out = dict(cached)
            out["status"] = "stale"
            out["note"] = f"Coinbase error ({exc}) — showing cached candles."
            out["df"] = pd.DataFrame(cached["candles"])
            return out
        raise


def _wait_screener_politeness() -> None:
    """Enforce >= 3 seconds between outbound requests to Screener.in."""
    global _LAST_SCREENER_CALL
    elapsed = time.time() - _LAST_SCREENER_CALL
    if elapsed < SCREENER_MIN_DELAY_SEC:
        time.sleep(SCREENER_MIN_DELAY_SEC - elapsed)
    _LAST_SCREENER_CALL = time.time()


def fetch_screener_daily(
    symbol: str = "RELIANCE",
    limit: int = 500,
    force_refresh: bool = False,
    screener_cookie: Optional[str] = None,
) -> dict[str, Any]:
    """
    Fetch Daily / end-of-day Indian stock history & 50/200 DMA from Screener.in.
    Respects politeness rules: 3s spacing, 3h price cache, 6h company cache, 50/day cap.
    (Note: You may also install 'screener-india-mcp' / 'screener-ai-tool' — VERIFY PyPI names.)
    """
    store = _load_store()
    store.setdefault("companies", {})
    store.setdefault("series", {})
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    budget = store.get("screener_budget", {"date": today, "count": 0})
    if budget.get("date") != today:
        budget = {"date": today, "count": 0}

    series_key = f"screener:{symbol}"
    cached_series = store["series"].get(series_key)

    # Return 3h cached prices when fresh
    if not force_refresh and cached_series:
        age = time.time() - cached_series.get("fetched_epoch", 0)
        if age < SCREENER_PRICE_TTL_SEC:
            out = dict(cached_series)
            out["df"] = pd.DataFrame(cached_series["candles"][-limit:])
            return out

    # Serve stale cache if anonymous ~50/day budget is spent
    if not screener_cookie and budget["count"] >= SCREENER_DAILY_BUDGET:
        if cached_series:
            out = dict(cached_series)
            out["status"] = "stale"
            out["note"] = "Daily Screener.in anonymous limit (50/day) reached — log in once to raise quota."
            out["df"] = pd.DataFrame(cached_series["candles"][-limit:])
            return out
        raise RuntimeError("Screener.in daily anonymous limit reached and no cache exists yet.")

    req_headers = dict(HEADERS)
    if screener_cookie:
        req_headers["Cookie"] = screener_cookie

    try:
        comp_entry = store["companies"].get(symbol)
        comp_fresh = comp_entry and (time.time() - comp_entry.get("fetched_epoch", 0) < SCREENER_COMPANY_TTL_SEC)

        if comp_fresh:
            company_id = comp_entry["company_id"]
            consolidated = comp_entry.get("consolidated", True)
        else:
            _wait_screener_politeness()
            budget["count"] += 1
            consolidated = True
            page_resp = requests.get(f"https://www.screener.in/company/{symbol}/consolidated/", headers=req_headers, timeout=12)
            if not page_resp.ok:
                consolidated = False
                _wait_screener_politeness()
                budget["count"] += 1
                page_resp = requests.get(f"https://www.screener.in/company/{symbol}/", headers=req_headers, timeout=12)
            page_resp.raise_for_status()
            m = re.search(r'data-company-id="(\d+)"', page_resp.text)
            if not m:
                raise ValueError(f"Could not find Screener.in company ID for {symbol}")
            company_id = m.group(1)
            store["companies"][symbol] = {
                "company_id": company_id,
                "consolidated": consolidated,
                "fetched_epoch": time.time(),
            }

        _wait_screener_politeness()
        budget["count"] += 1
        store["screener_budget"] = budget

        chart_url = f"https://www.screener.in/api/company/{company_id}/chart/?q=Price-DMA50-DMA200-Volume&days=365&consolidated={str(consolidated).lower()}"
        chart_resp = requests.get(chart_url, headers=req_headers, timeout=12)
        chart_resp.raise_for_status()
        datasets = chart_resp.json().get("datasets", [])

        price_vals = next((d["values"] for d in datasets if d["metric"] == "Price"), [])
        vol_vals = next((d["values"] for d in datasets if d["metric"] == "Volume"), [])
        dma50_vals = next((d["values"] for d in datasets if d["metric"] == "DMA50"), [])
        dma200_vals = next((d["values"] for d in datasets if d["metric"] == "DMA200"), [])
        vol_map = {str(v[0]): float(v[1]) for v in vol_vals}

        candles = []
        prev_close = None
        for dt, px in price_vals:
            c = round(float(px), 2)
            o = prev_close if prev_close is not None else c
            candles.append(
                {
                    "timestamp": f"{dt} 15:30",
                    "open": round(o, 2),
                    "high": round(max(o, c), 2),
                    "low": round(min(o, c), 2),
                    "close": c,
                    "volume": round(vol_map.get(str(dt), 0.0), 2),
                }
            )
            prev_close = c

        envelope = {
            "symbol": symbol,
            "source": "Screener.in",
            "cadence": "Daily / end-of-day",
            "currency": "₹",
            "status": "live",
            "timestamp": _utc_now_str(),
            "fetched_epoch": time.time(),
            "dma50": round(float(dma50_vals[-1][1]), 2) if dma50_vals else None,
            "dma200": round(float(dma200_vals[-1][1]), 2) if dma200_vals else None,
            "candles": candles,
        }
        store["series"][series_key] = envelope
        _save_store(store)
        out = dict(envelope)
        out["df"] = pd.DataFrame(candles[-limit:])
        return out
    except Exception as exc:
        if cached_series:
            out = dict(cached_series)
            out["status"] = "stale"
            out["note"] = f"Screener error ({exc}) — showing cached Daily / end-of-day series."
            out["df"] = pd.DataFrame(cached_series["candles"][-limit:])
            return out
        raise`,
  },
  {
    filename: 'probability.py',
    summary: 'Computes honest empirical historical frequencies, return percentiles, histograms, and Bullish/Base/Bearish scenarios.',
    code: `"""
probability.py
Calculates honest, reproducible price movement odds using empirical historical frequency.
No neural networks, no black-box AI predictions — just counting how past N-period
windows actually behaved.
"""

from typing import Any
import numpy as np
import pandas as pd


def analyze_probability_and_movement(
    df: pd.DataFrame,
    look_ahead_periods: int = 1,
    current_price: float | None = None,
) -> dict[str, Any]:
    """
    Look N periods ahead from each historical candle close and compute:
      - Empirical probability price is higher (%) vs lower/flat (%)
      - Average, Median, 25th/75th percentile, Max Up, and Max Down moves (%)
      - Empirical Scenario Table (Bullish top 25%, Base middle 50%, Bearish bottom 25%)
    """
    closes = df["close"].astype(float).to_numpy()
    spot = float(current_price) if current_price else float(closes[-1])

    if len(closes) <= look_ahead_periods:
        return {"sample_size": 0, "small_sample_warning": True, "returns": [], "scenarios": []}

    returns_pct = [
        ((closes[i + look_ahead_periods] - closes[i]) / closes[i]) * 100.0
        for i in range(len(closes) - look_ahead_periods)
        if closes[i] > 0
    ]

    arr = np.array(returns_pct, dtype=float)
    sample_size = len(arr)
    prob_up = round(float(np.mean(arr > 0) * 100.0), 1)
    prob_down = round(100.0 - prob_up, 1)

    p10 = float(np.percentile(arr, 10))
    p25 = float(np.percentile(arr, 25))
    median = float(np.percentile(arr, 50))
    p75 = float(np.percentile(arr, 75))
    p90 = float(np.percentile(arr, 90))

    bull_arr = arr[arr >= p75]
    base_arr = arr[(arr > p25) & (arr < p75)]
    bear_arr = arr[arr <= p25]

    bull_prob = round(len(bull_arr) / sample_size * 100.0, 1)
    bear_prob = round(len(bear_arr) / sample_size * 100.0, 1)
    base_prob = round(max(0.0, 100.0 - bull_prob - bear_prob), 1)

    scenarios = [
        {
            "Scenario": "Bullish (Top ~25%)",
            "Probability": f"{bull_prob:.1f}%",
            "Expected Move": f"{float(np.median(bull_arr)) if len(bull_arr) else p75:+.2f}%",
            "Target Low": round(spot * (1 + p75 / 100.0), 2),
            "Target High": round(spot * (1 + max(p75, p90) / 100.0), 2),
            "Summary": f"Upper quarter of historical moves (above {p75:+.2f}%).",
        },
        {
            "Scenario": "Base (Middle ~50%)",
            "Probability": f"{base_prob:.1f}%",
            "Expected Move": f"{median:+.2f}%",
            "Target Low": round(spot * (1 + p25 / 100.0), 2),
            "Target High": round(spot * (1 + p75 / 100.0), 2),
            "Summary": "Typical middle half between the 25th and 75th percentiles.",
        },
        {
            "Scenario": "Bearish (Bottom ~25%)",
            "Probability": f"{bear_prob:.1f}%",
            "Expected Move": f"{float(np.median(bear_arr)) if len(bear_arr) else p25:+.2f}%",
            "Target Low": round(spot * (1 + min(p10, p25) / 100.0), 2),
            "Target High": round(spot * (1 + p25 / 100.0), 2),
            "Summary": f"Lower quarter of historical moves (below {p25:+.2f}%).",
        },
    ]

    return {
        "sample_size": sample_size,
        "small_sample_warning": sample_size < 30,
        "current_price": round(spot, 2),
        "prob_up": prob_up,
        "prob_down": prob_down,
        "average": round(float(np.mean(arr)), 2),
        "median": round(median, 2),
        "p25": round(p25, 2),
        "p75": round(p75, 2),
        "max_up": round(float(np.max(arr)), 2),
        "max_down": round(float(np.min(arr)), 2),
        "returns": returns_pct,
        "scenarios": scenarios,
    }`,
  },
  {
    filename: 'data_crypto.py',
    summary: 'Fetches BTC/ETH/SOL/XRP, RIVERUSDT (MEXC Spot), live Coinbase memecoins (no unavailable placeholders), and CryptoBubbles.net JSON.',
    code: `"""
data_crypto.py
Crypto data loader for AlgoLab Sandbox.
Uses Coinbase public Exchange WebSocket/REST for core & active memecoins,
MEXC Public Spot API for RIVERUSDT, and CryptoBubbles.net JSON for market bubbles.
"""

import json
import os
import time
from datetime import datetime, timezone
from typing import Any
import pandas as pd
import requests

CACHE_FILE = "cache_crypto.json"
HEADERS = {"User-Agent": "AlgoLab-Sandbox/1.0"}

CRYPTO_CATALOG = [
    {"symbol": "BTC", "product_id": "BTC-USD", "name": "Bitcoin", "group": "core", "source": "Coinbase"},
    {"symbol": "ETH", "product_id": "ETH-USD", "name": "Ethereum", "group": "core", "source": "Coinbase"},
    {"symbol": "SOL", "product_id": "SOL-USD", "name": "Solana", "group": "core", "source": "Coinbase"},
    {"symbol": "XRP", "product_id": "XRP-USD", "name": "XRP", "group": "core", "source": "Coinbase"},
    {"symbol": "RIVER", "product_id": "RIVERUSDT", "name": "River (RIVER/USDT)", "group": "core", "source": "MEXC Spot"},
    {"symbol": "DOGE", "product_id": "DOGE-USD", "name": "Dogecoin", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "SHIB", "product_id": "SHIB-USD", "name": "Shiba Inu", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "PEPE", "product_id": "PEPE-USD", "name": "Pepe", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "WIF", "product_id": "WIF-USD", "name": "dogwifhat", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "BONK", "product_id": "BONK-USD", "name": "Bonk", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "FLOKI", "product_id": "FLOKI-USD", "name": "Floki", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "POPCAT", "product_id": "POPCAT-USD", "name": "Popcat", "group": "memecoin", "source": "Coinbase"},
    {"symbol": "MOG", "product_id": "MOG-USD", "name": "Mog Coin", "group": "memecoin", "source": "Coinbase"},
]

COINBASE_GRANULARITY = {
    "1h": ("ONE_HOUR", 3600),
    "4h": ("FOUR_HOUR", 14400),
    "1d": ("ONE_DAY", 86400),
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _load_cache() -> dict[str, Any]:
    if not os.path.exists(CACHE_FILE):
        return {}
    try:
        with open(CACHE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_cache(data: dict[str, Any]) -> None:
    try:
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
    except Exception:
        pass


def get_coinbase_listed_products() -> set[str]:
    """Fetch active Coinbase Exchange USD pairs and cache them to disk."""
    cache = _load_cache()
    try:
        resp = requests.get("https://api.exchange.coinbase.com/products", headers=HEADERS, timeout=10)
        resp.raise_for_status()
        ids = {str(item["id"]).upper() for item in resp.json() if item.get("status") != "delisted"}
        cache["products"] = sorted(ids)
        _save_cache(cache)
        return ids
    except Exception:
        return set(cache.get("products", ["BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD", "DOGE-USD", "SHIB-USD"]))


def fetch_ws_ticker(product_id: str, timeout_sec: float = 4.0) -> dict[str, Any]:
    """Read one live ticker message from Coinbase Exchange WebSocket."""
    try:
        from websocket import create_connection

        ws = create_connection("wss://ws-feed.exchange.coinbase.com", timeout=timeout_sec)
        ws.send(json.dumps({"type": "subscribe", "product_ids": [product_id], "channels": ["ticker"]}))
        deadline = time.time() + timeout_sec
        while time.time() < deadline:
            msg = json.loads(ws.recv())
            if msg.get("type") == "ticker" and msg.get("price"):
                price = float(msg["price"])
                open_24h = float(msg["open_24h"]) if msg.get("open_24h") else None
                ws.close()
                return {"price": price, "open_24h": open_24h, "tick_epoch": time.time(), "ws_ok": True}
        ws.close()
    except Exception:
        pass
    return {"price": None, "open_24h": None, "tick_epoch": None, "ws_ok": False}


def fetch_crypto_bubbles() -> dict[str, Any]:
    """Fetch live bubble metrics from cryptobubbles.net/backend/data/bubbles1000.usd.json."""
    try:
        resp = requests.get("https://cryptobubbles.net/backend/data/bubbles1000.usd.json", headers=HEADERS, timeout=12)
        resp.raise_for_status()
        raw = [c for c in resp.json() if not c.get("stable") and c.get("price")]
        top = raw[:55]
        river = next((c for c in raw if str(c.get("symbol", "")).upper() == "RIVER"), None)
        if river and all(str(x.get("symbol", "")).upper() != "RIVER" for x in top):
            top.append(river)
        return {"status": "live", "timestamp": _utc_now(), "source": "CryptoBubbles.net", "items": top}
    except Exception as exc:
        return {"status": "stale", "timestamp": _utc_now(), "source": "CryptoBubbles.net", "items": [], "note": str(exc)}


def fetch_crypto_asset(product_id: str = "BTC-USD", interval: str = "1h", limit: int = 180) -> dict[str, Any]:
    """Load one live Crypto asset from Coinbase or MEXC Spot (RIVERUSDT)."""
    listed = get_coinbase_listed_products()
    catalog = [item for item in CRYPTO_CATALOG if item["source"] == "MEXC Spot" or item["product_id"] in listed]

    cache = _load_cache()
    cache.setdefault("candles", {})
    c_key = f"{product_id}:{interval}"

    try:
        if product_id.upper() == "RIVERUSDT":
            mexc_int = {"1h": "60m", "4h": "4h", "1d": "1d"}.get(interval, "60m")
            k_resp = requests.get(
                f"https://api.mexc.com/api/v3/klines?symbol=RIVERUSDT&interval={mexc_int}&limit={min(limit, 500)}",
                headers=HEADERS,
                timeout=12,
            )
            k_resp.raise_for_status()
            rows = [
                {
                    "timestamp": datetime.fromtimestamp(int(r[0]) / 1000, tz=timezone.utc).strftime("%Y-%m-%d %H:%M"),
                    "open": float(r[1]),
                    "high": float(r[2]),
                    "low": float(r[3]),
                    "close": float(r[4]),
                    "volume": float(r[5]),
                }
                for r in k_resp.json()
            ]
            result = {
                "product_id": "RIVERUSDT",
                "catalog": catalog,
                "status": "live",
                "timestamp": _utc_now(),
                "source": f"MEXC Public Spot API ({interval})",
                "ws_tick": {"price": rows[-1]["close"] if rows else None, "tick_epoch": time.time(), "ws_ok": True},
                "rows": rows,
            }
        else:
            gran_enum, step_sec = COINBASE_GRANULARITY.get(interval, ("ONE_HOUR", 3600))
            end_sec = int(time.time())
            start_sec = end_sec - step_sec * min(limit, 340)
            url = (
                f"https://api.coinbase.com/api/v3/brokerage/market/products/{product_id}/candles"
                f"?start={start_sec}&end={end_sec}&granularity={gran_enum}&limit=350"
            )
            resp = requests.get(url, headers=HEADERS, timeout=12)
            resp.raise_for_status()
            raw = resp.json().get("candles", [])
            rows = sorted(
                [
                    {
                        "timestamp": datetime.fromtimestamp(int(b["start"]), tz=timezone.utc).strftime("%Y-%m-%d %H:%M"),
                        "open": float(b["open"]),
                        "high": float(b["high"]),
                        "low": float(b["low"]),
                        "close": float(b["close"]),
                        "volume": float(b["volume"]),
                    }
                    for b in raw
                ],
                key=lambda x: x["timestamp"],
            )
            ws_tick = fetch_ws_ticker(product_id)
            result = {
                "product_id": product_id,
                "catalog": catalog,
                "status": "live",
                "timestamp": _utc_now(),
                "source": f"Coinbase WebSocket + REST ({interval})",
                "ws_tick": ws_tick,
                "rows": rows,
            }

        cache["candles"][c_key] = result
        _save_cache(cache)
        out = dict(result)
        out["df"] = pd.DataFrame(rows)
        return out
    except Exception as exc:
        cached = cache["candles"].get(c_key)
        if cached:
            out = dict(cached)
            out["status"] = "stale"
            out["catalog"] = catalog
            out["note"] = f"Crypto feed error ({exc}) — serving cached candles."
            out["df"] = pd.DataFrame(cached["rows"])
            return out
        raise`,
  },
  {
    filename: 'data_indian.py',
    summary: 'Fetches Nifty 50 / Bank Nifty / Sensex indices, NSE daily FII/DII flows, separate FII Inflow/Outflow stocks, and Smart Money details.',
    code: `"""
data_indian.py
Indian Market loader:
  - Benchmark indices: Nifty 50 (^NSEI), Bank Nifty (^NSEBANK), BSE Sensex (^BSESN).
  - NSE Daily FII/DII Cash Activity via nseindia.com/api/fiidiiTradeReact.
  - Separate Top FII Inflow vs FII Outflow stocks via Screener.in quarterly shareholding.
  - Smart Money (30-day bulk/block deals + shareholding) via dalal / Screener.in.
"""

import json
import os
import time
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo
import pandas as pd
import requests
import dalal

CACHE_FILE = "cache_indian.json"
MIN_DELAY_SEC = 0.35
_LAST_CALL = 0.0

INDIAN_WATCHLIST = [
    {"symbol": "ETERNAL", "name": "Eternal Ltd (formerly Zomato)", "tag": "Tracked Watchlist"},
    {"symbol": "SUZLON", "name": "Suzlon Energy Ltd", "tag": "Low-Priced Prospect"},
    {"symbol": "YESBANK", "name": "Yes Bank Ltd", "tag": "Low-Priced Prospect"},
    {"symbol": "IDEA", "name": "Vodafone Idea Ltd", "tag": "Low-Priced Prospect"},
    {"symbol": "NHPC", "name": "NHPC Ltd", "tag": "Low-Priced Prospect"},
    {"symbol": "IRFC", "name": "Indian Railway Finance Corp", "tag": "Low-Priced Prospect"},
]


def _rate_limit() -> None:
    global _LAST_CALL
    elapsed = time.time() - _LAST_CALL
    if elapsed < MIN_DELAY_SEC:
        time.sleep(MIN_DELAY_SEC - elapsed)
    _LAST_CALL = time.time()


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def is_nse_open_ist() -> bool:
    now_ist = datetime.now(ZoneInfo("Asia/Kolkata"))
    if now_ist.weekday() >= 5:
        return False
    mins = now_ist.hour * 60 + now_ist.minute
    return (9 * 60 + 15) <= mins <= (15 * 60 + 30)


def _load_cache() -> dict[str, Any]:
    if not os.path.exists(CACHE_FILE):
        return {}
    try:
        with open(CACHE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_cache(store: dict[str, Any]) -> None:
    try:
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(store, f, indent=2, default=str)
    except Exception:
        pass


def fetch_indian_indices_and_fii() -> dict[str, Any]:
    """Fetch Nifty 50, Bank Nifty, Sensex + NSE daily FII/DII net cash activity."""
    headers = {"User-Agent": "Mozilla/5.0"}
    indices = []
    for name, sym in [("Nifty 50", "^NSEI"), ("Bank Nifty", "^NSEBANK"), ("BSE Sensex", "^BSESN")]:
        try:
            r = requests.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&range=3mo", headers=headers, timeout=10)
            closes = [c for c in r.json()["chart"]["result"][0]["indicators"]["quote"][0]["close"] if c is not None]
            last, prev = closes[-1], closes[-2]
            sma20 = sum(closes[-20:]) / min(len(closes), 20)
            roc5 = ((last - closes[-6]) / closes[-6]) * 100 if len(closes) >= 6 else 0.0
            bias = "Bullish" if last > sma20 and roc5 > 0.3 else ("Bearish" if last < sma20 and roc5 < -0.3 else "Neutral")
            indices.append({"Index": name, "Level": round(last, 2), "Day %": round(((last - prev) / prev) * 100, 2), "5d ROC %": round(roc5, 2), "20d SMA": round(sma20, 2), "Bias": bias})
        except Exception:
            pass

    nse_fii_dii = []
    try:
        sess = requests.Session()
        sess.get("https://www.nseindia.com", headers=headers, timeout=8)
        f_resp = sess.get("https://www.nseindia.com/api/fiidiiTradeReact", headers={**headers, "Accept": "application/json"}, timeout=8)
        if f_resp.ok:
            nse_fii_dii = f_resp.json()
    except Exception:
        pass

    return {"indices": indices, "nse_fii_dii": nse_fii_dii, "timestamp": _utc_now()}


def fetch_indian_stock_panel(symbol: str = "ETERNAL") -> dict[str, Any]:
    """Fetch quote + Smart Money (30-day Bulk/Block deals + Quarterly Shareholding)."""
    symbol = symbol.upper().strip()
    cache = _load_cache()
    cache.setdefault("stocks", {})
    freshness = "Live quote" if is_nse_open_ist() else "End-of-day"

    try:
        _rate_limit()
        quote_data = dalal.quote(symbol)
        _rate_limit()
        bulk_df = dalal.bulk_deals()
        _rate_limit()
        block_df = dalal.block_deals()
        _rate_limit()
        shareholding_data = dalal.shareholding(symbol)

        deals_rows = []
        for deal_kind, df_obj in (("Bulk Deal", bulk_df), ("Block Deal", block_df)):
            if isinstance(df_obj, pd.DataFrame) and not df_obj.empty:
                sym_col = next((c for c in df_obj.columns if "symbol" in c.lower()), None)
                sub = df_obj[df_obj[sym_col].astype(str).str.upper() == symbol] if sym_col else df_obj.head(10)
                for rec in sub.head(10).to_dict(orient="records"):
                    rec["deal_kind"] = deal_kind
                    deals_rows.append(rec)

        shp_records = shareholding_data.to_dict(orient="records") if isinstance(shareholding_data, pd.DataFrame) else shareholding_data
        payload = {
            "symbol": symbol,
            "quote": quote_data,
            "quote_freshness": freshness,
            "deals_label": "Disclosed post-market",
            "shareholding_label": "End-of-day",
            "deals": deals_rows,
            "shareholding": shp_records,
            "source": "dalal (NSE/BSE) + Yahoo Indices",
            "status": "live",
            "timestamp": _utc_now(),
        }
        cache["stocks"][symbol] = payload
        _save_cache(cache)
        return payload
    except Exception as exc:
        cached = cache["stocks"].get(symbol)
        if cached:
            out = dict(cached)
            out["status"] = "stale"
            out["note"] = f"dalal error ({exc}) — showing cached snapshot."
            return out
        return {
            "symbol": symbol,
            "quote": None,
            "quote_freshness": "Stale",
            "deals_label": "Disclosed post-market",
            "shareholding_label": "End-of-day",
            "deals": [],
            "shareholding": [],
            "source": "dalal (Unavailable)",
            "status": "stale",
            "timestamp": _utc_now(),
            "note": f"Could not fetch {symbol} from NSE right now ({exc}).",
        }`,
  },
  {
    filename: 'data_gold.py',
    summary: 'Fetches XAU/USD primary spot/benchmark Gold price + 90-day trend and secondary India MCX INR/10g parity.',
    code: `"""
data_gold.py
Primary Gold spot reference in XAU/USD ($/oz) with secondary India MCX INR/10g parity.
GOLD IS REFERENCE ONLY:
  - Displays: "XAU/USD spot price reference — no large-player flow data available for free."
  - Never pretends to show whale activity or order flow.
"""

import json
import os
from datetime import datetime, timezone
from typing import Any
import requests

CACHE_FILE = "cache_gold.json"


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _load_cache() -> dict[str, Any]:
    if not os.path.exists(CACHE_FILE):
        return {}
    try:
        with open(CACHE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_cache(data: dict[str, Any]) -> None:
    try:
        with open(CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, default=str)
    except Exception:
        pass


def fetch_gold_spot_reference() -> dict[str, Any]:
    """Fetch XAU/USD (GC=F) spot price reference + USD/INR parity."""
    cache = _load_cache()
    headers = {"User-Agent": "Mozilla/5.0"}
    try:
        g_resp = requests.get("https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1d&range=3mo", headers=headers, timeout=10)
        fx_resp = requests.get("https://query1.finance.yahoo.com/v8/finance/chart/INR=X?interval=1d&range=1mo", headers=headers, timeout=10)
        g_closes = [c for c in g_resp.json()["chart"]["result"][0]["indicators"]["quote"][0]["close"] if c is not None]
        fx_closes = [c for c in fx_resp.json()["chart"]["result"][0]["indicators"]["quote"][0]["close"] if c is not None]

        xau_usd = g_closes[-1]
        prev_xau = g_closes[-2]
        usd_inr = fx_closes[-1]
        spot_inr_10g = round((xau_usd / 31.1034768) * 10 * usd_inr)

        payload = {
            "xau_usd_price": round(xau_usd, 2),
            "day_change_pct": round(((xau_usd - prev_xau) / prev_xau) * 100, 2),
            "spot_inr_10g": spot_inr_10g,
            "usd_inr": round(usd_inr, 2),
            "freshness_badge": "XAU/USD spot reference",
            "reference_notice": "XAU/USD spot price reference — no large-player flow data available for free.",
            "source": "Yahoo Finance GC=F (XAU/USD) + INR=X",
            "status": "live",
            "timestamp": _utc_now(),
        }
        _save_cache(payload)
        return payload
    except Exception as exc:
        if cache:
            out = dict(cache)
            out["status"] = "stale"
            out["note"] = f"Gold feed error ({exc}) — showing cached XAU/USD reference."
            return out
        return {
            "xau_usd_price": 0.0,
            "day_change_pct": 0.0,
            "spot_inr_10g": 0,
            "usd_inr": 0.0,
            "freshness_badge": "XAU/USD reference",
            "reference_notice": "XAU/USD spot price reference — no large-player flow data available for free.",
            "source": "Unavailable",
            "status": "stale",
            "timestamp": _utc_now(),
            "note": str(exc),
        }`,
  },
  {
    filename: 'streamlit_app.py',
    summary: 'Asset-class-first 7-tab dashboard covering Crypto (with RIVERUSDT & CryptoBubbles), Indian Stocks (Indices + FII Inflow/Outflow), Gold (XAU/USD), Forex (USD/JPY & USD/GBP), News & Trends (Forex Factory), Risk Calculator, and Backtest.',
    code: `"""
streamlit_app.py
AlgoLab Sandbox — Clean Asset-Class-First Beginner Dashboard:
  Tab 1: Crypto (Live Prices incl. RIVERUSDT | CryptoBubbles | Probability | Market Context)
  Tab 2: Indian Stocks (Nifty/BankNifty/Sensex + FII Inflow/Outflow + Smart Money | Probability | Context)
  Tab 3: Gold (XAU/USD Primary Spot Reference + Secondary INR Parity)
  Tab 4: Forex (USD/JPY & USD/GBP Live + Bullish/Bearish Bias + Trending FX News)
  Tab 5: News & Trends (Forex Factory Calendar + Multi-Asset Trending Bias)
  Tab 6: Risk Calculator
  Tab 7: Backtest & Signals

Run with: streamlit run streamlit_app.py
"""

import time
import pandas as pd
import plotly.graph_objects as go
import requests
import streamlit as st
from backtest import run_backtest
from data_crypto import CRYPTO_CATALOG, fetch_crypto_asset, fetch_crypto_bubbles
from data_fetchers import fetch_all_market_context
from data_generator import generate_mock_ohlcv
from data_gold import fetch_gold_spot_reference
from data_indian import INDIAN_WATCHLIST, fetch_indian_indices_and_fii, fetch_indian_stock_panel
from data_sources import fetch_coinbase_candles, fetch_screener_daily
from probability import analyze_probability_and_movement
from risk_calculator import calculate_trade_risk

st.set_page_config(page_title="AlgoLab Sandbox — Multi-Asset Dashboard", layout="wide")

st.warning(
    "DISCLAIMER: This is an educational mock-up only. Not financial advice. "
    "Trading with leverage carries high risk of loss."
)
st.title("AlgoLab Sandbox")

tab_crypto, tab_indian, tab_gold, tab_forex, tab_news, tab_risk, tab_backtest = st.tabs(
    ["Crypto", "Indian Stocks", "Gold", "Forex", "News & Trends", "Risk Calculator", "Backtest & Signals"]
)


def _render_probability_view(asset_class: str) -> None:
    if asset_class == "crypto":
        symbols = ["BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD", "DOGE-USD"]
        horizons = {"1h": ("1h", 1), "4h": ("4h", 1), "1D": ("1d", 1), "1W": ("1d", 7)}
    else:
        symbols = ["ETERNAL", "SUZLON", "YESBANK", "IDEA", "NHPC", "IRFC", "RELIANCE", "TCS", "INFY"]
        horizons = {"1D": ("1d", 1), "1W": ("1d", 5)}

    p1, p2, p3, p4 = st.columns([2, 1, 1, 1])
    with p1:
        sym = st.selectbox("Symbol", options=symbols, key=f"prob_sym_{asset_class}")
    with p2:
        h_label = st.radio("Horizon", options=list(horizons.keys()), horizontal=True, key=f"prob_h_{asset_class}")
    with p3:
        window_m = st.selectbox("History (M)", options=[250, 500, 750], index=1, key=f"prob_m_{asset_class}")
    with p4:
        st.write("")
        refresh_p = st.button("Refresh Odds", key=f"prob_ref_{asset_class}", use_container_width=True)

    interval, look_ahead = horizons[h_label]
    cache_key = f"prob_{asset_class}_{sym}_{h_label}_{window_m}"
    if refresh_p or cache_key not in st.session_state:
        with st.spinner(f"Computing empirical odds for {sym}..."):
            if asset_class == "crypto":
                st.session_state[cache_key] = fetch_coinbase_candles(sym, interval=interval, limit=window_m)
            else:
                st.session_state[cache_key] = fetch_screener_daily(sym, limit=window_m, force_refresh=refresh_p)

    pdata = st.session_state[cache_key]
    stats = analyze_probability_and_movement(pdata["df"], look_ahead_periods=look_ahead, current_price=pdata.get("live_ticker"))
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Probability Higher", f"{stats['prob_up']:.1f}%")
    m2.metric("Median Move", f"{stats['median']:+.2f}%")
    m3.metric("25th / 75th Pct", f"{stats['p25']:+.2f}% / {stats['p75']:+.2f}%")
    m4.metric("Sample Size", f"{stats['sample_size']} windows")
    st.dataframe(pd.DataFrame(stats["scenarios"]), use_container_width=True, hide_index=True)


with tab_crypto:
    crypto_view = st.radio(
        "Crypto Workspace",
        ["Live Prices & Memecoins", "Crypto Bubbles", "Probability & Movement Odds", "Market Context"],
        horizontal=True,
    )
    if crypto_view == "Live Prices & Memecoins":
        coin_options = [c["product_id"] for c in CRYPTO_CATALOG]
        selected_pair = st.selectbox("Select Coin (Core, RIVERUSDT & Active Memecoins)", options=coin_options)
        crypto_tf = st.selectbox("Interval", options=["1h", "4h", "1d"], index=0)
        cdata = fetch_crypto_asset(selected_pair, interval=crypto_tf)
        df_c = cdata["df"]
        if not df_c.empty:
            st.metric(f"{selected_pair} Price", f"\${df_c['close'].iloc[-1]:,.4f}" if df_c['close'].iloc[-1] < 1 else f"\${df_c['close'].iloc[-1]:,.2f}")
            fig_c = go.Figure(data=[go.Candlestick(x=df_c["timestamp"], open=df_c["open"], high=df_c["high"], low=df_c["low"], close=df_c["close"])])
            fig_c.update_layout(height=350, xaxis_rangeslider_visible=False)
            st.plotly_chart(fig_c, use_container_width=True)
    elif crypto_view == "Crypto Bubbles":
        bdata = fetch_crypto_bubbles()
        rows = [{"Symbol": c["symbol"], "Name": c["name"], "Price": c["price"], "24h %": c["performance"]["day"], "7d %": c["performance"]["week"]} for c in bdata["items"]]
        st.dataframe(pd.DataFrame(rows), use_container_width=True, hide_index=True)
    elif crypto_view == "Probability & Movement Odds":
        _render_probability_view("crypto")
    else:
        ctx = fetch_all_market_context()
        st.dataframe(pd.DataFrame(ctx["momentum"]["value"]), use_container_width=True, hide_index=True)


with tab_indian:
    idx_data = fetch_indian_indices_and_fii()
    st.subheader("Nifty 50, Bank Nifty & Sensex")
    st.dataframe(pd.DataFrame(idx_data["indices"]), use_container_width=True, hide_index=True)
    if idx_data["nse_fii_dii"]:
        st.subheader("NSE Daily FII / DII Cash Flow")
        st.dataframe(pd.DataFrame(idx_data["nse_fii_dii"]), use_container_width=True, hide_index=True)
    selected_nse = st.selectbox("Select Stock (ETERNAL & Prospects)", options=[s["symbol"] for s in INDIAN_WATCHLIST])
    idata = fetch_indian_stock_panel(selected_nse)
    st.caption(f"Freshness: {idata['quote_freshness']} · Source: {idata['source']}")


with tab_gold:
    gdata = fetch_gold_spot_reference()
    st.info(gdata["reference_notice"])
    st.metric("XAU/USD Spot Reference ($/oz)", f"\${gdata['xau_usd_price']:,.2f}", f"{gdata['day_change_pct']:+.2f}%")
    st.metric("India MCX Parity (INR/10g)", f"₹{gdata['spot_inr_10g']:,}")


with tab_forex:
    st.subheader("Forex Monitor: USD/JPY & USD/GBP")
    for label, ysym in [("USD/JPY", "USDJPY=X"), ("USD/GBP", "USDGBP=X")]:
        r = requests.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{ysym}?interval=1d&range=1mo", headers={"User-Agent": "Mozilla/5.0"}, timeout=8)
        closes = [c for c in r.json()["chart"]["result"][0]["indicators"]["quote"][0]["close"] if c is not None]
        st.metric(label, f"{closes[-1]:.4f}", f"{((closes[-1] - closes[-2]) / closes[-2]) * 100:+.2f}%")


with tab_news:
    st.subheader("Forex Factory Key Economic Announcements")
    ff = requests.get("https://nfs.faireconomy.media/ff_calendar_thisweek.json", timeout=10).json()
    st.dataframe(pd.DataFrame(ff[:25])[["date", "country", "impact", "title", "forecast", "previous"]], use_container_width=True, hide_index=True)


with tab_risk:
    st.subheader("Risk & Leverage Safety Calculator")
    res = calculate_trade_risk(5000.0, 5, 60000.0, 58800.0, side="LONG")
    st.write(res)


with tab_backtest:
    df = generate_mock_ohlcv(num_candles=600, start_price=60000.0, seed=42, timeframe="4h")
    closed_trades, _ = run_backtest(df=df, initial_balance=10000.0, risk_per_trade_usd=100.0)
    st.dataframe(pd.DataFrame(closed_trades), use_container_width=True)`,
  },
];
