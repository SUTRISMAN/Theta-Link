import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  FileText,
  Menu,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sun,
  X,
} from "lucide-react";
import type { PricePoint, StockDataResponse } from "./types/fundamental";
import { safeFetchJson } from "./utils/api";
import { OverviewTab } from "./components/OverviewTab";
import { KeyStatisticsTab } from "./components/KeyStatisticsTab";
import { FinancialsTab } from "./components/FinancialsTab";
import { FairValueTab } from "./components/FairValueTab";
import { ReportAnalyzerTab } from "./components/ReportAnalyzerTab";
import { CompareTab } from "./components/CompareTab";
import { MarketTab } from "./components/MarketTab";
import { TradingViewChartTab } from "./components/TradingViewChartTab";
import { ShareholdersTab } from "./components/ShareholdersTab";
import { RecommendationsTab } from "./components/RecommendationsTab";

type ActiveTab =
  | "market"
  | "recommendations"
  | "chart"
  | "overview"
  | "statistics"
  | "financials"
  | "shareholders"
  | "fairvalue"
  | "analyzer"
  | "compare";

interface WatchlistItem {
  symbol: string;
  name: string;
  market: string;
}

const WATCHLIST_STORAGE_KEY = "theta_link_watchlist_v1";

const DEFAULT_WATCHLIST: WatchlistItem[] = [
  { symbol: "BBCA.JK", name: "Bank Central Asia", market: "IDX" },
  { symbol: "BBRI.JK", name: "Bank Rakyat Indonesia", market: "IDX" },
  { symbol: "BMRI.JK", name: "Bank Mandiri", market: "IDX" },
  { symbol: "TLKM.JK", name: "Telkom Indonesia", market: "IDX" },
  { symbol: "ASII.JK", name: "Astra International", market: "IDX" },
  { symbol: "ADRO.JK", name: "Alamtri Resources", market: "IDX" },
  { symbol: "ICBP.JK", name: "Indofood CBP", market: "IDX" },
  { symbol: "AAPL", name: "Apple Inc.", market: "NASDAQ" },
  { symbol: "NVDA", name: "NVIDIA Corp.", market: "NASDAQ" },
  { symbol: "MSFT", name: "Microsoft Corp.", market: "NASDAQ" },
];

