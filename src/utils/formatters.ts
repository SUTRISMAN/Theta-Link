import type { AnnualFinancialPeriod, ComputedPeriodRatios, StockDataResponse } from "../types/fundamental";

export function formatCompactCurrency(value: number | null | undefined, currency = "IDR"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const isIdr = currency.toUpperCase() === "IDR";
  const prefix = isIdr ? "Rp " : currency.toUpperCase() === "USD" ? "$" : `${currency} `;

  if (isIdr) {
    if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toLocaleString("id-ID", { maximumFractionDigits: 2 })} T`;
    if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`;
    if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 })} Jt`;
    return `${sign}${prefix}${abs.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
  } else {
    if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toLocaleString("en-US", { maximumFractionDigits: 2 })}T`;
    if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toLocaleString("en-US", { maximumFractionDigits: 2 })}B`;
    if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}M`;
    return `${sign}${prefix}${abs.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
}

export function formatScaledNumber(value: number | null | undefined, currency = "IDR"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const locale = currency.toUpperCase() === "IDR" ? "id-ID" : "en-US";
  return value.toLocaleString(locale, { maximumFractionDigits: 2 });
}

export function formatPrice(value: number | null | undefined, currency = "IDR"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const upper = currency.toUpperCase();
  if (upper === "" || upper === "PTS") {
    return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const isIdr = upper === "IDR";
  if (isIdr) {
    return `Rp ${value.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
  }
  const prefix = upper === "USD" ? "$" : `${currency} `;
  return `${prefix}${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPercent(value: number | null | undefined, showPlus = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = showPlus && value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatRatio(value: number | null | undefined, suffix = "x"): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(2)}${suffix}`;
}

export function formatVolume(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString("en-US");
}

export function computeClientRatios(periods: AnnualFinancialPeriod[]): ComputedPeriodRatios[] {
  return periods.map((p, idx) => {
    const prev = idx > 0 ? periods[idx - 1] : null;
    const pct = (num: number | null, den: number | null) =>
      num !== null && den !== null && den !== 0 ? Number(((num / den) * 100).toFixed(2)) : null;
    const ratio = (num: number | null, den: number | null) =>
      num !== null && den !== null && den !== 0 ? Number((num / den).toFixed(2)) : null;
    const growth = (curr: number | null, prevVal: number | null) =>
      curr !== null && prevVal !== null && prevVal !== 0
        ? Number((((curr - prevVal) / Math.abs(prevVal)) * 100).toFixed(2))
        : null;

    const fcf =
      p.freeCashFlow !== null
        ? p.freeCashFlow
        : p.operatingCashFlow !== null && p.capex !== null
          ? Number((p.operatingCashFlow - Math.abs(p.capex)).toFixed(2))
          : null;

    return {
      period: p.period,
      grossMargin: pct(p.grossProfit, p.revenue),
      operatingMargin: pct(p.operatingIncome, p.revenue),
      netMargin: pct(p.netIncome, p.revenue),
      roe: pct(p.netIncome, p.totalEquity),
      roa: pct(p.netIncome, p.totalAssets),
      der: ratio(p.totalDebt ?? p.totalLiabilities, p.totalEquity),
      currentRatio: ratio(p.totalCurrentAssets, p.totalCurrentLiabilities),
      fcfMargin: pct(fcf, p.revenue),
      cashConversion: pct(p.operatingCashFlow, p.netIncome),
      assetTurnover: ratio(p.revenue, p.totalAssets),
      equityMultiplier: ratio(p.totalAssets, p.totalEquity),
      revenueGrowthYoY: prev ? growth(p.revenue, prev.revenue) : null,
      netIncomeGrowthYoY: prev ? growth(p.netIncome, prev.netIncome) : null,
    };
  });
}

export interface FundamentalCheckItem {
  label: string;
  valueText: string;
  status: "pass" | "warn" | "fail" | "na";
  detail: string;
}

export interface IntrinsicEvaluation {
  grahamNumber: number | null;
  marginOfSafetyPct: number | null;
  earningsYieldPct: number | null;
  revenueCagrPct: number | null;
  netIncomeCagrPct: number | null;
  checks: FundamentalCheckItem[];
  passedCount: number;
  applicableCount: number;
}

export function evaluateFundamentals(stock: StockDataResponse): IntrinsicEvaluation {
  const { keyStatistics: ks, quote, financialStatements } = stock;

  let grahamNumber: number | null = null;
  if (ks.epsTtm !== null && ks.epsTtm > 0 && ks.bvps !== null && ks.bvps > 0) {
    grahamNumber = Number(Math.sqrt(22.5 * ks.epsTtm * ks.bvps).toFixed(2));
  }

  let marginOfSafetyPct: number | null = null;
  if (grahamNumber !== null && quote.price !== null && grahamNumber > 0) {
    marginOfSafetyPct = Number((((grahamNumber - quote.price) / grahamNumber) * 100).toFixed(1));
  }

  const earningsYieldPct =
    ks.peRatio !== null && ks.peRatio > 0 ? Number(((1 / ks.peRatio) * 100).toFixed(2)) : null;

  let revenueCagrPct: number | null = null;
  let netIncomeCagrPct: number | null = null;
  if (financialStatements.length >= 2) {
    const first = financialStatements[0];
    const last = financialStatements[financialStatements.length - 1];
    const n = financialStatements.length - 1;
    if (first.revenue && last.revenue && first.revenue > 0 && last.revenue > 0) {
      revenueCagrPct = Number(((Math.pow(last.revenue / first.revenue, 1 / n) - 1) * 100).toFixed(2));
    }
    if (first.netIncome && last.netIncome && first.netIncome > 0 && last.netIncome > 0) {
      netIncomeCagrPct = Number(((Math.pow(last.netIncome / first.netIncome, 1 / n) - 1) * 100).toFixed(2));
    }
  }

  const latest = financialStatements[financialStatements.length - 1];
  const prev = financialStatements.length >= 2 ? financialStatements[financialStatements.length - 2] : null;

  const checks: FundamentalCheckItem[] = [
    {
      label: "Profitabilitas (ROE >= 12%)",
      valueText: formatPercent(ks.roe),
      status: ks.roe === null ? "na" : ks.roe >= 12 ? "pass" : ks.roe >= 6 ? "warn" : "fail",
      detail: "Mengukur imbal hasil atas ekuitas pemegang saham.",
    },
    {
      label: "Valuasi PER (PER <= 20x)",
      valueText: formatRatio(ks.peRatio),
      status:
        ks.peRatio === null ? "na" : ks.peRatio > 0 && ks.peRatio <= 20 ? "pass" : ks.peRatio <= 30 ? "warn" : "fail",
      detail: "Harga saham dibanding laba per lembar saham (TTM).",
    },
    {
      label: "Kualitas Laba (OCF >= Laba Bersih)",
      valueText:
        latest?.operatingCashFlow != null && latest?.netIncome != null
          ? `${((latest.operatingCashFlow / Math.abs(latest.netIncome || 1)) * 100).toFixed(0)}%`
          : "—",
      status:
        latest?.operatingCashFlow == null || latest?.netIncome == null
          ? "na"
          : latest.operatingCashFlow >= latest.netIncome && latest.operatingCashFlow > 0
            ? "pass"
            : latest.operatingCashFlow > 0
              ? "warn"
              : "fail",
      detail: "Memastikan laba akuntansi benar-benar menghasilkan kas riil.",
    },
    {
      label: "Struktur Utang (DER <= 1.5x)",
      valueText: formatRatio(ks.debtToEquity),
      status:
        ks.debtToEquity === null
          ? "na"
          : ks.debtToEquity <= 1.5
            ? "pass"
            : ks.debtToEquity <= 3
              ? "warn"
              : "fail",
      detail: "Catatan: sektor perbankan wajar memiliki rasio liabilitas tinggi.",
    },
    {
      label: "Pertumbuhan Laba Tahun Terakhir",
      valueText:
        latest?.netIncome != null && prev?.netIncome != null && prev.netIncome !== 0
          ? formatPercent(((latest.netIncome - prev.netIncome) / Math.abs(prev.netIncome)) * 100, true)
          : "—",
      status:
        latest?.netIncome == null || prev?.netIncome == null
          ? "na"
          : latest.netIncome > prev.netIncome
            ? "pass"
            : latest.netIncome > 0
              ? "warn"
              : "fail",
      detail: "Perbandingan laba bersih periode terbaru terhadap periode sebelumnya.",
    },
    {
      label: "Free Cash Flow Positif",
      valueText: formatCompactCurrency(ks.freeCashFlowTtm, stock.currency),
      status:
        ks.freeCashFlowTtm === null
          ? "na"
          : ks.freeCashFlowTtm > 0
            ? "pass"
            : "fail",
      detail: "Kas bebas tersedia untuk ekspansi, pelunasan utang, atau dividen.",
    },
  ];

  const applicable = checks.filter((c) => c.status !== "na");
  const passed = applicable.filter((c) => c.status === "pass");

  return {
    grahamNumber,
    marginOfSafetyPct,
    earningsYieldPct,
    revenueCagrPct,
    netIncomeCagrPct,
    checks,
    passedCount: passed.length,
    applicableCount: applicable.length,
  };
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null>>) {
  const escape = (val: string | number | null) => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
