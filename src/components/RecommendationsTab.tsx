import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  CandlestickChart,
  Download,
  Filter,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { RecommendationsResponse, ScreenerStockItem } from "../types/fundamental";
import { IDX_SECTORS } from "../data/idxSectors";
import { safeFetchJson } from "../utils/api";
import {
  downloadCsv,
  formatCompactCurrency,
  formatPercent,
  formatPrice,
  formatRatio,
} from "../utils/formatters";

interface RecommendationsTabProps {
  watchlistSymbols: string[];
  onToggleWatchlist: (item: { symbol: string; name: string; market: string }) => void;
  onSelectStockOverview: (symbol: string) => void;
  onSelectStockChart: (symbol: string) => void;
}

type StrategyPreset =
  | "COMPOSITE"
  | "FUNDAMENTAL"
  | "DIVIDEND"
  | "TECHNICAL"
  | "OVERSOLD"
  | "SECTOR_LEADERS";

type SortKey =
  | "composite"
  | "fundamental"
  | "dividend"
  | "technical"
  | "divYield"
  | "roe"
  | "per"
  | "perf1m"
  | "marketCap";

export const RecommendationsTab: React.FC<RecommendationsTabProps> = ({
  watchlistSymbols,
  onToggleWatchlist,
  onSelectStockOverview,
  onSelectStockChart,
}) => {
  const [data, setData] = useState<RecommendationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [strategy, setStrategy] = useState<StrategyPreset>("COMPOSITE");
  const [sectorFilter, setSectorFilter] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [techFilter, setTechFilter] = useState<"ALL" | "BULLISH" | "OVERSOLD">("ALL");
  const [minLiquidityIdr, setMinLiquidityIdr] = useState<number>(1e9); // Default Rp 1 Miliar/hari
  const [minDivYield, setMinDivYield] = useState<number>(0);
  const [minRoe, setMinRoe] = useState<number>(0);
  const [maxPer, setMaxPer] = useState<number>(0); // 0 = no cap
  const [sortBy, setSortBy] = useState<SortKey>("composite");

  const idxSectorNames = useMemo(
    () => IDX_SECTORS.filter((s) => s.id !== "GLOBAL_TECH").map((s) => s.name),
    []
  );

  const loadRecommendations = useCallback(async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await safeFetchJson<RecommendationsResponse>(
        `/api/recommendations?refresh=${refresh}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat rekomendasi saham IDX.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecommendations(false);
  }, [loadRecommendations]);

  const applyPreset = (preset: StrategyPreset) => {
    setStrategy(preset);
    if (preset === "COMPOSITE") {
      setTechFilter("ALL");
      setMinDivYield(0);
      setMinRoe(0);
      setMaxPer(0);
      setMinLiquidityIdr(1e9);
      setSortBy("composite");
    } else if (preset === "FUNDAMENTAL") {
      setTechFilter("ALL");
      setMinDivYield(0);
      setMinRoe(12);
      setMaxPer(20);
      setMinLiquidityIdr(1e9);
      setSortBy("fundamental");
    } else if (preset === "DIVIDEND") {
      setTechFilter("ALL");
      setMinDivYield(4);
      setMinRoe(0);
      setMaxPer(25);
      setMinLiquidityIdr(5e8);
      setSortBy("divYield");
    } else if (preset === "TECHNICAL") {
      setTechFilter("BULLISH");
      setMinDivYield(0);
      setMinRoe(0);
      setMaxPer(0);
      setMinLiquidityIdr(1e9);
      setSortBy("technical");
    } else if (preset === "OVERSOLD") {
      setTechFilter("OVERSOLD");
      setMinDivYield(0);
      setMinRoe(8);
      setMaxPer(25);
      setMinLiquidityIdr(5e8);
      setSortBy("fundamental");
    } else if (preset === "SECTOR_LEADERS") {
      setSectorFilter("ALL");
      setTechFilter("ALL");
      setMinDivYield(0);
      setMinRoe(10);
      setMaxPer(0);
      setMinLiquidityIdr(1e9);
      setSortBy("composite");
    }
  };

  const filteredStocks = useMemo(() => {
    const all = data?.stocks ?? [];
    const q = query.trim().toLowerCase();

    let list = all.filter((s) => {
      if (sectorFilter !== "ALL" && s.idxSector !== sectorFilter) return false;
      if (q && !s.ticker.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q)) {
        return false;
      }
      if (minLiquidityIdr > 0 && s.valueTraded < minLiquidityIdr) return false;
      if (minDivYield > 0 && (s.dividendYield ?? 0) < minDivYield) return false;
      if (minRoe > 0 && (s.roe ?? -999) < minRoe) return false;
      if (maxPer > 0 && (s.peRatio === null || s.peRatio <= 0 || s.peRatio > maxPer)) {
        return false;
      }
      if (techFilter === "BULLISH") {
        if (s.techSignalLabel !== "Buy" && s.techSignalLabel !== "Strong Buy") return false;
      } else if (techFilter === "OVERSOLD") {
        if (s.rsi14 === null || s.rsi14 > 38) return false;
      }
      return true;
    });

    if (strategy === "SECTOR_LEADERS") {
      const bySector = new Map<string, ScreenerStockItem[]>();
      for (const st of list) {
        const arr = bySector.get(st.idxSector) ?? [];
        if (arr.length < 3) {
          arr.push(st);
          bySector.set(st.idxSector, arr);
        }
      }
      list = Array.from(bySector.values()).flat();
    }

    const sorted = [...list].sort((a, b) => {
      switch (sortBy) {
        case "fundamental":
          return b.fundamentalScore - a.fundamentalScore || b.compositeScore - a.compositeScore;
        case "dividend":
          return b.dividendScore - a.dividendScore || (b.dividendYield ?? 0) - (a.dividendYield ?? 0);
        case "technical":
          return b.technicalScore - a.technicalScore || (b.techRating ?? -1) - (a.techRating ?? -1);
        case "divYield":
          return (b.dividendYield ?? -1) - (a.dividendYield ?? -1);
        case "roe":
          return (b.roe ?? -999) - (a.roe ?? -999);
        case "per":
          return (a.peRatio && a.peRatio > 0 ? a.peRatio : 9999) -
            (b.peRatio && b.peRatio > 0 ? b.peRatio : 9999);
        case "perf1m":
          return (b.perf1M ?? -999) - (a.perf1M ?? -999);
        case "marketCap":
          return (b.marketCap ?? 0) - (a.marketCap ?? 0);
        default:
          return b.compositeScore - a.compositeScore;
      }
    });

    return sorted.slice(0, 60);
  }, [
    data,
    sectorFilter,
    query,
    minLiquidityIdr,
    minDivYield,
    minRoe,
    maxPer,
    techFilter,
    strategy,
    sortBy,
  ]);

  const summaryStats = useMemo(() => {
    if (filteredStocks.length === 0) {
      return { avgRoe: null, avgDivYield: null, bullishCount: 0 };
    }
    const roes = filteredStocks.map((s) => s.roe).filter((v): v is number => v !== null);
    const divs = filteredStocks
      .map((s) => s.dividendYield)
      .filter((v): v is number => v !== null && v > 0);
    const bullishCount = filteredStocks.filter(
      (s) => s.techSignalLabel === "Buy" || s.techSignalLabel === "Strong Buy"
    ).length;

    return {
      avgRoe: roes.length ? roes.reduce((a, b) => a + b, 0) / roes.length : null,
      avgDivYield: divs.length ? divs.reduce((a, b) => a + b, 0) / divs.length : null,
      bullishCount,
    };
  }, [filteredStocks]);

  const handleExportCsv = () => {
    if (filteredStocks.length === 0) return;
    const headers = [
      "Ticker",
      "Nama",
      "Sektor IDX-IC",
      "Harga",
      "Perubahan %",
      "PER",
      "PBV",
      "ROE %",
      "Div Yield %",
      "RSI 14",
      "Sinyal Teknikal",
      "Skor Komposit",
      "Alasan",
    ];
    const rows = filteredStocks.map((s) => [
      s.ticker,
      s.name,
      s.idxSector,
      s.close,
      s.changePercent,
      s.peRatio,
      s.pbvRatio,
      s.roe,
      s.dividendYield,
      s.rsi14,
      s.techSignalLabel,
      s.compositeScore,
      s.reasons.join(" | "),
    ]);
    downloadCsv(`rekomendasi_watchlist_${strategy.toLowerCase()}.csv`, headers, rows);
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-44" />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-96" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void loadRecommendations(true)}
          className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer shrink-0"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Strategy Presets */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-blue-600" />
              Rekomendasi &amp; Screener Watchlist Saham IDX
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pemindaian kuantitatif terhadap {data?.totalScanned ?? 0} emiten tercatat BEI berdasarkan 11 sektor IDX-IC, imbal hasil dividen, sinyal teknikal (RSI/MACD/MA), dan kualitas fundamental.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredStocks.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void loadRecommendations(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Segarkan Screener
            </button>
          </div>
        </div>

        {/* Preset Strategy Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          {[
            { id: "COMPOSITE", label: "Skor Komposit Terbaik" },
            { id: "FUNDAMENTAL", label: "Fundamental & Value (ROE ≥12%, PER ≤20x)" },
            { id: "DIVIDEND", label: "Dividen Tinggi (Yield ≥4%)" },
            { id: "TECHNICAL", label: "Teknikal Bullish (Buy / Strong Buy)" },
            { id: "OVERSOLD", label: "Pantauan Oversold (RSI ≤38)" },
            { id: "SECTOR_LEADERS", label: "Pemimpin Tiap Sektor IDX-IC" },
          ].map((item) => {
            const active = strategy === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => applyPreset(item.id as StrategyPreset)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-blue-600 text-white border-blue-600 font-semibold"
                    : "bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Custom Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Sektor Resmi IDX-IC
            </label>
            <div className="relative">
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
              >
                <option value="ALL">Semua 11 Sektor IDX-IC</option>
                {idxSectorNames.map((secName) => (
                  <option key={secName} value={secName}>
                    {secName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Cari Kode / Nama
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="mis. BBCA / Telkom"
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Sinyal Teknikal
            </label>
            <select
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value as typeof techFilter)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="ALL">Semua Sinyal</option>
              <option value="BULLISH">Buy &amp; Strong Buy</option>
              <option value="OVERSOLD">Oversold (RSI ≤ 38)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Filter Likuiditas Harian
            </label>
            <select
              value={minLiquidityIdr}
              onChange={(e) => setMinLiquidityIdr(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
            >
              <option value={0}>Semua (Termasuk Kurang Likuid)</option>
              <option value={5e8}>≥ Rp 500 Juta / hari</option>
              <option value={1e9}>≥ Rp 1 Miliar / hari</option>
              <option value={1e10}>≥ Rp 10 Miliar / hari (Blue Chip)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Urutkan Berdasarkan
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white cursor-pointer"
            >
              <option value="composite">Skor Komposit Tertinggi</option>
              <option value="fundamental">Skor Fundamental Tertinggi</option>
              <option value="divYield">Dividend Yield Tertinggi</option>
              <option value="technical">Skor Teknikal Tertinggi</option>
              <option value="roe">ROE Tertinggi</option>
              <option value="per">PER Termurah (Positif)</option>
              <option value="perf1m">Performa 1 Bulan</option>
              <option value="marketCap">Market Cap Terbesar</option>
            </select>
          </div>
        </div>

        {/* Numeric Threshold Sliders/Inputs */}
        <div className="flex flex-wrap items-center gap-4 pt-2 text-xs">
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            Min Div Yield (%):
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={minDivYield}
              onChange={(e) => setMinDivYield(Number(e.target.value) || 0)}
              className="w-16 px-2 py-1 font-mono text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            Min ROE (%):
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={minRoe}
              onChange={(e) => setMinRoe(Number(e.target.value) || 0)}
              className="w-16 px-2 py-1 font-mono text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            Max PER (0 = bebas):
            <input
              type="number"
              min={0}
              max={200}
              step={1}
              value={maxPer}
              onChange={(e) => setMaxPer(Number(e.target.value) || 0)}
              className="w-16 px-2 py-1 font-mono text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </label>
        </div>
      </section>

      {/* 4-column Screener KPI Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Emiten Lolos Saringan</div>
          <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {filteredStocks.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Dari {data?.totalScanned ?? 0} emiten aktif IDX
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rata-Rata ROE Watchlist</div>
          <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatPercent(summaryStats.avgRoe)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Profitabilitas modal saham terpilih
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Rata-Rata Dividend Yield</div>
          <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatPercent(summaryStats.avgDivYield)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Emiten pembagi dividen di daftar ini
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Sinyal Teknikal Bullish</div>
          <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {summaryStats.bullishCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Berstatus Buy / Strong Buy
          </div>
        </div>
      </section>

      {/* Screener Results Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 text-left font-semibold">Emiten &amp; Sektor</th>
                <th className="py-3 px-3 text-right font-semibold">Harga</th>
                <th className="py-3 px-3 text-right font-semibold">PER / PBV</th>
                <th className="py-3 px-3 text-right font-semibold">ROE</th>
                <th className="py-3 px-3 text-right font-semibold">Div Yield</th>
                <th className="py-3 px-3 text-right font-semibold">Teknikal (RSI)</th>
                <th className="py-3 px-3 text-right font-semibold">Skor</th>
                <th className="py-3 px-3 text-left font-semibold min-w-[220px]">Poin Utama</th>
                <th className="py-3 px-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredStocks.map((st) => {
                const inWatchlist = watchlistSymbols.includes(st.symbol);
                const sigCls =
                  st.techSignalLabel === "Strong Buy" || st.techSignalLabel === "Buy"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : st.techSignalLabel === "Strong Sell" || st.techSignalLabel === "Sell"
                      ? "text-red-600 dark:text-red-400"
                      : "text-slate-500 dark:text-slate-400";

                return (
                  <tr
                    key={st.symbol}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {st.ticker}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                          {st.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {st.idxSector} · Transaksi {formatCompactCurrency(st.valueTraded, "IDR")}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {formatPrice(st.close, "IDR")}
                      </div>
                      <div
                        className={`text-[11px] ${
                          (st.changePercent ?? 0) >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatPercent(st.changePercent, true)}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      <div>{formatRatio(st.peRatio)}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        PBV {formatRatio(st.pbvRatio)}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatPercent(st.roe)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatPercent(st.dividendYield)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className={`font-semibold ${sigCls}`}>{st.techSignalLabel}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        RSI {st.rsi14 !== null ? st.rsi14.toFixed(1) : "—"}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="font-bold text-blue-600 dark:text-blue-400 text-sm">
                        {st.compositeScore}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        F:{st.fundamentalScore} D:{st.dividendScore} T:{st.technicalScore}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                      {st.reasons.length > 0 ? st.reasons.join(" · ") : "Emiten likuid IDX"}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            onToggleWatchlist({
                              symbol: st.symbol,
                              name: st.name,
                              market: "IDX",
                            })
                          }
                          title={
                            inWatchlist
                              ? "Hapus dari Daftar Pantau"
                              : "Tambahkan ke Daftar Pantau"
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer whitespace-nowrap ${
                            inWatchlist
                              ? "border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                              : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          }`}
                        >
                          {inWatchlist ? (
                            <BookmarkCheck className="w-3 h-3" />
                          ) : (
                            <BookmarkPlus className="w-3 h-3" />
                          )}
                          {inWatchlist ? "Dipantau" : "Pantau"}
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectStockOverview(st.symbol)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                        >
                          <TrendingUp className="w-3 h-3" />
                          Analisa
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectStockChart(st.symbol)}
                          title="Buka TradingView Chart"
                          className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <CandlestickChart className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredStocks.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Tidak ada saham yang memenuhi kombinasi filter di atas. Coba longgarkan batas ROE, PER, atau filter likuiditas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Catatan: Screener bersifat penyaringan kuantitatif &amp; edukatif berdasarkan data pasar terkini (bukan ajakan beli/jual).
          </span>
          <span className="font-mono">
            {data?.lastUpdated ? `Pembaruan: ${new Date(data.lastUpdated).toLocaleString("id-ID")}` : ""}
          </span>
        </div>
      </section>
    </div>
  );
};