function loadInitialWatchlist(): WatchlistItem[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCHLIST;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (x): x is WatchlistItem =>
          x &&
          typeof x.symbol === "string" &&
          typeof x.name === "string" &&
          typeof x.market === "string"
      );
      return valid;
    }
  } catch {
    // Ignore malformed localStorage
  }
  return DEFAULT_WATCHLIST;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedSymbol, setSelectedSymbol] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [overviewTickerInput, setOverviewTickerInput] = useState("");
  const [marketMode, setMarketMode] = useState<"IDX" | "GLOBAL">("IDX");
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(loadInitialWatchlist);
  const [watchlistInput, setWatchlistInput] = useState("");
  const [stockData, setStockData] = useState<StockDataResponse | null>(null);
  const [priceHistory, setPriceHistory] = useState<PricePoint[]>([]);
  const [chartRange, setChartRange] = useState("1y");
  const [loading, setLoading] = useState(false);
  const [loadingChart, setLoadingChart] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [pendingAutoStock, setPendingAutoStock] = useState<StockDataResponse | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [watchlist]);

  const fetchStock = useCallback(async (symbol: string, range = "1y", refresh = false) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const typed = await safeFetchJson<StockDataResponse>(
        `/api/stock/${encodeURIComponent(symbol)}?range=${encodeURIComponent(range)}&refresh=${refresh}`
      );
      setStockData(typed);
      setPriceHistory(typed.priceHistory ?? []);
      setSelectedSymbol(typed.symbol);
      setOverviewTickerInput(typed.symbol);

      // Update company name & exchange in watchlist if present
      setWatchlist((prev) =>
        prev.map((item) =>
          item.symbol === typed.symbol
            ? {
                ...item,
                name: typed.companyName || item.name,
                market: typed.symbol.endsWith(".JK") ? "IDX" : typed.exchange || item.market,
              }
            : item
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan memuat data saham.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const handleOverviewTickerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = normalizeInputSymbol(overviewTickerInput);
    if (!sym) return;
    setChartRange("1y");
    void fetchStock(sym, "1y", false);
  };

  const handleRangeChange = async (newRange: string) => {
    setChartRange(newRange);
    if (!stockData) return;
    setLoadingChart(true);
    try {
      const data = await safeFetchJson<{ priceHistory?: PricePoint[] }>(
        `/api/stock/${encodeURIComponent(stockData.symbol)}/chart?range=${encodeURIComponent(newRange)}`
      );
      if (Array.isArray(data.priceHistory)) {
        setPriceHistory(data.priceHistory);
      }
    } catch {
      // Keep existing chart points if range switch fails transiently
    } finally {
      setLoadingChart(false);
    }
  };

  const normalizeInputSymbol = (raw: string) => {
    let sym = raw.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    if (!sym) return "";
    if (marketMode === "IDX" && !sym.includes(".") && sym.length <= 5) {
      sym = `${sym}.JK`;
    }
    return sym;
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = normalizeInputSymbol(searchInput);
    if (!sym) return;
    setChartRange("1y");
    if (
      activeTab === "analyzer" ||
      activeTab === "compare" ||
      activeTab === "market" ||
      activeTab === "recommendations"
    ) {
      setActiveTab("overview");
    }
    setMobileMenuOpen(false);
    void fetchStock(sym, "1y", false);
  };

  const handleSelectWatchlist = (symbol: string) => {
    setChartRange("1y");
    if (
      activeTab === "analyzer" ||
      activeTab === "compare" ||
      activeTab === "market" ||
      activeTab === "recommendations"
    ) {
      setActiveTab("overview");
    }
    setMobileMenuOpen(false);
    void fetchStock(symbol, "1y", false);
  };

  const handleAddWatchlist = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = normalizeInputSymbol(watchlistInput);
    if (!sym) return;
    setWatchlist((prev) => {
      if (prev.some((w) => w.symbol === sym)) return prev;
      const inferredName =
        stockData?.symbol === sym
          ? stockData.companyName
          : sym.endsWith(".JK")
            ? "Emiten IDX"
            : "Emiten Global";
      const inferredMarket = sym.endsWith(".JK") ? "IDX" : "GLOBAL";
      return [{ symbol: sym, name: inferredName, market: inferredMarket }, ...prev];
    });
    setWatchlistInput("");
  };

  const handleRemoveWatchlist = (symbol: string) => {
    setWatchlist((prev) => prev.filter((item) => item.symbol !== symbol));
  };

  const handleToggleActiveInWatchlist = () => {
    if (!stockData) return;
    const exists = watchlist.some((w) => w.symbol === stockData.symbol);
    if (exists) {
      handleRemoveWatchlist(stockData.symbol);
    } else {
      setWatchlist((prev) => [
        {
          symbol: stockData.symbol,
          name: stockData.companyName,
          market: stockData.symbol.endsWith(".JK") ? "IDX" : stockData.exchange || "GLOBAL",
        },
        ...prev,
      ]);
    }
  };

  const handleToggleWatchlistItem = (item: WatchlistItem) => {
    setWatchlist((prev) => {
      if (prev.some((w) => w.symbol === item.symbol)) {
        return prev.filter((w) => w.symbol !== item.symbol);
      }
      return [item, ...prev];
    });
  };

  const handleResetWatchlist = () => {
    setWatchlist(DEFAULT_WATCHLIST);
  };

  const handleRunAutoAnalysis = (stock: StockDataResponse) => {
    setPendingAutoStock(stock);
    setActiveTab("analyzer");
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: "market", label: "Pasar & Indeks" },
    { id: "recommendations", label: "Rekomendasi" },
    { id: "overview", label: "Ikhtisar" },
    { id: "shareholders", label: "Pemegang Saham" },
    { id: "chart", label: "Chart" },
    { id: "compare", label: "Komparasi" },
  ];

  const stockSubNavItems: Array<{ id: ActiveTab; label: string }> = [
    { id: "overview", label: "Ikhtisar" },
    { id: "statistics", label: "Key Statistics" },
    { id: "financials", label: "Laporan Keuangan" },
    { id: "shareholders", label: "Pemegang Saham" },
    { id: "fairvalue", label: "Harga Wajar" },
  ];

  const mobileNavItems: Array<{ id: ActiveTab; label: string }> = [
    { id: "market", label: "Pasar & Indeks" },
    { id: "recommendations", label: "Rekomendasi & Screener" },
    { id: "overview", label: "Ikhtisar Fundamental" },
    { id: "statistics", label: "Key Statistics" },
    { id: "financials", label: "Laporan Keuangan" },
    { id: "shareholders", label: "Pemegang Saham" },
    { id: "fairvalue", label: "Harga Wajar" },
    { id: "chart", label: "Chart TradingView" },
    { id: "compare", label: "Komparasi Emiten" },
    { id: "analyzer", label: "Analisa Laporan" },
  ];

  const isCurrentInWatchlist = stockData ? watchlist.some((w) => w.symbol === stockData.symbol) : false;
  const isDefaultWatchlist =
    watchlist.length === DEFAULT_WATCHLIST.length &&
    watchlist.every((w, i) => w.symbol === DEFAULT_WATCHLIST[i]?.symbol);
  const isStockTab =
    activeTab === "overview" ||
    activeTab === "statistics" ||
    activeTab === "financials" ||
    activeTab === "fairvalue";
  const showStockSubNav = isStockTab || activeTab === "shareholders";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("market");
            }}
            className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            Theta-Link
          </a>
        </div>

        <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? "border-blue-600 text-slate-900 dark:text-white font-semibold"
                    : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("analyzer")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "analyzer"
                ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                : "bg-blue-600 text-white hover:bg-blue-700"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Analisa Laporan
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative max-w-[1600px] w-full mx-auto">
        {/* Sidebar Navigation & Stock Lookup */}
        <aside
          className={`${
            mobileMenuOpen ? "fixed inset-y-14 left-0 z-20 block" : "hidden"
          } lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-6 overflow-y-auto`}
        >
          {/* Mobile Nav Tabs */}
          <div className="md:hidden space-y-1 pb-4 border-b border-slate-100 dark:border-slate-800">
            {mobileNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-xs font-medium rounded-lg ${
                  activeTab === item.id
                    ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Search Ticker */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">Cari Emiten</span>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setMarketMode("IDX")}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                    marketMode === "IDX"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  IDX
                </button>
                <button
                  type="button"
                  onClick={() => setMarketMode("GLOBAL")}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                    marketMode === "GLOBAL"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  Global
                </button>
              </div>
            </div>

            <form onSubmit={handleSearchSubmit} className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={marketMode === "IDX" ? "Kode IDX (mis. BBCA)" : "Ticker (mis. AAPL)"}
                  className="w-full pl-8 pr-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !searchInput.trim()}
                className="w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer disabled:opacity-50"
              >
                Muat Key Statistics
              </button>
            </form>
          </div>

          {/* Editable Watchlist (Daftar Pantau) */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Daftar Pantau ({watchlist.length})
              </span>
              {!isDefaultWatchlist && (
                <button
                  type="button"
                  onClick={handleResetWatchlist}
                  title="Kembalikan daftar pantau awal"
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>

            {stockData && (
              <button
                type="button"
                onClick={handleToggleActiveInWatchlist}
                className={`w-full px-2.5 py-1.5 text-[11px] font-medium rounded-lg border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isCurrentInWatchlist
                    ? "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {isCurrentInWatchlist ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    {stockData.symbol} di Daftar Pantau
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Tambah {stockData.symbol} ke Pantau
                  </>
                )}
              </button>
            )}

            <form onSubmit={handleAddWatchlist} className="flex items-center gap-1.5">
              <input
                type="text"
                value={watchlistInput}
                onChange={(e) => setWatchlistInput(e.target.value)}
                placeholder={marketMode === "IDX" ? "+ Kode (mis. PTBA)" : "+ Ticker (mis. TSLA)"}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <button
                type="submit"
                disabled={!watchlistInput.trim()}
                aria-label="Tambah ke daftar pantau"
                className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="space-y-1 max-h-80 overflow-y-auto pr-0.5">
              {watchlist.length === 0 ? (
                <div className="py-4 px-2 text-center text-[11px] text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  Daftar pantau kosong. Tambahkan kode saham di atas.
                </div>
              ) : (
                watchlist.map((item) => {
                  const isSelected = selectedSymbol === item.symbol;
                  return (
                    <div
                      key={item.symbol}
                      className={`group rounded-lg flex items-center justify-between gap-1 transition-colors ${
                        isSelected
                          ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectWatchlist(item.symbol)}
                        className="flex-1 min-w-0 px-2.5 py-2 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-semibold truncate">{item.symbol}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.name}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 shrink-0">
                          {item.market}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveWatchlist(item.symbol)}
                        title={`Hapus ${item.symbol} dari daftar pantau`}
                        aria-label={`Hapus ${item.symbol} dari daftar pantau`}
                        className="p-1.5 mr-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Appearance Toggle */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">Tema Tampilan</span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {darkMode ? "Terang" : "Gelap"}
            </button>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main
          className={`flex-1 min-w-0 ${
            activeTab === "chart" ? "p-3 sm:p-4 lg:p-5" : "p-4 sm:p-6 lg:p-8"
          }`}
        >
          {showStockSubNav && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {stockSubNavItems.map((sub) => {
                  const isSubActive = activeTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveTab(sub.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSubActive
                          ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
              {(stockData?.symbol || selectedSymbol) && (
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                  Emiten aktif:{" "}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {stockData?.symbol || selectedSymbol}
                  </span>
                </div>
              )}
            </div>
          )}

          {error && isStockTab && (
            <div className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-red-700 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              {selectedSymbol && (
                <button
                  type="button"
                  onClick={() => void fetchStock(selectedSymbol, chartRange, true)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Coba Lagi
                </button>
              )}
            </div>
          )}

          {loading && isStockTab ? (
            <div className="space-y-6 animate-pulse">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
                <div className="flex justify-between gap-4">
                  <div className="space-y-2.5 w-1/2">
                    <div className="h-3 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-8 w-72 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-4 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
                  </div>
                  <div className="space-y-2 w-36">
                    <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-4 bg-slate-100 dark:bg-slate-800/70 rounded" />
                  </div>
                </div>
                <div className="pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="space-y-2">
                      <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800 rounded" />
                      <div className="h-6 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl" />
                <div className="lg:col-span-5 h-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === "market" && <MarketTab onSelectStock={handleSelectWatchlist} />}

              {activeTab === "recommendations" && (
                <RecommendationsTab
                  watchlistSymbols={watchlist.map((w) => w.symbol)}
                  onToggleWatchlist={handleToggleWatchlistItem}
                  onSelectStockOverview={(sym) => {
                    setChartRange("1y");
                    setActiveTab("overview");
                    void fetchStock(sym, "1y", false);
                  }}
                  onSelectStockChart={(sym) => {
                    setChartRange("1y");
                    setActiveTab("chart");
                    void fetchStock(sym, "1y", false);
                  }}
                />
              )}

              {activeTab === "chart" && (
                <TradingViewChartTab
                  activeStock={stockData}
                  priceHistory={priceHistory}
                  darkMode={darkMode}
                  onSelectSymbolForApp={(sym) => void fetchStock(sym, "1y", false)}
                />
              )}

              {activeTab === "overview" && (
                <div className="space-y-6">
                  {/* Interactive Ticker Textbox Bar in Ikhtisar */}
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
                    <form
                      onSubmit={handleOverviewTickerSubmit}
                      className="flex flex-col md:flex-row md:items-center gap-3"
                    >
                      <div className="flex-1 min-w-0">
                        <label
                          htmlFor="overview-ticker-input"
                          className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5"
                        >
                          Ticker Saham untuk Analisa Ikhtisar
                        </label>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
                            <button
                              type="button"
                              onClick={() => setMarketMode("IDX")}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                                marketMode === "IDX"
                                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                                  : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              IDX
                            </button>
                            <button
                              type="button"
                              onClick={() => setMarketMode("GLOBAL")}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                                marketMode === "GLOBAL"
                                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                                  : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              Global
                            </button>
                          </div>

                          <div className="relative flex-1">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              id="overview-ticker-input"
                              type="text"
                              value={overviewTickerInput}
                              onChange={(e) => setOverviewTickerInput(e.target.value)}
                              placeholder={
                                marketMode === "IDX"
                                  ? "Ketik kode saham IDX (mis. BBCA, BBRI, TLKM, ASII)..."
                                  : "Ketik ticker global (mis. AAPL, NVDA, MSFT)..."
                              }
                              className="w-full pl-9 pr-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="md:self-end shrink-0">
                        <button
                          type="submit"
                          disabled={loading || !overviewTickerInput.trim()}
                          className="w-full md:w-auto px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {stockData ? "Analisa Ticker Baru" : "Buat Analisa Ikhtisar"}
                        </button>
                      </div>
                    </form>

                    {!stockData && (
                      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Ketik kode emiten di atas atau pilih contoh cepat untuk membuat ringkasan fundamental lengkap:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {["BBCA.JK", "BBRI.JK", "BMRI.JK", "TLKM.JK", "ADRO.JK", "AAPL", "NVDA"].map(
                            (sampleSym) => (
                              <button
                                key={sampleSym}
                                type="button"
                                onClick={() => {
                                  setOverviewTickerInput(sampleSym);
                                  setChartRange("1y");
                                  void fetchStock(sampleSym, "1y", false);
                                }}
                                className="px-2.5 py-1 text-xs font-mono font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {sampleSym}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </section>

                  {stockData && (
                    <OverviewTab
                      stock={stockData}
                      priceHistory={priceHistory}
                      chartRange={chartRange}
                      onRangeChange={handleRangeChange}
                      loadingChart={loadingChart}
                      onRefresh={() => void fetchStock(stockData.symbol, chartRange, true)}
                      refreshing={refreshing}
                      onNavigateTab={setActiveTab}
                    />
                  )}
                </div>
              )}

              {(activeTab === "statistics" ||
                activeTab === "financials" ||
                activeTab === "fairvalue") &&
                !stockData && (
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center max-w-xl mx-auto space-y-4">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Belum Ada Saham yang Dipilih
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Masukkan kode ticker saham terlebih dahulu di menu Ikhtisar atau Daftar Pantau untuk melihat{" "}
                      {activeTab === "statistics"
                        ? "Key Statistics"
                        : activeTab === "financials"
                          ? "Laporan Keuangan Multi-Tahun"
                          : "Analisa Harga Wajar & Konsensus"}
                      .
                    </p>
                    <form
                      onSubmit={handleOverviewTickerSubmit}
                      className="flex items-center gap-2 max-w-md mx-auto pt-2"
                    >
                      <input
                        type="text"
                        value={overviewTickerInput}
                        onChange={(e) => setOverviewTickerInput(e.target.value)}
                        placeholder={marketMode === "IDX" ? "Kode IDX (mis. BBRI)" : "Ticker (mis. AAPL)"}
                        className="flex-1 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                      <button
                        type="submit"
                        disabled={!overviewTickerInput.trim()}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Analisa
                      </button>
                    </form>
                  </section>
                )}

              {activeTab === "statistics" && stockData && <KeyStatisticsTab stock={stockData} />}

              {activeTab === "financials" && stockData && (
                <FinancialsTab stock={stockData} onRunAutoAnalysis={handleRunAutoAnalysis} />
              )}

              {activeTab === "fairvalue" && stockData && <FairValueTab stock={stockData} />}

              {activeTab === "shareholders" && (
                <ShareholdersTab
                  activeSymbol={stockData?.symbol || selectedSymbol}
                  marketMode={marketMode}
                  onMarketModeChange={setMarketMode}
                  onSelectSymbolForApp={(sym) => {
                    setChartRange("1y");
                    void fetchStock(sym, "1y", false);
                  }}
                />
              )}

              {activeTab === "analyzer" && (
                <ReportAnalyzerTab
                  activeStock={stockData}
                  pendingAutoStock={pendingAutoStock}
                  onConsumeAutoStock={() => setPendingAutoStock(null)}
                />
              )}

              {activeTab === "compare" && <CompareTab activeSymbol={stockData?.symbol} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
