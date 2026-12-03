import React from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  MinusCircle,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import type { PricePoint, StockDataResponse } from "../types/fundamental";
import {
  computeClientRatios,
  evaluateFundamentals,
  formatCompactCurrency,
  formatPercent,
  formatPrice,
  formatRatio,
  formatVolume,
} from "../utils/formatters";
import { GroupedBarChart, MultiLineChart, PriceHistoryChart } from "./Charts";

interface OverviewTabProps {
  stock: StockDataResponse;
  priceHistory: PricePoint[];
  chartRange: string;
  onRangeChange: (range: string) => void;
  loadingChart: boolean;
  onRefresh: () => void;
  refreshing: boolean;
  onNavigateTab: (tab: "overview" | "statistics" | "financials" | "fairvalue" | "analyzer" | "compare") => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  stock,
  priceHistory,
  chartRange,
  onRangeChange,
  loadingChart,
  onRefresh,
  refreshing,
  onNavigateTab,
}) => {
  const { quote, keyStatistics: ks, financialStatements, analysis, sources } = stock;
  const evaluation = evaluateFundamentals(stock);
  const ratios = computeClientRatios(financialStatements);

  const isPriceUp = (quote.change ?? 0) >= 0;
  const verdictMeta = {
    Undervalued: {
      text: "Undervalued",
      cls: "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/80",
      Icon: CheckCircle2,
    },
    Wajar: {
      text: "Valuasi Wajar",
      cls: "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800/80",
      Icon: MinusCircle,
    },
    Overvalued: {
      text: "Overvalued",
      cls: "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800/80",
      Icon: AlertTriangle,
    },
    Netral: {
      text: "Netral",
      cls: "text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700",
      Icon: MinusCircle,
    },
  }[analysis.valuationVerdict];

  const VerdictIcon = verdictMeta.Icon;

  const revenueChartData = financialStatements.map((f) => ({
    period: f.period,
    revenue: f.revenue,
    netIncome: f.netIncome,
    operatingCashFlow: f.operatingCashFlow,
  }));

  const marginChartData = ratios.map((r) => ({
    period: r.period,
    grossMargin: r.grossMargin,
    operatingMargin: r.operatingMargin,
    netMargin: r.netMargin,
    roe: r.roe,
  }));

  const formattedDate = (() => {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(stock.lastUpdated));
    } catch {
      return stock.lastUpdated;
    }
  })();

  return (
    <div className="space-y-6">
      {/* Stock Identity & Live Price Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{stock.symbol}</span>
              <span aria-hidden="true">·</span>
              <span>{stock.exchange}</span>
              <span aria-hidden="true">·</span>
              <span>{stock.sector}</span>
              <span aria-hidden="true">·</span>
              <span>{stock.currency}</span>
              <span aria-hidden="true">·</span>
              <span>Diperbarui {formattedDate}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                {stock.companyName}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border ${verdictMeta.cls}`}
              >
                <VerdictIcon className="w-3.5 h-3.5" />
                {verdictMeta.text}
              </span>
            </div>

            {stock.description && (
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                {stock.description}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col sm:items-end justify-between gap-3 shrink-0">
            <div className="lg:text-right">
              <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatPrice(quote.price, stock.currency)}
              </div>
              <div className="mt-1 flex items-center lg:justify-end gap-2 text-sm font-mono tabular-nums">
                {quote.change !== null || quote.changePercent !== null ? (
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      isPriceUp ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {isPriceUp ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                    {quote.change !== null ? `${quote.change > 0 ? "+" : ""}${quote.change.toLocaleString("id-ID")}` : ""}
                    {quote.changePercent !== null ? ` (${formatPercent(quote.changePercent, true)})` : ""}
                  </span>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">Harga penutupan terakhir</span>
                )}
              </div>
              {quote.volume !== null && (
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  Vol: {formatVolume(quote.volume)}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Memperbarui..." : "Segarkan Data"}
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab("statistics")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lihat Semua Rasio
              </button>
            </div>
          </div>
        </div>

        {/* 4-column Key KPI Strip separated by hairline */}
        <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Kapitalisasi Pasar</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatCompactCurrency(ks.marketCap, stock.currency)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              EV: {formatCompactCurrency(ks.enterpriseValue, stock.currency)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Valuasi (PER / PBV)</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatRatio(ks.peRatio)} <span className="text-slate-400 font-normal">/</span> {formatRatio(ks.pbvRatio)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              EV/EBITDA: {formatRatio(ks.evToEbitda)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Profitabilitas (ROE / NPM)</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPercent(ks.roe)} <span className="text-slate-400 font-normal">/</span>{" "}
              {formatPercent(ks.netProfitMargin)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              ROA: {formatPercent(ks.roa)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Dividen Yield &amp; DER</div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPercent(ks.dividendYield)} <span className="text-slate-400 font-normal">/</span>{" "}
              {formatRatio(ks.debtToEquity)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              EPS TTM: {formatPrice(ks.epsTtm, stock.currency)}
            </div>
          </div>
        </div>
      </section>

      {/* Price Chart + Fundamental Screening & Graham Intrinsic Value */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <PriceHistoryChart
            data={priceHistory}
            currency={stock.currency}
            high52w={quote.high52w}
            low52w={quote.low52w}
            range={chartRange}
            onRangeChange={onRangeChange}
            loadingRange={loadingChart}
          />
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Evaluasi Fundamental Kuantitatif
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {evaluation.passedCount} dari {evaluation.applicableCount} kriteria terpenuhi
                </p>
              </div>
              {evaluation.grahamNumber !== null && (
                <div className="text-right">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Estimasi Graham</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPrice(evaluation.grahamNumber, stock.currency)}
                  </div>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {evaluation.checks.map((item) => {
                const statusInfo = {
                  pass: { label: "Memenuhi", cls: "text-emerald-600 dark:text-emerald-400", Icon: CheckCircle2 },
                  warn: { label: "Perhatian", cls: "text-amber-600 dark:text-amber-400", Icon: MinusCircle },
                  fail: { label: "Di Bawah Target", cls: "text-red-600 dark:text-red-400", Icon: AlertTriangle },
                  na: { label: "N/A", cls: "text-slate-400 dark:text-slate-500", Icon: MinusCircle },
                }[item.status];
                const StatusIcon = statusInfo.Icon;

                return (
                  <div key={item.label} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.detail}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {item.valueText}
                      </div>
                      <div className={`inline-flex items-center gap-1 text-[11px] font-medium ${statusInfo.cls}`}>
                        <StatusIcon className="w-3 h-3" />
                        {statusInfo.label}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {(evaluation.marginOfSafetyPct !== null || evaluation.revenueCagrPct !== null) && (
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
              <span>
                Margin of Safety:{" "}
                <strong
                  className={
                    (evaluation.marginOfSafetyPct ?? 0) >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-red-600 dark:text-red-400"
                  }
                >
                  {evaluation.marginOfSafetyPct !== null ? formatPercent(evaluation.marginOfSafetyPct, true) : "—"}
                </strong>
              </span>
              <span>
                CAGR Revenue:{" "}
                <strong className="text-slate-900 dark:text-slate-100">
                  {formatPercent(evaluation.revenueCagrPct, true)}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Year Financial Visualization */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <GroupedBarChart
            title="Pertumbuhan Pendapatan, Laba & Arus Kas"
            subtitle={`Dalam satuan ${stock.unitScale}`}
            data={revenueChartData}
            xKey="period"
            currency={stock.currency}
            series={[
              { key: "revenue", label: "Pendapatan", color: "#2563EB" },
              { key: "netIncome", label: "Laba Bersih", color: "#16A34A" },
              { key: "operatingCashFlow", label: "Arus Kas Operasi", color: "#0D9488" },
            ]}
          />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <MultiLineChart
            title="Tren Margin Profitabilitas & ROE"
            subtitle="Persentase efisiensi operasional tahunan"
            data={marginChartData}
            xKey="period"
            series={[
              { key: "grossMargin", label: "Gross Margin", color: "#64748B" },
              { key: "operatingMargin", label: "Operating Margin", color: "#2563EB" },
              { key: "netMargin", label: "Net Margin", color: "#16A34A" },
              { key: "roe", label: "ROE", color: "#D97706" },
            ]}
          />
        </div>
      </div>

      {/* Executive Fundamental Insights */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Ringkasan Analisa Fundamental
            </h2>
            {analysis.headline && (
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mt-1">{analysis.headline}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("financials")}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Buka Rincian Laporan Keuangan →
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {analysis.executiveSummary && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{analysis.executiveSummary}</p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Katalis &amp; Kekuatan Utama
              </h3>
              <ul className="space-y-2">
                {analysis.catalysts.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Risiko &amp; Hal yang Perlu Diwaspadai
              </h3>
              <ul className="space-y-2">
                {analysis.risks.map((r, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {(analysis.valuationNote || analysis.financialHealthNote) && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-600 dark:text-slate-300">
              {analysis.valuationNote && (
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">Catatan Valuasi</div>
                  <p className="leading-relaxed">{analysis.valuationNote}</p>
                </div>
              )}
              {analysis.financialHealthNote && (
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                    Kesehatan Neraca &amp; Arus Kas
                  </div>
                  <p className="leading-relaxed">{analysis.financialHealthNote}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Verified Data Sources */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Sumber Data &amp; Referensi Terverifikasi ({stock.priceSource})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            IDX · Yahoo Finance · Google Finance · TradingView
          </span>
        </div>
        {sources.length > 0 ? (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {sources.slice(0, 8).map((src, i) => (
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
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Data harga dan fundamental diambil dari agregasi bursa publik dan ringkasan pasar terkini.
          </p>
        )}
      </section>
    </div>
  );
};
