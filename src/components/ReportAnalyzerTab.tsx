import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import type { ReportAnalysisResult, StockDataResponse } from "../types/fundamental";
import { safeFetchJson } from "../utils/api";
import {
  downloadCsv,
  formatPercent,
  formatRatio,
  formatScaledNumber,
} from "../utils/formatters";
import { GroupedBarChart, MultiLineChart } from "./Charts";

interface ReportAnalyzerTabProps {
  activeStock: StockDataResponse | null;
  pendingAutoStock: StockDataResponse | null;
  onConsumeAutoStock: () => void;
}

export const ReportAnalyzerTab: React.FC<ReportAnalyzerTabProps> = ({
  activeStock,
  pendingAutoStock,
  onConsumeAutoStock,
}) => {
  const [inputMode, setInputMode] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    sizeKb: number;
  } | null>(null);
  const [rawText, setRawText] = useState("");
  const [companyHint, setCompanyHint] = useState("");
  const [tickerHint, setTickerHint] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReportAnalysisResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runAnalysisFromStock = async (stock: StockDataResponse) => {
    setLoading(true);
    setError(null);
    const payloadText = [
      `Perusahaan: ${stock.companyName} (${stock.symbol})`,
      `Bursa: ${stock.exchange} | Sektor: ${stock.sector} | Mata Uang: ${stock.currency} | Satuan: ${stock.unitScale}`,
      `Key Statistics: PER=${stock.keyStatistics.peRatio}, PBV=${stock.keyStatistics.pbvRatio}, ROE=${stock.keyStatistics.roe}%, ROA=${stock.keyStatistics.roa}%, DER=${stock.keyStatistics.debtToEquity}, DividendYield=${stock.keyStatistics.dividendYield}%`,
      "",
      "Tabel Laporan Keuangan Multi-Tahun:",
      JSON.stringify(stock.financialStatements, null, 2),
    ].join("\n");

    try {
      const data = await safeFetchJson<ReportAnalysisResult>("/api/analyze-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: payloadText,
          companyHint: stock.companyName,
          tickerHint: stock.symbol,
        }),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat menganalisa.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (pendingAutoStock) {
      onConsumeAutoStock();
      void runAnalysisFromStock(pendingAutoStock);
    }
  }, [pendingAutoStock, onConsumeAutoStock]);

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > 15 * 1024 * 1024) {
      setError("Ukuran file melebihi batas 15 MB.");
      return;
    }

    const mimeMap: Record<string, string> = {
      pdf: "application/pdf",
      csv: "text/csv",
      txt: "text/plain",
      json: "application/json",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
    };
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const resolvedMime = file.type || mimeMap[ext] || "";
    if (!Object.values(mimeMap).includes(resolvedMime)) {
      setError("Format file tidak didukung. Gunakan PDF, CSV, TXT, JSON, PNG, atau JPG.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      setSelectedFile({
        name: file.name,
        mimeType: resolvedMime,
        base64,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const payload =
        inputMode === "file" && selectedFile
          ? {
              fileData: selectedFile.base64,
              mimeType: selectedFile.mimeType,
              fileName: selectedFile.name,
              companyHint: companyHint.trim() || undefined,
              tickerHint: tickerHint.trim() || undefined,
            }
          : {
              rawText: rawText.trim(),
              companyHint: companyHint.trim() || undefined,
              tickerHint: tickerHint.trim() || undefined,
            };

      const data = await safeFetchJson<ReportAnalysisResult>("/api/analyze-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan saat menganalisa laporan.");
    } finally {
      setLoading(false);
    }
  };

  const latestRatio = result?.computedRatios[result.computedRatios.length - 1];

  const handleExportReport = () => {
    if (!result) return;
    const headers = [
      "Periode",
      `Pendapatan (${result.unitScale})`,
      `Laba Kotor (${result.unitScale})`,
      `Laba Usaha (${result.unitScale})`,
      `Laba Bersih (${result.unitScale})`,
      `Total Aset (${result.unitScale})`,
      `Total Liabilitas (${result.unitScale})`,
      `Total Ekuitas (${result.unitScale})`,
      `Arus Kas Operasi (${result.unitScale})`,
      `Free Cash Flow (${result.unitScale})`,
    ];
    const rows = result.periods.map((p) => [
      p.period,
      p.revenue,
      p.grossProfit,
      p.operatingIncome,
      p.netIncome,
      p.totalAssets,
      p.totalLiabilities,
      p.totalEquity,
      p.operatingCashFlow,
      p.freeCashFlow,
    ]);
    downloadCsv(`${result.ticker || "laporan"}_ekstraksi_keuangan.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Input & Upload Workbench */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Analisa Laporan Keuangan Otomatis
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Unggah PDF laporan keuangan IDX/tahunan, file CSV/TXT, foto tabel laporan, atau tempel data keuangan untuk ekstraksi &amp; visualisasi otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeStock && activeStock.financialStatements.length > 0 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => runAnalysisFromStock(activeStock)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Analisa Saham Aktif ({activeStock.symbol})
              </button>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setInputMode("file")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  inputMode === "file"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Unggah File
              </button>
              <button
                type="button"
                onClick={() => setInputMode("text")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  inputMode === "text"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Tempel Teks / Tabel
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Perusahaan (Opsional)
              </label>
              <input
                type="text"
                value={companyHint}
                onChange={(e) => setCompanyHint(e.target.value)}
                placeholder="Contoh: PT Bank Central Asia Tbk"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Kode Saham / Ticker (Opsional)
              </label>
              <input
                type="text"
                value={tickerHint}
                onChange={(e) => setTickerHint(e.target.value)}
                placeholder="Contoh: BBCA.JK"
                className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
          </div>

          {inputMode === "file" ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileChange(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-800/20"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.txt,.json,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              <Upload className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              {selectedFile ? (
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                    {selectedFile.name}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {selectedFile.mimeType} · {selectedFile.sizeKb} KB · Klik untuk mengganti file
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Seret &amp; lepas file laporan keuangan di sini, atau klik untuk memilih
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Mendukung PDF Laporan Tahunan/Kuartalan IDX, CSV, TXT, JSON, atau gambar tabel (maks. 15 MB)
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Tempel Teks Laporan Laba Rugi, Neraca, dan Arus Kas
              </label>
              <textarea
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Tempel salinan angka dari laporan keuangan PDF, CSV, atau halaman web (misal: Pendapatan 2023-2025, Laba Bersih, Total Aset, Ekuitas, Arus Kas Operasi)..."
                className="w-full p-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={loading || (inputMode === "file" ? !selectedFile : rawText.trim().length < 20)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {loading ? "Menganalisa Laporan Keuangan..." : "Jalankan Analisa Otomatis"}
            </button>
          </div>
        </form>
      </section>

      {/* Automated Visual Dashboard Output */}
      {result && (
        <div className="space-y-6">
          {/* Result Summary Header + 4 KPIs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {result.ticker || "EMITEN"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{result.reportTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span>Satuan: {result.unitScale}</span>
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mt-1">{result.companyName}</h3>
              </div>

              <button
                type="button"
                onClick={handleExportReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor Hasil (CSV)
              </button>
            </div>

            {latestRatio && (
              <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-6">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pertumbuhan Pendapatan ({latestRatio.period})
                  </div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPercent(latestRatio.revenueGrowthYoY, true)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Laba YoY: {formatPercent(latestRatio.netIncomeGrowthYoY, true)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Net Profit Margin</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPercent(latestRatio.netMargin)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Operating Margin: {formatPercent(latestRatio.operatingMargin)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Return on Equity (ROE)</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPercent(latestRatio.roe)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    ROA: {formatPercent(latestRatio.roa)} · DER: {formatRatio(latestRatio.der)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Rasio Konversi Kas (OCF/NI)</div>
                  <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatPercent(latestRatio.cashConversion)}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    FCF Margin: {formatPercent(latestRatio.fcfMargin)}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Visual Charts Grid */}
          {result.periods.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <GroupedBarChart
                  title="Kinerja Pendapatan, Laba & Arus Kas"
                  subtitle={`Dalam ${result.unitScale}`}
                  data={result.periods.map((p) => ({
                    period: p.period,
                    revenue: p.revenue,
                    netIncome: p.netIncome,
                    operatingCashFlow: p.operatingCashFlow,
                  }))}
                  xKey="period"
                  currency={result.currency}
                  series={[
                    { key: "revenue", label: "Pendapatan", color: "#2563EB" },
                    { key: "netIncome", label: "Laba Bersih", color: "#16A34A" },
                    { key: "operatingCashFlow", label: "Arus Kas Operasi", color: "#0D9488" },
                  ]}
                />
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
                <GroupedBarChart
                  title="Struktur Neraca (Aset, Liabilitas, Ekuitas)"
                  subtitle={`Dalam ${result.unitScale}`}
                  data={result.periods.map((p) => ({
                    period: p.period,
                    totalAssets: p.totalAssets,
                    totalLiabilities: p.totalLiabilities,
                    totalEquity: p.totalEquity,
                  }))}
                  xKey="period"
                  currency={result.currency}
                  series={[
                    { key: "totalAssets", label: "Total Aset", color: "#2563EB" },
                    { key: "totalLiabilities", label: "Total Liabilitas", color: "#D97706" },
                    { key: "totalEquity", label: "Total Ekuitas", color: "#16A34A" },
                  ]}
                />
              </div>
            </div>
          )}

          {result.computedRatios.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              <MultiLineChart
                title="Tren Profitabilitas & Efisiensi Modal"
                subtitle="Gross Margin, Operating Margin, Net Margin, dan ROE (%)"
                data={result.computedRatios.map((r) => ({
                  period: r.period,
                  grossMargin: r.grossMargin,
                  operatingMargin: r.operatingMargin,
                  netMargin: r.netMargin,
                  roe: r.roe,
                }))}
                xKey="period"
                series={[
                  { key: "grossMargin", label: "Gross Margin", color: "#64748B" },
                  { key: "operatingMargin", label: "Operating Margin", color: "#2563EB" },
                  { key: "netMargin", label: "Net Margin", color: "#16A34A" },
                  { key: "roe", label: "ROE", color: "#D97706" },
                ]}
              />
            </div>
          )}

          {/* Narrative Diagnostic Insights */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Ringkasan Eksekutif</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {result.executiveSummary}
              </p>
            </div>

            <div className="pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">Kualitas Laba</h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.earningsQuality}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">Kesehatan Neraca</h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.balanceSheetHealth}
                </p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1.5">Efisiensi Arus Kas</h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.cashFlowInsight}
                </p>
              </div>
            </div>

            <div className="pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Kekuatan Fundamental</h4>
                <ul className="space-y-2">
                  {result.strengths.map((s, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                  Perhatian &amp; Red Flags
                </h4>
                <ul className="space-y-2">
                  {result.redFlags.map((r, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-1">Kesimpulan untuk Investor</h4>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{result.investorTakeaway}</p>
            </div>
          </section>

          {/* Extracted Financial Numbers Table */}
          {result.periods.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Data Keuangan Terekstrak ({result.unitScale})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5 text-left font-semibold">Pos Keuangan</th>
                      {result.periods.map((p) => (
                        <th key={p.period} className="py-3 px-4 text-right font-mono font-semibold">
                          {p.period}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[
                      { label: "Pendapatan", key: "revenue" as const },
                      { label: "Laba Kotor", key: "grossProfit" as const },
                      { label: "Laba Usaha", key: "operatingIncome" as const },
                      { label: "Laba Bersih", key: "netIncome" as const },
                      { label: "Kas & Setara Kas", key: "cashAndEquivalents" as const },
                      { label: "Total Aset", key: "totalAssets" as const },
                      { label: "Total Utang", key: "totalDebt" as const },
                      { label: "Total Liabilitas", key: "totalLiabilities" as const },
                      { label: "Total Ekuitas", key: "totalEquity" as const },
                      { label: "Arus Kas Operasi", key: "operatingCashFlow" as const },
                      { label: "Free Cash Flow", key: "freeCashFlow" as const },
                    ].map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-5 font-medium text-slate-700 dark:text-slate-300">{row.label}</td>
                        {result.periods.map((p) => (
                          <td
                            key={p.period}
                            className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100"
                          >
                            {formatScaledNumber(p[row.key], result.currency)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
