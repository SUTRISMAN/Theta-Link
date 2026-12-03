import React, { useState } from "react";
import { Download, Sparkles } from "lucide-react";
import type { AnnualFinancialPeriod, StockDataResponse } from "../types/fundamental";
import {
  computeClientRatios,
  downloadCsv,
  formatPercent,
  formatPrice,
  formatRatio,
  formatScaledNumber,
} from "../utils/formatters";
import { GroupedBarChart, MultiLineChart } from "./Charts";

interface FinancialsTabProps {
  stock: StockDataResponse;
  onRunAutoAnalysis: (stock: StockDataResponse) => void;
}

type StatementView = "income" | "balance" | "cashflow" | "dupont";

export const FinancialsTab: React.FC<FinancialsTabProps> = ({ stock, onRunAutoAnalysis }) => {
  const [view, setView] = useState<StatementView>("income");
  const statements = stock.financialStatements;
  const ratios = computeClientRatios(statements);
  const latestRatio = ratios[ratios.length - 1];

  const renderGrowth = (curr: number | null, prev: number | null) => {
    if (curr === null || prev === null || prev === 0) return "—";
    const pct = ((curr - prev) / Math.abs(prev)) * 100;
    const isPos = pct >= 0;
    return (
      <span className={isPos ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
        {isPos ? "+" : ""}
        {pct.toFixed(1)}%
      </span>
    );
  };

  const incomeRows: Array<{ label: string; key: keyof AnnualFinancialPeriod; isPrice?: boolean; bold?: boolean }> = [
    { label: "Pendapatan (Revenue)", key: "revenue", bold: true },
    { label: "Laba Kotor (Gross Profit)", key: "grossProfit" },
    { label: "Laba Usaha (Operating Income)", key: "operatingIncome" },
    { label: "EBITDA", key: "ebitda" },
    { label: "Laba Bersih (Net Income)", key: "netIncome", bold: true },
    { label: "EPS (per Saham)", key: "eps", isPrice: true },
  ];

  const balanceRows: Array<{ label: string; key: keyof AnnualFinancialPeriod; bold?: boolean }> = [
    { label: "Kas & Setara Kas", key: "cashAndEquivalents" },
    { label: "Total Aset Lancar", key: "totalCurrentAssets" },
    { label: "Total Aset", key: "totalAssets", bold: true },
    { label: "Total Liabilitas Jangka Pendek", key: "totalCurrentLiabilities" },
    { label: "Total Utang Berbunga", key: "totalDebt" },
    { label: "Total Liabilitas", key: "totalLiabilities", bold: true },
    { label: "Total Ekuitas", key: "totalEquity", bold: true },
  ];

  const cashflowRows: Array<{ label: string; key: keyof AnnualFinancialPeriod; bold?: boolean }> = [
    { label: "Arus Kas Operasi (CFO)", key: "operatingCashFlow", bold: true },
    { label: "Arus Kas Investasi (CFI)", key: "investingCashFlow" },
    { label: "Arus Kas Pendanaan (CFF)", key: "financingCashFlow" },
    { label: "Belanja Modal (CapEx)", key: "capex" },
    { label: "Free Cash Flow (FCF)", key: "freeCashFlow", bold: true },
    { label: "Dividen Dibayarkan", key: "dividendsPaid" },
  ];

  const activeRows = view === "income" ? incomeRows : view === "balance" ? balanceRows : cashflowRows;

  const handleExport = () => {
    const periods = statements.map((s) => s.period);
    const headers = ["Pos Keuangan", ...periods];
    const exportRows = activeRows.map((row) => [
      row.label,
      ...statements.map((s) => {
        const val = s[row.key];
        return typeof val === "number" ? val : null;
      }),
    ]);
    downloadCsv(`${stock.symbol}_laporan_${view}.csv`, headers, exportRows);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Laporan Keuangan Historis — {stock.companyName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Semua pos keuangan (kecuali EPS) disajikan dalam satuan{" "}
              <strong className="text-slate-700 dark:text-slate-200">{stock.unitScale}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {[
                { id: "income", label: "Laba Rugi" },
                { id: "balance", label: "Neraca" },
                { id: "cashflow", label: "Arus Kas" },
                { id: "dupont", label: "DuPont & Rasio" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setView(t.id as StatementView)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    view === t.id
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>

            <button
              type="button"
              onClick={() => onRunAutoAnalysis(stock)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Analisa Otomatis
            </button>
          </div>
        </div>
      </div>

      {statements.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Data laporan keuangan multi-tahun belum tersedia untuk saham ini.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Anda dapat mengunggah PDF atau CSV laporan keuangan secara langsung di tab Analisa Otomatis.
          </p>
        </div>
      ) : (
        <>
          {/* Contextual Charts */}
          {view === "income" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <GroupedBarChart
                  title="Pendapatan, Laba Usaha & Laba Bersih"
                  subtitle={`Satuan ${stock.unitScale}`}
                  data={statements.map((s) => ({
                    period: s.period,
                    revenue: s.revenue,
                    operatingIncome: s.operatingIncome,
                    netIncome: s.netIncome,
                  }))}
                  xKey="period"
                  currency={stock.currency}
                  series={[
                    { key: "revenue", label: "Pendapatan", color: "#2563EB" },
                    { key: "operatingIncome", label: "Laba Usaha", color: "#0D9488" },
                    { key: "netIncome", label: "Laba Bersih", color: "#16A34A" },
                  ]}
                />
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <MultiLineChart
                  title="Evolusi Margin Laba"
                  subtitle="Gross, Operating, dan Net Margin (%)"
                  data={ratios.map((r) => ({
                    period: r.period,
                    grossMargin: r.grossMargin,
                    operatingMargin: r.operatingMargin,
                    netMargin: r.netMargin,
                  }))}
                  xKey="period"
                  series={[
                    { key: "grossMargin", label: "Gross Margin", color: "#64748B" },
                    { key: "operatingMargin", label: "Operating Margin", color: "#2563EB" },
                    { key: "netMargin", label: "Net Margin", color: "#16A34A" },
                  ]}
                />
              </div>
            </div>
          )}

          {view === "balance" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <GroupedBarChart
                  title="Struktur Neraca: Aset, Liabilitas & Ekuitas"
                  subtitle={`Satuan ${stock.unitScale}`}
                  data={statements.map((s) => ({
                    period: s.period,
                    totalAssets: s.totalAssets,
                    totalLiabilities: s.totalLiabilities,
                    totalEquity: s.totalEquity,
                  }))}
                  xKey="period"
                  currency={stock.currency}
                  series={[
                    { key: "totalAssets", label: "Total Aset", color: "#2563EB" },
                    { key: "totalLiabilities", label: "Total Liabilitas", color: "#D97706" },
                    { key: "totalEquity", label: "Total Ekuitas", color: "#16A34A" },
                  ]}
                />
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <GroupedBarChart
                  title="Posisi Kas vs Total Utang"
                  subtitle={`Satuan ${stock.unitScale}`}
                  data={statements.map((s) => ({
                    period: s.period,
                    cashAndEquivalents: s.cashAndEquivalents,
                    totalDebt: s.totalDebt,
                  }))}
                  xKey="period"
                  currency={stock.currency}
                  series={[
                    { key: "cashAndEquivalents", label: "Kas & Setara Kas", color: "#0D9488" },
                    { key: "totalDebt", label: "Total Utang", color: "#DC2626" },
                  ]}
                />
              </div>
            </div>
          )}

          {view === "cashflow" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <GroupedBarChart
                  title="Arus Kas Operasi, CapEx & Free Cash Flow"
                  subtitle={`Satuan ${stock.unitScale}`}
                  data={statements.map((s) => ({
                    period: s.period,
                    operatingCashFlow: s.operatingCashFlow,
                    capex: s.capex !== null ? Math.abs(s.capex) : null,
                    freeCashFlow: s.freeCashFlow,
                  }))}
                  xKey="period"
                  currency={stock.currency}
                  series={[
                    { key: "operatingCashFlow", label: "Arus Kas Operasi", color: "#2563EB" },
                    { key: "capex", label: "CapEx (Absolut)", color: "#D97706" },
                    { key: "freeCashFlow", label: "Free Cash Flow", color: "#16A34A" },
                  ]}
                />
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <MultiLineChart
                  title="Rasio Konversi Kas (OCF / Laba Bersih) & FCF Margin"
                  subtitle="Mengukur kualitas kas dari laba akuntansi"
                  data={ratios.map((r) => ({
                    period: r.period,
                    cashConversion: r.cashConversion,
                    fcfMargin: r.fcfMargin,
                  }))}
                  xKey="period"
                  series={[
                    { key: "cashConversion", label: "Konversi Kas (%)", color: "#0D9488" },
                    { key: "fcfMargin", label: "FCF Margin (%)", color: "#2563EB" },
                  ]}
                />
              </div>
            </div>
          )}

          {view === "dupont" && latestRatio && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Dekomposisi DuPont ROE — Periode {latestRatio.period}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ROE = Net Profit Margin × Asset Turnover × Equity Multiplier (Leverage)
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Net Profit Margin</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPercent(latestRatio.netMargin)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Efisiensi profitabilitas</div>
                </div>
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Asset Turnover</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatRatio(latestRatio.assetTurnover)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Efisiensi penggunaan aset</div>
                </div>
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Equity Multiplier</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatRatio(latestRatio.equityMultiplier)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Faktor leverage aset/ekuitas</div>
                </div>
                <div className="p-4 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30">
                  <div className="text-xs text-blue-700 dark:text-blue-300 font-medium">Return on Equity (ROE)</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">
                    {formatPercent(latestRatio.roe)}
                  </div>
                  <div className="mt-1 text-[11px] text-blue-600/80 dark:text-blue-400/80">
                    Imbal hasil ekuitas terhitung
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 text-left font-medium">Rasio Terhitung</th>
                      {ratios.map((r) => (
                        <th key={r.period} className="py-2.5 text-right font-mono font-medium">
                          {r.period}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">
                        Pertumbuhan Pendapatan YoY
                      </td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right">
                          {formatPercent(r.revenueGrowthYoY, true)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">
                        Pertumbuhan Laba Bersih YoY
                      </td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right">
                          {formatPercent(r.netIncomeGrowthYoY, true)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">Net Margin</td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right">
                          {formatPercent(r.netMargin)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">ROE</td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right font-semibold text-slate-900 dark:text-white">
                          {formatPercent(r.roe)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">ROA</td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right">
                          {formatPercent(r.roa)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">DER</td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right">
                          {formatRatio(r.der)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 font-sans font-medium text-slate-700 dark:text-slate-300">
                        Current Ratio
                      </td>
                      {ratios.map((r) => (
                        <td key={r.period} className="py-2.5 text-right">
                          {formatRatio(r.currentRatio)}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tabular Data Statement */}
          {view !== "dupont" && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5 text-left font-semibold">Pos Laporan ({stock.unitScale})</th>
                      {statements.map((s) => (
                        <th key={s.period} className="py-3 px-4 text-right font-mono font-semibold">
                          {s.period}
                        </th>
                      ))}
                      <th className="py-3 px-5 text-right font-mono font-semibold">YoY Terbaru</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeRows.map((row) => {
                      const latestVal = statements[statements.length - 1]?.[row.key];
                      const prevVal = statements.length >= 2 ? statements[statements.length - 2]?.[row.key] : null;
                      const isPrice = "isPrice" in row && row.isPrice;

                      return (
                        <tr
                          key={row.key}
                          className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors ${
                            row.bold ? "bg-slate-50/40 dark:bg-slate-800/20" : ""
                          }`}
                        >
                          <td
                            className={`py-3 px-5 text-xs sm:text-sm ${
                              row.bold
                                ? "font-semibold text-slate-900 dark:text-white"
                                : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {row.label}
                          </td>
                          {statements.map((s) => {
                            const val = s[row.key] as number | null;
                            return (
                              <td
                                key={s.period}
                                className={`py-3 px-4 text-right font-mono tabular-nums text-xs sm:text-sm ${
                                  row.bold
                                    ? "font-semibold text-slate-900 dark:text-white"
                                    : "text-slate-700 dark:text-slate-300"
                                }`}
                              >
                                {isPrice
                                  ? formatPrice(val, stock.currency)
                                  : formatScaledNumber(val, stock.currency)}
                              </td>
                            );
                          })}
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-xs sm:text-sm font-medium">
                            {renderGrowth(
                              typeof latestVal === "number" ? latestVal : null,
                              typeof prevVal === "number" ? prevVal : null
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
