import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  CandlestickChart,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import type { PricePoint, StockDataResponse } from "../types/fundamental";
import { formatPrice } from "../utils/formatters";

interface TradingViewChartTabProps {
  activeStock: StockDataResponse | null;
  priceHistory: PricePoint[];
  darkMode: boolean;
  onSelectSymbolForApp?: (symbol: string) => void;
}

interface IndicatorOption {
  id: string;
  label: string;
  category: "TREND" | "MOMENTUM" | "VOLATILITY" | "VOLUME";
  description: string;
}

const INDICATOR_CATALOG: IndicatorOption[] = [
  { id: "STD;SMA", label: "SMA (Simple MA)", category: "TREND", description: "Rata-rata bergerak sederhana" },
  { id: "STD;EMA", label: "EMA (Exponential MA)", category: "TREND", description: "Rata-rata bergerak eksponensial" },
  { id: "STD;WMA", label: "WMA (Weighted MA)", category: "TREND", description: "Rata-rata bergerak tertimbang" },
  { id: "STD;Bollinger_Bands", label: "Bollinger Bands", category: "VOLATILITY", description: "Pita volatilitas standar deviasi" },
  { id: "STD;VWAP", label: "VWAP", category: "VOLUME", description: "Volume Weighted Average Price" },
  { id: "STD;Ichimoku", label: "Ichimoku Cloud", category: "TREND", description: "Awan tren & support/resistance" },
  { id: "STD;Parabolic_SAR", label: "Parabolic SAR", category: "TREND", description: "Titik pembalikan tren (Stop & Reverse)" },
  { id: "STD;Supertrend", label: "Supertrend", category: "TREND", description: "Detektor arah tren ATR" },
  { id: "STD;RSI", label: "RSI (14)", category: "MOMENTUM", description: "Indeks kekuatan relatif jenuh beli/jual" },
  { id: "STD;MACD", label: "MACD", category: "MOMENTUM", description: "Konvergensi/divergensi rata-rata bergerak" },
  { id: "STD;Stochastic", label: "Stochastic", category: "MOMENTUM", description: "Osilator momentum %K & %D" },
  { id: "STD;Stochastic_RSI", label: "Stochastic RSI", category: "MOMENTUM", description: "Kombinasi sensitif RSI & Stochastic" },
  { id: "STD;CCI", label: "CCI", category: "MOMENTUM", description: "Commodity Channel Index" },
  { id: "STD;Williams_R", label: "Williams %R", category: "MOMENTUM", description: "Osilator overbought/oversold cepat" },
  { id: "STD;ADX", label: "ADX", category: "TREND", description: "Kekuatan tren (Average Directional Index)" },
  { id: "STD;ATR", label: "ATR", category: "VOLATILITY", description: "Average True Range (volatilitas harga)" },
  { id: "STD;MFI", label: "MFI (Money Flow)", category: "VOLUME", description: "RSI berbasis volume arus uang" },
  { id: "STD;OBV", label: "OBV (On Balance Vol)", category: "VOLUME", description: "Akumulasi/distribusi volume kumulatif" },
];

const INDICATOR_PRESETS: Array<{ id: string; label: string; studies: string[] }> = [
  { id: "default", label: "Standar (EMA + RSI + MACD)", studies: ["STD;EMA", "STD;RSI", "STD;MACD"] },
  { id: "trend", label: "Trend Following", studies: ["STD;SMA", "STD;EMA", "STD;Ichimoku", "STD;ADX"] },
  { id: "swing", label: "Swing Bollinger + Stoch", studies: ["STD;Bollinger_Bands", "STD;RSI", "STD;Stochastic"] },
  { id: "intraday", label: "Intraday VWAP + Supertrend", studies: ["STD;VWAP", "STD;Supertrend", "STD;ATR"] },
  { id: "volume", label: "Arus Dana (OBV + MFI)", studies: ["STD;EMA", "STD;OBV", "STD;MFI"] },
  { id: "clean", label: "Chart Bersih", studies: [] },
];

const INTERVAL_OPTIONS = [
  { id: "1", label: "1m" },
  { id: "5", label: "5m" },
  { id: "15", label: "15m" },
  { id: "60", label: "1H" },
  { id: "240", label: "4H" },
  { id: "D", label: "1D" },
  { id: "W", label: "1W" },
  { id: "M", label: "1M" },
];

