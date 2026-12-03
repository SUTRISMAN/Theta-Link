import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  ExternalLink,
  Info,
  PieChart,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ShareholdersResponse } from "../types/fundamental";
import { safeFetchJson } from "../utils/api";
import {
  formatCompactCurrency,
  formatPercent,
  formatVolume,
} from "../utils/formatters";

interface ShareholdersTabProps {
  activeSymbol?: string;
  marketMode: "IDX" | "GLOBAL";
  onMarketModeChange: (mode: "IDX" | "GLOBAL") => void;
  onSelectSymbolForApp?: (symbol: string) => void;
}

function formatShareCount(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (val >= 1e9) return `${(val / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`;
  if (val >= 1e6) return `${(val / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 })} Jt`;
  return val.toLocaleString("id-ID", { maximumFractionDigits: 0 });
}

export const ShareholdersTab: React.FC<ShareholdersTabProps> = ({
  activeSymbol,
  marketMode,
  onMarketModeChange,
  onSelectSymbolForApp,
}) => {
  const [tickerInput, setTickerInput] = useState(activeSymbol || "");
  const [loadedSymbol, setLoadedSymbol] = useState(activeSymbol || "");
  const [data, setData] = useState<ShareholdersResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchShareholders = useCallback(async (sym: string, refresh = false) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await safeFetchJson<ShareholdersResponse>(
        `/api/stock/${encodeURIComponent(clean)}/shareholders?refresh=${refresh}`
      );
      setData(res);
      setLoadedSymbol(res.symbol);
      setTickerInput(res.symbol);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data pemegang saham.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSymbol && activeSymbol !== loadedSymbol) {
      setTickerInput(activeSymbol);
      void fetchShareholders(activeSymbol, false);
    }
  }, [activeSymbol, loadedSymbol, fetchShareholders]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let sym = tickerInput.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    if (!sym) return;
    if (marketMode === "IDX" && !sym.includes(".") && sym.length <= 5) {
      sym = `${sym}.JK`;
    }
    if (onSelectSymbolForApp) {
      onSelectSymbolForApp(sym);
    }
    void fetchShareholders(sym, false);
  };

  // Ownership composition bar segments
  const insidersPct = data?.summary.insidersPct ?? 0;
  const instPct = data?.summary.institutionsPct ?? 0;
  const floatPct = data?.summary.freeFloatPct ?? Math.max(0, 100 - insidersPct - instPct);
  const totalBar = insidersPct + instPct + floatPct || 100;

  // 6-month history chart math
  const hist = data?.shareholderCountHistory ?? [];
  const histCounts = hist.map((h) => h.totalShareholders);
  const minCount = histCounts.length > 0 ? Math.min(...histCounts) : 0;
  const maxCount = histCounts.length > 0 ? Math.max(...histCounts) : 1;
  const padRange = Math.max((maxCount - minCount) * 0.25, maxCount * 0.02, 1);
  const yMin = Math.max(0, minCount - padRange);
  const yMax = maxCount + padRange;
  const ySpan = yMax - yMin || 1;

  const firstCount = hist.length >= 2 ? hist[0].totalShareholders : null;
  const lastCount = hist.length >= 1 ? hist[hist.length - 1].totalShareholders : null;
  const net6MoChange =
    firstCount !== null && lastCount !== null ? lastCount - firstCount : null;
  const net6MoPct =
    firstCount && net6MoChange !== null
      ? Number(((net6MoChange / firstCount) * 100).toFixed(2))
      : null;

  return (
    <div className="space-y-6">
      {/* Search & Selector Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-600" />
              Data Pemegang Saham &amp; Riwayat 6 Bulan Terakhir
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Rincian struktur kepemilikan pengendali, institusi, reksa dana/ETF, free float, serta tren jumlah investor pemegang saham dari IDX, KSEI, Yahoo Finance, TradingView, dan StockAnalysis.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => onMarketModeChange("IDX")}
                className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  marketMode === "IDX"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                IDX
              </button>
              <button
                type="button"
                onClick={() => onMarketModeChange("GLOBAL")}
                className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  marketMode === "GLOBAL"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                Global
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value)}
                placeholder={marketMode === "IDX" ? "Kode IDX (mis. BBCA)" : "Ticker (mis. AAPL)"}
                className="pl-8 pr-3 py-1.5 w-44 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !tickerInput.trim()}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loading ? "Memuat..." : "Cek Pemegang Saham"}
            </button>

            {data && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void fetchShareholders(data.symbol, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Segarkan
              </button>
            )}
          </form>
        </div>

        {!data && !loading && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Ketik kode saham di atas atau pilih contoh cepat:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {["BBCA.JK", "BBRI.JK", "BMRI.JK", "TLKM.JK", "ASII.JK", "ADRO.JK", "AAPL"].map(
                (sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => {
                      setTickerInput(sym);
                      void fetchShareholders(sym, false);
                    }}
                    className="px-2.5 py-1 text-xs font-mono font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {sym}
                  </button>
                )
              )}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          {tickerInput && (
            <button
              type="button"
              onClick={() => void fetchShareholders(tickerInput, true)}
              className="px-3 py-1 rounded-lg bg-red-600 text-white font-semibold cursor-pointer shrink-0"
            >
              Coba Lagi
            </button>
          )}
        </div>
      )}

      {loading && !data && (
        <div className="space-y-6 animate-pulse">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-48" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-72" />
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-72" />
          </div>
        </div>
      )}

      {data && (
        <>
          {/* Summary Strip & Ownership Bar */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {data.symbol}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{data.exchange}</span>
                  {data.isin && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">ISIN: {data.isin}</span>
                    </>
                  )}
                  {data.parentCompany && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Induk: {data.parentCompany}</span>
                    </>
                  )}
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {data.companyName}
                </h2>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Diperbarui: {new Date(data.lastUpdated).toLocaleString("id-ID")}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Saham Beredar</div>
                <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatShareCount(data.summary.totalSharesOutstanding)} lbr
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  YoY: {formatPercent(data.summary.sharesChangeYoYPct, true)} · QoQ:{" "}
                  {formatPercent(data.summary.sharesChangeQoQPct, true)}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Free Float (Saham Publik)</div>
                <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatShareCount(data.summary.freeFloatShares)} lbr
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  Porsi Publik: {formatPercent(data.summary.freeFloatPct)}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Pengendali / Insiders</div>
                <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatPercent(data.summary.insidersPct)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {data.parentCompany || "Pemegang saham pengendali"}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Kepemilikan Institusi</div>
                <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatPercent(data.summary.institutionsPct)}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {data.summary.institutionsCount !== null
                    ? `${data.summary.institutionsCount.toLocaleString("id-ID")} institusi · ${formatPercent(data.summary.institutionsFloatPct)} dari float`
                    : "Institusi domestik & global"}
                </div>
              </div>
            </div>

            {/* Ownership Stacked Composition Bar */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <PieChart className="w-3.5 h-3.5 text-blue-600" />
                  Proporsi Kepemilikan Saham
                </span>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                    Pengendali/Insiders ({insidersPct.toFixed(1)}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                    Institusi ({instPct.toFixed(1)}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 inline-block" />
                    Publik / Lainnya ({floatPct.toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                <div
                  className="bg-blue-600 h-full"
                  style={{ width: `${(insidersPct / totalBar) * 100}%` }}
                />
                <div
                  className="bg-emerald-500 h-full"
                  style={{ width: `${(instPct / totalBar) * 100}%` }}
                />
                <div
                  className="bg-slate-400 dark:bg-slate-600 h-full"
                  style={{ width: `${(floatPct / totalBar) * 100}%` }}
                />
              </div>
            </div>
          </section>

          {/* Grid: Major Shareholders (>5% / Controllers) & 6-Month Shareholder Count History */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Major Shareholders Table */}
            <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  Rincian Pemegang Saham Utama &amp; Pengendali
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Komposisi pemegang saham utama (&gt;5%), pengendali, dan kepemilikan publik
                </p>
              </div>

              {data.majorShareholders.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 text-left font-medium">Pemegang Saham</th>
                        <th className="py-2 text-left font-medium">Kategori</th>
                        <th className="py-2 text-right font-medium">Lembar Saham</th>
                        <th className="py-2 text-right font-medium">Porsi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {data.majorShareholders.map((sh, idx) => (
                        <tr key={`${sh.name}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pr-2">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {sh.name}
                            </div>
                            {sh.changeNote && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {sh.changeNote}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300">
                            {sh.isController ? (
                              <span className="font-semibold text-blue-600 dark:text-blue-400">
                                {sh.category}
                              </span>
                            ) : (
                              sh.category
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatShareCount(sh.shares)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {sh.percentage.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Rincian pemegang saham utama belum tersedia untuk emiten ini.
                </p>
              )}
            </section>

            {/* 6-Month Shareholder Count History */}
            <section className="xl:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-600" />
                    Riwayat Jumlah Pemegang Saham (6 Bulan Terakhir)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {data.historyStatus.sourceName}
                  </p>
                </div>

                {net6MoChange !== null && net6MoPct !== null && (
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Perubahan Periode</div>
                    <div
                      className={`text-xs font-bold inline-flex items-center gap-0.5 ${
                        net6MoChange >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {net6MoChange >= 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      {net6MoChange >= 0 ? "+" : ""}
                      {net6MoChange.toLocaleString("id-ID")} ({net6MoPct >= 0 ? "+" : ""}
                      {net6MoPct}%)
                    </div>
                  </div>
                )}
              </div>

              {hist.length > 0 ? (
                <>
                  {/* Mini SVG Bar/Trend Chart */}
                  <div className="pt-2">
                    <svg viewBox="0 0 520 150" className="w-full h-36 select-none">
                      {hist.map((pt, i) => {
                        const slotW = 480 / hist.length;
                        const barW = Math.min(44, slotW * 0.56);
                        const x = 20 + i * slotW + (slotW - barW) / 2;
                        const normH = ((pt.totalShareholders - yMin) / ySpan) * 95 + 15;
                        const y = 122 - normH;
                        const isUp = (pt.changeAbs ?? 0) >= 0;
                        return (
                          <g key={pt.period}>
                            <rect
                              x={x}
                              y={y}
                              width={barW}
                              height={normH}
                              rx="4"
                              className={
                                i === hist.length - 1
                                  ? "fill-blue-600"
                                  : isUp
                                    ? "fill-emerald-500/80"
                                    : "fill-amber-500/80"
                              }
                            />
                            <text
                              x={x + barW / 2}
                              y={y - 5}
                              textAnchor="middle"
                              className="fill-slate-700 dark:fill-slate-300 text-[10px] font-mono font-semibold"
                            >
                              {formatVolume(pt.totalShareholders)}
                            </text>
                            <text
                              x={x + barW / 2}
                              y={140}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                            >
                              {pt.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 text-left font-medium">Bulan</th>
                          <th className="py-2 text-right font-medium">Jumlah Investor</th>
                          <th className="py-2 text-right font-medium">Perubahan MoM</th>
                          <th className="py-2 text-right font-medium">%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {hist.map((pt) => (
                          <tr key={pt.period} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-2 font-medium text-slate-800 dark:text-slate-200">
                              {pt.label}
                            </td>
                            <td className="py-2 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              {pt.totalShareholders.toLocaleString("id-ID")}
                            </td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {pt.changeAbs === null ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <span
                                  className={
                                    pt.changeAbs >= 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-red-600 dark:text-red-400"
                                  }
                                >
                                  {pt.changeAbs >= 0 ? "+" : ""}
                                  {pt.changeAbs.toLocaleString("id-ID")}
                                </span>
                              )}
                            </td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {pt.changePct === null ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <span
                                  className={
                                    pt.changePct >= 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-red-600 dark:text-red-400"
                                  }
                                >
                                  {pt.changePct >= 0 ? "+" : ""}
                                  {pt.changePct.toFixed(2)}%
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                    <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Data Bulanan Registrasi Pemegang Efek IDX / KSEI Belum Tersedia Otomatis
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                        {data.historyStatus.note}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void fetchShareholders(data.symbol, true)}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                      Cari Ulang Data IDX / KSEI
                    </button>
                    {data.symbol.endsWith(".JK") && (
                      <a
                        href={`https://www.idx.co.id/id/perusahaan-tercatat/profil-perusahaan-tercatat/${encodeURIComponent(
                          data.symbol.replace(".JK", "")
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Buka Profil IDX Resmi
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Grid: Institutional & Fund Holders */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Institutional Holders */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  Pemegang Saham Institusi Terbesar
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Daftar investor institusional beserta perubahan kepemilikan terbaru
                </p>
              </div>

              {data.institutionalHolders.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 text-left font-medium">Institusi</th>
                        <th className="py-2 text-right font-medium">Saham</th>
                        <th className="py-2 text-right font-medium">Nilai</th>
                        <th className="py-2 text-right font-medium">Porsi / Δ%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {data.institutionalHolders.map((h, i) => (
                        <tr key={`${h.organization}-${i}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pr-2">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {h.organization}
                            </div>
                            {h.reportDate && (
                              <div className="text-[11px] font-mono text-slate-400">
                                Lap: {h.reportDate}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatShareCount(h.shares)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatCompactCurrency(h.value, data.currency)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {formatPercent(h.pctHeld)}
                            </div>
                            {h.pctChange !== null && (
                              <div
                                className={`text-[11px] ${
                                  h.pctChange >= 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-red-600 dark:text-red-400"
                                }`}
                              >
                                {h.pctChange >= 0 ? "+" : ""}
                                {h.pctChange.toFixed(2)}%
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Rincian daftar institusi individual belum tercatat di feed publik Yahoo Finance untuk ticker ini.
                </p>
              )}
            </section>

            {/* Mutual Fund / ETF Holders */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Top 10 Reksa Dana &amp; ETF Pemegang Saham
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Dana kelolaan global dan indeks ETF yang memegang saham {data.symbol}
                </p>
              </div>

              {data.fundHolders.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="py-2 text-left font-medium">Nama Fund / ETF</th>
                        <th className="py-2 text-right font-medium">Saham</th>
                        <th className="py-2 text-right font-medium">Nilai</th>
                        <th className="py-2 text-right font-medium">Porsi / Δ%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {data.fundHolders.map((f, i) => (
                        <tr key={`${f.organization}-${i}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pr-2">
                            <div className="font-medium text-slate-900 dark:text-slate-100 max-w-[260px] truncate" title={f.organization}>
                              {f.organization}
                            </div>
                            {f.reportDate && (
                              <div className="text-[11px] font-mono text-slate-400">
                                Lap: {f.reportDate}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatShareCount(f.shares)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatCompactCurrency(f.value, data.currency)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {formatPercent(f.pctHeld)}
                            </div>
                            {f.pctChange !== null && (
                              <div
                                className={`text-[11px] ${
                                  f.pctChange >= 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-red-600 dark:text-red-400"
                                }`}
                              >
                                {f.pctChange >= 0 ? "+" : ""}
                                {f.pctChange.toFixed(2)}%
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  Data kepemilikan reksa dana / ETF tidak tersedia untuk saham ini.
                </p>
              )}
            </section>
          </div>

          {/* Insider Holders (when available, e.g., US equities) */}
          {data.insiderHolders.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Kepemilikan Direksi, Komisaris &amp; Orang Dalam (Insiders)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Posisi kepemilikan langsung jajaran manajemen &amp; afiliasi tercatat
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 text-left font-medium">Nama</th>
                      <th className="py-2 text-left font-medium">Jabatan / Relasi</th>
                      <th className="py-2 text-right font-medium">Posisi Langsung</th>
                      <th className="py-2 text-right font-medium">Transaksi Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {data.insiderHolders.map((ins, idx) => (
                      <tr key={`${ins.name}-${idx}`}>
                        <td className="py-2 font-medium text-slate-900 dark:text-slate-100">
                          {ins.name}
                        </td>
                        <td className="py-2 text-slate-600 dark:text-slate-300">{ins.relation}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatShareCount(ins.positionDirect)}
                        </td>
                        <td className="py-2 text-right font-mono text-slate-500 dark:text-slate-400">
                          {ins.latestTransDate || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Verified Sources */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Sumber Data Kepemilikan Saham Kredibel
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                IDX · KSEI · Yahoo Finance · TradingView · StockAnalysis
              </span>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {data.sources.map((src, i) => (
                <a
                  key={i}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline max-w-[280px]"
                >
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
