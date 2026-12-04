import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { PYTHON_FILES } from '../data/pythonFiles';
import {
  getCandleCountForSpan,
  HistorySpanId,
  MarketPreset,
  TimeframeId,
} from '../engine/backtestEngine';

interface PythonCodeViewerProps {
  market: MarketPreset;
  timeframe: TimeframeId;
  historySpan: HistorySpanId;
}

export const PythonCodeViewer: React.FC<PythonCodeViewerProps> = ({
  market,
  timeframe,
  historySpan,
}) => {
  const [activeFile, setActiveFile] = useState<string>(PYTHON_FILES[0].filename);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [guideTab, setGuideTab] = useState<'mac' | 'github' | 'windows'>('mac');

  const filesForMarket = useMemo(() => {
    const candleCount = getCandleCountForSpan(timeframe, historySpan);
    return PYTHON_FILES.map((file) => {
      if (file.filename === 'data_generator.py') {
        return {
          ...file,
          code: file.code
            .replace('BTC/USDT', market.symbol)
            .replace('num_candles: int = 6570', `num_candles: int = ${candleCount}`)
            .replace('start_price: float = 60000.0', `start_price: float = ${market.startPrice.toFixed(1)}`)
            .replace('timeframe: str = "4h"', `timeframe: str = "${timeframe}"`)
            .replace('bar_drift = 0.0014 * tf_scale', `bar_drift = ${market.trendDrift} * tf_scale`)
            .replace('bar_vol = 0.0055 * tf_scale', `bar_vol = ${market.volatility} * tf_scale`)
            .replace('rng.uniform(700.0 * vol_factor, 1300.0 * vol_factor)', `rng.uniform(${market.volMin.toFixed(1)} * vol_factor, ${market.volMax.toFixed(1)} * vol_factor)`),
        };
      }
      if (file.filename === 'main.py') {
        return {
          ...file,
          code: file.code
            .replace('MARKET = "indian"', `MARKET = "${market.id}"`)
            .replace('TIMEFRAME = "4h"', `TIMEFRAME = "${timeframe}"`)
            .replace('HISTORY_SPAN = "3y"', `HISTORY_SPAN = "${historySpan}"`)
            .replace('initial_balance = 10000.0', `initial_balance = ${market.initialBalance.toFixed(1)}`)
            .replace('risk_per_trade_usd = 100.0', `risk_per_trade_usd = ${market.riskPerTrade.toFixed(1)}`)
            .replace('num_candles=6570', `num_candles=${candleCount}`)
            .replace('start_price=60000.0', `start_price=${market.startPrice.toFixed(1)}`),
        };
      }
      return file;
    });
  }, [market, timeframe, historySpan]);

  const currentFile =
    filesForMarket.find((f) => f.filename === activeFile) ?? filesForMarket[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentFile.code);
      setCopiedFile(currentFile.filename);
      setTimeout(() => setCopiedFile(null), 1800);
    } catch {
      // Fallback if clipboard blocked
    }
  };

  const handleDownloadFile = () => {
    const blob = new Blob([currentFile.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFile.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section id="python-files" className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            VS Code Python Project Files ({market.symbol} Preset)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Includes the CLI backtester and beginner Streamlit dashboard ({PYTHON_FILES.length} files). Copy or download each file into one folder named <code className="text-slate-900 font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">trading_bot_sandbox</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedFile === currentFile.filename ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy File
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownloadFile}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download {currentFile.filename}
          </button>
        </div>
      </div>

      {/* File Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg mb-4">
        {PYTHON_FILES.map((file) => {
          const isActive = file.filename === currentFile.filename;
          return (
            <button
              key={file.filename}
              type="button"
              onClick={() => setActiveFile(file.filename)}
              className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {file.filename}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Code Panel */}
        <div className="lg:col-span-8 border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            <span className="font-mono font-medium text-slate-900">{currentFile.filename}</span>
            <span>{currentFile.summary}</span>
          </div>
          <pre className="p-4 bg-slate-950 text-slate-100 text-xs leading-relaxed overflow-x-auto max-h-[420px] font-mono">
            <code>{currentFile.code}</code>
          </pre>
        </div>

        {/* Local Mac, GitHub Pages HTML & Windows Terminal Steps */}
        <div className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-3">
            <Terminal className="w-4 h-4 text-sky-700" />
            Run on Mac or Host on GitHub
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg mb-3">
            {(
              [
                ['mac', 'Local Mac'],
                ['github', 'GitHub HTML'],
                ['windows', 'Windows'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setGuideTab(key)}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  guideTab === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {guideTab === 'mac' && (
            <ol className="space-y-3 text-xs text-slate-700">
              <li>
                <span className="font-semibold text-slate-900">1. Create Python box (Mac)</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  python3 -m venv venv
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">2. Activate environment</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  source venv/bin/activate
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">3. Install &amp; launch Streamlit dashboard</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  pip install -r requirements.txt{'\n'}streamlit run streamlit_app.py
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">4. Or run CLI backtest / full web UI</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  python main.py{'\n'}npm install &amp;&amp; npm run dev
                </pre>
              </li>
            </ol>
          )}

          {guideTab === 'github' && (
            <ol className="space-y-3 text-xs text-slate-700">
              <li>
                <span className="font-semibold text-slate-900">1. Build static HTML folder (`dist/`)</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  npm install{'\n'}npm run build
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">2. Push project to your GitHub repo</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  git init &amp;&amp; git add .{'\n'}git commit -m "AlgoLab sandbox"{'\n'}git push -u origin main
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">3. Publish HTML via gh-pages</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  npx gh-pages -d dist
                </pre>
              </li>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                GitHub gives you a live <code className="font-mono text-slate-700">https://username.github.io/repo/</code> HTML page! Mock mode + live Crypto work directly in static HTML; run <code className="font-mono text-slate-700">npm run dev</code> on Mac for live NSE &amp; Gold Yahoo feeds.
              </p>
            </ol>
          )}

          {guideTab === 'windows' && (
            <ol className="space-y-3 text-xs text-slate-700">
              <li>
                <span className="font-semibold text-slate-900">1. Create virtual environment</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  python -m venv venv
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">2. Activate environment</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  .\venv\Scripts\Activate.ps1
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">3. Install libraries</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  pip install -r requirements.txt
                </pre>
              </li>
              <li>
                <span className="font-semibold text-slate-900">4. Launch Streamlit or CLI backtest</span>
                <pre className="mt-1 p-2 bg-white border border-slate-200 rounded font-mono text-[11px] overflow-x-auto">
                  streamlit run streamlit_app.py
                </pre>
              </li>
            </ol>
          )}
        </div>
      </div>
    </section>
  );
};