const CHART_STYLE_OPTIONS = [
  { id: "1", label: "Candlestick" },
  { id: "9", label: "Hollow Candles" },
  { id: "8", label: "Heikin Ashi" },
  { id: "0", label: "Bars (OHLC)" },
  { id: "2", label: "Line" },
  { id: "3", label: "Area" },
];

const QUICK_SYMBOLS = [
  { tv: "IDX:COMPOSITE", label: "IHSG" },
  { tv: "IDX:LQ45", label: "LQ45" },
  { tv: "IDX:BBCA", label: "BBCA" },
  { tv: "IDX:BBRI", label: "BBRI" },
  { tv: "IDX:BMRI", label: "BMRI" },
  { tv: "IDX:TLKM", label: "TLKM" },
  { tv: "NASDAQ:AAPL", label: "AAPL" },
  { tv: "NASDAQ:NVDA", label: "NVDA" },
  { tv: "FX_IDC:USDIDR", label: "USD/IDR" },
  { tv: "TVC:GOLD", label: "Emas" },
];

export function toTradingViewSymbol(rawSymbol: string, exchangeHint?: string): string {
  const clean = rawSymbol.trim().toUpperCase();
  if (!clean) return "IDX:COMPOSITE";
  if (clean.includes(":")) return clean;
  if (clean === "^JKSE") return "IDX:COMPOSITE";
  if (clean === "^JKLQ45") return "IDX:LQ45";
  if (clean === "USDIDR=X") return "FX_IDC:USDIDR";
  if (clean === "GC=F") return "TVC:GOLD";
  if (clean === "CL=F") return "TVC:USOIL";
  if (clean.endsWith(".JK")) {
    return `IDX:${clean.slice(0, -3)}`;
  }
  if (exchangeHint) {
    const ex = exchangeHint.toUpperCase();
    if (ex.includes("NMS") || ex.includes("NAS")) return `NASDAQ:${clean}`;
    if (ex.includes("NYQ") || ex.includes("NYSE")) return `NYSE:${clean}`;
  }
  return clean;
}

function calcSma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

function calcEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function calcRsi(values: number[], period = 14): number | null {
  if (values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export const TradingViewChartTab: React.FC<TradingViewChartTabProps> = ({
  activeStock,
  priceHistory,
  darkMode,
  onSelectSymbolForApp,
}) => {
  const defaultTvSymbol = activeStock
    ? toTradingViewSymbol(activeStock.symbol, activeStock.exchange)
    : "IDX:COMPOSITE";

  const [tvSymbol, setTvSymbol] = useState<string>(defaultTvSymbol);
  const [symbolInput, setSymbolInput] = useState<string>(defaultTvSymbol);
  const [interval, setInterval] = useState<string>("D");
  const [chartStyle, setChartStyle] = useState<string>("1");
  const [selectedStudies, setSelectedStudies] = useState<string[]>([
    "STD;EMA",
    "STD;RSI",
    "STD;MACD",
  ]);
  const [categoryFilter, setCategoryFilter] = useState<
    "ALL" | "TREND" | "MOMENTUM" | "VOLATILITY" | "VOLUME"
  >("ALL");
  const [showIndicatorDrawer, setShowIndicatorDrawer] = useState(false);
  const [showDetailsPanel, setShowDetailsPanel] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  // Sync chart symbol whenever user selects a new stock from sidebar/watchlist
  useEffect(() => {
    if (activeStock) {
      const nextTv = toTradingViewSymbol(activeStock.symbol, activeStock.exchange);
      setTvSymbol(nextTv);
      setSymbolInput(nextTv);
    }
  }, [activeStock]);

  // Mount / re-mount TradingView Advanced Real-Time Chart Widget
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    host.innerHTML = "";
    const widgetDiv = document.createElement("div");
    widgetDiv.className = "tradingview-widget-container__widget";
    widgetDiv.style.height = "100%";
    widgetDiv.style.width = "100%";
    host.appendChild(widgetDiv);

    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.type = "text/javascript";
    script.async = true;

    const widgetConfig = {
      autosize: true,
      symbol: tvSymbol,
      interval,
      timezone: "Asia/Jakarta",
      theme: darkMode ? "dark" : "light",
      style: chartStyle,
      locale: "id",
      enable_publishing: false,
      allow_symbol_change: true,
      withdateranges: true,
      hide_top_toolbar: false,
      hide_side_toolbar: false,
      hide_legend: false,
      save_image: true,
      details: showDetailsPanel,
      hotlist: false,
      calendar: false,
      studies: selectedStudies,
      support_host: "https://www.tradingview.com",
    };

    script.textContent = JSON.stringify(widgetConfig);
    host.appendChild(script);

    return () => {
      host.innerHTML = "";
    };
  }, [tvSymbol, interval, chartStyle, darkMode, selectedStudies, showDetailsPanel, isFullscreen]);

  const handleSymbolSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = symbolInput.trim().toUpperCase();
    if (!raw) return;
    const formatted =
      !raw.includes(":") && !raw.includes(".") && /^[A-Z]{4}$/.test(raw)
        ? `IDX:${raw}`
        : toTradingViewSymbol(raw);
    setTvSymbol(formatted);
    setSymbolInput(formatted);
    if (
      onSelectSymbolForApp &&
      formatted.startsWith("IDX:") &&
      formatted !== "IDX:COMPOSITE" &&
      formatted !== "IDX:LQ45"
    ) {
      onSelectSymbolForApp(`${formatted.replace("IDX:", "")}.JK`);
    }
  };

  const handleQuickSelect = (tv: string) => {
    setTvSymbol(tv);
    setSymbolInput(tv);
    if (
      onSelectSymbolForApp &&
      tv.startsWith("IDX:") &&
      tv !== "IDX:COMPOSITE" &&
      tv !== "IDX:LQ45"
    ) {
      onSelectSymbolForApp(`${tv.replace("IDX:", "")}.JK`);
    }
  };

  const toggleStudy = (studyId: string) => {
    setSelectedStudies((prev) =>
      prev.includes(studyId) ? prev.filter((s) => s !== studyId) : [...prev, studyId]
    );
  };

  const filteredCatalog = useMemo(() => {
    if (categoryFilter === "ALL") return INDICATOR_CATALOG;
    return INDICATOR_CATALOG.filter((item) => item.category === categoryFilter);
  }, [categoryFilter]);

  const technicalSnapshot = useMemo(() => {
    const closes = priceHistory.map((p) => p.close).filter((v) => Number.isFinite(v));
    if (closes.length < 15) return null;
    const latestClose = closes[closes.length - 1];
    const sma20 = calcSma(closes, 20);
    const sma50 = calcSma(closes, 50);
    const sma200 = calcSma(closes, 200);
    const ema12Arr = calcEmaSeries(closes, 12);
    const ema26Arr = calcEmaSeries(closes, 26);
    const macdSeries = ema12Arr.map((v, i) => v - ema26Arr[i]);
    const macdSignalArr = calcEmaSeries(macdSeries, 9);
    const macd = macdSeries[macdSeries.length - 1] ?? null;
    const macdSignal = macdSignalArr[macdSignalArr.length - 1] ?? null;
    const macdHist = macd !== null && macdSignal !== null ? macd - macdSignal : null;
    const rsi14 = calcRsi(closes, 14);

    let bbUpper: number | null = null;
    let bbLower: number | null = null;
    if (closes.length >= 20 && sma20 !== null) {
      const slice = closes.slice(-20);
      const variance = slice.reduce((acc, v) => acc + Math.pow(v - sma20, 2), 0) / 20;
      const sd = Math.sqrt(variance);
      bbUpper = sma20 + 2 * sd;
      bbLower = sma20 - 2 * sd;
    }

    const recent20 = closes.slice(-20);
    const high20 = Math.max(...recent20);
    const low20 = Math.min(...recent20);

    return {
      latestClose,
      sma20,
      sma50,
      sma200,
      ema12: ema12Arr[ema12Arr.length - 1] ?? null,
      ema26: ema26Arr[ema26Arr.length - 1] ?? null,
      macd,
      macdSignal,
      macdHist,
      rsi14,
      bbUpper,
      bbLower,
      high20,
      low20,
    };
  }, [priceHistory]);

  const activeCurrency = activeStock?.currency ?? "IDR";
  const matchesActiveStock =
    activeStock && toTradingViewSymbol(activeStock.symbol, activeStock.exchange) === tvSymbol;

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-50 bg-slate-50 dark:bg-[#090D16] flex flex-col p-3 gap-3"
          : "space-y-4"
      }
    >
      {/* Compact TradingView Controls Toolbar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shrink-0">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <h1 className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
              <CandlestickChart className="w-5 h-5 text-blue-600 shrink-0" />
              {tvSymbol}
            </h1>
            {matchesActiveStock && activeStock ? (
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeStock.companyName} · {activeStock.sector}
              </span>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                TradingView Chart &amp; Semua Indikator
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleSymbolSubmit} className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={symbolInput}
                  onChange={(e) => setSymbolInput(e.target.value)}
                  placeholder="IDX:BBCA / NASDAQ:NVDA"
                  className="pl-8 pr-3 py-1.5 w-44 sm:w-48 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white cursor-pointer whitespace-nowrap shrink-0"
              >
                Buka Chart
              </button>
            </form>

            <button
              type="button"
              onClick={() => setShowIndicatorDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showIndicatorDrawer
                  ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                  : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Indikator ({selectedStudies.length})
            </button>

            <button
              type="button"
              onClick={() => setShowDetailsPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showDetailsPanel
                  ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                  : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Panel Detail
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {isFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"}
            </button>
          </div>
        </div>

        {/* Quick Symbol Bar + Timeframe + Chart Type */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_SYMBOLS.map((qs) => {
              const active = tvSymbol === qs.tv;
              return (
                <button
                  key={qs.tv}
                  type="button"
                  onClick={() => handleQuickSelect(qs.tv)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {qs.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {INTERVAL_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInterval(opt.id)}
                  className={`px-2 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    interval === opt.id
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Tipe Grafik"
              value={chartStyle}
              onChange={(e) => setChartStyle(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer focus:outline-none"
            >
              {CHART_STYLE_OPTIONS.map((cs) => (
                <option key={cs.id} value={cs.id}>
                  {cs.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Collapsible Indicator Presets & Multi-Select Catalog */}
        {showIndicatorDrawer && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                  Preset Strategi:
                </span>
                {INDICATOR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedStudies(preset.studies)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {selectedStudies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedStudies([])}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Hapus Semua Indikator
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
                {[
                  { id: "ALL", label: "Semua Indikator" },
                  { id: "TREND", label: "Tren & Overlay" },
                  { id: "MOMENTUM", label: "Momentum / Osilator" },
                  { id: "VOLATILITY", label: "Volatilitas" },
                  { id: "VOLUME", label: "Volume & Aliran Dana" },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id as typeof categoryFilter)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      categoryFilter === cat.id
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Gunakan juga tombol <strong className="text-slate-700 dark:text-slate-200">fx Indikator</strong> di toolbar atas chart untuk akses 100+ indikator TradingView lainnya.
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {filteredCatalog.map((ind) => {
                const active = selectedStudies.includes(ind.id);
                return (
                  <button
                    key={ind.id}
                    type="button"
                    onClick={() => toggleStudy(ind.id)}
                    title={ind.description}
                    className={`px-2.5 py-1.5 text-left rounded-lg border text-xs transition-colors cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white border-blue-600 font-semibold"
                        : "bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    <div className="truncate">{ind.label}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Main TradingView Interactive Chart Viewport — Responsive Screen Height */}
      <section
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden ${
          isFullscreen ? "flex-1 min-h-0" : ""
        }`}
      >
        <div
          ref={containerRef}
          className="tradingview-widget-container w-full h-full"
          style={
            isFullscreen
              ? { height: "100%", width: "100%" }
              : { height: "max(720px, calc(100vh - 190px))", width: "100%" }
          }
        />
      </section>

      {/* Live Computed Technical Indicator Summary for Active Stock (hidden in fullscreen) */}
      {!isFullscreen && matchesActiveStock && technicalSnapshot && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                Ringkasan Nilai Indikator Teknikal ({activeStock?.symbol})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dihitung dari histori penutupan harian ({priceHistory.length} periode terakhir)
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Penutupan Terakhir:{" "}
              <strong className="text-slate-900 dark:text-white">
                {formatPrice(technicalSnapshot.latestClose, activeCurrency)}
              </strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Indikator</th>
                  <th className="py-2 text-right font-medium">Nilai Terkini</th>
                  <th className="py-2 text-right font-medium">Sinyal / Posisi Harga</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">SMA 20</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPrice(technicalSnapshot.sma20, activeCurrency)}
                  </td>
                  <td className="py-2.5 text-right font-medium">
                    {technicalSnapshot.sma20 === null ? (
                      <span className="text-slate-400">—</span>
                    ) : technicalSnapshot.latestClose >= technicalSnapshot.sma20 ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Bullish (Di atas SMA 20)</span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400">Bearish (Di bawah SMA 20)</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">SMA 50</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPrice(technicalSnapshot.sma50, activeCurrency)}
                  </td>
                  <td className="py-2.5 text-right font-medium">
                    {technicalSnapshot.sma50 === null ? (
                      <span className="text-slate-400">—</span>
                    ) : technicalSnapshot.latestClose >= technicalSnapshot.sma50 ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Bullish (Di atas SMA 50)</span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400">Bearish (Di bawah SMA 50)</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">EMA 12 / EMA 26</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPrice(technicalSnapshot.ema12, activeCurrency)} /{" "}
                    {formatPrice(technicalSnapshot.ema26, activeCurrency)}
                  </td>
                  <td className="py-2.5 text-right font-medium">
                    {technicalSnapshot.ema12 !== null && technicalSnapshot.ema26 !== null ? (
                      technicalSnapshot.ema12 >= technicalSnapshot.ema26 ? (
                        <span className="text-emerald-600 dark:text-emerald-400">Golden Cross (EMA12 ≥ EMA26)</span>
                      ) : (
                        <span className="text-red-600 dark:text-red-400">Death Cross (EMA12 &lt; EMA26)</span>
                      )
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">RSI (14)</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {technicalSnapshot.rsi14 !== null ? technicalSnapshot.rsi14.toFixed(2) : "—"}
                  </td>
                  <td className="py-2.5 text-right font-medium">
                    {technicalSnapshot.rsi14 === null ? (
                      "—"
                    ) : technicalSnapshot.rsi14 >= 70 ? (
                      <span className="text-amber-600 dark:text-amber-400">Overbought (≥ 70)</span>
                    ) : technicalSnapshot.rsi14 <= 30 ? (
                      <span className="text-emerald-600 dark:text-emerald-400">Oversold (≤ 30)</span>
                    ) : (
                      <span className="text-slate-600 dark:text-slate-300">Netral (30 – 70)</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">MACD (12, 26, 9)</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {technicalSnapshot.macd !== null && technicalSnapshot.macdSignal !== null
                      ? `${technicalSnapshot.macd.toFixed(2)} / Sig ${technicalSnapshot.macdSignal.toFixed(2)}`
                      : "—"}
                  </td>
                  <td className="py-2.5 text-right font-medium">
                    {technicalSnapshot.macdHist === null ? (
                      "—"
                    ) : technicalSnapshot.macdHist >= 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Momentum Positif (Hist +{technicalSnapshot.macdHist.toFixed(2)})
                      </span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400">
                        Momentum Negatif (Hist {technicalSnapshot.macdHist.toFixed(2)})
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">Bollinger Bands (20, 2)</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPrice(technicalSnapshot.bbLower, activeCurrency)} –{" "}
                    {formatPrice(technicalSnapshot.bbUpper, activeCurrency)}
                  </td>
                  <td className="py-2.5 text-right font-medium text-slate-600 dark:text-slate-300">
                    Batas Bawah – Batas Atas 20D
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">
                    Rentang Support / Resistance 20D
                  </td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPrice(technicalSnapshot.low20, activeCurrency)} –{" "}
                    {formatPrice(technicalSnapshot.high20, activeCurrency)}
                  </td>
                  <td className="py-2.5 text-right font-medium text-slate-600 dark:text-slate-300">
                    Low 20D – High 20D
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
