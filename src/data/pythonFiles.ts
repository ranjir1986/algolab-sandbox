export interface PythonFileSpec {
  filename: string;
  summary: string;
  code: string;
}

export const PYTHON_FILES: PythonFileSpec[] = [
  {
    filename: 'requirements.txt',
    summary: 'Lists the Python libraries for backtesting, live Market Context fetching, and Streamlit.',
    code: `streamlit
plotly
pandas
numpy
matplotlib
requests`,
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
    filename: 'streamlit_app.py',
    summary: 'Tabbed beginner dashboard with Market Context (breadcrumbs, cards, stale cache badges), Backtest & Signals, and Risk Calculator.',
    code: `"""
streamlit_app.py
AlgoLab Sandbox — Beginner Trading Dashboard with 3 Clean Top-Level Tabs:
  1. Market Context (Live weather check: Momentum, ETF Flow, Fear & Greed, News)
  2. Backtest & Signals (Mock candle chart + strategy dropdown + trade log)
  3. Risk Calculator (Position size, max loss, liquidation safety guard)

Run with: streamlit run streamlit_app.py
"""

import pandas as pd
import plotly.graph_objects as go
import streamlit as st
from backtest import run_backtest
from data_fetchers import fetch_all_market_context
from data_generator import generate_mock_ohlcv
from risk_calculator import calculate_trade_risk

st.set_page_config(page_title="AlgoLab Sandbox — Beginner Dashboard", layout="wide")

# Top Educational Disclaimer (Required)
st.warning(
    "DISCLAIMER: This is an educational mock-up only. Not financial advice. "
    "Trading with leverage carries high risk of loss."
)

st.title("AlgoLab Sandbox")
st.caption("Learn step-by-step: 1) Check Market Context -> 2) Inspect Signals -> 3) Check Risk Math.")

# Load Market Context once per session (and only re-fetch when the user clicks Refresh)
if "market_context" not in st.session_state:
    with st.spinner("Loading live Market Context panels..."):
        st.session_state["market_context"] = fetch_all_market_context()

# Top-level tabs prevent one giant scrolling page
tab_context, tab_backtest, tab_risk = st.tabs(
    ["1. Market Context", "2. Backtest & Signals", "3. Risk Calculator"]
)


def _render_freshness(panel: dict) -> None:
    """Show clear timestamp, source name, and yellow Stale warning if cached."""
    if panel.get("status") == "live":
        st.caption(f"🟢 **LIVE** · Data source: {panel['source']} · Last updated: {panel['timestamp']}")
    else:
        st.warning(
            f"⚠️ **Stale — last good value from {panel['timestamp']}** "
            f"(Data source: {panel['source']})"
        )


# ==============================================================================
# TAB 1: MARKET CONTEXT
# ==============================================================================
with tab_context:
    st.markdown("**Breadcrumb:** \`Home > Market Context\`")

    head_col, btn_col = st.columns([3, 1])
    with head_col:
        st.subheader("Check Today's Market Weather Before Trusting Any Signal")
        st.write("A strategy signal works much better when the big market mood agrees with it.")
    with btn_col:
        if st.button("🔄 Refresh all data", use_container_width=True):
            with st.spinner("Refreshing live feeds (respecting rate limits)..."):
                st.session_state["market_context"] = fetch_all_market_context()

    ctx = st.session_state["market_context"]

    # Row 1 (2-column responsive layout — stacks automatically on mobile)
    col1, col2 = st.columns(2, gap="medium")

    with col1:
        with st.container(border=True):
            st.markdown("\`Home > Market Context > Daily Momentum & Bias\`")
            st.markdown("### 1. Daily Momentum & Bias")
            mom_panel = ctx["momentum"]
            rows = mom_panel["value"]
            if rows:
                bull_count = sum(1 for r in rows if r["verdict"] == "Buy Bias")
                st.metric("Watchlist Trend Health", f"{bull_count} / {len(rows)} Bullish")
                st.write(
                    "Checks whether today's price is higher than 5 days ago (5d ROC) "
                    "and sitting above its 20-day average."
                )
                for r in rows:
                    icon = "🟢 📈" if r["verdict"] == "Buy Bias" else "🔴 📉" if r["verdict"] == "Sell Bias" else "⚪ ➖"
                    st.write(
                        f"**{r['symbol']}** ({r['currency']}{r['price']:,.2f}) · "
                        f"5d ROC: \`{r['roc_5d_pct']:+.2f}%\` · vs 20d Avg: \`{r['bias_vs_sma20_pct']:+.2f}%\` -> "
                        f"{icon} **{r['verdict']}**"
                    )
            else:
                st.info("No watchlist data available yet.")
            _render_freshness(mom_panel)

    with col2:
        with st.container(border=True):
            st.markdown("\`Home > Market Context > ETF Flow\`")
            st.markdown("### 2. Spot BTC & ETH ETF Activity")
            etf_panel = ctx["etf_flow"]
            etf_val = etf_panel["value"]
            btc_m = etf_val["btc_flow_musd"]
            eth_m = etf_val["eth_flow_musd"]
            flow_word = "🟢 Bullish Inflow / Demand" if btc_m >= 0 else "🔴 Bearish Outflow / Headwind"

            m_btc, m_eth = st.columns(2)
            m_btc.metric("Spot BTC ETF Est.", f"\${btc_m:+.1f}M", delta=flow_word)
            m_eth.metric("Spot ETH ETF Est.", f"\${eth_m:+.1f}M", delta=f"Date: {etf_val['flow_date']}")
            st.write(etf_val["summary"])
            _render_freshness(etf_panel)

    # Row 2 (2-column responsive layout)
    col3, col4 = st.columns(2, gap="medium")

    with col3:
        with st.container(border=True):
            st.markdown("\`Home > Market Context > Fear & Greed Index\`")
            st.markdown("### 3. Fear & Greed Index")
            fng_panel = ctx["fear_greed"]
            fng = fng_panel["value"]
            score = int(fng["score"])
            mood_tag = (
                "🔴 Fear / Panic" if score <= 35 else "🟢 Greed / Excitement" if score >= 65 else "⚪ Neutral Mood"
            )
            st.metric("Current Score (0-100)", f"{score} / 100 — {fng['label']}", delta=mood_tag)
            st.progress(max(0, min(100, score)))
            st.write(fng["meaning"])
            _render_freshness(fng_panel)

    with col4:
        with st.container(border=True):
            st.markdown("\`Home > Market Context > Major News Events\`")
            st.markdown("### 4. Major News & Macro Events")
            news_panel = ctx["news_events"]
            news_items = news_panel["value"]
            if news_items:
                for item in news_items:
                    st.markdown(f"**{item['date']}** · *{item['source']}* — {item['title']}")
                    st.caption(f"Why it matters: {item['why_it_matters']}")
            else:
                st.info("No headlines loaded yet. Try Refresh all data.")
            _render_freshness(news_panel)

    # Card 5: Data Freshness & Summary Status
    with st.container(border=True):
        st.markdown("\`Home > Market Context > Data Freshness Summary\`")
        st.markdown("### 5. Data Freshness & Pre-Trade Checklist")
        statuses = [ctx["momentum"], ctx["etf_flow"], ctx["fear_greed"], ctx["news_events"]]
        live_cnt = sum(1 for p in statuses if p.get("status") == "live")
        st.write(
            f"**{live_cnt} of 4 live feeds healthy.** If any website fails or rate-limits you, "
            "this panel safely falls back to \`market_context_cache.json\` with a yellow Stale warning."
        )


# ==============================================================================
# TAB 2: BACKTEST & SIGNALS
# ==============================================================================
with tab_backtest:
    st.markdown("**Breadcrumb:** \`Home > Backtest & Signals\`")
    strategy_choice = st.selectbox(
        "Pick a Trading Strategy",
        options=[
            "Both Strategies (Breakout Buy + Trendline Sell)",
            "Strategy A: Breakout + High Volume (Buy Only)",
            "Strategy B: Rising Trendline Break (Sell Only)",
        ],
        help="Choose which rule set places BUY (green) and SELL (red) markers on the chart.",
    )

    df = generate_mock_ohlcv(num_candles=600, start_price=60000.0, seed=42, timeframe="4h")
    closed_trades, _ = run_backtest(df=df, initial_balance=10000.0, risk_per_trade_usd=100.0)

    if "Strategy A:" in strategy_choice:
        visible_trades = [t for t in closed_trades if "Strategy A" in t["strategy"]]
    elif "Strategy B:" in strategy_choice:
        visible_trades = [t for t in closed_trades if "Strategy B" in t["strategy"]]
    else:
        visible_trades = closed_trades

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

    st.subheader("Per-Trade Log")
    if visible_trades:
        st.dataframe(pd.DataFrame(visible_trades), use_container_width=True)
    else:
        st.info("No trades triggered for this filter.")


# ==============================================================================
# TAB 3: RISK CALCULATOR
# ==============================================================================
with tab_risk:
    st.markdown("**Breadcrumb:** \`Home > Risk Calculator\`")
    st.subheader("Risk & Leverage Safety Calculator")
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
                    f"(\${res['liquidation_price']:,.2f})! Lower leverage or tighten Stop-Loss."
                )
            else:
                st.success(
                    f"SAFE SETUP: Your Stop-Loss triggers before Liquidation (\${res['liquidation_price']:,.2f})."
                )
            m1, m2 = st.columns(2)
            m1.metric("Position Size (Units)", f"{res['position_size']:.4f} BTC")
            m2.metric("Required Margin (Deposit)", f"\${res['required_margin']:,.2f}")
            m3, m4 = st.columns(2)
            m3.metric(
                "Maximum Loss",
                f"-\${res['max_loss_usd']:,.2f}",
                delta=f"-{res['max_loss_pct_margin']:.1f}% of deposit",
                delta_color="inverse",
            )
            m4.metric(
                "Estimated Liquidation Price",
                "None (1x)" if leverage == 1 else f"\${res['liquidation_price']:,.2f}",
            )`,
  },
];
