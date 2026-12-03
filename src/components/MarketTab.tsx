import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Globe2,
  Landmark,
  Package,
  RefreshCw,
} from "lucide-react";
import type { IdxMoverItem, MarketOverviewResponse, MarketQuoteItem } from "../types/fundamental";
import { safeFetchJson } from "../utils/api";
import { formatCompactCurrency, formatPrice, formatVolume } from "../utils/formatters";
import { PriceHistoryChart } from "./Charts";

interface MarketTabProps {
  onSelectStock: (symbol: string) => void;
}

type MoverTab = "gainers" | "losers" | "active";

function ChangeBadge({ value, suffix = "%" }: { value: number | null | undefined; suffix?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="font-mono text-slate-400">—</span>;
  }
  const isPos = value > 0;
  const isNeg = value < 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-semibold ${
        isPos
          ? "text-emerald-600 dark:text-emerald-400"
          : isNeg
            ? "text-red-600 dark:text-red-400"
            : "text-slate-500 dark:text-slate-400"
      }`}
    >
      {isPos ? (
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
      ) : isNeg ? (
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
      ) : null}
      {isPos ? "+" : ""}
      {value.toFixed(2)}
      {suffix}
    </span>
  );
}

export const MarketTab: React.FC<MarketTabProps> = ({ onSelectStock }) => {
  const [data, setData] = useState<MarketOverviewResponse | null>(null);
  const [range, setRange] = useState("1y");
  const [loading, setLoading] = useState(true);
  const [loadingRange, setLoadingRange] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moverTab, setMoverTab] = useState<MoverTab>("gainers");

  const loadMarket = useCallback(async (targetRange: string, isRangeSwitch = false) => {
    if (isRangeSwitch) {
      setLoadingRange(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await safeFetchJson<MarketOverviewResponse>(
        `/api/market-overview?range=${encodeURIComponent(targetRange)}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data pasar & indeks.");
    } finally {
      setLoading(false);
      setLoadingRange(false);
    }
  }, []);

  useEffect(() => {
    void loadMarket("1y", false);
  }, [loadMarket]);

  const handleRangeChange = (newRange: string) => {
    setRange(newRange);
    void loadMarket(newRange, true);
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-80" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-72" />
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-72" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void loadMarket(range, false)}
          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer shrink-0"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { ihsg, usdIdr, idxSummary, idxIndices, globalIndices, commodities, topGainers, topLosers, mostActive } = data;
  const activeMovers: IdxMoverItem[] =
    moverTab === "gainers" ? topGainers : moverTab === "losers" ? topLosers : mostActive;

  const breadthTotal = idxSummary.advancers + idxSummary.decliners + idxSummary.unchanged || 1;
  const advPct = (idxSummary.advancers / breadthTotal) * 100;
  const unchPct = (idxSummary.unchanged / breadthTotal) * 100;
  const decPct = (idxSummary.decliners / breadthTotal) * 100;

  return (
    <div className="space-y-6">
      {/* Header & IHSG Chart + IDX Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Bursa Efek Indonesia (IDX) · Pasar Global · Komoditas
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
                IHSG (IDX Composite)
              </h1>
              <span className="text-xs font-mono text-slate-400">^JKSE</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pembaruan: {new Date(data.lastUpdated).toLocaleString("id-ID")} · {idxSummary.sourceNote}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="text-left lg:text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Kurs USD / IDR</div>
              <div className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {usdIdr.price !== null ? `Rp ${usdIdr.price.toLocaleString("id-ID", { maximumFractionDigits: 0 })}` : "—"}
              </div>
              <div className="text-xs">
                <ChangeBadge value={usdIdr.changePercent} />
              </div>
            </div>

            <div className="text-left lg:text-right pl-6 border-l border-slate-200 dark:border-slate-800">
              <div className="text-3xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatPrice(ihsg.price, "PTS")}
              </div>
              <div className="flex items-center lg:justify-end gap-2 text-xs mt-0.5 font-mono tabular-nums">
                <span
                  className={
                    (ihsg.change ?? 0) >= 0
                      ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                      : "text-red-600 dark:text-red-400 font-semibold"
                  }
                >
                  {ihsg.change !== null ? `${ihsg.change >= 0 ? "+" : ""}${ihsg.change.toFixed(2)}` : "—"}
                </span>
                <ChangeBadge value={ihsg.changePercent} />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadMarket(range, false)}
              disabled={loading || loadingRange}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Perbarui
            </button>
          </div>
        </div>

        {/* IHSG Interactive Price Chart */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <PriceHistoryChart
            data={ihsg.history}
            currency="PTS"
            high52w={ihsg.high52w}
            low52w={ihsg.low52w}
            range={range}
            onRangeChange={handleRangeChange}
            loadingRange={loadingRange}
          />
        </div>

        {/* Rangkuman Pasar IDX */}
        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              Rangkuman Pasar Saham IDX
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              Total {idxSummary.totalStocks} emiten aktif tercatat
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Keluasan Pasar (Breadth)</div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono text-xs tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{idxSummary.advancers} Naik</span>
                <span className="text-slate-400">·</span>
                <span className="text-red-600 dark:text-red-400 font-bold">{idxSummary.decliners} Turun</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600 dark:text-slate-300">{idxSummary.unchanged} Tetap</span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-700">
                <div className="bg-emerald-500 h-full" style={{ width: `${advPct}%` }} />
                <div className="bg-slate-400 h-full" style={{ width: `${unchPct}%` }} />
                <div className="bg-red-500 h-full" style={{ width: `${decPct}%` }} />
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Volume Perdagangan</div>
              <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatVolume(idxSummary.totalVolume)} lbr
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Akumulasi seluruh emiten IDX</div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Nilai Transaksi (Turnover)</div>
              <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatCompactCurrency(idxSummary.totalTurnoverIdr, "IDR")}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Estimasi volume × harga</div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Kapitalisasi Pasar IDX</div>
              <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatCompactCurrency(idxSummary.totalMarketCapIdr, "IDR")}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Kapitalisasi seluruh sektor</div>
            </div>
          </div>
        </div>
      </section>

      {/* Grid: Indeks Indonesia & Penggerak Pasar IDX */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Indeks Indonesia */}
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Landmark className="w-4 h-4 text-blue-600" />
                Indeks Saham Indonesia (IDX)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Indeks utama, syariah, &amp; sektoral resmi BEI
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Indeks</th>
                  <th className="py-2 text-right font-medium">Poin</th>
                  <th className="py-2 text-right font-medium">Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {idxIndices.map((idxItem) => (
                  <tr key={idxItem.symbol} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{idxItem.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{idxItem.symbol}</div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatPrice(idxItem.price, "PTS")}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <ChangeBadge value={idxItem.changePercent} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Top Movers IDX */}
        <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Penggerak Pasar IDX</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Klik emiten mana saja untuk langsung membuka analisa fundamentalnya
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {[
                { id: "gainers", label: "Top Gainers" },
                { id: "losers", label: "Top Losers" },
                { id: "active", label: "Teraktif" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMoverTab(tab.id as MoverTab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    moverTab === tab.id
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Emiten</th>
                  <th className="py-2 text-left font-medium hidden sm:table-cell">Sektor IDX</th>
                  <th className="py-2 text-right font-medium">Harga</th>
                  <th className="py-2 text-right font-medium">%</th>
                  <th className="py-2 text-right font-medium hidden md:table-cell">Nilai Transaksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {activeMovers.map((m) => (
                  <tr
                    key={m.symbol}
                    onClick={() => onSelectStock(m.symbol)}
                    className="hover:bg-blue-50/50 dark:hover:bg-blue-950/30 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-2">
                      <div className="font-mono font-bold text-blue-600 dark:text-blue-400">{m.ticker}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[165px]">
                        {m.name}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 hidden sm:table-cell">
                      {m.idxSector}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatPrice(m.close, "IDR")}
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <ChangeBadge value={m.changePercent} />
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 hidden md:table-cell">
                      {formatCompactCurrency(m.valueTraded, "IDR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Grid: Indeks Global & Harga Komoditas */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Global Indices */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-blue-600" />
              Indeks Pasar Global
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Bursa utama Amerika Serikat, Asia-Pasifik, dan Eropa
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Indeks</th>
                  <th className="py-2 text-left font-medium">Wilayah</th>
                  <th className="py-2 text-right font-medium">Level</th>
                  <th className="py-2 text-right font-medium">Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {globalIndices.map((g: MarketQuoteItem) => (
                  <tr key={g.symbol} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{g.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{g.symbol}</div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-500 dark:text-slate-400">{g.regionOrUnit}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatPrice(g.price, "PTS")}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <ChangeBadge value={g.changePercent} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Commodities */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-amber-600" />
              Harga Komoditas Dunia
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Logam mulia, energi, logam industri, dan agrikultur (USD)
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 text-left font-medium">Komoditas</th>
                  <th className="py-2 text-left font-medium">Satuan</th>
                  <th className="py-2 text-right font-medium">Harga</th>
                  <th className="py-2 text-right font-medium">Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {commodities.map((c: MarketQuoteItem) => (
                  <tr key={c.symbol} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">{c.symbol}</div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-500 dark:text-slate-400">{c.regionOrUnit}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatPrice(c.price, "USD")}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <ChangeBadge value={c.changePercent} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            Catatan: Pergerakan harga komoditas energi, logam, dan CPO/agrikultur berdampak langsung pada margin emiten sektor Energi, Barang Baku, dan Konsumen Primer di IDX.
          </div>
        </section>
      </div>
    </div>
  );
};
