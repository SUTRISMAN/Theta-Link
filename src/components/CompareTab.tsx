import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Filter,
  Loader2,
  Plus,
  Scale,
  Search,
  X,
} from "lucide-react";
import type {
  AnnualFinancialPeriod,
  IdxStockDirectoryItem,
  StockDataResponse,
} from "../types/fundamental";
import { IDX_SECTORS } from "../data/idxSectors";
import { safeFetchJson } from "../utils/api";
import {
  downloadCsv,
  formatCompactCurrency,
  formatPercent,
  formatPrice,
  formatRatio,
  formatScaledNumber,
} from "../utils/formatters";

interface CompareTabProps {
  activeSymbol?: string;
}

type SectionFilter =
  | "ALL"
  | "VALUASI"
  | "SOLVENCY"
  | "PROFITABILITAS"
  | "DIVIDEN"
  | "INCOME"
  | "BALANCE"
  | "CASHFLOW";

interface ComparisonRow {
  section: Exclude<SectionFilter, "ALL">;
  label: string;
  getVal: (s: StockDataResponse) => number | null;
  format: (v: number | null, s: StockDataResponse) => string;
  prefer: "high" | "low" | "none";
}

interface SectorCandidate {
  symbol: string;
  ticker: string;
  name: string;
  close: number | null;
  changePercent: number | null;
  marketCap: number | null;
}

function getLatestStmt(s: StockDataResponse): AnnualFinancialPeriod | undefined {
  return s.financialStatements[s.financialStatements.length - 1];
}

