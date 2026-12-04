export interface PythonFileSpec {
  filename: string;
  summary: string;
  code: string;
}

export const PYTHON_FILES: PythonFileSpec[] = [
  {
    filename: 'requirements.txt',
    summary: 'Lists the Python libraries for both CLI backtesting and the Streamlit dashboard.',
    code: `streamlit
plotly
pandas
numpy
matplotlib`,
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
    filename: 'streamlit_app.py',
    summary: 'Beginner-friendly Streamlit dashboard with strategy dropdown, mock signal chart, and risk calculator.',
    code: `"""
streamlit_app.py
A clean, beginner-friendly local crypto trading dashboard using mock data.
Run with: streamlit run streamlit_app.py
"""

import plotly.graph_objects as go
import streamlit as st
from backtest import run_backtest
from data_generator import generate_mock_ohlcv
from risk_calculator import calculate_trade_risk

st.set_page_config(page_title="Beginner Crypto Trading Sandbox", layout="wide")

# Top Educational Disclaimer (Required)
st.warning(
    "DISCLAIMER: This is an educational mock-up only. Not financial advice. "
    "Trading with leverage carries high risk of loss."
)

st.title("Crypto Strategy & Risk Management Prototype")
st.caption("Built for beginners using safe fake (mock) market data — no real money or exchange keys.")

# --- 1. Pick Strategy Dropdown ---
strategy_choice = st.selectbox(
    "1. Pick a Trading Strategy",
    options=[
        "Both Strategies (Breakout Buy + Trendline Sell)",
        "Strategy A: Breakout + High Volume (Buy Only)",
        "Strategy B: Rising Trendline Break (Sell Only)",
    ],
    help="Choose which rule set places BUY (green) and SELL (red) markers on the chart.",
)

# Generate deterministic mock candles & run backtest
df = generate_mock_ohlcv(num_candles=600, start_price=60000.0, seed=42, timeframe="4h")
closed_trades, _ = run_backtest(df=df, initial_balance=10000.0, risk_per_trade_usd=100.0)

if "Strategy A:" in strategy_choice:
    visible_trades = [t for t in closed_trades if "Strategy A" in t["strategy"]]
elif "Strategy B:" in strategy_choice:
    visible_trades = [t for t in closed_trades if "Strategy B" in t["strategy"]]
else:
    visible_trades = closed_trades

# --- 2. Simple Chart with Mock Signals ---
fig = go.Figure(
    data=[
        go.Candlestick(
            x=df["timestamp"],
            open=df["open"],
            high=df["high"],
            low=df["low"],
            close=df["close"],
            name="Mock BTC/USDT",
        )
    ]
)

buys = [t for t in visible_trades if t["side"] == "LONG"]
sells = [t for t in visible_trades if t["side"] == "SHORT"]

if buys:
    fig.add_trace(
        go.Scatter(
            x=[t["entry_time"] for t in buys],
            y=[t["entry_price"] for t in buys],
            mode="markers+text",
            text=["BUY" for _ in buys],
            textposition="bottom center",
            marker=dict(symbol="triangle-up", size=12, color="#16a34a"),
            name="BUY Signal",
        )
    )

if sells:
    fig.add_trace(
        go.Scatter(
            x=[t["entry_time"] for t in sells],
            y=[t["entry_price"] for t in sells],
            mode="markers+text",
            text=["SELL" for _ in sells],
            textposition="top center",
            marker=dict(symbol="triangle-down", size=12, color="#dc2626"),
            name="SELL Signal",
        )
    )

fig.update_layout(height=420, xaxis_rangeslider_visible=False, margin=dict(l=20, r=20, t=30, b=20))
st.plotly_chart(fig, use_container_width=True)

# --- 3. Beginner Risk Management Calculator ---
st.subheader("2. Risk & Leverage Safety Calculator")
col_in, col_out = st.columns([1, 1.3], gap="large")

latest_price = float(df["close"].iloc[-1])

with col_in:
    side_label = st.radio(
        "Trade Direction",
        options=["BUY (Long — Price Up)", "SELL (Short — Price Down)"],
        help="Pick BUY if you expect prices to rise, or SELL if you expect prices to drop.",
    )
    side = "LONG" if side_label.startswith("BUY") else "SHORT"

    trade_amount = st.number_input(
        "Total Trade Amount ($)",
        min_value=10.0,
        value=5000.0,
        step=100.0,
        help="Total size of the trade you want to open. Your cash deposit = Trade Amount / Leverage.",
    )

    leverage = st.slider(
        "Leverage (Borrowed Power)",
        min_value=1,
        max_value=25,
        value=5,
        help="Multiplier that lets a small deposit control a bigger trade. Higher leverage = closer liquidation!",
    )

    entry_price = st.number_input(
        "Entry Price ($)",
        min_value=1.0,
        value=round(latest_price, 2),
        step=50.0,
        help="The price where your trade opens.",
    )

    default_sl = round(entry_price * (0.98 if side == "LONG" else 1.02), 2)
    stop_loss_price = st.number_input(
        "Stop-Loss Price ($)",
        min_value=1.0,
        value=default_sl,
        step=50.0,
        help="Your automatic safety exit price if the market moves against you.",
    )

with col_out:
    res = calculate_trade_risk(
        trade_amount=trade_amount,
        leverage=leverage,
        entry_price=entry_price,
        stop_loss_price=stop_loss_price,
        side=side,
        account_balance=10000.0,
    )

    if not res["valid"]:
        st.error(res["error"])
    else:
        if res["sl_beyond_liquidation"]:
            st.error(
                f"DANGER: Your Stop-Loss (\${stop_loss_price:,.2f}) is BEYOND your Liquidation Price "
                f"(\${res['liquidation_price']:,.2f})! The exchange will wipe out your entire deposit "
                f"before your Stop-Loss ever triggers. Lower your leverage or tighten your Stop-Loss."
            )
        else:
            st.success(
                f"SAFE SETUP: Your Stop-Loss triggers before your Liquidation Price "
                f"(\${res['liquidation_price']:,.2f})."
            )

        m1, m2 = st.columns(2)
        m1.metric(
            label="Position Size (Units)",
            value=f"{res['position_size']:.4f} BTC",
            help="Exact quantity of coins/contracts you control.",
        )
        m2.metric(
            label="Required Margin (Green = Deposit)",
            value=f"\${res['required_margin']:,.2f}",
            help="Your real cash locked as collateral for this trade.",
        )

        m3, m4 = st.columns(2)
        m3.metric(
            label="Maximum Loss (Red = Risk)",
            value=f"-\${res['max_loss_usd']:,.2f}",
            delta=f"-{res['max_loss_pct_margin']:.1f}% of deposit",
            delta_color="inverse",
            help="Money lost if price hits your Stop-Loss (or 100% of deposit if liquidated).",
        )
        m4.metric(
            label="Estimated Liquidation Price",
            value="None (1x)" if leverage == 1 else f"\${res['liquidation_price']:,.2f}",
            help="Danger price where your deposit hits zero and the exchange closes your trade.",
        )`,
  },
];
