import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { TradeRecord } from '../engine/backtestEngine';

interface RiskCalculatorProps {
  currencySymbol: string;
  currencyCode: string;
  symbolLabel: string;
  accountBalance: number;
  defaultEntryPrice: number;
  selectedTrade: TradeRecord | null;
}

const MAINTENANCE_BUFFER = 0.005; // 0.5% exchange maintenance margin buffer

export const RiskCalculator: React.FC<RiskCalculatorProps> = ({
  currencySymbol,
  currencyCode,
  symbolLabel,
  accountBalance,
  defaultEntryPrice,
  selectedTrade,
}) => {
  const defaultTradeValue = currencyCode === 'INR' ? 50000 : 5000;
  const [side, setSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [tradeAmount, setTradeAmount] = useState<string>(String(defaultTradeValue));
  const [leverage, setLeverage] = useState<number>(5);
  const [entryPriceStr, setEntryPriceStr] = useState<string>(
    String(Math.round(defaultEntryPrice * 100) / 100),
  );
  const [stopLossStr, setStopLossStr] = useState<string>(
    String(Math.round(defaultEntryPrice * 0.98 * 100) / 100),
  );

  // Sync defaults when user switches market tabs
  useEffect(() => {
    const newDefaultAmt = currencyCode === 'INR' ? 50000 : 5000;
    const roundedEntry = Math.round(defaultEntryPrice * 100) / 100;
    const roundedSl = Math.round(defaultEntryPrice * 0.98 * 100) / 100;
    setSide('LONG');
    setTradeAmount(String(newDefaultAmt));
    setEntryPriceStr(String(roundedEntry));
    setStopLossStr(String(roundedSl));
  }, [currencyCode, defaultEntryPrice, symbolLabel]);

  const handleLoadFromTrade = () => {
    if (!selectedTrade) return;
    setSide(selectedTrade.side);
    setEntryPriceStr(String(selectedTrade.entryPrice));
    setStopLossStr(String(selectedTrade.stopLoss));
  };

  const calc = useMemo(() => {
    const amount = Number(tradeAmount);
    const entry = Number(entryPriceStr);
    const sl = Number(stopLossStr);
    const lev = Math.max(1, Number(leverage));

    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(entry) || entry <= 0) {
      return { valid: false as const, error: 'Enter a positive trade amount and entry price.' };
    }
    if (!Number.isFinite(sl) || sl <= 0) {
      return { valid: false as const, error: 'Enter a valid positive stop-loss price.' };
    }
    if (side === 'LONG' && sl >= entry) {
      return {
        valid: false as const,
        error: 'For a BUY (Long) trade, your Stop-Loss must be BELOW your Entry Price.',
      };
    }
    if (side === 'SHORT' && sl <= entry) {
      return {
        valid: false as const,
        error: 'For a SELL (Short) trade, your Stop-Loss must be ABOVE your Entry Price.',
      };
    }

    const positionUnits = amount / entry;
    const requiredMargin = amount / lev;
    const slDistance = Math.abs(entry - sl);
    const maxLossDollars = positionUnits * slDistance;
    const maxLossPctOfMargin = (maxLossDollars / requiredMargin) * 100;
    const maxLossPctOfAccount =
      accountBalance > 0 ? (maxLossDollars / accountBalance) * 100 : 0;

    // Isolated margin liquidation estimate
    const liquidationPrice =
      side === 'LONG'
        ? lev === 1
          ? 0
          : Math.max(0, entry * (1 - 1 / lev + MAINTENANCE_BUFFER))
        : entry * (1 + 1 / lev - MAINTENANCE_BUFFER);

    const isStopBeyondLiquidation =
      side === 'LONG'
        ? lev > 1 && sl <= liquidationPrice
        : sl >= liquidationPrice;

    const effectiveLossIfLiquidated = isStopBeyondLiquidation
      ? requiredMargin
      : maxLossDollars;

    const isHighAccountRisk = maxLossPctOfAccount > 5;

    return {
      valid: true as const,
      positionUnits,
      requiredMargin,
      maxLossDollars,
      maxLossPctOfMargin,
      maxLossPctOfAccount,
      liquidationPrice,
      isStopBeyondLiquidation,
      effectiveLossIfLiquidated,
      isHighAccountRisk,
      entry,
      sl,
      lev,
    };
  }, [tradeAmount, entryPriceStr, stopLossStr, leverage, side, accountBalance]);

  return (
    <section
      id="risk-calculator"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Beginner Risk &amp; Leverage Calculator
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Check how much money you could lose and your forced liquidation danger price <em>before</em> you ever open a trade.
          </p>
        </div>

        {selectedTrade && (
          <button
            type="button"
            onClick={handleLoadFromTrade}
            className="px-3.5 py-2 text-xs font-medium bg-sky-50 border border-sky-200 text-sky-800 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0"
          >
            Load Trade #{selectedTrade.id} ({selectedTrade.side === 'LONG' ? 'BUY' : 'SELL'} @{' '}
            {currencySymbol}
            {selectedTrade.entryPrice.toLocaleString()})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Inputs Column */}
        <div className="lg:col-span-5 space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
          {/* Direction Toggle */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-800">
                1. Trade Direction
              </label>
              <span
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-help"
                title="BUY (Long) profits if price goes UP. SELL (Short) profits if price goes DOWN."
              >
                <Info className="w-3 h-3" />
                What is Long vs Short?
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSide('LONG');
                  const e = Number(entryPriceStr);
                  if (Number.isFinite(e) && e > 0) {
                    setStopLossStr(String(Math.round(e * 0.98 * 100) / 100));
                  }
                }}
                className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  side === 'LONG'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                BUY (Long — Price Up)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSide('SHORT');
                  const e = Number(entryPriceStr);
                  if (Number.isFinite(e) && e > 0) {
                    setStopLossStr(String(Math.round(e * 1.02 * 100) / 100));
                  }
                }}
                className={`py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  side === 'SHORT'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                SELL (Short — Price Down)
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Pick BUY if you think price will rise, or SELL if you think price will fall.
            </p>
          </div>

          {/* Trade Amount */}
          <div>
            <label
              htmlFor="rc-amount"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              2. Total Trade Amount ({currencyCode})
            </label>
            <input
              id="rc-amount"
              type="number"
              min={1}
              step="any"
              value={tradeAmount}
              onChange={(e) => setTradeAmount(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Total size of the trade you want to open (e.g., {currencySymbol}5,000 worth of {symbolLabel}). Your cash deposit = Trade Amount ÷ Leverage.
            </p>
          </div>

          {/* Leverage */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="rc-leverage"
                className="text-xs font-semibold text-slate-800"
              >
                3. Leverage Multiplier
              </label>
              <span
                className={`text-xs font-mono font-bold ${
                  leverage >= 10 ? 'text-rose-700' : leverage >= 5 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {leverage}x
              </span>
            </div>
            <input
              id="rc-leverage"
              type="range"
              min={1}
              max={25}
              step={1}
              value={leverage}
              onChange={(e) => setLeverage(Number(e.target.value))}
              className="w-full accent-sky-700"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>1x (Safe Spot)</span>
              <span>5x</span>
              <span>10x</span>
              <span>25x (Danger)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Multiplier that borrows extra buying power. Higher leverage shrinks your safety cushion before liquidation.
            </p>
          </div>

          {/* Entry & Stop-Loss */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="rc-entry"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                4. Entry Price ({currencySymbol})
              </label>
              <input
                id="rc-entry"
                type="number"
                min={0.01}
                step="any"
                value={entryPriceStr}
                onChange={(e) => setEntryPriceStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                The price where your trade opens.
              </p>
            </div>

            <div>
              <label
                htmlFor="rc-sl"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                5. Stop-Loss Price ({currencySymbol})
              </label>
              <input
                id="rc-sl"
                type="number"
                min={0.01}
                step="any"
                value={stopLossStr}
                onChange={(e) => setStopLossStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Safety exit price if price moves against you.
              </p>
            </div>
          </div>
        </div>

        {/* Right Calculated Results Column */}
        <div className="lg:col-span-7 space-y-4">
          {!calc.valid ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{calc.error}</span>
            </div>
          ) : (
            <>
              {/* CRITICAL LIQUIDATION WARNING OR SAFE BANNER */}
              {calc.isStopBeyondLiquidation ? (
                <div className="p-4 bg-rose-50 border-2 border-rose-500 rounded-xl text-rose-900 space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-sm text-rose-800">
                    <ShieldAlert className="w-5 h-5 shrink-0 text-rose-600" />
                    DANGER: Stop-Loss is BEYOND Liquidation Price!
                  </div>
                  <p className="text-xs leading-relaxed">
                    Your Stop-Loss ({currencySymbol}
                    {calc.sl.toLocaleString()}) will <strong>never trigger</strong> because the exchange will forcibly liquidate you first at{' '}
                    <strong className="font-mono">
                      {currencySymbol}
                      {calc.liquidationPrice.toLocaleString(undefined, {
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                    , wiping out your entire {currencySymbol}
                    {calc.requiredMargin.toLocaleString(undefined, {
                      maximumFractionDigits: 2,
                    })}{' '}
                    margin deposit.{' '}
                    <strong>Fix:</strong> Move your Stop-Loss closer to your Entry Price or lower your Leverage.
                  </p>
                </div>
              ) : (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <strong className="text-emerald-800">Safe Stop-Loss Placement:</strong>{' '}
                    Your Stop-Loss ({currencySymbol}
                    {calc.sl.toLocaleString()}) closes the trade{' '}
                    <strong>before</strong> the liquidation price (
                    {calc.lev === 1
                      ? 'No forced liquidation at 1x'
                      : `${currencySymbol}${calc.liquidationPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                    ), protecting your remaining cash.
                  </div>
                </div>
              )}

              {calc.isHighAccountRisk && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    <strong>High Account Risk:</strong> You are risking{' '}
                    <strong>{calc.maxLossPctOfAccount.toFixed(1)}%</strong> of your {currencySymbol}
                    {accountBalance.toLocaleString()} account on one trade. Beginners are safest risking 1% to 2% per trade.
                  </span>
                </div>
              )}

              {/* 4 Metric Output Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Position Size */}
                <div className="border border-slate-200 rounded-xl p-4 bg-white">
                  <p className="text-xs font-medium text-slate-500">
                    Position Size (Contracts / Units)
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {calc.positionUnits < 1
                      ? calc.positionUnits.toFixed(4)
                      : calc.positionUnits.toFixed(2)}{' '}
                    <span className="text-sm font-normal text-slate-500">units</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Exact quantity of {symbolLabel} you control (Trade Amount ÷ Entry Price).
                  </p>
                </div>

                {/* Required Margin */}
                <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4">
                  <p className="text-xs font-medium text-emerald-800">
                    Required Margin (Your Deposit)
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {currencySymbol}
                    {calc.requiredMargin.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Cash locked from your wallet to hold this {calc.lev}x trade (Trade Amount ÷ {calc.lev}).
                  </p>
                </div>

                {/* Maximum Loss */}
                <div className="border border-rose-200 bg-rose-50/40 rounded-xl p-4">
                  <p className="text-xs font-medium text-rose-800">
                    Maximum Loss at Stop-Loss
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1">
                    -{currencySymbol}
                    {calc.effectiveLossIfLiquidated.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </p>
                  <p className="text-[11px] font-mono text-rose-700 mt-0.5 tabular-nums">
                    {calc.isStopBeyondLiquidation
                      ? '100.0% of margin wiped out (liquidated)'
                      : `${calc.maxLossPctOfMargin.toFixed(1)}% of deposit · ${calc.maxLossPctOfAccount.toFixed(2)}% of total account`}
                  </p>
                </div>

                {/* Estimated Liquidation Price */}
                <div
                  className={`border rounded-xl p-4 ${
                    calc.isStopBeyondLiquidation
                      ? 'border-rose-400 bg-rose-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <p className="text-xs font-medium text-slate-600">
                    Estimated Liquidation Price
                  </p>
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                      calc.isStopBeyondLiquidation ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {calc.lev === 1
                      ? 'None (1x Spot)'
                      : `${currencySymbol}${calc.liquidationPrice.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Price where your {currencySymbol}
                    {calc.requiredMargin.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })}{' '}
                    deposit runs out and the exchange force-closes your trade.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