export const CompareTab: React.FC<CompareTabProps> = ({ activeSymbol }) => {
  const defaultSector = (() => {
    if (activeSymbol) {
      const found = IDX_SECTORS.find((sec) => sec.stocks.some((st) => st.symbol === activeSymbol));
      if (found) return found;
    }
    return IDX_SECTORS[0];
  })();

  const [selectedSectorId, setSelectedSectorId] = useState<string>(defaultSector.id);
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>("ALL");
  const [idxDirectory, setIdxDirectory] = useState<IdxStockDirectoryItem[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [sectorQuery, setSectorQuery] = useState("");

  const initialSymbols = (() => {
    const sectorSyms = defaultSector.stocks.slice(0, 4).map((x) => x.symbol);
    if (activeSymbol && !sectorSyms.includes(activeSymbol)) {
      return [activeSymbol, ...sectorSyms.slice(0, 3)];
    }
    return sectorSyms;
  })();

  const [symbols, setSymbols] = useState<string[]>(initialSymbols);
  const [newTicker, setNewTicker] = useState("");
  const [stocks, setStocks] = useState<StockDataResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSector = IDX_SECTORS.find((s) => s.id === selectedSectorId) ?? IDX_SECTORS[0];

  const runCompare = async (targetSymbols: string[]) => {
    if (targetSymbols.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const data = await safeFetchJson<{ stocks?: StockDataResponse[] }>(
        `/api/compare?symbols=${encodeURIComponent(targetSymbols.join(","))}`
      );
      setStocks(Array.isArray(data.stocks) ? data.stocks : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat perbandingan.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runCompare(initialSymbols);

    let active = true;
    safeFetchJson<{ total?: number; stocks?: IdxStockDirectoryItem[] }>("/api/idx/stocks")
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res.stocks) && res.stocks.length > 0) {
          setIdxDirectory(res.stocks);
        }
      })
      .catch(() => {
        // Fallback smoothly to curated IDX_SECTORS list
      })
      .finally(() => {
        if (active) setDirectoryLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build full IDX-IC sector mapping from all ~843+ IDX listed stocks
  const sectorStocksMap = useMemo(() => {
    const map = new Map<string, SectorCandidate[]>();
    for (const sec of IDX_SECTORS) {
      if (sec.id !== "GLOBAL_TECH" && idxDirectory.length > 0) {
        const matched = idxDirectory
          .filter((item) => item.idxSector === sec.name)
          .map((item) => ({
            symbol: item.symbol,
            ticker: item.ticker,
            name: item.name,
            close: item.close,
            changePercent: item.changePercent,
            marketCap: item.marketCap,
          }));
        if (matched.length > 0) {
          map.set(sec.id, matched);
          continue;
        }
      }
      map.set(
        sec.id,
        sec.stocks.map((st) => ({
          symbol: st.symbol,
          ticker: st.symbol.replace(".JK", ""),
          name: st.name,
          close: null,
          changePercent: null,
          marketCap: null,
        }))
      );
    }
    return map;
  }, [idxDirectory]);

  const sectorCandidates = useMemo(
    () => sectorStocksMap.get(activeSector.id) ?? [],
    [sectorStocksMap, activeSector.id]
  );

  const filteredCandidates = useMemo(() => {
    const q = sectorQuery.trim().toLowerCase();
    if (!q) {
      return sectorCandidates.slice(0, 60);
    }
    return sectorCandidates
      .filter(
        (c) =>
          c.ticker.toLowerCase().includes(q) ||
          c.symbol.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [sectorCandidates, sectorQuery]);

  const handleSectorChange = (sectorId: string) => {
    setSelectedSectorId(sectorId);
    setSectorQuery("");
    const candidates = sectorStocksMap.get(sectorId) ?? [];
    const fallbackSec = IDX_SECTORS.find((s) => s.id === sectorId);
    const top4 =
      candidates.length > 0
        ? candidates.slice(0, 4).map((x) => x.symbol)
        : (fallbackSec?.stocks.slice(0, 4).map((x) => x.symbol) ?? []);
    if (top4.length > 0) {
      setSymbols(top4);
      void runCompare(top4);
    }
  };

  const toggleSectorStock = (sym: string) => {
    if (symbols.includes(sym)) {
      if (symbols.length <= 1) return;
      setSymbols((prev) => prev.filter((x) => x !== sym));
    } else {
      if (symbols.length >= 4) {
        setSymbols((prev) => [...prev.slice(1), sym]);
      } else {
        setSymbols((prev) => [...prev, sym]);
      }
    }
  };

  const addSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    let clean = newTicker.trim().toUpperCase();
    if (!clean || symbols.includes(clean) || symbols.length >= 4) return;
    if (!clean.includes(".") && selectedSectorId !== "GLOBAL_TECH" && clean.length <= 5) {
      clean = `${clean}.JK`;
    }
    setSymbols((prev) => [...prev, clean]);
    setNewTicker("");
  };

  const removeSymbol = (sym: string) => {
    setSymbols((prev) => prev.filter((s) => s !== sym));
  };

  const sectionHeaders: Array<{ id: Exclude<SectionFilter, "ALL">; title: string }> = [
    { id: "VALUASI", title: "Valuasi & Kapitalisasi" },
    { id: "SOLVENCY", title: "Solvabilitas & Likuiditas (Solvency)" },
    { id: "PROFITABILITAS", title: "Profitabilitas (Profitability)" },
    { id: "DIVIDEN", title: "Dividen & Distribusi" },
    { id: "INCOME", title: "Income Statement (Tahun Terakhir)" },
    { id: "BALANCE", title: "Balance Sheet (Tahun Terakhir)" },
    { id: "CASHFLOW", title: "Cash Flow Statement (Tahun Terakhir)" },
  ];

  const comparisonRows: ComparisonRow[] = [
    // Valuasi
    {
      section: "VALUASI",
      label: "Harga Saham",
      getVal: (s) => s.quote.price,
      format: (v, s) => formatPrice(v, s.currency),
      prefer: "none",
    },
    {
      section: "VALUASI",
      label: "Market Cap",
      getVal: (s) => s.keyStatistics.marketCap,
      format: (v, s) => formatCompactCurrency(v, s.currency),
      prefer: "high",
    },
    {
      section: "VALUASI",
      label: "PER (TTM)",
      getVal: (s) => s.keyStatistics.peRatio,
      format: (v) => formatRatio(v),
      prefer: "low",
    },
    {
      section: "VALUASI",
      label: "PBV",
      getVal: (s) => s.keyStatistics.pbvRatio,
      format: (v) => formatRatio(v),
      prefer: "low",
    },
    {
      section: "VALUASI",
      label: "EV / EBITDA",
      getVal: (s) => s.keyStatistics.evToEbitda,
      format: (v) => formatRatio(v),
      prefer: "low",
    },

    // Solvency
    {
      section: "SOLVENCY",
      label: "Debt to Equity (DER)",
      getVal: (s) => s.keyStatistics.debtToEquity,
      format: (v) => formatRatio(v),
      prefer: "low",
    },
    {
      section: "SOLVENCY",
      label: "Debt to Assets (DAR)",
      getVal: (s) => s.keyStatistics.debtToAssets,
      format: (v) => formatRatio(v),
      prefer: "low",
    },
    {
      section: "SOLVENCY",
      label: "Current Ratio",
      getVal: (s) => s.keyStatistics.currentRatio,
      format: (v) => formatRatio(v),
      prefer: "high",
    },
    {
      section: "SOLVENCY",
      label: "Quick Ratio",
      getVal: (s) => s.keyStatistics.quickRatio,
      format: (v) => formatRatio(v),
      prefer: "high",
    },

    // Profitabilitas
    {
      section: "PROFITABILITAS",
      label: "Return on Equity (ROE)",
      getVal: (s) => s.keyStatistics.roe,
      format: (v) => formatPercent(v),
      prefer: "high",
    },
    {
      section: "PROFITABILITAS",
      label: "Return on Assets (ROA)",
      getVal: (s) => s.keyStatistics.roa,
      format: (v) => formatPercent(v),
      prefer: "high",
    },
    {
      section: "PROFITABILITAS",
      label: "Gross Profit Margin",
      getVal: (s) => s.keyStatistics.grossMargin,
      format: (v) => formatPercent(v),
      prefer: "high",
    },
    {
      section: "PROFITABILITAS",
      label: "Operating Profit Margin (OPM)",
      getVal: (s) => s.keyStatistics.operatingMargin,
      format: (v) => formatPercent(v),
      prefer: "high",
    },
    {
      section: "PROFITABILITAS",
      label: "Net Profit Margin (NPM)",
      getVal: (s) => s.keyStatistics.netProfitMargin,
      format: (v) => formatPercent(v),
      prefer: "high",
    },

    // Dividen
    {
      section: "DIVIDEN",
      label: "Dividend Yield",
      getVal: (s) => s.keyStatistics.dividendYield,
      format: (v) => formatPercent(v),
      prefer: "high",
    },
    {
      section: "DIVIDEN",
      label: "Dividend Per Share (DPS)",
      getVal: (s) => s.keyStatistics.dividendPerShare,
      format: (v, s) => formatPrice(v, s.currency),
      prefer: "high",
    },
    {
      section: "DIVIDEN",
      label: "Dividend Payout Ratio",
      getVal: (s) => s.keyStatistics.payoutRatio,
      format: (v) => formatPercent(v),
      prefer: "none",
    },
    {
      section: "DIVIDEN",
      label: "Frekuensi Pembagian Dividen",
      getVal: (s) => s.keyStatistics.dividendFrequencyPerYear,
      format: (v) => (v === null ? "—" : v === 0 ? "0x / tahun" : `${v}x / tahun`),
      prefer: "high",
    },

    // Income Statement
    {
      section: "INCOME",
      label: "Revenue (Pendapatan)",
      getVal: (s) => getLatestStmt(s)?.revenue ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },
    {
      section: "INCOME",
      label: "Net Income (Laba Bersih)",
      getVal: (s) => getLatestStmt(s)?.netIncome ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },

    // Balance Sheet
    {
      section: "BALANCE",
      label: "Cash & Setara Kas",
      getVal: (s) => getLatestStmt(s)?.cashAndEquivalents ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },
    {
      section: "BALANCE",
      label: "Total Asset",
      getVal: (s) => getLatestStmt(s)?.totalAssets ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },
    {
      section: "BALANCE",
      label: "Total Liabilitas",
      getVal: (s) => getLatestStmt(s)?.totalLiabilities ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "none",
    },
    {
      section: "BALANCE",
      label: "Total Debt (Utang Berbunga)",
      getVal: (s) => getLatestStmt(s)?.totalDebt ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "low",
    },
    {
      section: "BALANCE",
      label: "Total Equity (Ekuitas)",
      getVal: (s) => getLatestStmt(s)?.totalEquity ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },

    // Cash Flow Statement
    {
      section: "CASHFLOW",
      label: "CFO (Cash Flow from Operating)",
      getVal: (s) => getLatestStmt(s)?.operatingCashFlow ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },
    {
      section: "CASHFLOW",
      label: "CFI (Cash Flow from Investing)",
      getVal: (s) => getLatestStmt(s)?.investingCashFlow ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "none",
    },
    {
      section: "CASHFLOW",
      label: "CFF (Cash Flow from Financing)",
      getVal: (s) => getLatestStmt(s)?.financingCashFlow ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "none",
    },
    {
      section: "CASHFLOW",
      label: "FCF (Free Cash Flow)",
      getVal: (s) => getLatestStmt(s)?.freeCashFlow ?? null,
      format: (v, s) =>
        v !== null ? `${formatScaledNumber(v, s.currency)} (${s.unitScale})` : "—",
      prefer: "high",
    },
  ];

  const getBestIndex = (row: ComparisonRow, list: StockDataResponse[]): number | null => {
    if (row.prefer === "none" || list.length < 2) return null;
    let bestIdx: number | null = null;
    let bestVal: number | null = null;

    list.forEach((s, idx) => {
      const val = row.getVal(s);
      if (val === null || !Number.isFinite(val)) return;
      if (row.prefer === "low" && val <= 0 && !row.label.includes("Debt")) return;
      if (bestVal === null) {
        bestVal = val;
        bestIdx = idx;
      } else if (row.prefer === "high" && val > bestVal) {
        bestVal = val;
        bestIdx = idx;
      } else if (row.prefer === "low" && val < bestVal) {
        bestVal = val;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  const handleExportCsv = () => {
    if (stocks.length === 0) return;
    const headers = ["Kategori", "Metrik", ...stocks.map((s) => `${s.symbol} (${s.companyName})`)];
    const rows = comparisonRows.map((r) => [
      r.section,
      r.label,
      ...stocks.map((s) => r.format(r.getVal(s), s)),
    ]);
    downloadCsv(`komparasi_${activeSector.id.toLowerCase()}.csv`, headers, rows);
  };

  const visibleSections =
    sectionFilter === "ALL"
      ? sectionHeaders
      : sectionHeaders.filter((sh) => sh.id === sectionFilter);

  return (
    <div className="space-y-6">
      {/* Sector Filter & Stock Selection Panel */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Komparasi Fundamental Sektoral IDX &amp; Global
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Mencakup {idxDirectory.length > 0 ? `${idxDirectory.length} emiten resmi IDX` : "daftar emiten sektoral"} lintas 11 sektor IDX-IC untuk perbandingan Solvency, Profitabilitas, Dividen, Laba Rugi, Neraca, dan Arus Kas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="idx-sector-select" className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              Sektor IDX-IC:
            </label>
            <select
              id="idx-sector-select"
              value={selectedSectorId}
              onChange={(e) => handleSectorChange(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 cursor-pointer"
            >
              {IDX_SECTORS.map((sec) => {
                const count = sectorStocksMap.get(sec.id)?.length ?? sec.stocks.length;
                return (
                  <option key={sec.id} value={sec.id}>
                    {sec.name} ({count} emiten)
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Full IDX Sector Stock Constituents Picker */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Sektor <strong className="text-slate-800 dark:text-slate-200">{activeSector.name}</strong> ·{" "}
              {activeSector.description}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {directoryLoading && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Memuat direktori IDX...
                </span>
              )}
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Dipilih: {symbols.length}/4 emiten
              </span>
            </div>
          </div>

          {/* Search inside selected sector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sectorQuery}
                onChange={(e) => setSectorQuery(e.target.value)}
                placeholder={`Cari dari ${sectorCandidates.length} emiten di sektor ${activeSector.name} (kode / nama)...`}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
            {!sectorQuery && sectorCandidates.length > 60 && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Menampilkan 60 kapitalisasi terbesar dari {sectorCandidates.length} emiten — ketik untuk cari semua
              </span>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
            {filteredCandidates.map((st) => {
              const selected = symbols.includes(st.symbol);
              return (
                <button
                  key={st.symbol}
                  type="button"
                  onClick={() => toggleSectorStock(st.symbol)}
                  className={`px-3 py-2 text-xs rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selected
                      ? "bg-blue-600 text-white border-blue-600 font-semibold"
                      : "bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    {selected && <Check className="w-3 h-3 shrink-0" />}
                    <div className="min-w-0">
                      <div className="font-mono font-bold truncate">{st.ticker}</div>
                      <div
                        className={`text-[11px] truncate ${
                          selected ? "text-blue-100" : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {st.name}
                      </div>
                    </div>
                  </div>
                  {st.close !== null && (
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-[11px] font-semibold">
                        {st.close.toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                      </div>
                      {st.changePercent !== null && (
                        <div
                          className={`text-[10px] ${
                            selected
                              ? "text-blue-100"
                              : st.changePercent >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {st.changePercent >= 0 ? "+" : ""}
                          {st.changePercent.toFixed(1)}%
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
            {filteredCandidates.length === 0 && (
              <div className="col-span-full py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada emiten yang cocok dengan pencarian &ldquo;{sectorQuery}&rdquo; pada sektor ini.
              </div>
            )}
          </div>
        </div>

        {/* Selected Tickers & Custom Ticker Input */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {symbols.map((sym) => (
              <span
                key={sym}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
              >
                {sym}
                {symbols.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSymbol(sym)}
                    aria-label={`Hapus ${sym}`}
                    className="text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>

          {symbols.length < 4 && (
            <form onSubmit={addSymbol} className="flex items-center gap-2">
              <input
                type="text"
                value={newTicker}
                onChange={(e) => setNewTicker(e.target.value)}
                placeholder="Tambah ticker bebas (mis. PTBA)"
                className="px-3 py-1.5 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 w-52"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah
              </button>
            </form>
          )}

          <div className="ml-auto flex items-center gap-2">
            {stocks.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}
            <button
              type="button"
              disabled={loading || symbols.length === 0}
              onClick={() => runCompare(symbols)}
              className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scale className="w-3.5 h-3.5" />}
              {loading ? "Membandingkan..." : "Bandingkan Pilihan"}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Section Filter Tabs */}
      {stocks.length > 0 && (
        <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          {[
            { id: "ALL", label: "Semua Kategori" },
            { id: "VALUASI", label: "Valuasi" },
            { id: "SOLVENCY", label: "Solvency" },
            { id: "PROFITABILITAS", label: "Profitabilitas" },
            { id: "DIVIDEN", label: "Dividen" },
            { id: "INCOME", label: "Income Statement" },
            { id: "BALANCE", label: "Balance Sheet" },
            { id: "CASHFLOW", label: "Cash Flow" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionFilter(tab.id as SectionFilter)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sectionFilter === tab.id
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Categorized Comparison Matrix */}
      {stocks.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3.5 px-5 text-left font-semibold text-slate-600 dark:text-slate-300 min-w-[230px]">
                    Metrik Fundamental
                  </th>
                  {stocks.map((s) => {
                    const latestPeriod = getLatestStmt(s)?.period;
                    return (
                      <th key={s.symbol} className="py-3.5 px-5 text-right min-w-[160px]">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{s.symbol}</div>
                        <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate max-w-[170px] ml-auto">
                          {s.companyName}
                        </div>
                        {latestPeriod && (
                          <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 mt-0.5">
                            Laporan: {latestPeriod}
                          </div>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleSections.map((sec) => {
                  const secRows = comparisonRows.filter((r) => r.section === sec.id);
                  return (
                    <React.Fragment key={sec.id}>
                      <tr className="bg-slate-50/90 dark:bg-slate-800/50 border-y border-slate-200 dark:border-slate-800">
                        <td
                          colSpan={stocks.length + 1}
                          className="py-2.5 px-5 text-xs font-bold text-slate-900 dark:text-white tracking-tight"
                        >
                          {sec.title}
                        </td>
                      </tr>
                      {secRows.map((row) => {
                        const bestIdx = getBestIndex(row, stocks);
                        return (
                          <tr
                            key={row.label}
                            className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                          >
                            <td className="py-3 px-5 font-medium text-slate-700 dark:text-slate-300">
                              {row.label}
                            </td>
                            {stocks.map((s, idx) => {
                              const val = row.getVal(s);
                              const isBest = bestIdx === idx;
                              return (
                                <td
                                  key={s.symbol}
                                  className={`py-3 px-5 text-right font-mono tabular-nums ${
                                    isBest
                                      ? "font-bold text-emerald-700 dark:text-emerald-400"
                                      : "text-slate-900 dark:text-slate-100"
                                  }`}
                                >
                                  {row.format(val, s)}
                                  {isBest && (
                                    <span className="ml-1.5 text-[10px] font-sans uppercase text-emerald-600 dark:text-emerald-400">
                                      Unggul
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
