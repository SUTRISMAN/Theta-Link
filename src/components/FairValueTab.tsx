import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  MinusCircle,
  RotateCcw,
  Users,
} from "lucide-react";
import type { StockDataResponse } from "../types/fundamental";
import { formatPercent, formatPrice } from "../utils/formatters";

interface FairValueTabProps {
  stock: StockDataResponse;
}

interface ValuationMethodResult {
  id: string;
  name: string;
  category: "Intrinsik (Arus Kas)" | "Klasik (Graham / Lynch)" | "Relatif (Multiples)" | "Dividen (DDM)" | "Konsensus Analis";
  fairValue: number | null;
  rangeLow?: number | null;
  rangeHigh?: number | null;
  formula: string;
  explanation: string;
  available: boolean;
}

export const FairValueTab: React.FC<FairValueTabProps> = ({ stock }) => {
  const isIdr = stock.currency.toUpperCase() === "IDR";
  const defaultWacc = isIdr ? 10.5 : 9.0;
  const defaultTerminalGrowth = isIdr ? 4.0 : 3.0;
  const defaultFairPer = stock.sector.toLowerCase().includes("bank") || stock.sector.toLowerCase().includes("financ")
    ? 14
    : stock.sector.toLowerCase().includes("tech")
      ? 24
      : 15;

  // Estimate initial growth from consensus or historical Net Income CAGR (bounded sensibly 3%-18%)
  const initialGrowth = useMemo(() => {
    if (stock.consensus.earningsGrowthNextYearPct !== null && stock.consensus.earningsGrowthNextYearPct > 0) {
      return Math.min(20, Math.max(3, Number(stock.consensus.earningsGrowthNextYearPct.toFixed(1))));
    }
    const stmts = stock.financialStatements;
    if (stmts.length >= 2) {
      const first = stmts[0].netIncome;
      const last = stmts[stmts.length - 1].netIncome;
      if (first && last && first > 0 && last > 0) {
        const cagr = (Math.pow(last / first, 1 / (stmts.length - 1)) - 1) * 100;
        if (Number.isFinite(cagr) && cagr > 0) {
          return Math.min(20, Math.max(3, Number(cagr.toFixed(1))));
        }
      }
    }
    return 8.0;
  }, [stock]);

  const [waccPct, setWaccPct] = useState<number>(defaultWacc);
  const [growthPct, setGrowthPct] = useState<number>(initialGrowth);
  const [terminalGrowthPct, setTerminalGrowthPct] = useState<number>(defaultTerminalGrowth);
  const [fairPerTarget, setFairPerTarget] = useState<number>(defaultFairPer);

  const resetAssumptions = () => {
    setWaccPct(defaultWacc);
    setGrowthPct(initialGrowth);
    setTerminalGrowthPct(defaultTerminalGrowth);
    setFairPerTarget(defaultFairPer);
  };

  const currentPrice = stock.quote.price;
  const ks = stock.keyStatistics;
  const latestStmt = stock.financialStatements[stock.financialStatements.length - 1];
  const scaleMultiplier = stock.currency === "IDR" ? 1e9 : 1e6;

  // 1. DCF 2-Stage (5 Year FCF Projection + Gordon Terminal Value)
  const dcfFairValue = useMemo(() => {
    const fcf = ks.freeCashFlowTtm;
    const shares = ks.sharesOutstanding;
    if (!fcf || fcf <= 0 || !shares || shares <= 0) return null;

    const r = waccPct / 100;
    const g = growthPct / 100;
    const tg = Math.min(terminalGrowthPct / 100, r - 0.01);
    if (r <= tg) return null;

    let pvCashFlows = 0;
    let projectedFcf = fcf;
    for (let yr = 1; yr <= 5; yr++) {
      projectedFcf = projectedFcf * (1 + g);
      pvCashFlows += projectedFcf / Math.pow(1 + r, yr);
    }

    const terminalVal = (projectedFcf * (1 + tg)) / (r - tg);
    const pvTerminal = terminalVal / Math.pow(1 + r, 5);

    const cashRaw =
      latestStmt?.cashAndEquivalents !== null && latestStmt?.cashAndEquivalents !== undefined
        ? latestStmt.cashAndEquivalents * scaleMultiplier
        : 0;
    const debtRaw =
      latestStmt?.totalDebt !== null && latestStmt?.totalDebt !== undefined
        ? latestStmt.totalDebt * scaleMultiplier
        : 0;

    const equityValue = pvCashFlows + pvTerminal + cashRaw - debtRaw;
    if (equityValue <= 0) return null;
    return Number((equityValue / shares).toFixed(2));
  }, [ks.freeCashFlowTtm, ks.sharesOutstanding, waccPct, growthPct, terminalGrowthPct, latestStmt, scaleMultiplier]);

  // 2. Benjamin Graham Number: sqrt(22.5 * EPS * BVPS)
  const grahamNumber = useMemo(() => {
    if (ks.epsTtm !== null && ks.epsTtm > 0 && ks.bvps !== null && ks.bvps > 0) {
      return Number(Math.sqrt(22.5 * ks.epsTtm * ks.bvps).toFixed(2));
    }
    return null;
  }, [ks.epsTtm, ks.bvps]);

  // 3. Benjamin Graham Growth Formula: EPS * (8.5 + 2g) * 4.4 / Y
  const grahamGrowthValue = useMemo(() => {
    if (ks.epsTtm === null || ks.epsTtm <= 0) return null;
    const bondYield = isIdr ? 6.5 : 4.4;
    const val = ks.epsTtm * (8.5 + 2 * growthPct) * (4.4 / bondYield);
    return val > 0 ? Number(val.toFixed(2)) : null;
  }, [ks.epsTtm, growthPct, isIdr]);

  // 4. Relative PER Multiple Fair Value: EPS * Fair PER
  const relativePerValue = useMemo(() => {
    if (ks.epsTtm === null || ks.epsTtm <= 0) return null;
    return Number((ks.epsTtm * fairPerTarget).toFixed(2));
  }, [ks.epsTtm, fairPerTarget]);

  // 5. Justified PBV (Gordon Growth ROE Model): BVPS * (ROE - tg) / (WACC - tg)
  const justifiedPbvValue = useMemo(() => {
    if (ks.bvps === null || ks.bvps <= 0 || ks.roe === null) return null;
    const roe = ks.roe / 100;
    const r = waccPct / 100;
    const tg = terminalGrowthPct / 100;
    if (r <= tg || roe <= tg) return null;
    const fairPbv = Math.max(0.4, (roe - tg) / (r - tg));
    return Number((ks.bvps * fairPbv).toFixed(2));
  }, [ks.bvps, ks.roe, waccPct, terminalGrowthPct]);

  // 6. Dividend Discount Model (DDM): DPS * (1 + tg) / (WACC - tg)
  const ddmValue = useMemo(() => {
    if (ks.dividendPerShare === null || ks.dividendPerShare <= 0) return null;
    const r = waccPct / 100;
    const tg = terminalGrowthPct / 100;
    if (r <= tg) return null;
    return Number(((ks.dividendPerShare * (1 + tg)) / (r - tg)).toFixed(2));
  }, [ks.dividendPerShare, waccPct, terminalGrowthPct]);

  // 7. Peter Lynch Fair Value (PEG = 1 -> Fair PE = Growth %)
  const peterLynchValue = useMemo(() => {
    if (ks.epsTtm === null || ks.epsTtm <= 0) return null;
    const effGrowth = Math.min(25, Math.max(5, growthPct));
    const yieldBonus = ks.dividendYield && ks.dividendYield > 0 ? Math.min(5, ks.dividendYield) : 0;
    return Number((ks.epsTtm * (effGrowth + yieldBonus)).toFixed(2));
  }, [ks.epsTtm, growthPct, ks.dividendYield]);

  const methods: ValuationMethodResult[] = [
    {
      id: "dcf",
      name: "Discounted Cash Flow (DCF 5 Tahun)",
      category: "Intrinsik (Arus Kas)",
      fairValue: dcfFairValue,
      formula: "PV(FCF 5 Thn) + PV(Terminal Value) + Kas - Utang / Saham",
      explanation:
        "Mengukur nilai kini dari seluruh arus kas bebas masa depan yang didiskontokan dengan WACC.",
      available: dcfFairValue !== null,
    },
    {
      id: "graham_num",
      name: "Graham Number (Value Floor)",
      category: "Klasik (Graham / Lynch)",
      fairValue: grahamNumber,
      formula: "√(22,5 × EPS TTM × BVPS)",
      explanation:
        "Batas atas harga wajar konservatif ala Benjamin Graham (asumsi batas PER 15x dan PBV 1,5x).",
      available: grahamNumber !== null,
    },
    {
      id: "graham_growth",
      name: "Graham Growth Formula",
      category: "Klasik (Graham / Lynch)",
      fairValue: grahamGrowthValue,
      formula: `EPS × (8,5 + 2g) × (4,4 / ${isIdr ? "6,5%" : "4,4%"})`,
      explanation:
        "Formula Graham yang menyesuaikan pertumbuhan laba (g) dan imbal hasil obligasi negara acuan.",
      available: grahamGrowthValue !== null,
    },
    {
      id: "rel_per",
      name: `Relative Target PER (${fairPerTarget}x)`,
      category: "Relatif (Multiples)",
      fairValue: relativePerValue,
      formula: `EPS TTM × ${fairPerTarget}x`,
      explanation: "Valuasi berdasarkan kelipatan laba wajar industri/historis perusahaan.",
      available: relativePerValue !== null,
    },
    {
      id: "just_pbv",
      name: "Justified PBV (ROE Model)",
      category: "Relatif (Multiples)",
      fairValue: justifiedPbvValue,
      formula: "BVPS × (ROE - g_terminal) / (WACC - g_terminal)",
      explanation:
        "Menghitung kelayakan PBV berdasarkan kemampuan perusahaan menghasilkan ROE di atas biaya modal.",
      available: justifiedPbvValue !== null,
    },
    {
      id: "ddm",
      name: "Dividend Discount Model (DDM)",
      category: "Dividen (DDM)",
      fairValue: ddmValue,
      formula: "DPS × (1 + g_terminal) / (WACC - g_terminal)",
      explanation: "Cocok untuk emiten pembagi dividen rutin seperti perbankan atau konsumer mapan.",
      available: ddmValue !== null,
    },
    {
      id: "lynch",
      name: "Peter Lynch Fair Value (PEG = 1)",
      category: "Klasik (Graham / Lynch)",
      fairValue: peterLynchValue,
      formula: "EPS TTM × (Growth % + Dividend Yield %)",
      explanation: "Mengaitkan kelipatan PER wajar langsung dengan laju pertumbuhan laba + dividen.",
      available: peterLynchValue !== null,
    },
    {
      id: "consensus",
      name: `Konsensus Analis (${stock.consensus.numberOfAnalysts ?? 0} Analis)`,
      category: "Konsensus Analis",
      fairValue: stock.consensus.targetMean,
      rangeLow: stock.consensus.targetLow,
      rangeHigh: stock.consensus.targetHigh,
      formula: "Rata-rata Target Harga Lembaga & Riset Sekuritas",
      explanation:
        stock.consensus.targetMean !== null
          ? `Rentang target analis mulai dari ${formatPrice(stock.consensus.targetLow, stock.currency)} hingga ${formatPrice(stock.consensus.targetHigh, stock.currency)}.`
          : "Belum tersedia cakupan konsensus analis publik untuk emiten ini.",
      available: stock.consensus.targetMean !== null,
    },
  ];

  const validValues = methods
    .map((m) => m.fairValue)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);

  const sortedValid = [...validValues].sort((a, b) => a - b);
  const medianFairValue =
    sortedValid.length > 0
      ? sortedValid.length % 2 === 1
        ? sortedValid[Math.floor(sortedValid.length / 2)]
        : (sortedValid[sortedValid.length / 2 - 1] + sortedValid[sortedValid.length / 2]) / 2
      : null;

  const meanFairValue =
    validValues.length > 0
      ? validValues.reduce((acc, v) => acc + v, 0) / validValues.length
      : null;

  const upsidePct = (target: number | null) => {
    if (target === null || !currentPrice || currentPrice <= 0) return null;
    return Number((((target - currentPrice) / currentPrice) * 100).toFixed(1));
  };

  const medianUpside = upsidePct(medianFairValue);
  const consensusUpside = upsidePct(stock.consensus.targetMean);

  const overallStatus = (() => {
    if (medianUpside === null) return { label: "Data Terbatas", cls: "text-slate-600 dark:text-slate-400", Icon: MinusCircle };
    if (medianUpside >= 15) return { label: "Undervalued (Diskon)", cls: "text-emerald-600 dark:text-emerald-400", Icon: CheckCircle2 };
    if (medianUpside >= -10) return { label: "Harga Wajar (Fair Value)", cls: "text-blue-600 dark:text-blue-400", Icon: Compass };
    return { label: "Overvalued (Premium)", cls: "text-red-600 dark:text-red-400", Icon: AlertTriangle };
  })();
  const OverallIcon = overallStatus.Icon;

  // Football Field chart scale
  const chartMin = useMemo(() => {
    const nums = [...validValues];
    if (currentPrice) nums.push(currentPrice);
    if (stock.consensus.targetLow) nums.push(stock.consensus.targetLow);
    return nums.length ? Math.min(...nums) * 0.85 : 0;
  }, [validValues, currentPrice, stock.consensus.targetLow]);

  const chartMax = useMemo(() => {
    const nums = [...validValues];
    if (currentPrice) nums.push(currentPrice);
    if (stock.consensus.targetHigh) nums.push(stock.consensus.targetHigh);
    return nums.length ? Math.max(...nums) * 1.1 : 100;
  }, [validValues, currentPrice, stock.consensus.targetHigh]);

  const chartSpan = chartMax - chartMin || 1;
  const toPctPos = (val: number) => Math.max(0, Math.min(100, ((val - chartMin) / chartSpan) * 100));

  const recTotal =
    stock.consensus.strongBuy +
    stock.consensus.buy +
    stock.consensus.hold +
    stock.consensus.sell +
    stock.consensus.strongSell;

  const recLabelMap: Record<string, string> = {
    strong_buy: "Strong Buy",
    buy: "Buy",
    hold: "Hold",
    underperform: "Underperform",
    sell: "Sell",
    strong_sell: "Strong Sell",
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{stock.symbol}</span>
              <span aria-hidden="true">·</span>
              <span>{stock.companyName}</span>
              <span aria-hidden="true">·</span>
              <span>{validValues.length} Metode Valuasi Aktif</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              Analisis Harga Wajar &amp; Konsensus Analis
            </h2>
          </div>

          <div className={`inline-flex items-center gap-2 text-sm font-semibold ${overallStatus.cls}`}>
            <OverallIcon className="w-4 h-4" />
            {overallStatus.label}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Harga Pasar Saat Ini</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPrice(currentPrice, stock.currency)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
              EPS: {formatPrice(ks.epsTtm, stock.currency)} · BVPS: {formatPrice(ks.bvps, stock.currency)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Median Harga Wajar (Multi-Metode)</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {formatPrice(medianFairValue, stock.currency)}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums">
              {medianUpside !== null ? (
                <span className={medianUpside >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                  Potensi: {formatPercent(medianUpside, true)}
                </span>
              ) : (
                "—"
              )}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Rata-rata Gabungan Model</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPrice(meanFairValue, stock.currency)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
              Berdasarkan {validValues.length} pendekatan aktif
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Target Konsensus ({stock.consensus.numberOfAnalysts ?? 0} Analis)
            </div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatPrice(stock.consensus.targetMean, stock.currency)}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums">
              {consensusUpside !== null ? (
                <span className={consensusUpside >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                  Upside Konsensus: {formatPercent(consensusUpside, true)}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">Tidak ada cakupan analis</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Assumptions + Analyst Consensus Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Sensitivity Controls */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Parameter Asumsi Valuasi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sesuaikan skenario diskon dan pertumbuhan untuk menguji sensitivitas harga wajar.
              </p>
            </div>
            <button
              type="button"
              onClick={resetAssumptions}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 dark:text-slate-300">Discount Rate / WACC</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{waccPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={6}
                max={16}
                step={0.5}
                value={waccPct}
                onChange={(e) => setWaccPct(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 dark:text-slate-300">Proyeksi Pertumbuhan 5 Thn (CAGR)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{growthPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={2}
                max={25}
                step={0.5}
                value={growthPct}
                onChange={(e) => setGrowthPct(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 dark:text-slate-300">Terminal Growth Rate (Jangka Panjang)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {terminalGrowthPct.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={0.5}
                value={terminalGrowthPct}
                onChange={(e) => setTerminalGrowthPct(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-700 dark:text-slate-300">Acuan PER Wajar Relatif</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{fairPerTarget}x</span>
              </div>
              <input
                type="range"
                min={8}
                max={35}
                step={1}
                value={fairPerTarget}
                onChange={(e) => setFairPerTarget(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          </div>
        </section>

        {/* Analyst Consensus Breakdown */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Konsensus Analis &amp; Lembaga Riset
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Agregasi target harga dan opini rekomendasi sekuritas dari Yahoo Finance &amp; lembaga riset.
              </p>
            </div>
            {stock.consensus.recommendationKey && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                Rekomendasi: {recLabelMap[stock.consensus.recommendationKey] ?? stock.consensus.recommendationKey}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Target Terendah</div>
              <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatPrice(stock.consensus.targetLow, stock.currency)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Target Median</div>
              <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatPrice(stock.consensus.targetMedian, stock.currency)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Target Rata-rata</div>
              <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {formatPrice(stock.consensus.targetMean, stock.currency)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Target Tertinggi</div>
              <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatPrice(stock.consensus.targetHigh, stock.currency)}
              </div>
            </div>
          </div>

          {/* Recommendation Distribution Bar */}
          {recTotal > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Distribusi Opini ({recTotal} Analis)
                </span>
                {stock.consensus.earningsGrowthNextYearPct !== null && (
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    Konsensus Pertumbuhan EPS (+1Y): {formatPercent(stock.consensus.earningsGrowthNextYearPct, true)}
                  </span>
                )}
              </div>

              <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                {[
                  { count: stock.consensus.strongBuy, color: "bg-emerald-600", label: "Strong Buy" },
                  { count: stock.consensus.buy, color: "bg-emerald-400", label: "Buy" },
                  { count: stock.consensus.hold, color: "bg-amber-400", label: "Hold" },
                  { count: stock.consensus.sell, color: "bg-orange-500", label: "Sell" },
                  { count: stock.consensus.strongSell, color: "bg-red-600", label: "Strong Sell" },
                ].map((seg) =>
                  seg.count > 0 ? (
                    <div
                      key={seg.label}
                      style={{ width: `${(seg.count / recTotal) * 100}%` }}
                      className={seg.color}
                      title={`${seg.label}: ${seg.count}`}
                    />
                  ) : null
                )}
              </div>

              <div className="grid grid-cols-5 gap-2 text-center text-[11px] font-mono tabular-nums">
                <div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">{stock.consensus.strongBuy}</div>
                  <div className="font-sans text-slate-500 dark:text-slate-400">Strong Buy</div>
                </div>
                <div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-300">{stock.consensus.buy}</div>
                  <div className="font-sans text-slate-500 dark:text-slate-400">Buy</div>
                </div>
                <div>
                  <div className="font-bold text-amber-600 dark:text-amber-400">{stock.consensus.hold}</div>
                  <div className="font-sans text-slate-500 dark:text-slate-400">Hold</div>
                </div>
                <div>
                  <div className="font-bold text-orange-600 dark:text-orange-400">{stock.consensus.sell}</div>
                  <div className="font-sans text-slate-500 dark:text-slate-400">Sell</div>
                </div>
                <div>
                  <div className="font-bold text-red-600 dark:text-red-400">{stock.consensus.strongSell}</div>
                  <div className="font-sans text-slate-500 dark:text-slate-400">Strong Sell</div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Data rincian distribusi opini analis (Buy/Hold/Sell) tidak tersedia untuk kode saham ini.
            </p>
          )}
        </section>
      </div>

      {/* Football Field Valuation Comparison Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Peta Perbandingan Harga Wajar (Valuation Football Field)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Membandingkan hasil setiap metode valuasi terhadap garis harga pasar saat ini ({formatPrice(currentPrice, stock.currency)}).
            </p>
          </div>
          {currentPrice !== null && (
            <span className="inline-flex items-center gap-2 text-xs font-mono text-slate-700 dark:text-slate-300">
              <span className="w-3 h-0.5 bg-slate-900 dark:bg-white inline-block" />
              Harga Pasar: {formatPrice(currentPrice, stock.currency)}
            </span>
          )}
        </div>

        <div className="space-y-3">
          {methods.map((m) => {
            const pct = m.fairValue !== null ? toPctPos(m.fairValue) : null;
            const up = upsidePct(m.fairValue);
            const currentPct = currentPrice !== null ? toPctPos(currentPrice) : null;
            const lowPct = m.rangeLow ? toPctPos(m.rangeLow) : null;
            const highPct = m.rangeHigh ? toPctPos(m.rangeHigh) : null;

            return (
              <div key={m.id} className="grid grid-cols-1 md:grid-cols-12 items-center gap-3 py-1.5">
                <div className="md:col-span-4 min-w-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{m.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.category}</div>
                </div>

                <div className="md:col-span-5 relative h-7 bg-slate-100 dark:bg-slate-800/70 rounded-md overflow-hidden">
                  {currentPct !== null && (
                    <div
                      style={{ left: `${currentPct}%` }}
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70 dark:bg-white/80 z-10"
                      title={`Harga Pasar: ${formatPrice(currentPrice, stock.currency)}`}
                    />
                  )}
                  {lowPct !== null && highPct !== null && (
                    <div
                      style={{ left: `${lowPct}%`, width: `${Math.max(2, highPct - lowPct)}%` }}
                      className="absolute top-2 bottom-2 bg-blue-500/30 dark:bg-blue-400/30 rounded"
                    />
                  )}
                  {pct !== null && (
                    <div
                      style={{ left: `calc(${pct}% - 6px)` }}
                      className={`absolute top-1.5 w-3 h-4 rounded-xs ${
                        (up ?? 0) >= 0 ? "bg-emerald-600" : "bg-red-600"
                      }`}
                    />
                  )}
                </div>

                <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-3 font-mono tabular-nums text-xs">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatPrice(m.fairValue, stock.currency)}
                  </span>
                  <span
                    className={`w-16 text-right font-semibold ${
                      up === null
                        ? "text-slate-400"
                        : up >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {up !== null ? formatPercent(up, true) : "—"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Detailed Method Breakdown Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Rincian Formula &amp; Hasil Setiap Pendekatan Valuasi
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {methods.map((m) => {
            const up = upsidePct(m.fairValue);
            return (
              <div key={m.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{m.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{m.category}</span>
                  </div>
                  <div className="text-xs font-mono text-blue-600 dark:text-blue-400">{m.formula}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{m.explanation}</p>
                </div>

                <div className="sm:text-right shrink-0 font-mono tabular-nums">
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    {formatPrice(m.fairValue, stock.currency)}
                  </div>
                  <div
                    className={`text-xs font-medium mt-0.5 ${
                      up === null
                        ? "text-slate-400"
                        : up >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {up !== null ? `${up >= 0 ? "Diskon / Upside" : "Premium / Downside"} ${formatPercent(up, true)}` : "Tidak tersedia"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
