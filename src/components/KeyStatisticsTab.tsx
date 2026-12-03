import React, { useState } from "react";
import { Download, Search } from "lucide-react";
import type { StockDataResponse } from "../types/fundamental";
import {
  downloadCsv,
  formatCompactCurrency,
  formatPercent,
  formatPrice,
  formatRatio,
  formatVolume,
} from "../utils/formatters";

interface KeyStatisticsTabProps {
  stock: StockDataResponse;
}

interface StatRow {
  category: string;
  label: string;
  value: string;
  rawValue: number | null;
  note: string;
  status?: "good" | "caution" | "high" | "neutral";
}

export const KeyStatisticsTab: React.FC<KeyStatisticsTabProps> = ({ stock }) => {
  const [query, setQuery] = useState("");
  const { keyStatistics: ks, quote, currency } = stock;

  const rows: StatRow[] = [
    // Valuasi & Ukuran Pasar
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Market Capitalization (Kapitalisasi Pasar)",
      value: formatCompactCurrency(ks.marketCap, currency),
      rawValue: ks.marketCap,
      note: "Nilai total ekuitas perusahaan di pasar (Harga × Jumlah Saham Beredar).",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Enterprise Value (EV)",
      value: formatCompactCurrency(ks.enterpriseValue, currency),
      rawValue: ks.enterpriseValue,
      note: "Market Cap ditambah total utang dikurangi kas dan setara kas.",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Trailing P/E Ratio (PER TTM)",
      value: formatRatio(ks.peRatio),
      rawValue: ks.peRatio,
      note: "Harga saham dibagi laba per lembar saham 12 bulan terakhir.",
      status: ks.peRatio === null ? "neutral" : ks.peRatio > 0 && ks.peRatio <= 18 ? "good" : ks.peRatio <= 30 ? "caution" : "high",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Forward P/E Ratio",
      value: formatRatio(ks.forwardPe),
      rawValue: ks.forwardPe,
      note: "Harga saham dibagi proyeksi laba per lembar saham 12 bulan ke depan.",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Price to Book Value (PBV)",
      value: formatRatio(ks.pbvRatio),
      rawValue: ks.pbvRatio,
      note: "Perbandingan harga pasar saham terhadap nilai buku ekuitas per saham.",
      status: ks.pbvRatio === null ? "neutral" : ks.pbvRatio > 0 && ks.pbvRatio <= 2 ? "good" : ks.pbvRatio <= 4 ? "caution" : "high",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Price to Sales (P/S)",
      value: formatRatio(ks.priceToSales),
      rawValue: ks.priceToSales,
      note: "Kapitalisasi pasar dibagi total pendapatan tahunan (TTM).",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "EV / EBITDA",
      value: formatRatio(ks.evToEbitda),
      rawValue: ks.evToEbitda,
      note: "Metrik valuasi bebas struktur utang; umumnya wajar di bawah 10x–12x.",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "PEG Ratio",
      value: formatRatio(ks.pegRatio, ""),
      rawValue: ks.pegRatio,
      note: "PER dibagi tingkat pertumbuhan laba; di bawah 1.0 sering dianggap atraktif.",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "EPS (TTM)",
      value: formatPrice(ks.epsTtm, currency),
      rawValue: ks.epsTtm,
      note: "Laba bersih per lembar saham selama 12 bulan terakhir.",
    },
    {
      category: "Valuasi & Ukuran Pasar",
      label: "Book Value Per Share (BVPS)",
      value: formatPrice(ks.bvps, currency),
      rawValue: ks.bvps,
      note: "Nilai buku ekuitas bersih per lembar saham.",
    },

    // Profitabilitas & Efisiensi
    {
      category: "Profitabilitas & Efisiensi",
      label: "Return on Equity (ROE)",
      value: formatPercent(ks.roe),
      rawValue: ks.roe,
      note: "Efektivitas perusahaan menghasilkan laba dari modal pemegang saham.",
      status: ks.roe === null ? "neutral" : ks.roe >= 15 ? "good" : ks.roe >= 8 ? "caution" : "high",
    },
    {
      category: "Profitabilitas & Efisiensi",
      label: "Return on Assets (ROA)",
      value: formatPercent(ks.roa),
      rawValue: ks.roa,
      note: "Efisiensi pemanfaatan seluruh aset perusahaan untuk menghasilkan laba.",
    },
    {
      category: "Profitabilitas & Efisiensi",
      label: "Return on Invested Capital (ROIC)",
      value: formatPercent(ks.roic),
      rawValue: ks.roic,
      note: "Imbal hasil atas seluruh modal yang diinvestasikan (ekuitas + utang).",
    },
    {
      category: "Profitabilitas & Efisiensi",
      label: "Gross Profit Margin (GPM)",
      value: formatPercent(ks.grossMargin),
      rawValue: ks.grossMargin,
      note: "Persentase laba kotor terhadap pendapatan; cerminan kekuatan harga.",
    },
    {
      category: "Profitabilitas & Efisiensi",
      label: "Operating Margin (OPM)",
      value: formatPercent(ks.operatingMargin),
      rawValue: ks.operatingMargin,
      note: "Persentase laba usaha terhadap pendapatan sebelum bunga dan pajak.",
    },
    {
      category: "Profitabilitas & Efisiensi",
      label: "Net Profit Margin (NPM)",
      value: formatPercent(ks.netProfitMargin),
      rawValue: ks.netProfitMargin,
      note: "Persentase laba bersih akhir yang tersisa dari setiap unit pendapatan.",
    },

    // Kesehatan Neraca & Likuiditas
    {
      category: "Kesehatan Neraca & Likuiditas",
      label: "Debt to Equity Ratio (DER)",
      value: formatRatio(ks.debtToEquity),
      rawValue: ks.debtToEquity,
      note: "Total utang berbunga/liabilitas dibagi total ekuitas.",
      status: ks.debtToEquity === null ? "neutral" : ks.debtToEquity <= 1.0 ? "good" : ks.debtToEquity <= 2.0 ? "caution" : "high",
    },
    {
      category: "Kesehatan Neraca & Likuiditas",
      label: "Debt to Assets Ratio (DAR)",
      value: formatRatio(ks.debtToAssets),
      rawValue: ks.debtToAssets,
      note: "Proporsi aset perusahaan yang dibiayai oleh utang.",
    },
    {
      category: "Kesehatan Neraca & Likuiditas",
      label: "Current Ratio",
      value: formatRatio(ks.currentRatio),
      rawValue: ks.currentRatio,
      note: "Aset lancar dibagi liabilitas jangka pendek; ideal > 1.2x untuk non-bank.",
    },
    {
      category: "Kesehatan Neraca & Likuiditas",
      label: "Quick Ratio",
      value: formatRatio(ks.quickRatio),
      rawValue: ks.quickRatio,
      note: "Likuiditas cepat (aset lancar dikurangi persediaan dibagi utang lancar).",
    },
    {
      category: "Kesehatan Neraca & Likuiditas",
      label: "Interest Coverage Ratio",
      value: formatRatio(ks.interestCoverage),
      rawValue: ks.interestCoverage,
      note: "Kemampuan laba usaha (EBIT) menutup beban bunga tahunan.",
    },

    // Dividen, Arus Kas & Perdagangan
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Dividend Yield",
      value: formatPercent(ks.dividendYield),
      rawValue: ks.dividendYield,
      note: "Imbal hasil dividen tahunan terhadap harga saham saat ini.",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Dividend Per Share (DPS)",
      value: formatPrice(ks.dividendPerShare, currency),
      rawValue: ks.dividendPerShare,
      note: "Total dividen tunai per lembar saham dalam 12 bulan terakhir.",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Dividend Payout Ratio",
      value: formatPercent(ks.payoutRatio),
      rawValue: ks.payoutRatio,
      note: "Persentase laba bersih yang dibagikan sebagai dividen kepada pemegang saham.",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Frekuensi Pembagian Dividen",
      value:
        ks.dividendFrequencyPerYear === null
          ? "—"
          : ks.dividendFrequencyPerYear === 0
            ? "0x / tahun"
            : `${ks.dividendFrequencyPerYear}x / tahun`,
      rawValue: ks.dividendFrequencyPerYear,
      note: "Jumlah pembagian dividen tunai dalam periode tahunan terakhir (interim/final/kuartalan).",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Operating Cash Flow (TTM)",
      value: formatCompactCurrency(ks.operatingCashFlowTtm, currency),
      rawValue: ks.operatingCashFlowTtm,
      note: "Arus kas masuk bersih dari aktivitas operasional inti (12 bulan terakhir).",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Free Cash Flow (TTM)",
      value: formatCompactCurrency(ks.freeCashFlowTtm, currency),
      rawValue: ks.freeCashFlowTtm,
      note: "Arus kas operasi dikurangi belanja modal (CapEx).",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Beta (Volatilitas Relatif)",
      value: formatRatio(ks.beta, ""),
      rawValue: ks.beta,
      note: "Sensitivitas pergerakan harga saham terhadap indeks pasar acuan.",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Jumlah Saham Beredar",
      value: formatVolume(ks.sharesOutstanding),
      rawValue: ks.sharesOutstanding,
      note: "Total lembar saham tercatat yang beredar di publik.",
    },
    {
      category: "Dividen, Arus Kas & Perdagangan",
      label: "Rentang Harga 52 Minggu",
      value: `${formatPrice(quote.low52w, currency)} – ${formatPrice(quote.high52w, currency)}`,
      rawValue: quote.high52w,
      note: "Harga terendah dan tertinggi dalam 1 tahun terakhir.",
    },
  ];

  const categories = [
    "Valuasi & Ukuran Pasar",
    "Profitabilitas & Efisiensi",
    "Kesehatan Neraca & Likuiditas",
    "Dividen, Arus Kas & Perdagangan",
  ];

  const filtered = rows.filter(
    (r) =>
      r.label.toLowerCase().includes(query.toLowerCase()) ||
      r.note.toLowerCase().includes(query.toLowerCase()) ||
      r.category.toLowerCase().includes(query.toLowerCase())
  );

  const handleExport = () => {
    downloadCsv(
      `${stock.symbol}_key_statistics.csv`,
      ["Kategori", "Metrik", "Nilai", "Angka Mentah", "Keterangan"],
      rows.map((r) => [r.category, r.label, r.value, r.rawValue, r.note])
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Key Statistics — {stock.companyName} ({stock.symbol})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Rangkuman metrik valuasi, profitabilitas, solvabilitas, dan arus kas terverifikasi dari IDX, Yahoo Finance, Google Finance, dan TradingView.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari rasio..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 w-44 sm:w-56"
              />
            </div>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {categories.map((cat) => {
          const catRows = filtered.filter((r) => r.category === cat);
          if (catRows.length === 0) return null;
          return (
            <section
              key={cat}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{cat}</h3>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {catRows.map((row) => (
                  <div
                    key={row.label}
                    className="px-5 py-3 flex items-start justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{row.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {row.note}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                        {row.value}
                      </div>
                      {row.status && row.status !== "neutral" && (
                        <div
                          className={`text-[11px] font-medium mt-0.5 ${
                            row.status === "good"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : row.status === "caution"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {row.status === "good" ? "Sehat / Atraktif" : row.status === "caution" ? "Moderat" : "Tinggi"}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
