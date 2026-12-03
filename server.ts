import express from "express";
import type { Request, Response, NextFunction } from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import type {
  AnalystConsensus,
  AnnualFinancialPeriod,
  ComputedPeriodRatios,
  DataSourceCitation,
  DividendEvent,
  FundamentalAnalysisSummary,
  IdxMoverItem,
  IdxStockDirectoryItem,
  InsiderHolderItem,
  InstitutionalHolderItem,
  KeyStatistics,
  MajorShareholderItem,
  MarketOverviewResponse,
  MarketQuoteItem,
  PricePoint,
  RecommendationsResponse,
  ReportAnalysisResult,
  ScreenerStockItem,
  ShareholderCountPoint,
  ShareholdersResponse,
  StockDataResponse,
  StockQuote,
  TechnicalSignalLabel,
} from "./src/types/fundamental.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICKER_REGEX = /^[A-Z0-9.\-^]{1,16}$/;
const ALLOWED_UPLOAD_MIMES = new Set([
  "application/pdf",
  "text/csv",
  "text/plain",
  "application/json",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// TTL Caches
const stockCache = new Map<string, { expiresAt: number; data: StockDataResponse }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

let yahooAuthCache: { cookie: string; crumb: string; expiresAt: number } | null = null;

function sanitizeSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (val && typeof val === "object" && "raw" in val) {
    const rawVal = (val as { raw?: unknown }).raw;
    return typeof rawVal === "number" && Number.isFinite(rawVal) ? rawVal : null;
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/,/g, "").trim();
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

async function getYahooAuth(force = false): Promise<{ cookie: string; crumb: string } | null> {
  if (!force && yahooAuthCache && yahooAuthCache.expiresAt > Date.now()) {
    return { cookie: yahooAuthCache.cookie, crumb: yahooAuthCache.crumb };
  }
  try {
    const cRes = await fetch("https://fc.yahoo.com", {
      headers: { "User-Agent": BROWSER_UA },
    });
    const setCookie = cRes.headers.get("set-cookie") ?? "";
    const cookie = setCookie
      .split(",")
      .map((part) => part.split(";")[0].trim())
      .filter(Boolean)
      .join("; ");

    const crumbRes = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", {
      headers: {
        "User-Agent": BROWSER_UA,
        Cookie: cookie,
      },
    });
    if (!crumbRes.ok) return null;
    const crumb = (await crumbRes.text()).trim();
    if (!crumb || crumb.startsWith("<")) return null;

    yahooAuthCache = {
      cookie,
      crumb,
      expiresAt: Date.now() + 30 * 60 * 1000,
    };
    return { cookie, crumb };
  } catch {
    return null;
  }
}

interface YahooChartFetchResult {
  quote: StockQuote;
  priceHistory: PricePoint[];
  currency?: string;
  exchangeName?: string;
  longName?: string;
}

async function fetchYahooChart(symbol: string, range = "1y"): Promise<YahooChartFetchResult | null> {
  const validRange = ["1mo", "3mo", "6mo", "1y", "2y", "5y"].includes(range) ? range : "1y";
  const interval = validRange === "1mo" ? "1d" : validRange === "3mo" || validRange === "6mo" ? "1d" : "1wk";
  const endpoint = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=${validRange}&interval=${interval}&includePrePost=false`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json",
      },
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    if (!result) return null;

    const meta = result.meta ?? {};
    const timestamps: number[] = Array.isArray(result.timestamp) ? result.timestamp : [];
    const quoteObj = result.indicators?.quote?.[0] ?? {};
    const closes: Array<number | null> = Array.isArray(quoteObj.close) ? quoteObj.close : [];
    const volumes: Array<number | null> = Array.isArray(quoteObj.volume) ? quoteObj.volume : [];

    const priceHistory: PricePoint[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const closeVal = closes[i];
      if (typeof closeVal === "number" && Number.isFinite(closeVal)) {
        const dt = new Date(timestamps[i] * 1000);
        priceHistory.push({
          date: dt.toISOString().slice(0, 10),
          close: closeVal,
          volume: typeof volumes[i] === "number" && Number.isFinite(volumes[i]) ? volumes[i] : null,
        });
      }
    }

    const regularPrice = toFiniteNumber(meta.regularMarketPrice);
    const prevClose = toFiniteNumber(meta.chartPreviousClose) ?? toFiniteNumber(meta.previousClose);
    const rawChange = toFiniteNumber(meta.fulldayChange);
    const rawChangePct = toFiniteNumber(meta.fulldayChangePercent);

    const change =
      rawChange ??
      (regularPrice !== null && prevClose !== null ? Number((regularPrice - prevClose).toFixed(4)) : null);
    const changePercent =
      rawChangePct ??
      (change !== null && prevClose && prevClose !== 0
        ? Number(((change / prevClose) * 100).toFixed(2))
        : null);

    return {
      quote: {
        price: regularPrice,
        previousClose: prevClose,
        change,
        changePercent,
        high52w: toFiniteNumber(meta.fiftyTwoWeekHigh),
        low52w: toFiniteNumber(meta.fiftyTwoWeekLow),
        volume: toFiniteNumber(meta.regularMarketVolume),
        avgVolume: null,
      },
      priceHistory,
      currency: typeof meta.currency === "string" ? meta.currency : undefined,
      exchangeName: typeof meta.fullExchangeName === "string" ? meta.fullExchangeName : meta.exchangeName,
      longName: typeof meta.longName === "string" ? meta.longName : meta.shortName,
    };
  } catch {
    return null;
  }
}

async function fetchYahooDividends(
  symbol: string
): Promise<{ frequencyPerYear: number | null; recentDividends: DividendEvent[] }> {
  const endpoint = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=3y&interval=1mo&events=div`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(endpoint, {
      signal: controller.signal,
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
    });
    clearTimeout(timeout);
    if (!res.ok) return { frequencyPerYear: null, recentDividends: [] };
    const json = await res.json();
    const divsObj = json?.chart?.result?.[0]?.events?.dividends;
    if (!divsObj || typeof divsObj !== "object") {
      return { frequencyPerYear: 0, recentDividends: [] };
    }

    const events: DividendEvent[] = Object.values(divsObj)
      .map((item: any) => {
        const ts = typeof item?.date === "number" ? item.date : null;
        const amt = toFiniteNumber(item?.amount);
        if (!ts || amt === null) return null;
        return {
          date: new Date(ts * 1000).toISOString().slice(0, 10),
          amount: Number(amt.toFixed(2)),
        };
      })
      .filter((x): x is DividendEvent => x !== null)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (events.length === 0) {
      return { frequencyPerYear: 0, recentDividends: [] };
    }

    // Count distributions in the most recent full calendar year or last 365 days
    const oneYearAgo = new Date(Date.now() - 365 * 86400 * 1000).toISOString().slice(0, 10);
    const last12m = events.filter((e) => e.date >= oneYearAgo);
    let frequencyPerYear = last12m.length;

    if (frequencyPerYear === 0) {
      const countsByYear = new Map<string, number>();
      for (const e of events) {
        const yr = e.date.slice(0, 4);
        countsByYear.set(yr, (countsByYear.get(yr) ?? 0) + 1);
      }
      const years = Array.from(countsByYear.keys()).sort();
      frequencyPerYear = years.length > 0 ? countsByYear.get(years[years.length - 1]) ?? 0 : 0;
    }

    return {
      frequencyPerYear,
      recentDividends: events.slice(-6).reverse(),
    };
  } catch {
    return { frequencyPerYear: null, recentDividends: [] };
  }
}

async function fetchYahooQuoteSummary(symbol: string): Promise<Record<string, any> | null> {
  try {
    let auth = await getYahooAuth(false);
    if (!auth) return null;

    const buildUrl = (crumb: string) =>
      `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
        symbol
      )}?modules=assetProfile,summaryDetail,defaultKeyStatistics,financialData,price,recommendationTrend,earningsTrend&crumb=${encodeURIComponent(
        crumb
      )}`;

    let res = await fetch(buildUrl(auth.crumb), {
      headers: { "User-Agent": BROWSER_UA, Cookie: auth.cookie },
    });

    if (res.status === 401 || res.status === 403) {
      auth = await getYahooAuth(true);
      if (!auth) return null;
      res = await fetch(buildUrl(auth.crumb), {
        headers: { "User-Agent": BROWSER_UA, Cookie: auth.cookie },
      });
    }

    if (!res.ok) return null;
    const json = await res.json();
    return json?.quoteSummary?.result?.[0] ?? null;
  } catch {
    return null;
  }
}

async function fetchYahooFundamentalsTimeseries(
  symbol: string,
  scaleDivisor: number
): Promise<AnnualFinancialPeriod[]> {
  const types = [
    "annualTotalRevenue",
    "annualGrossProfit",
    "annualOperatingIncome",
    "annualEBITDA",
    "annualNetIncome",
    "annualDilutedEPS",
    "annualCashAndCashEquivalents",
    "annualCurrentAssets",
    "annualTotalAssets",
    "annualCurrentLiabilities",
    "annualTotalDebt",
    "annualTotalLiabilitiesNetMinorityInterest",
    "annualStockholdersEquity",
    "annualOperatingCashFlow",
    "annualCashFlowFromContinuingOperatingActivities",
    "annualInvestingCashFlow",
    "annualFinancingCashFlow",
    "annualCapitalExpenditure",
    "annualFreeCashFlow",
    "annualCashDividendsPaid",
  ];

  const period2 = Math.floor(Date.now() / 1000);
  const period1 = period2 - 5 * 365 * 86400;
  const url = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(
    symbol
  )}?type=${types.join(",")}&period1=${period1}&period2=${period2}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const json = await res.json();
    const results: any[] = Array.isArray(json?.timeseries?.result) ? json.timeseries.result : [];
    const byDate = new Map<string, Record<string, number | null>>();

    for (const item of results) {
      const typeKey = item?.meta?.type?.[0];
      if (!typeKey || !Array.isArray(item[typeKey])) continue;
      for (const entry of item[typeKey]) {
        const asOfDate = typeof entry?.asOfDate === "string" ? entry.asOfDate : null;
        const val = toFiniteNumber(entry?.reportedValue);
        if (!asOfDate || val === null) continue;
        if (!byDate.has(asOfDate)) {
          byDate.set(asOfDate, {});
        }
        byDate.get(asOfDate)![typeKey] = val;
      }
    }

    const sortedDates = Array.from(byDate.keys()).sort();
    const recentDates = sortedDates.slice(-4);

    const scale = (v: number | null | undefined): number | null => {
      if (v === null || v === undefined || !Number.isFinite(v)) return null;
      return Number((v / scaleDivisor).toFixed(2));
    };

    return recentDates.map((dateStr) => {
      const m = byDate.get(dateStr)!;
      const year = dateStr.slice(0, 4);
      const capex = m.annualCapitalExpenditure ?? null;
      const rawFcf = m.annualFreeCashFlow ?? null;
      const ocf =
        m.annualOperatingCashFlow ??
        m.annualCashFlowFromContinuingOperatingActivities ??
        (rawFcf !== null && capex !== null ? rawFcf + Math.abs(capex) : null);
      const fcf =
        rawFcf ??
        (ocf !== null && capex !== null ? ocf - Math.abs(capex) : null);

      return {
        period: `FY${year}`,
        revenue: scale(m.annualTotalRevenue),
        grossProfit: scale(m.annualGrossProfit),
        operatingIncome: scale(m.annualOperatingIncome),
        ebitda: scale(m.annualEBITDA),
        netIncome: scale(m.annualNetIncome),
        eps: m.annualDilutedEPS !== undefined && m.annualDilutedEPS !== null ? Number(m.annualDilutedEPS.toFixed(2)) : null,
        cashAndEquivalents: scale(m.annualCashAndCashEquivalents),
        totalCurrentAssets: scale(m.annualCurrentAssets),
        totalAssets: scale(m.annualTotalAssets),
        totalCurrentLiabilities: scale(m.annualCurrentLiabilities),
        totalDebt: scale(m.annualTotalDebt),
        totalLiabilities: scale(m.annualTotalLiabilitiesNetMinorityInterest),
        totalEquity: scale(m.annualStockholdersEquity),
        operatingCashFlow: scale(ocf),
        investingCashFlow: scale(m.annualInvestingCashFlow),
        financingCashFlow: scale(m.annualFinancingCashFlow),
        capex: scale(capex),
        freeCashFlow: scale(fcf),
        dividendsPaid: m.annualCashDividendsPaid !== undefined && m.annualCashDividendsPaid !== null ? scale(Math.abs(m.annualCashDividendsPaid)) : null,
      };
    });
  } catch {
    return [];
  }
}

interface TradingViewData {
  name?: string;
  description?: string;
  close: number | null;
  changePct: number | null;
  changeAbs: number | null;
  volume: number | null;
  marketCap: number | null;
  pe: number | null;
  pbv: number | null;
  ps: number | null;
  evEbitda: number | null;
  epsTtm: number | null;
  bvps: number | null;
  roe: number | null;
  roa: number | null;
  roic: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  der: number | null;
  currentRatio: number | null;
  quickRatio: number | null;
  dividendYield: number | null;
  payoutRatio: number | null;
  fcfTtm: number | null;
  ocfTtm: number | null;
  beta: number | null;
  sector?: string;
  industry?: string;
  high52w: number | null;
  low52w: number | null;
  sharesOutstanding: number | null;
}

async function fetchTradingViewStats(symbol: string): Promise<TradingViewData | null> {
  const isIdx = symbol.endsWith(".JK");
  const baseTicker = symbol.replace(".JK", "");
  const endpoints = isIdx
    ? [{ url: "https://scanner.tradingview.com/indonesia/scan", tickers: [`IDX:${baseTicker}`] }]
    : [
        {
          url: "https://scanner.tradingview.com/america/scan",
          tickers: [`NASDAQ:${baseTicker}`, `NYSE:${baseTicker}`, `AMEX:${baseTicker}`],
        },
        { url: "https://scanner.tradingview.com/global/scan", tickers: [baseTicker] },
      ];

  const columns = [
    "name",
    "description",
    "close",
    "change",
    "change_abs",
    "volume",
    "market_cap_basic",
    "price_earnings_ttm",
    "price_book_fq",
    "price_sales_ratio",
    "enterprise_value_ebitda_ttm",
    "earnings_per_share_ttm",
    "book_value_per_share_fq",
    "return_on_equity",
    "return_on_assets",
    "return_on_invested_capital",
    "gross_margin",
    "operating_margin",
    "net_margin",
    "debt_to_equity",
    "current_ratio",
    "quick_ratio",
    "dividends_yield_current",
    "dividend_payout_ratio_ttm",
    "free_cash_flow_ttm",
    "operating_cash_flow_ttm",
    "beta_1_year",
    "sector",
    "industry",
    "price_52_week_high",
    "price_52_week_low",
    "total_shares_outstanding_fundamental",
  ];

  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(ep.url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "User-Agent": BROWSER_UA,
        },
        body: JSON.stringify({
          symbols: { tickers: ep.tickers },
          columns,
        }),
      });
      clearTimeout(timeout);
      if (!res.ok) continue;
      const json = await res.json();
      const row = json?.data?.[0]?.d;
      if (!Array.isArray(row)) continue;

      return {
        name: typeof row[0] === "string" ? row[0] : undefined,
        description: typeof row[1] === "string" ? row[1] : undefined,
        close: toFiniteNumber(row[2]),
        changePct: toFiniteNumber(row[3]),
        changeAbs: toFiniteNumber(row[4]),
        volume: toFiniteNumber(row[5]),
        marketCap: toFiniteNumber(row[6]),
        pe: toFiniteNumber(row[7]),
        pbv: toFiniteNumber(row[8]),
        ps: toFiniteNumber(row[9]),
        evEbitda: toFiniteNumber(row[10]),
        epsTtm: toFiniteNumber(row[11]),
        bvps: toFiniteNumber(row[12]),
        roe: toFiniteNumber(row[13]),
        roa: toFiniteNumber(row[14]),
        roic: toFiniteNumber(row[15]),
        grossMargin: toFiniteNumber(row[16]),
        operatingMargin: toFiniteNumber(row[17]),
        netMargin: toFiniteNumber(row[18]),
        der: toFiniteNumber(row[19]),
        currentRatio: toFiniteNumber(row[20]),
        quickRatio: toFiniteNumber(row[21]),
        dividendYield: toFiniteNumber(row[22]),
        payoutRatio: toFiniteNumber(row[23]),
        fcfTtm: toFiniteNumber(row[24]),
        ocfTtm: toFiniteNumber(row[25]),
        beta: toFiniteNumber(row[26]),
        sector: typeof row[27] === "string" ? row[27] : undefined,
        industry: typeof row[28] === "string" ? row[28] : undefined,
        high52w: toFiniteNumber(row[29]),
        low52w: toFiniteNumber(row[30]),
        sharesOutstanding: toFiniteNumber(row[31]),
      };
    } catch {
      continue;
    }
  }
  return null;
}

function computeRatiosForPeriods(periods: AnnualFinancialPeriod[]): ComputedPeriodRatios[] {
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

function buildDeterministicStockAnalysis(
  companyName: string,
  symbol: string,
  sector: string,
  ks: KeyStatistics,
  statements: AnnualFinancialPeriod[]
): FundamentalAnalysisSummary {
  const latest = statements[statements.length - 1];
  const prev = statements.length >= 2 ? statements[statements.length - 2] : null;
  const revGrowth =
    latest?.revenue && prev?.revenue && prev.revenue !== 0
      ? ((latest.revenue - prev.revenue) / Math.abs(prev.revenue)) * 100
      : null;
  const niGrowth =
    latest?.netIncome && prev?.netIncome && prev.netIncome !== 0
      ? ((latest.netIncome - prev.netIncome) / Math.abs(prev.netIncome)) * 100
      : null;

  let valuationVerdict: FundamentalAnalysisSummary["valuationVerdict"] = "Netral";
  if (ks.peRatio !== null && ks.peRatio > 0) {
    if (ks.peRatio <= 14 && (ks.roe ?? 0) >= 12) valuationVerdict = "Undervalued";
    else if (ks.peRatio <= 24) valuationVerdict = "Wajar";
    else valuationVerdict = "Overvalued";
  }

  const catalysts: string[] = [];
  if (ks.roe !== null && ks.roe >= 15) {
    catalysts.push(`Profitabilitas tinggi dengan ROE sebesar ${ks.roe.toFixed(1)}% menunjukkan efisiensi modal yang solid.`);
  }
  if (niGrowth !== null && niGrowth > 0) {
    catalysts.push(`Laba bersih bertumbuh +${niGrowth.toFixed(1)}% pada periode tahunan terakhir (${latest?.period}).`);
  }
  if (ks.dividendYield !== null && ks.dividendYield >= 3) {
    catalysts.push(`Imbal hasil dividen atraktif sebesar ${ks.dividendYield.toFixed(2)}% memberikan bantalan arus kas bagi pemegang saham.`);
  }
  if (ks.freeCashFlowTtm !== null && ks.freeCashFlowTtm > 0) {
    catalysts.push("Arus kas bebas (Free Cash Flow) positif menopang ekspansi dan pembagian dividen berkelanjutan.");
  }
  if (catalysts.length === 0) {
    catalysts.push(`Posisi pasar ${companyName} di sektor ${sector} tetap menjadi fondasi utama pendapatan perseroan.`);
  }

  const risks: string[] = [];
  if (ks.peRatio !== null && ks.peRatio > 28) {
    risks.push(`Valuasi PER (${ks.peRatio.toFixed(1)}x) relatif premium sehingga sensitif terhadap perlambatan laba.`);
  }
  if (ks.debtToEquity !== null && ks.debtToEquity > 1.5 && !sector.toLowerCase().includes("financ") && !sector.toLowerCase().includes("bank")) {
    risks.push(`Rasio utang terhadap ekuitas (DER ${ks.debtToEquity.toFixed(2)}x) perlu dipantau terhadap risiko suku bunga.`);
  }
  if (niGrowth !== null && niGrowth < 0) {
    risks.push(`Laba bersih terkontraksi ${niGrowth.toFixed(1)}% secara tahunan pada periode terakhir.`);
  }
  if (ks.beta !== null && ks.beta > 1.2) {
    risks.push(`Volatilitas harga saham lebih tinggi dari pasar (Beta ${ks.beta.toFixed(2)}).`);
  }
  if (risks.length === 0) {
    risks.push("Risiko makroekonomi, fluktuasi suku bunga, dan dinamika persaingan sektor tetap perlu dicermati secara berkala.");
  }

  const perText = ks.peRatio !== null ? `PER ${ks.peRatio.toFixed(2)}x` : "PER belum tersedia";
  const pbvText = ks.pbvRatio !== null ? `PBV ${ks.pbvRatio.toFixed(2)}x` : "PBV belum tersedia";
  const roeText = ks.roe !== null ? `ROE ${ks.roe.toFixed(2)}%` : "ROE belum tersedia";

  return {
    headline: `${companyName} (${symbol}) diperdagangkan pada ${perText} dan ${pbvText} dengan ${roeText}.`,
    valuationVerdict,
    executiveSummary: `${companyName} beroperasi di sektor ${sector}. Berdasarkan agregasi key statistics terkini, perseroan mencatat ${perText}, ${pbvText}, serta margin laba bersih ${ks.netProfitMargin !== null ? `${ks.netProfitMargin.toFixed(2)}%` : "N/A"}. ${revGrowth !== null ? `Pertumbuhan pendapatan tahunan terakhir tercatat ${revGrowth >= 0 ? "+" : ""}${revGrowth.toFixed(1)}%.` : ""}`,
    catalysts: catalysts.slice(0, 3),
    risks: risks.slice(0, 3),
    valuationNote: `Pada rasio ${perText} dan ${pbvText}${ks.evToEbitda !== null ? ` serta EV/EBITDA ${ks.evToEbitda.toFixed(2)}x` : ""}, saham ini berada pada kategori valuasi ${valuationVerdict.toLowerCase()} dibandingkan rata-rata historis pasar.`,
    financialHealthNote: `${ks.debtToEquity !== null ? `Rasio Debt-to-Equity berada di level ${ks.debtToEquity.toFixed(2)}x` : "Struktur permodalan tercatat stabil"}${ks.currentRatio !== null ? ` dengan Current Ratio ${ks.currentRatio.toFixed(2)}x` : ""}. ${ks.freeCashFlowTtm !== null ? (ks.freeCashFlowTtm > 0 ? "Free cash flow positif memperkuat fleksibilitas keuangan." : "Arus kas bebas negatif perlu dicermati pada kebutuhan belanja modal.") : ""}`,
  };
}

let geminiCooldownUntil = 0;

async function enrichAnalysisWithGemini(
  companyName: string,
  symbol: string,
  sector: string,
  description: string,
  ks: KeyStatistics,
  statements: AnnualFinancialPeriod[],
  fallback: FundamentalAnalysisSummary
): Promise<{ description: string; analysis: FundamentalAnalysisSummary }> {
  if (Date.now() < geminiCooldownUntil) {
    return { description, analysis: fallback };
  }
  const ai = getAiClient();
  if (!ai) {
    return { description, analysis: fallback };
  }

  try {
    const prompt = `Ringkas analisa fundamental singkat dalam Bahasa Indonesia untuk ${companyName} (${symbol}), sektor ${sector}.
Data valid:
- Deskripsi sumber: ${description.slice(0, 500)}
- Key Statistics: PER=${ks.peRatio}, ForwardPER=${ks.forwardPe}, PBV=${ks.pbvRatio}, EV/EBITDA=${ks.evToEbitda}, ROE=${ks.roe}%, ROA=${ks.roa}%, NetMargin=${ks.netProfitMargin}%, DER=${ks.debtToEquity}x, DivYield=${ks.dividendYield}%
- Ringkasan 4 tahun: ${JSON.stringify(statements.map((s) => ({ period: s.period, revenue: s.revenue, netIncome: s.netIncome, equity: s.totalEquity, ocf: s.operatingCashFlow })))}

Kembalikan JSON dengan field: descriptionId (2 kalimat Bahasa Indonesia), headline, valuationVerdict ("Undervalued"|"Wajar"|"Overvalued"|"Netral"), executiveSummary (3 kalimat), catalysts (3 poin), risks (3 poin), valuationNote (2 kalimat), financialHealthNote (2 kalimat).`;

    const aiPromise = ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            descriptionId: { type: Type.STRING },
            headline: { type: Type.STRING },
            valuationVerdict: { type: Type.STRING },
            executiveSummary: { type: Type.STRING },
            catalysts: { type: Type.ARRAY, items: { type: Type.STRING } },
            risks: { type: Type.ARRAY, items: { type: Type.STRING } },
            valuationNote: { type: Type.STRING },
            financialHealthNote: { type: Type.STRING },
          },
        },
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("AI_ENRICH_TIMEOUT")), 3500);
    });

    const response = await Promise.race([aiPromise, timeoutPromise]);

    const parsed = JSON.parse(response.text ?? "{}") as Record<string, any>;
    const verdictRaw = String(parsed.valuationVerdict ?? fallback.valuationVerdict);
    const valuationVerdict: FundamentalAnalysisSummary["valuationVerdict"] =
      verdictRaw === "Undervalued" ||
      verdictRaw === "Wajar" ||
      verdictRaw === "Overvalued" ||
      verdictRaw === "Netral"
        ? verdictRaw
        : fallback.valuationVerdict;

    return {
      description: typeof parsed.descriptionId === "string" && parsed.descriptionId.trim() ? parsed.descriptionId : description,
      analysis: {
        headline: typeof parsed.headline === "string" && parsed.headline.trim() ? parsed.headline : fallback.headline,
        valuationVerdict,
        executiveSummary:
          typeof parsed.executiveSummary === "string" && parsed.executiveSummary.trim()
            ? parsed.executiveSummary
            : fallback.executiveSummary,
        catalysts:
          Array.isArray(parsed.catalysts) && parsed.catalysts.length > 0
            ? parsed.catalysts.filter((x): x is string => typeof x === "string")
            : fallback.catalysts,
        risks:
          Array.isArray(parsed.risks) && parsed.risks.length > 0
            ? parsed.risks.filter((x): x is string => typeof x === "string")
            : fallback.risks,
        valuationNote:
          typeof parsed.valuationNote === "string" && parsed.valuationNote.trim()
            ? parsed.valuationNote
            : fallback.valuationNote,
        financialHealthNote:
          typeof parsed.financialHealthNote === "string" && parsed.financialHealthNote.trim()
            ? parsed.financialHealthNote
            : fallback.financialHealthNote,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED") || msg === "AI_ENRICH_TIMEOUT") {
      geminiCooldownUntil = Date.now() + 5 * 60 * 1000;
    }
    return { description, analysis: fallback };
  }
}

function buildSourceCitations(symbol: string): DataSourceCitation[] {
  const isIdx = symbol.endsWith(".JK");
  const baseTicker = symbol.replace(".JK", "");
  const googleTicker = isIdx ? `${baseTicker}:IDX` : `${baseTicker}:NASDAQ`;
  const tvTicker = isIdx ? `IDX-${baseTicker}` : baseTicker;

  const citations: DataSourceCitation[] = [
    {
      title: `Yahoo Finance — ${symbol} Key Statistics & Financials`,
      url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/key-statistics/`,
      domain: "finance.yahoo.com",
    },
    {
      title: `TradingView — ${tvTicker} Financial Metrics`,
      url: `https://www.tradingview.com/symbols/${encodeURIComponent(tvTicker)}/financials-overview/`,
      domain: "tradingview.com",
    },
    {
      title: `Google Finance — ${googleTicker}`,
      url: `https://www.google.com/finance/quote/${encodeURIComponent(googleTicker)}`,
      domain: "google.com",
    },
  ];

  if (isIdx) {
    citations.push({
      title: `Bursa Efek Indonesia (IDX) — Profil Emiten ${baseTicker}`,
      url: `https://www.idx.co.id/id/perusahaan-tercatat/profil-perusahaan-tercatat/${encodeURIComponent(baseTicker)}`,
      domain: "idx.co.id",
    });
  }

  return citations;
}

async function getStockData(symbol: string, range = "1y", refresh = false): Promise<StockDataResponse> {
  const cacheKey = `${symbol}:${range}`;
  if (!refresh) {
    const cached = stockCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const isIdx = symbol.endsWith(".JK");
  const scaleDivisor = isIdx ? 1e9 : 1e6;

  // Fetch all real market data sources in parallel (Yahoo Chart, Yahoo QuoteSummary, Yahoo Timeseries, Yahoo Dividends, TradingView Scanner)
  const [yahooChart, yahooSummary, yahooStatements, yahooDividends, tvStats] = await Promise.all([
    fetchYahooChart(symbol, range),
    fetchYahooQuoteSummary(symbol),
    fetchYahooFundamentalsTimeseries(symbol, scaleDivisor),
    fetchYahooDividends(symbol),
    fetchTradingViewStats(symbol),
  ]);

  if (!yahooChart && !yahooSummary && !tvStats) {
    throw new Error(
      `Data untuk kode saham "${symbol}" tidak ditemukan di Yahoo Finance maupun TradingView. Pastikan penulisan ticker benar (contoh: BBCA.JK untuk IDX atau AAPL untuk bursa AS).`
    );
  }

  const profile = yahooSummary?.assetProfile ?? {};
  const sd = yahooSummary?.summaryDetail ?? {};
  const dks = yahooSummary?.defaultKeyStatistics ?? {};
  const fd = yahooSummary?.financialData ?? {};
  const priceMeta = yahooSummary?.price ?? {};

  const currency =
    yahooChart?.currency ??
    (typeof sd.currency === "string" ? sd.currency : undefined) ??
    (typeof priceMeta.currency === "string" ? priceMeta.currency : undefined) ??
    (isIdx ? "IDR" : "USD");

  const unitScale = currency === "IDR" ? "Miliar IDR" : `Juta ${currency}`;
  const companyName =
    yahooChart?.longName ??
    (typeof priceMeta.longName === "string" ? priceMeta.longName : undefined) ??
    tvStats?.description ??
    symbol;

  const exchange =
    yahooChart?.exchangeName ??
    (typeof priceMeta.exchangeName === "string" ? priceMeta.exchangeName : undefined) ??
    (isIdx ? "IDX (Jakarta)" : "Global");

  const sector =
    (typeof profile.sector === "string" && profile.sector) || tvStats?.sector || "Ekuitas Publik";
  const industry =
    (typeof profile.industry === "string" && profile.industry) || tvStats?.industry || "-";

  const pctFromDecimal = (val: unknown): number | null => {
    const num = toFiniteNumber(val);
    return num !== null ? Number((num * 100).toFixed(2)) : null;
  };

  // Compute accurate DER from balance sheet or TradingView (avoid Yahoo's x100 ambiguity)
  const latestStmt = yahooStatements[yahooStatements.length - 1];
  const stmtDer =
    latestStmt?.totalDebt !== null &&
    latestStmt?.totalDebt !== undefined &&
    latestStmt?.totalEquity !== null &&
    latestStmt?.totalEquity !== undefined &&
    latestStmt.totalEquity !== 0
      ? Number((latestStmt.totalDebt / latestStmt.totalEquity).toFixed(2))
      : null;

  const yahooDerRaw = toFiniteNumber(fd.debtToEquity);
  const normalizedYahooDer = yahooDerRaw !== null ? Number((yahooDerRaw / 100).toFixed(2)) : null;

  const yahooDivYieldPct = pctFromDecimal(sd.dividendYield) ?? pctFromDecimal(sd.trailingAnnualDividendYield);
  const tvDivYield = tvStats?.dividendYield !== null && tvStats?.dividendYield !== undefined
    ? Number(tvStats.dividendYield.toFixed(2))
    : null;

  const marketCap = toFiniteNumber(sd.marketCap) ?? toFiniteNumber(priceMeta.marketCap) ?? tvStats?.marketCap ?? null;
  const latestRevenueRaw =
    toFiniteNumber(fd.totalRevenue) ??
    (latestStmt?.revenue !== null && latestStmt?.revenue !== undefined ? latestStmt.revenue * scaleDivisor : null);
  const latestNetIncomeRaw =
    toFiniteNumber(dks.netIncomeToCommon) ??
    (latestStmt?.netIncome !== null && latestStmt?.netIncome !== undefined ? latestStmt.netIncome * scaleDivisor : null);

  const keyStatistics: KeyStatistics = {
    marketCap,
    enterpriseValue: toFiniteNumber(dks.enterpriseValue),
    peRatio: toFiniteNumber(sd.trailingPE) ?? tvStats?.pe ?? null,
    forwardPe: toFiniteNumber(sd.forwardPE) ?? toFiniteNumber(dks.forwardPE),
    pbvRatio: toFiniteNumber(dks.priceToBook) ?? tvStats?.pbv ?? null,
    priceToSales:
      toFiniteNumber(sd.priceToSalesTrailing12Months) ??
      tvStats?.ps ??
      (marketCap && latestRevenueRaw ? Number((marketCap / latestRevenueRaw).toFixed(2)) : null),
    evToEbitda: toFiniteNumber(dks.enterpriseToEbitda) ?? tvStats?.evEbitda ?? null,
    pegRatio: toFiniteNumber(dks.pegRatio),
    epsTtm: toFiniteNumber(dks.trailingEps) ?? tvStats?.epsTtm ?? null,
    bvps: toFiniteNumber(dks.bookValue) ?? tvStats?.bvps ?? null,
    roe: pctFromDecimal(fd.returnOnEquity) ?? (tvStats?.roe !== null && tvStats?.roe !== undefined ? Number(tvStats.roe.toFixed(2)) : null),
    roa: pctFromDecimal(fd.returnOnAssets) ?? (tvStats?.roa !== null && tvStats?.roa !== undefined ? Number(tvStats.roa.toFixed(2)) : null),
    roic: tvStats?.roic !== null && tvStats?.roic !== undefined ? Number(tvStats.roic.toFixed(2)) : null,
    grossMargin: pctFromDecimal(fd.grossMargins) ?? (tvStats?.grossMargin !== null && tvStats?.grossMargin !== undefined ? Number(tvStats.grossMargin.toFixed(2)) : null),
    operatingMargin: pctFromDecimal(fd.operatingMargins) ?? (tvStats?.operatingMargin !== null && tvStats?.operatingMargin !== undefined ? Number(tvStats.operatingMargin.toFixed(2)) : null),
    netProfitMargin:
      pctFromDecimal(fd.profitMargins) ??
      pctFromDecimal(dks.profitMargins) ??
      (tvStats?.netMargin !== null && tvStats?.netMargin !== undefined ? Number(tvStats.netMargin.toFixed(2)) : null) ??
      (latestNetIncomeRaw && latestRevenueRaw ? Number(((latestNetIncomeRaw / latestRevenueRaw) * 100).toFixed(2)) : null),
    debtToEquity: tvStats?.der !== null && tvStats?.der !== undefined ? Number(tvStats.der.toFixed(2)) : stmtDer ?? normalizedYahooDer,
    debtToAssets:
      latestStmt?.totalDebt !== null &&
      latestStmt?.totalDebt !== undefined &&
      latestStmt?.totalAssets !== null &&
      latestStmt?.totalAssets !== undefined &&
      latestStmt.totalAssets !== 0
        ? Number((latestStmt.totalDebt / latestStmt.totalAssets).toFixed(2))
        : null,
    currentRatio: toFiniteNumber(fd.currentRatio) ?? tvStats?.currentRatio ?? null,
    quickRatio: toFiniteNumber(fd.quickRatio) ?? tvStats?.quickRatio ?? null,
    interestCoverage: null,
    dividendYield: tvDivYield ?? yahooDivYieldPct,
    dividendPerShare: toFiniteNumber(sd.dividendRate) ?? toFiniteNumber(sd.trailingAnnualDividendRate),
    payoutRatio:
      pctFromDecimal(sd.payoutRatio) ??
      (tvStats?.payoutRatio !== null && tvStats?.payoutRatio !== undefined ? Number(tvStats.payoutRatio.toFixed(2)) : null),
    dividendFrequencyPerYear: yahooDividends.frequencyPerYear,
    recentDividends: yahooDividends.recentDividends,
    freeCashFlowTtm:
      toFiniteNumber(fd.freeCashflow) ??
      tvStats?.fcfTtm ??
      (latestStmt?.freeCashFlow !== null && latestStmt?.freeCashFlow !== undefined
        ? latestStmt.freeCashFlow * scaleDivisor
        : null),
    operatingCashFlowTtm:
      toFiniteNumber(fd.operatingCashflow) ??
      tvStats?.ocfTtm ??
      (latestStmt?.operatingCashFlow !== null && latestStmt?.operatingCashFlow !== undefined
        ? latestStmt.operatingCashFlow * scaleDivisor
        : null),
    beta: toFiniteNumber(dks.beta) ?? toFiniteNumber(sd.beta) ?? tvStats?.beta ?? null,
    sharesOutstanding: toFiniteNumber(dks.sharesOutstanding) ?? tvStats?.sharesOutstanding ?? null,
  };

  const recTrend0 = Array.isArray(yahooSummary?.recommendationTrend?.trend)
    ? yahooSummary.recommendationTrend.trend[0] ?? {}
    : {};
  const earningsTrends: any[] = Array.isArray(yahooSummary?.earningsTrend?.trend)
    ? yahooSummary.earningsTrend.trend
    : [];
  const nextYearTrend = earningsTrends.find((t) => t?.period === "+1y") ?? earningsTrends.find((t) => t?.period === "0y");
  const earningsGrowthRaw = toFiniteNumber(nextYearTrend?.growth);

  const consensus: AnalystConsensus = {
    targetHigh: toFiniteNumber(fd.targetHighPrice),
    targetLow: toFiniteNumber(fd.targetLowPrice),
    targetMean: toFiniteNumber(fd.targetMeanPrice),
    targetMedian: toFiniteNumber(fd.targetMedianPrice),
    numberOfAnalysts: toFiniteNumber(fd.numberOfAnalystOpinions),
    recommendationKey: typeof fd.recommendationKey === "string" ? fd.recommendationKey : null,
    recommendationMean: toFiniteNumber(fd.recommendationMean),
    strongBuy: toFiniteNumber(recTrend0.strongBuy) ?? 0,
    buy: toFiniteNumber(recTrend0.buy) ?? 0,
    hold: toFiniteNumber(recTrend0.hold) ?? 0,
    sell: toFiniteNumber(recTrend0.sell) ?? 0,
    strongSell: toFiniteNumber(recTrend0.strongSell) ?? 0,
    earningsGrowthNextYearPct: earningsGrowthRaw !== null ? Number((earningsGrowthRaw * 100).toFixed(2)) : null,
  };

  const quote: StockQuote = {
    price: yahooChart?.quote.price ?? toFiniteNumber(fd.currentPrice) ?? tvStats?.close ?? null,
    change: yahooChart?.quote.change ?? tvStats?.changeAbs ?? null,
    changePercent: yahooChart?.quote.changePercent ?? tvStats?.changePct ?? null,
    previousClose: yahooChart?.quote.previousClose ?? toFiniteNumber(sd.previousClose) ?? null,
    high52w: yahooChart?.quote.high52w ?? toFiniteNumber(sd.fiftyTwoWeekHigh) ?? tvStats?.high52w ?? null,
    low52w: yahooChart?.quote.low52w ?? toFiniteNumber(sd.fiftyTwoWeekLow) ?? tvStats?.low52w ?? null,
    volume: yahooChart?.quote.volume ?? toFiniteNumber(sd.volume) ?? tvStats?.volume ?? null,
    avgVolume: toFiniteNumber(sd.averageVolume),
  };

  const rawDesc =
    typeof profile.longBusinessSummary === "string" && profile.longBusinessSummary.trim()
      ? profile.longBusinessSummary
      : `${companyName} adalah perusahaan publik yang tercatat di ${exchange} dan bergerak pada sektor ${sector} (${industry}).`;

  const deterministicAnalysis = buildDeterministicStockAnalysis(
    companyName,
    symbol,
    sector,
    keyStatistics,
    yahooStatements
  );

  const enriched = await enrichAnalysisWithGemini(
    companyName,
    symbol,
    sector,
    rawDesc,
    keyStatistics,
    yahooStatements,
    deterministicAnalysis
  );

  const data: StockDataResponse = {
    symbol,
    companyName,
    exchange,
    sector,
    industry,
    currency,
    unitScale,
    description: enriched.description,
    lastUpdated: new Date().toISOString(),
    quote,
    priceHistory: yahooChart?.priceHistory ?? [],
    keyStatistics,
    financialStatements: yahooStatements,
    consensus,
    analysis: enriched.analysis,
    sources: buildSourceCitations(symbol),
    priceSource: yahooChart?.priceHistory?.length ? "Yahoo Finance Chart API" : "Web Grounding",
  };

  stockCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data,
  });

  return data;
}

function tryDeterministicReportAnalysis(
  rawText: string,
  companyHint?: string,
  tickerHint?: string
): ReportAnalysisResult | null {
  const jsonStart = rawText.indexOf("[");
  const jsonEnd = rawText.lastIndexOf("]");
  if (jsonStart === -1 || jsonEnd <= jsonStart) return null;

  try {
    const parsedArr = JSON.parse(rawText.slice(jsonStart, jsonEnd + 1));
    if (!Array.isArray(parsedArr) || parsedArr.length === 0) return null;
    const periods: AnnualFinancialPeriod[] = parsedArr.filter(
      (item) => item && typeof item.period === "string"
    );
    if (periods.length === 0) return null;

    const computedRatios = computeRatiosForPeriods(periods);
    const latest = periods[periods.length - 1];
    const latestRatio = computedRatios[computedRatios.length - 1];
    const unitMatch = rawText.match(/Satuan:\s*([^\n|]+)/i);
    const currMatch = rawText.match(/Mata Uang:\s*([A-Z]{3})/i);
    const unitScale = unitMatch ? unitMatch[1].trim() : "Miliar IDR";
    const currency = currMatch ? currMatch[1].trim() : "IDR";
    const companyName = companyHint || "Emiten Teranalisa";
    const ticker = tickerHint || "EMITEN";

    const strengths: string[] = [];
    const redFlags: string[] = [];

    if (latestRatio.roe !== null && latestRatio.roe >= 12) {
      strengths.push(`ROE tercatat kuat di level ${latestRatio.roe.toFixed(2)}% pada ${latest.period}.`);
    }
    if (latestRatio.cashConversion !== null && latestRatio.cashConversion >= 90) {
      strengths.push(`Kualitas laba sangat baik dengan konversi kas (OCF/Laba Bersih) sebesar ${latestRatio.cashConversion.toFixed(1)}%.`);
    }
    if (latestRatio.revenueGrowthYoY !== null && latestRatio.revenueGrowthYoY > 0) {
      strengths.push(`Pendapatan tumbuh +${latestRatio.revenueGrowthYoY.toFixed(1)}% YoY pada periode terbaru.`);
    }
    if (strengths.length === 0) {
      strengths.push("Struktur laporan keuangan berhasil diekstrak dan divisualisasikan secara historis.");
    }

    if (latestRatio.netIncomeGrowthYoY !== null && latestRatio.netIncomeGrowthYoY < 0) {
      redFlags.push(`Laba bersih mengalami penurunan ${latestRatio.netIncomeGrowthYoY.toFixed(1)}% YoY pada ${latest.period}.`);
    }
    if (latestRatio.der !== null && latestRatio.der > 2.0) {
      redFlags.push(`Rasio utang terhadap ekuitas (DER ${latestRatio.der.toFixed(2)}x) relatif tinggi; periksa beban bunga atau struktur liabilitas sektor.`);
    }
    if (latestRatio.cashConversion !== null && latestRatio.cashConversion < 60) {
      redFlags.push(`Arus kas operasi masih lebih rendah daripada laba bersih akuntansi (${latestRatio.cashConversion.toFixed(1)}%).`);
    }
    if (redFlags.length === 0) {
      redFlags.push("Tidak ditemukan anomali rasio kas atau leverage ekstrem pada periode terbaru.");
    }

    return {
      companyName,
      ticker,
      reportTitle: `Analisa Kuantitatif Laporan Keuangan (${periods[0].period} – ${latest.period})`,
      currency,
      unitScale,
      periods,
      computedRatios,
      executiveSummary: `${companyName} (${ticker}) membukukan pendapatan sebesar ${latest.revenue ?? "—"} ${unitScale} dan laba bersih ${latest.netIncome ?? "—"} ${unitScale} pada periode ${latest.period}, dengan margin laba bersih ${latestRatio.netMargin !== null ? `${latestRatio.netMargin}%` : "N/A"} dan ROE ${latestRatio.roe !== null ? `${latestRatio.roe}%` : "N/A"}.`,
      earningsQuality:
        latestRatio.cashConversion !== null
          ? `Rasio konversi kas terhadap laba bersih berada di ${latestRatio.cashConversion.toFixed(1)}%, mencerminkan dukungan arus kas operasional sebesar ${latest.operatingCashFlow ?? "—"} ${unitScale}.`
          : "Data arus kas operasi atau laba bersih tidak lengkap untuk menghitung rasio konversi kas.",
      balanceSheetHealth: `Total aset tercatat ${latest.totalAssets ?? "—"} ${unitScale} berbanding ekuitas ${latest.totalEquity ?? "—"} ${unitScale} (DER ${latestRatio.der !== null ? `${latestRatio.der}x` : "N/A"}).`,
      cashFlowInsight: `Free cash flow berada di angka ${latest.freeCashFlow ?? "—"} ${unitScale} (FCF Margin ${latestRatio.fcfMargin !== null ? `${latestRatio.fcfMargin}%` : "N/A"}).`,
      strengths,
      redFlags,
      investorTakeaway: `Secara kuantitatif, perhatikan konsistensi pertumbuhan laba (${latestRatio.netIncomeGrowthYoY !== null ? `${latestRatio.netIncomeGrowthYoY}%` : "N/A"}) dan rasio konversi kas sebagai indikator kualitas fundamental jangka panjang.`,
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get("/api/stock/:symbol", async (req: Request, res: Response) => {
    const symbol = sanitizeSymbol(String(req.params.symbol ?? ""));
    if (!TICKER_REGEX.test(symbol)) {
      res.status(400).json({ error: "Format kode saham tidak valid. Contoh: BBCA.JK atau AAPL." });
      return;
    }

    const range = typeof req.query.range === "string" ? req.query.range : "1y";
    const refresh = req.query.refresh === "true";

    try {
      const data = await getStockData(symbol, range, refresh);
      res.json(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal mengambil data saham.";
      res.status(404).json({ error: message });
    }
  });

  app.get("/api/stock/:symbol/chart", async (req: Request, res: Response) => {
    const symbol = sanitizeSymbol(String(req.params.symbol ?? ""));
    if (!TICKER_REGEX.test(symbol)) {
      res.status(400).json({ error: "Format kode saham tidak valid." });
      return;
    }
    const range = typeof req.query.range === "string" ? req.query.range : "1y";
    const chart = await fetchYahooChart(symbol, range);
    if (!chart) {
      res.status(404).json({ error: "Histori harga tidak tersedia untuk rentang ini." });
      return;
    }
    res.json({ priceHistory: chart.priceHistory, quote: chart.quote });
  });

  app.get("/api/compare", async (req: Request, res: Response) => {
    const rawSymbols = typeof req.query.symbols === "string" ? req.query.symbols : "";
    const symbols = rawSymbols
      .split(",")
      .map((s) => sanitizeSymbol(s))
      .filter((s) => TICKER_REGEX.test(s))
      .slice(0, 4);

    if (symbols.length === 0) {
      res.status(400).json({ error: "Masukkan minimal 1 kode saham yang valid untuk dibandingkan." });
      return;
    }

    try {
      const results = await Promise.all(
        symbols.map(async (sym) => {
          try {
            return await getStockData(sym, "1y", false);
          } catch {
            return null;
          }
        })
      );
      const valid = results.filter((r): r is StockDataResponse => r !== null);
      if (valid.length === 0) {
        res.status(404).json({ error: "Tidak dapat menemukan data untuk kode saham pembanding tersebut." });
        return;
      }
      res.json({ stocks: valid });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal membandingkan saham.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/analyze-report", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        fileData?: string;
        mimeType?: string;
        fileName?: string;
        rawText?: string;
        companyHint?: string;
        tickerHint?: string;
      };

      const hasFile = typeof body.fileData === "string" && body.fileData.length > 0;
      const hasText = typeof body.rawText === "string" && body.rawText.trim().length > 20;

      if (!hasFile && !hasText) {
        res.status(400).json({
          error: "Unggah file laporan keuangan (PDF, CSV, TXT, atau gambar) atau tempel teks laporan keuangan.",
        });
        return;
      }

      if (hasFile) {
        if (!body.mimeType || !ALLOWED_UPLOAD_MIMES.has(body.mimeType)) {
          res.status(400).json({
            error: "Format file tidak didukung. Gunakan PDF, CSV, TXT, JSON, PNG, atau JPG.",
          });
          return;
        }
        if (body.fileData!.length > 20 * 1024 * 1024) {
          res.status(400).json({ error: "Ukuran file terlalu besar. Maksimal 15 MB." });
          return;
        }
      }

      const fallbackCandidate =
        hasText && body.rawText
          ? tryDeterministicReportAnalysis(body.rawText, body.companyHint, body.tickerHint)
          : null;

      const ai = getAiClient();
      if (!ai || (fallbackCandidate && Date.now() < geminiCooldownUntil)) {
        if (fallbackCandidate) {
          res.json(fallbackCandidate);
          return;
        }
        res.status(400).json({
          error: "GEMINI_API_KEY belum tersedia atau sedang limit untuk ekstraksi dokumen bebas. Gunakan tombol 'Analisa Saham Aktif' untuk analisa kuantitatif langsung.",
        });
        return;
      }

      const instructions = `Anda adalah analis ekuitas senior dan akuntan publik. Ekstrak angka laporan keuangan dari dokumen/teks yang diberikan dan lakukan analisa fundamental komprehensif dalam Bahasa Indonesia.

Aturan Ekstraksi:
1. Identifikasi nama perusahaan, kode saham (jika ada), mata uang, dan satuan angka yang konsisten (misal "Miliar IDR", "Juta IDR", atau "Juta USD"). Konversi semua angka pos Laba Rugi, Neraca, dan Arus Kas ke dalam satu satuan "unitScale" yang konsisten! (Kecuali EPS dalam mata uang penuh per lembar saham).
2. Urutkan periode laporan dari paling lama ke paling baru (misal FY2022, FY2023, FY2024, 9M2025).
3. Jika sebuah angka tidak tercantum di dokumen, isi null (jangan mengarang angka).
4. Berikan analisa tajam mengenai: ringkasan eksekutif, kualitas laba (apakah laba didukung arus kas operasi), kesehatan neraca (utang, kas, likuiditas), efisiensi arus kas, kekuatan utama, potensi red flags/risiko, dan kesimpulan untuk investor.
${body.companyHint ? `Petunjuk nama perusahaan: ${String(body.companyHint).slice(0, 100)}` : ""}
${body.tickerHint ? `Petunjuk ticker: ${String(body.tickerHint).slice(0, 20)}` : ""}`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (hasFile && body.mimeType && body.fileData) {
        if (body.mimeType === "text/csv" || body.mimeType === "text/plain" || body.mimeType === "application/json") {
          const decodedText = Buffer.from(body.fileData, "base64").toString("utf-8").slice(0, 150000);
          parts.push({ text: `${instructions}\n\nIsi file (${body.fileName ?? "dokumen"}):\n${decodedText}` });
        } else {
          parts.push({
            inlineData: {
              mimeType: body.mimeType,
              data: body.fileData,
            },
          });
          parts.push({ text: instructions });
        }
      } else if (hasText) {
        parts.push({
          text: `${instructions}\n\nData Laporan Keuangan:\n${String(body.rawText).slice(0, 150000)}`,
        });
      }

      try {
        const aiPromise = ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: { parts },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                companyName: { type: Type.STRING },
                ticker: { type: Type.STRING },
                reportTitle: { type: Type.STRING },
                currency: { type: Type.STRING },
                unitScale: { type: Type.STRING },
                periods: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      period: { type: Type.STRING },
                      revenue: { type: Type.NUMBER, nullable: true },
                      grossProfit: { type: Type.NUMBER, nullable: true },
                      operatingIncome: { type: Type.NUMBER, nullable: true },
                      ebitda: { type: Type.NUMBER, nullable: true },
                      netIncome: { type: Type.NUMBER, nullable: true },
                      eps: { type: Type.NUMBER, nullable: true },
                      cashAndEquivalents: { type: Type.NUMBER, nullable: true },
                      totalCurrentAssets: { type: Type.NUMBER, nullable: true },
                      totalAssets: { type: Type.NUMBER, nullable: true },
                      totalCurrentLiabilities: { type: Type.NUMBER, nullable: true },
                      totalDebt: { type: Type.NUMBER, nullable: true },
                      totalLiabilities: { type: Type.NUMBER, nullable: true },
                      totalEquity: { type: Type.NUMBER, nullable: true },
                      operatingCashFlow: { type: Type.NUMBER, nullable: true },
                      capex: { type: Type.NUMBER, nullable: true },
                      freeCashFlow: { type: Type.NUMBER, nullable: true },
                      dividendsPaid: { type: Type.NUMBER, nullable: true },
                    },
                    required: ["period"],
                  },
                },
                executiveSummary: { type: Type.STRING },
                earningsQuality: { type: Type.STRING },
                balanceSheetHealth: { type: Type.STRING },
                cashFlowInsight: { type: Type.STRING },
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                redFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
                investorTakeaway: { type: Type.STRING },
              },
              required: [
                "companyName",
                "ticker",
                "reportTitle",
                "currency",
                "unitScale",
                "periods",
                "executiveSummary",
                "earningsQuality",
                "balanceSheetHealth",
                "cashFlowInsight",
                "strengths",
                "redFlags",
                "investorTakeaway",
              ],
            },
          },
        });

        const timeoutMs = fallbackCandidate ? 4500 : 15000;
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("AI_REPORT_TIMEOUT")), timeoutMs);
        });

        const response = await Promise.race([aiPromise, timeoutPromise]);

        const parsed = JSON.parse(response.text ?? "{}") as Omit<ReportAnalysisResult, "computedRatios">;
        const periods: AnnualFinancialPeriod[] = Array.isArray(parsed.periods) ? parsed.periods : [];
        const computedRatios = computeRatiosForPeriods(periods);

        res.json({
          ...parsed,
          periods,
          computedRatios,
        } satisfies ReportAnalysisResult);
      } catch (aiErr) {
        const msg = aiErr instanceof Error ? aiErr.message : "Gagal memproses dokumen laporan keuangan.";
        if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
          geminiCooldownUntil = Date.now() + 5 * 60 * 1000;
        }
        if (fallbackCandidate) {
          res.json(fallbackCandidate);
          return;
        }
        const friendly =
          msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")
            ? "Kuota Gemini API sedang penuh (429). Silakan coba lagi beberapa saat atau gunakan tombol 'Analisa Saham Aktif'."
            : msg === "AI_REPORT_TIMEOUT"
              ? "Proses ekstraksi dokumen melebihi batas waktu. Coba unggah bagian tabel keuangan yang lebih ringkas."
              : msg;
        res.status(502).json({ error: friendly });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal menganalisa laporan keuangan.";
      res.status(500).json({ error: message });
    }
  });

  interface InternalIdxScanItem extends IdxStockDirectoryItem {
    volume: number;
    valueTraded: number;
  }

  let idxDirectoryCache: { expiresAt: number; items: InternalIdxScanItem[] } | null = null;

  const IDX_SECTOR_OVERRIDES: Record<string, string> = {
    ASII: "Perindustrian",
    UNTR: "Perindustrian",
    JSMR: "Infrastruktur",
    PANI: "Properti & Real Estat",
    PTPP: "Infrastruktur",
    WIKA: "Infrastruktur",
    ADHI: "Infrastruktur",
    WSKT: "Infrastruktur",
    PGAS: "Energi",
    TOWR: "Infrastruktur",
    TBIG: "Infrastruktur",
    MTEL: "Infrastruktur",
  };

  function mapToIdxIcSector(ticker: string, tvSector: string, industry: string): string {
    if (IDX_SECTOR_OVERRIDES[ticker]) return IDX_SECTOR_OVERRIDES[ticker];
    const sec = tvSector.toLowerCase();
    const ind = industry.toLowerCase();

    if (ind.includes("real estate") || ind.includes("reit") || ind.includes("homebuilding")) {
      return "Properti & Real Estat";
    }
    if (sec === "finance") return "Keuangan";
    if (sec === "energy minerals" || ind.includes("oil") || ind.includes("coal") || ind.includes("gas")) {
      return "Energi";
    }
    if (sec === "non-energy minerals" || sec === "process industries") return "Barang Baku";
    if (sec === "producer manufacturing" || sec === "industrial services" || sec === "commercial services" || sec === "electronic technology") {
      return "Perindustrian";
    }
    if (sec === "consumer non-durables" || ind.includes("food retail") || ind.includes("drugstore")) {
      return "Barang Konsumen Primer";
    }
    if (sec === "consumer durables" || sec === "consumer services" || sec === "retail trade") {
      return "Barang Konsumen Non-Primer";
    }
    if (sec === "health services" || sec === "health technology") return "Kesehatan";
    if (sec === "technology services") return "Teknologi";
    if (sec === "communications" || sec === "utilities" || sec === "miscellaneous") return "Infrastruktur";
    if (sec === "transportation") return "Transportasi & Logistik";
    return "Infrastruktur";
  }

  async function fetchAllIdxStocks(): Promise<InternalIdxScanItem[]> {
    if (idxDirectoryCache && idxDirectoryCache.expiresAt > Date.now()) {
      return idxDirectoryCache.items;
    }

    const res = await fetch("https://scanner.tradingview.com/indonesia/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": BROWSER_UA },
      body: JSON.stringify({
        filter: [{ left: "type", operation: "equal", right: "stock" }],
        options: { lang: "en" },
        columns: ["name", "description", "sector", "industry", "close", "change", "volume", "market_cap_basic"],
        sort: { sortBy: "market_cap_basic", sortOrder: "desc" },
        range: [0, 1200],
      }),
    });

    if (!res.ok) {
      throw new Error("Gagal memuat direktori saham IDX.");
    }
    const json = await res.json();
    const rows: any[] = Array.isArray(json?.data) ? json.data : [];

    const items: InternalIdxScanItem[] = rows
      .map((r) => {
        const d = Array.isArray(r?.d) ? r.d : [];
        const ticker = typeof d[0] === "string" ? d[0].trim().toUpperCase() : "";
        if (!ticker) return null;
        const name = typeof d[1] === "string" ? d[1] : ticker;
        const tvSector = typeof d[2] === "string" ? d[2] : "";
        const industry = typeof d[3] === "string" ? d[3] : "";
        const close = toFiniteNumber(d[4]);
        const changePercent = toFiniteNumber(d[5]);
        const volume = toFiniteNumber(d[6]) ?? 0;
        const marketCap = toFiniteNumber(d[7]);
        const valueTraded = close !== null ? close * volume : 0;

        return {
          symbol: `${ticker}.JK`,
          ticker,
          name,
          idxSector: mapToIdxIcSector(ticker, tvSector, industry),
          tvSector,
          industry,
          close,
          changePercent: changePercent !== null ? Number(changePercent.toFixed(2)) : null,
          marketCap,
          volume,
          valueTraded,
        };
      })
      .filter((x): x is InternalIdxScanItem => x !== null);

    idxDirectoryCache = {
      expiresAt: Date.now() + 15 * 60 * 1000,
      items,
    };
    return items;
  }

  async function fetchIdxIndices(): Promise<MarketQuoteItem[]> {
    const tickers = [
      { sym: "IDX:COMPOSITE", label: "IHSG (IDX Composite)" },
      { sym: "IDX:LQ45", label: "LQ45" },
      { sym: "IDX:IDX30", label: "IDX30" },
      { sym: "IDX:KOMPAS100", label: "KOMPAS100" },
      { sym: "IDX:ISSI", label: "ISSI (Syariah)" },
      { sym: "IDX:IDXFINANCE", label: "IDX Keuangan" },
      { sym: "IDX:IDXENERGY", label: "IDX Energi" },
      { sym: "IDX:IDXBASIC", label: "IDX Barang Baku" },
      { sym: "IDX:IDXINDUST", label: "IDX Perindustrian" },
      { sym: "IDX:IDXHEALTH", label: "IDX Kesehatan" },
      { sym: "IDX:IDXPROPERT", label: "IDX Properti" },
    ];

    try {
      const res = await fetch("https://scanner.tradingview.com/indonesia/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": BROWSER_UA },
        body: JSON.stringify({
          symbols: { tickers: tickers.map((t) => t.sym) },
          columns: ["name", "description", "close", "change", "change_abs", "high", "low", "volume"],
        }),
      });
      if (!res.ok) return [];
      const json = await res.json();
      const mapBySym = new Map<string, any[]>();
      for (const row of json?.data ?? []) {
        if (typeof row?.s === "string" && Array.isArray(row?.d)) {
          mapBySym.set(row.s, row.d);
        }
      }
      return tickers.map((t) => {
        const d = mapBySym.get(t.sym) ?? [];
        const price = toFiniteNumber(d[2]);
        const changePct = toFiniteNumber(d[3]);
        const changeAbs = toFiniteNumber(d[4]);
        return {
          symbol: t.sym.replace("IDX:", ""),
          name: t.label,
          regionOrUnit: "IDX",
          price: price !== null ? Number(price.toFixed(2)) : null,
          change: changeAbs !== null ? Number(changeAbs.toFixed(2)) : null,
          changePercent: changePct !== null ? Number(changePct.toFixed(2)) : null,
          high: toFiniteNumber(d[5]),
          low: toFiniteNumber(d[6]),
          volume: toFiniteNumber(d[7]),
        };
      });
    } catch {
      return [];
    }
  }

  async function fetchYahooQuickQuote(symbol: string, name: string, regionOrUnit: string): Promise<MarketQuoteItem> {
    try {
      const res = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`,
        { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } }
      );
      if (!res.ok) return { symbol, name, regionOrUnit, price: null, change: null, changePercent: null };
      const json = await res.json();
      const meta = json?.chart?.result?.[0]?.meta ?? {};
      const price = toFiniteNumber(meta.regularMarketPrice);
      const prev = toFiniteNumber(meta.chartPreviousClose) ?? toFiniteNumber(meta.previousClose);
      const rawChg = toFiniteNumber(meta.fulldayChange);
      const rawChgPct = toFiniteNumber(meta.fulldayChangePercent);
      const change = rawChg ?? (price !== null && prev !== null ? Number((price - prev).toFixed(2)) : null);
      const changePercent =
        rawChgPct ??
        (change !== null && prev && prev !== 0 ? Number(((change / prev) * 100).toFixed(2)) : null);

      return {
        symbol,
        name,
        regionOrUnit,
        price: price !== null ? Number(price.toFixed(2)) : null,
        change: change !== null ? Number(change.toFixed(2)) : null,
        changePercent: changePercent !== null ? Number(changePercent.toFixed(2)) : null,
        high: toFiniteNumber(meta.regularMarketDayHigh),
        low: toFiniteNumber(meta.regularMarketDayLow),
        volume: toFiniteNumber(meta.regularMarketVolume),
      };
    } catch {
      return { symbol, name, regionOrUnit, price: null, change: null, changePercent: null };
    }
  }

  app.get("/api/idx/stocks", async (_req: Request, res: Response) => {
    try {
      const all = await fetchAllIdxStocks();
      const items: IdxStockDirectoryItem[] = all.map(({ volume: _v, valueTraded: _vt, ...rest }) => rest);
      res.json({ total: items.length, stocks: items });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal memuat daftar saham IDX.";
      res.status(502).json({ error: message });
    }
  });

  app.get("/api/market-overview", async (req: Request, res: Response) => {
    const range = typeof req.query.range === "string" ? req.query.range : "1y";

    const globalDefs = [
      { symbol: "^GSPC", name: "S&P 500", region: "AS" },
      { symbol: "^IXIC", name: "NASDAQ Composite", region: "AS" },
      { symbol: "^DJI", name: "Dow Jones", region: "AS" },
      { symbol: "^N225", name: "Nikkei 225", region: "Jepang" },
      { symbol: "^HSI", name: "Hang Seng", region: "Hong Kong" },
      { symbol: "^STI", name: "Straits Times (STI)", region: "Singapura" },
      { symbol: "^KS11", name: "KOSPI", region: "Korea Selatan" },
      { symbol: "^FTSE", name: "FTSE 100", region: "Inggris" },
      { symbol: "^GDAXI", name: "DAX", region: "Jerman" },
      { symbol: "^AXJO", name: "S&P/ASX 200", region: "Australia" },
    ];

    const commodityDefs = [
      { symbol: "GC=F", name: "Emas (Gold)", unit: "USD / troy oz" },
      { symbol: "SI=F", name: "Perak (Silver)", unit: "USD / troy oz" },
      { symbol: "CL=F", name: "Minyak Mentah WTI", unit: "USD / barel" },
      { symbol: "BZ=F", name: "Minyak Brent", unit: "USD / barel" },
      { symbol: "NG=F", name: "Gas Alam", unit: "USD / MMBtu" },
      { symbol: "HG=F", name: "Tembaga (Copper)", unit: "USD / lb" },
      { symbol: "ZC=F", name: "Jagung (Corn)", unit: "USd / bushel" },
      { symbol: "ZS=F", name: "Kedelai (Soybean)", unit: "USd / bushel" },
    ];

    try {
      const [ihsgChart, usdIdrQuote, idxIndices, allIdxStocks, globalIndices, commodities] = await Promise.all([
        fetchYahooChart("^JKSE", range),
        fetchYahooQuickQuote("USDIDR=X", "USD / IDR", "Kurs"),
        fetchIdxIndices(),
        fetchAllIdxStocks().catch(() => [] as InternalIdxScanItem[]),
        Promise.all(globalDefs.map((g) => fetchYahooQuickQuote(g.symbol, g.name, g.region))),
        Promise.all(commodityDefs.map((c) => fetchYahooQuickQuote(c.symbol, c.name, c.unit))),
      ]);

      let advancers = 0;
      let decliners = 0;
      let unchanged = 0;
      let totalVolume = 0;
      let totalTurnoverIdr = 0;
      let totalMarketCapIdr = 0;

      for (const st of allIdxStocks) {
        if ((st.changePercent ?? 0) > 0) advancers++;
        else if ((st.changePercent ?? 0) < 0) decliners++;
        else unchanged++;
        totalVolume += st.volume;
        totalTurnoverIdr += st.valueTraded;
        if (st.marketCap) totalMarketCapIdr += st.marketCap;
      }

      const toMover = (st: InternalIdxScanItem): IdxMoverItem => ({
        symbol: st.symbol,
        ticker: st.ticker,
        name: st.name,
        idxSector: st.idxSector,
        close: st.close ?? 0,
        changePercent: st.changePercent ?? 0,
        volume: st.volume,
        valueTraded: st.valueTraded,
        marketCap: st.marketCap,
      });

      const liquidStocks = allIdxStocks.filter(
        (s) => s.close !== null && s.close > 50 && s.volume > 100000 && s.changePercent !== null
      );

      const topGainers = [...liquidStocks]
        .sort((a, b) => (b.changePercent ?? 0) - (a.changePercent ?? 0))
        .slice(0, 8)
        .map(toMover);

      const topLosers = [...liquidStocks]
        .sort((a, b) => (a.changePercent ?? 0) - (b.changePercent ?? 0))
        .slice(0, 8)
        .map(toMover);

      const mostActive = [...allIdxStocks]
        .filter((s) => s.valueTraded > 0)
        .sort((a, b) => b.valueTraded - a.valueTraded)
        .slice(0, 8)
        .map(toMover);

      const ihsgIdx = idxIndices.find((i) => i.symbol === "COMPOSITE");

      const payload: MarketOverviewResponse = {
        lastUpdated: new Date().toISOString(),
        ihsg: {
          price: ihsgChart?.quote.price ?? ihsgIdx?.price ?? null,
          change: ihsgChart?.quote.change ?? ihsgIdx?.change ?? null,
          changePercent: ihsgChart?.quote.changePercent ?? ihsgIdx?.changePercent ?? null,
          high52w: ihsgChart?.quote.high52w ?? null,
          low52w: ihsgChart?.quote.low52w ?? null,
          history: ihsgChart?.priceHistory ?? [],
        },
        usdIdr: {
          price: usdIdrQuote.price,
          changePercent: usdIdrQuote.changePercent,
        },
        idxSummary: {
          totalStocks: allIdxStocks.length,
          advancers,
          decliners,
          unchanged,
          totalVolume,
          totalTurnoverIdr,
          totalMarketCapIdr,
          sourceNote: "Agregasi real-time seluruh saham tercatat Bursa Efek Indonesia (IDX) & Yahoo Finance",
        },
        idxIndices,
        globalIndices,
        commodities,
        topGainers,
        topLosers,
        mostActive,
      };

      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal memuat rangkuman pasar.";
      res.status(502).json({ error: message });
    }
  });

  // =========================================================================
  // NEW MENU 1: Pemegang Saham Rinci & Riwayat Jumlah Pemegang Saham 6 Bulan
  // =========================================================================
  const shareholdersCache = new Map<string, { expiresAt: number; data: ShareholdersResponse }>();

  async function fetchYahooModules(symbol: string, modules: string): Promise<Record<string, any> | null> {
    try {
      let auth = await getYahooAuth(false);
      if (!auth) return null;
      const buildUrl = (crumb: string) =>
        `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
          symbol
        )}?modules=${encodeURIComponent(modules)}&crumb=${encodeURIComponent(crumb)}`;

      let res = await fetch(buildUrl(auth.crumb), {
        headers: { "User-Agent": BROWSER_UA, Cookie: auth.cookie },
      });
      if (res.status === 401 || res.status === 403) {
        auth = await getYahooAuth(true);
        if (!auth) return null;
        res = await fetch(buildUrl(auth.crumb), {
          headers: { "User-Agent": BROWSER_UA, Cookie: auth.cookie },
        });
      }
      if (!res.ok) return null;
      const json = await res.json();
      return json?.quoteSummary?.result?.[0] ?? null;
    } catch {
      return null;
    }
  }

  async function fetchTradingViewShareStructure(symbol: string): Promise<{
    description?: string;
    totalShares: number | null;
    floatShares: number | null;
  } | null> {
    const isIdx = symbol.endsWith(".JK");
    const baseTicker = symbol.replace(".JK", "");
    const endpoints = isIdx
      ? [{ url: "https://scanner.tradingview.com/indonesia/scan", tickers: [`IDX:${baseTicker}`] }]
      : [
          {
            url: "https://scanner.tradingview.com/america/scan",
            tickers: [`NASDAQ:${baseTicker}`, `NYSE:${baseTicker}`, `AMEX:${baseTicker}`],
          },
          { url: "https://scanner.tradingview.com/global/scan", tickers: [baseTicker] },
        ];

    for (const ep of endpoints) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(ep.url, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", "User-Agent": BROWSER_UA },
          body: JSON.stringify({
            symbols: { tickers: ep.tickers },
            columns: [
              "description",
              "total_shares_outstanding_fundamental",
              "float_shares_outstanding",
            ],
          }),
        });
        clearTimeout(timeout);
        if (!res.ok) continue;
        const json = await res.json();
        const row = json?.data?.[0]?.d;
        if (!Array.isArray(row)) continue;
        return {
          description: typeof row[0] === "string" ? row[0] : undefined,
          totalShares: toFiniteNumber(row[1]),
          floatShares: toFiniteNumber(row[2]),
        };
      } catch {
        continue;
      }
    }
    return null;
  }

  async function fetchStockAnalysisOwnership(symbol: string): Promise<{
    isin: string | null;
    parentCompany: string | null;
    insidersPct: number | null;
    institutionsPct: number | null;
    sharesChangeYoYPct: number | null;
    sharesChangeQoQPct: number | null;
  }> {
    const isIdx = symbol.endsWith(".JK");
    const base = symbol.replace(".JK", "").toLowerCase();
    const prefix = isIdx
      ? `https://stockanalysis.com/quote/idx/${encodeURIComponent(base)}`
      : `https://stockanalysis.com/stocks/${encodeURIComponent(base)}`;

    const safeGetText = async (url: string): Promise<string> => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5500);
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { "User-Agent": BROWSER_UA },
        });
        clearTimeout(timeout);
        if (!res.ok) return "";
        const html = await res.text();
        return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      } catch {
        return "";
      }
    };

    const [statsText, companyText] = await Promise.all([
      safeGetText(`${prefix}/statistics/`),
      safeGetText(`${prefix}/company/`),
    ]);

    const extractPct = (txt: string, regex: RegExp): number | null => {
      const m = txt.match(regex);
      if (!m) return null;
      const n = Number(m[1].replace(/,/g, ""));
      return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
    };

    const isinMatch = companyText.match(/ISIN\s+Number\s+([A-Z0-9]{12})/i);
    const parentMatch = companyText.match(/is\s+a\s+subsidiary\s+of\s+([^.]+)\./i);

    return {
      isin: isinMatch ? isinMatch[1].toUpperCase() : null,
      parentCompany: parentMatch ? parentMatch[1].trim() : null,
      insidersPct: extractPct(statsText, /Owned\s+by\s+Insiders\s*\(%\)\s*([+-]?\d+(?:\.\d+)?)%/i),
      institutionsPct: extractPct(statsText, /Owned\s+by\s+Institutions\s*\(%\)\s*([+-]?\d+(?:\.\d+)?)%/i),
      sharesChangeYoYPct: extractPct(statsText, /Shares\s+Change\s*\(YoY\)\s*([+-]?\d+(?:\.\d+)?)%/i),
      sharesChangeQoQPct: extractPct(statsText, /Shares\s+Change\s*\(QoQ\)\s*([+-]?\d+(?:\.\d+)?)%/i),
    };
  }

  async function fetchShareholdersViaGrounding(
    symbol: string,
    companyName: string
  ): Promise<{
    majorShareholders: MajorShareholderItem[];
    shareholderCountHistory: ShareholderCountPoint[];
    citations: DataSourceCitation[];
    sourceNote: string;
    ok: boolean;
  }> {
    if (Date.now() < geminiCooldownUntil) {
      return {
        majorShareholders: [],
        shareholderCountHistory: [],
        citations: [],
        sourceNote: "Pencarian otomatis sedang jeda sementara karena batas kuota API.",
        ok: false,
      };
    }

    const ai = getAiClient();
    if (!ai) {
      return {
        majorShareholders: [],
        shareholderCountHistory: [],
        citations: [],
        sourceNote: "GEMINI_API_KEY belum aktif di server untuk penelusuran laporan KSEI/IDX.",
        ok: false,
      };
    }

    const isIdx = symbol.endsWith(".JK");
    const ticker = symbol.replace(".JK", "");
    const searchTarget = isIdx
      ? `${ticker} (${companyName}) Bursa Efek Indonesia idx.co.id KSEI laporan registrasi pemegang efek`
      : `${ticker} (${companyName}) major shareholders`;

    const prompt = `Cari data pemegang saham terkini dan terverifikasi dari ${searchTarget} (gunakan sumber kredibel seperti idx.co.id, ksei.co.id, idnfinancials.com, stockbit.com, rti.co.id, atau Yahoo/SEC filing).

Tugas Anda:
1. Daftar pemegang saham utama (>5% / pengendali / pemerintah / masyarakat publik) beserta jumlah lembar saham (jika ada) dan persentase kepemilikan (%).
2. Jika tersedia di publikasi bulanan IDX ("Laporan Bulanan Registrasi Pemegang Efek") / KSEI / IDNFinancials untuk emiten ini, berikan riwayat JUMLAH PEMEGANG SAHAM (jumlah investor pemegang saham) hingga 6 bulan terakhir secara berurutan dari terlama ke terbaru.
JANGAN mengarang angka jika data bulan tertentu tidak ditemukan di hasil pencarian; kembalikan array kosong [] jika tidak ditemukan angka nyata.

Kembalikan HANYA JSON valid dengan format persis:
{
  "majorShareholders": [
    {
      "name": "PT Dwimuria Investama Andalan",
      "category": "Pengendali",
      "shares": 67647589000,
      "percentage": 54.94,
      "isController": true,
      "changeNote": "Pengendali"
    }
  ],
  "shareholderCountHistory": [
    {
      "period": "2025-07",
      "label": "Jul 2025",
      "totalShareholders": 425100,
      "source": "Laporan Registrasi Pemegang Efek IDX / KSEI"
    }
  ]
}
Nilai category yang valid hanya salah satu dari: "Pengendali", "Pemerintah", "Institusi / Korporasi", "Direksi / Komisaris", "Publik / Masyarakat", "Lainnya".`;

    try {
      const aiPromise = ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ googleSearch: {} }],
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("AI_HOLDERS_TIMEOUT")), 9000);
      });

      const response = await Promise.race([aiPromise, timeoutPromise]);
      const rawText = (response.text ?? "").trim();

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? (JSON.parse(jsonMatch[0]) as Record<string, any>) : {};

      const validCats = new Set([
        "Pengendali",
        "Pemerintah",
        "Institusi / Korporasi",
        "Direksi / Komisaris",
        "Publik / Masyarakat",
        "Lainnya",
      ]);

      const majorShareholders: MajorShareholderItem[] = Array.isArray(parsed.majorShareholders)
        ? parsed.majorShareholders
            .map((m: any): MajorShareholderItem | null => {
              const name = typeof m?.name === "string" ? m.name.trim() : "";
              const pct = toFiniteNumber(m?.percentage);
              if (!name || pct === null || pct <= 0 || pct > 100) return null;
              const cat = validCats.has(m?.category) ? m.category : "Lainnya";
              return {
                name,
                category: cat as MajorShareholderItem["category"],
                shares: toFiniteNumber(m?.shares),
                percentage: Number(pct.toFixed(2)),
                isController: Boolean(m?.isController),
                changeNote: typeof m?.changeNote === "string" ? m.changeNote : undefined,
              };
            })
            .filter((x: MajorShareholderItem | null): x is MajorShareholderItem => x !== null)
        : [];

      const rawHist: Array<{ period: string; label: string; totalShareholders: number; source: string }> =
        Array.isArray(parsed.shareholderCountHistory)
          ? parsed.shareholderCountHistory
              .map((h: any) => {
                const period = typeof h?.period === "string" ? h.period.trim() : "";
                const label = typeof h?.label === "string" ? h.label.trim() : period;
                const count = toFiniteNumber(h?.totalShareholders);
                if (!period || count === null || count <= 0) return null;
                return {
                  period,
                  label,
                  totalShareholders: Math.round(count),
                  source:
                    typeof h?.source === "string" && h.source.trim()
                      ? h.source.trim()
                      : "Registrasi Pemegang Efek IDX / KSEI",
                };
              })
              .filter(
                (x): x is { period: string; label: string; totalShareholders: number; source: string } =>
                  x !== null
              )
              .sort((a, b) => a.period.localeCompare(b.period))
              .slice(-6)
          : [];

      const shareholderCountHistory: ShareholderCountPoint[] = rawHist.map((pt, idx) => {
        const prev = idx > 0 ? rawHist[idx - 1] : null;
        const changeAbs = prev ? pt.totalShareholders - prev.totalShareholders : null;
        const changePct =
          prev && prev.totalShareholders > 0
            ? Number((((pt.totalShareholders - prev.totalShareholders) / prev.totalShareholders) * 100).toFixed(2))
            : null;
        return {
          ...pt,
          changeAbs,
          changePct,
        };
      });

      const groundingChunks: any[] =
        (response as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const citations: DataSourceCitation[] = [];
      for (const ch of groundingChunks) {
        const uri = ch?.web?.uri;
        const title = ch?.web?.title;
        if (typeof uri === "string" && uri.startsWith("http")) {
          try {
            const domain = new URL(uri).hostname.replace(/^www\./, "");
            citations.push({
              title: typeof title === "string" && title.trim() ? title.trim() : domain,
              url: uri,
              domain,
            });
          } catch {
            // ignore invalid URI
          }
        }
      }

      return {
        majorShareholders,
        shareholderCountHistory,
        citations: citations.slice(0, 6),
        sourceNote: "IDX Laporan Registrasi Pemegang Efek / KSEI / Portal Bursa Terverifikasi",
        ok: true,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        geminiCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
      return {
        majorShareholders: [],
        shareholderCountHistory: [],
        citations: [],
        sourceNote: msg.includes("429")
          ? "Kuota pencarian web sedang penuh (429); menampilkan data kepemilikan langsung dari Yahoo Finance, TradingView, & StockAnalysis."
          : "Penelusuran laporan bulanan IDX/KSEI belum tersedia untuk permintaan ini; menampilkan data kepemilikan terverifikasi Yahoo Finance, TradingView, & StockAnalysis.",
        ok: false,
      };
    }
  }

  app.get("/api/stock/:symbol/shareholders", async (req: Request, res: Response) => {
    const symbol = sanitizeSymbol(String(req.params.symbol ?? ""));
    if (!TICKER_REGEX.test(symbol)) {
      res.status(400).json({ error: "Format kode saham tidak valid. Contoh: BBCA.JK atau AAPL." });
      return;
    }
    const refresh = req.query.refresh === "true";

    if (!refresh) {
      const cached = shareholdersCache.get(symbol);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.data);
        return;
      }
    }

    try {
      const [yahooModules, tvStruct, saOwn] = await Promise.all([
        fetchYahooModules(
          symbol,
          "majorHoldersBreakdown,institutionOwnership,fundOwnership,insiderHolders,price,defaultKeyStatistics"
        ),
        fetchTradingViewShareStructure(symbol),
        fetchStockAnalysisOwnership(symbol),
      ]);

      if (!yahooModules && !tvStruct) {
        res.status(404).json({ error: `Data pemegang saham untuk "${symbol}" tidak ditemukan.` });
        return;
      }

      const isIdx = symbol.endsWith(".JK");
      const baseTicker = symbol.replace(".JK", "");
      const priceMeta = yahooModules?.price ?? {};
      const dks = yahooModules?.defaultKeyStatistics ?? {};
      const mhb = yahooModules?.majorHoldersBreakdown ?? {};

      const companyName =
        (typeof priceMeta.longName === "string" && priceMeta.longName) ||
        (typeof priceMeta.shortName === "string" && priceMeta.shortName) ||
        tvStruct?.description ||
        symbol;
      const exchange =
        (typeof priceMeta.exchangeName === "string" && priceMeta.exchangeName) ||
        (isIdx ? "IDX (Jakarta)" : "Global");
      const currency =
        (typeof priceMeta.currency === "string" && priceMeta.currency) || (isIdx ? "IDR" : "USD");

      const grounding = await fetchShareholdersViaGrounding(symbol, companyName);

      const totalShares =
        tvStruct?.totalShares ?? toFiniteNumber(dks.sharesOutstanding) ?? null;
      const floatShares =
        tvStruct?.floatShares ?? toFiniteNumber(dks.floatShares) ?? null;
      const freeFloatPct =
        totalShares && floatShares && totalShares > 0
          ? Number(((floatShares / totalShares) * 100).toFixed(2))
          : null;

      const pctFromDecimal = (v: unknown): number | null => {
        const n = toFiniteNumber(v);
        return n !== null ? Number((n * 100).toFixed(2)) : null;
      };

      const insidersPct = pctFromDecimal(mhb.insidersPercentHeld) ?? saOwn.insidersPct ?? null;
      const institutionsPct =
        pctFromDecimal(mhb.institutionsPercentHeld) ?? saOwn.institutionsPct ?? null;
      const institutionsFloatPct = pctFromDecimal(mhb.institutionsFloatPercentHeld);
      const institutionsCount = toFiniteNumber(mhb.institutionsCount);

      const mapHoldersList = (rawList: any): InstitutionalHolderItem[] => {
        if (!Array.isArray(rawList)) return [];
        return rawList
          .map((item: any) => {
            const org = typeof item?.organization === "string" ? item.organization.trim() : "";
            if (!org) return null;
            const pctHeldRaw = toFiniteNumber(item?.pctHeld);
            const pctChgRaw = toFiniteNumber(item?.pctChange);
            return {
              organization: org,
              shares: toFiniteNumber(item?.position),
              value: toFiniteNumber(item?.value),
              pctHeld: pctHeldRaw !== null ? Number((pctHeldRaw * 100).toFixed(2)) : null,
              pctChange: pctChgRaw !== null ? Number((pctChgRaw * 100).toFixed(2)) : null,
              reportDate: typeof item?.reportDate?.fmt === "string" ? item.reportDate.fmt : null,
            };
          })
          .filter((x): x is InstitutionalHolderItem => x !== null);
      };

      const institutionalHolders = mapHoldersList(yahooModules?.institutionOwnership?.ownershipList);
      const fundHolders = mapHoldersList(yahooModules?.fundOwnership?.ownershipList);

      const insiderHolders: InsiderHolderItem[] = Array.isArray(yahooModules?.insiderHolders?.holders)
        ? yahooModules.insiderHolders.holders
            .map((h: any): InsiderHolderItem | null => {
              const name = typeof h?.name === "string" ? h.name.trim() : "";
              if (!name) return null;
              return {
                name,
                relation: typeof h?.relation === "string" ? h.relation : "-",
                positionDirect: toFiniteNumber(h?.positionDirect),
                latestTransDate:
                  typeof h?.latestTransDate?.fmt === "string" ? h.latestTransDate.fmt : null,
              };
            })
            .filter((x: InsiderHolderItem | null): x is InsiderHolderItem => x !== null)
        : [];

      // Merge fallback major shareholders if grounding didn't find explicit rows
      let majorShareholders: MajorShareholderItem[] = grounding.majorShareholders;
      if (majorShareholders.length === 0) {
        const derived: MajorShareholderItem[] = [];
        if (saOwn.parentCompany) {
          derived.push({
            name: saOwn.parentCompany,
            category: "Pengendali",
            shares:
              insidersPct !== null && totalShares !== null
                ? Math.round((insidersPct / 100) * totalShares)
                : null,
            percentage: insidersPct ?? 0,
            isController: true,
            changeNote: "Entitas Induk / Pengendali Tercatat",
          });
        } else if (insidersPct !== null && insidersPct > 0) {
          derived.push({
            name: "Pemegang Saham Pengendali & Orang Dalam (Insiders)",
            category: "Pengendali",
            shares: totalShares !== null ? Math.round((insidersPct / 100) * totalShares) : null,
            percentage: insidersPct,
            isController: true,
            changeNote: "Agregasi Yahoo Finance / StockAnalysis",
          });
        }

        if (institutionsPct !== null && institutionsPct > 0) {
          derived.push({
            name: `Institusi Domestik & Asing (${institutionsCount ?? "Banyak"} Institusi)`,
            category: "Institusi / Korporasi",
            shares: totalShares !== null ? Math.round((institutionsPct / 100) * totalShares) : null,
            percentage: institutionsPct,
            isController: false,
            changeNote: "Kepemilikan Institusional Tercatat",
          });
        }

        const accountedPct = derived.reduce((acc, d) => acc + d.percentage, 0);
        const publicRemainder = Math.max(0, Number((100 - accountedPct).toFixed(2)));
        if (freeFloatPct !== null || publicRemainder > 0) {
          derived.push({
            name: "Masyarakat / Publik Non-Warkat (Free Float)",
            category: "Publik / Masyarakat",
            shares: floatShares,
            percentage: freeFloatPct ?? publicRemainder,
            isController: false,
            changeNote: "Saham Beredar Publik",
          });
        }
        majorShareholders = derived.filter((d) => d.percentage > 0);
      }

      const baseCitations: DataSourceCitation[] = [
        ...(isIdx
          ? [
              {
                title: `IDX — Profil & Kepemilikan Saham ${baseTicker}`,
                url: `https://www.idx.co.id/id/perusahaan-tercatat/profil-perusahaan-tercatat/${encodeURIComponent(baseTicker)}`,
                domain: "idx.co.id",
              },
              {
                title: `KSEI — Publikasi Statistik & Kepemilikan Efek`,
                url: "https://www.ksei.co.id/publications/demografi-investor",
                domain: "ksei.co.id",
              },
              {
                title: `StockAnalysis IDX — ${baseTicker} Statistics`,
                url: `https://stockanalysis.com/quote/idx/${encodeURIComponent(baseTicker.toLowerCase())}/statistics/`,
                domain: "stockanalysis.com",
              },
            ]
          : []),
        {
          title: `Yahoo Finance — ${symbol} Holders`,
          url: `https://finance.yahoo.com/quote/${encodeURIComponent(symbol)}/holders/`,
          domain: "finance.yahoo.com",
        },
        ...grounding.citations,
      ];

      // Deduplicate citations by URL
      const seenUrl = new Set<string>();
      const sources = baseCitations.filter((c) => {
        if (seenUrl.has(c.url)) return false;
        seenUrl.add(c.url);
        return true;
      });

      const responsePayload: ShareholdersResponse = {
        symbol,
        companyName,
        exchange,
        currency,
        lastUpdated: new Date().toISOString(),
        isin: saOwn.isin,
        parentCompany: saOwn.parentCompany,
        summary: {
          totalSharesOutstanding: totalShares,
          freeFloatShares: floatShares,
          freeFloatPct,
          insidersPct,
          institutionsPct,
          institutionsFloatPct,
          institutionsCount,
          sharesChangeYoYPct: saOwn.sharesChangeYoYPct,
          sharesChangeQoQPct: saOwn.sharesChangeQoQPct,
        },
        majorShareholders,
        institutionalHolders,
        fundHolders,
        insiderHolders,
        shareholderCountHistory: grounding.shareholderCountHistory,
        historyStatus: {
          available: grounding.shareholderCountHistory.length > 0,
          sourceName: grounding.sourceNote,
          note:
            grounding.shareholderCountHistory.length > 0
              ? `Menampilkan ${grounding.shareholderCountHistory.length} bulan terakhir jumlah investor pemegang saham.`
              : grounding.sourceNote,
        },
        sources,
      };

      shareholdersCache.set(symbol, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        data: responsePayload,
      });

      res.json(responsePayload);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gagal memuat data pemegang saham.";
      res.status(502).json({ error: message });
    }
  });

  // =========================================================================
  // NEW MENU 2: Rekomendasi & Screener Saham IDX (Sektoral, Dividen, Teknikal, Fundamental)
  // =========================================================================
  let recommendationsCache: { expiresAt: number; data: RecommendationsResponse } | null = null;

  function toTechSignalLabel(rating: number | null): TechnicalSignalLabel {
    if (rating === null) return "Netral";
    if (rating >= 0.45) return "Strong Buy";
    if (rating >= 0.1) return "Buy";
    if (rating <= -0.45) return "Strong Sell";
    if (rating <= -0.1) return "Sell";
    return "Netral";
  }

  function scoreScreenerStock(item: {
    close: number;
    valueTraded: number;
    marketCap: number | null;
    peRatio: number | null;
    pbvRatio: number | null;
    roe: number | null;
    netMargin: number | null;
    debtToEquity: number | null;
    dividendYield: number | null;
    payoutRatio: number | null;
    rsi14: number | null;
    macd: number | null;
    macdSignal: number | null;
    techRating: number | null;
    ema20: number | null;
    sma50: number | null;
    sma200: number | null;
    perf1M: number | null;
  }): {
    fundamentalScore: number;
    dividendScore: number;
    technicalScore: number;
    compositeScore: number;
    reasons: string[];
  } {
    const reasons: string[] = [];

    // 1. Fundamental score (0 - 100)
    let fScore = 20;
    if (item.roe !== null) {
      if (item.roe >= 20) {
        fScore += 28;
        reasons.push(`ROE tinggi ${item.roe.toFixed(1)}%`);
      } else if (item.roe >= 12) {
        fScore += 20;
        reasons.push(`ROE solid ${item.roe.toFixed(1)}%`);
      } else if (item.roe >= 6) {
        fScore += 10;
      } else if (item.roe < 0) {
        fScore -= 10;
      }
    }
    if (item.peRatio !== null && item.peRatio > 0) {
      if (item.peRatio <= 12) {
        fScore += 22;
        reasons.push(`Valuasi murah PER ${item.peRatio.toFixed(1)}x`);
      } else if (item.peRatio <= 20) {
        fScore += 15;
        reasons.push(`PER wajar ${item.peRatio.toFixed(1)}x`);
      } else if (item.peRatio <= 30) {
        fScore += 6;
      }
    } else if (item.peRatio !== null && item.peRatio < 0) {
      fScore -= 12;
    }
    if (item.pbvRatio !== null && item.pbvRatio > 0) {
      if (item.pbvRatio <= 1.2) fScore += 12;
      else if (item.pbvRatio <= 2.5) fScore += 8;
    }
    if (item.netMargin !== null && item.netMargin >= 15) {
      fScore += 10;
    } else if (item.netMargin !== null && item.netMargin >= 5) {
      fScore += 5;
    }
    if (item.debtToEquity !== null && item.debtToEquity <= 1.0) {
      fScore += 8;
    }
    const fundamentalScore = Math.max(0, Math.min(100, Math.round(fScore)));

    // 2. Dividend score (0 - 100)
    let dScore = 10;
    if (item.dividendYield !== null && item.dividendYield > 0) {
      if (item.dividendYield >= 7) {
        dScore += 60;
        reasons.push(`Dividen tinggi ${item.dividendYield.toFixed(2)}%`);
      } else if (item.dividendYield >= 4) {
        dScore += 45;
        reasons.push(`Div Yield ${item.dividendYield.toFixed(2)}%`);
      } else if (item.dividendYield >= 2) {
        dScore += 25;
      } else {
        dScore += 10;
      }
      if (item.payoutRatio !== null && item.payoutRatio >= 15 && item.payoutRatio <= 95) {
        dScore += 20;
      } else if (item.peRatio !== null && item.peRatio > 0) {
        dScore += 10;
      }
    }
    const dividendScore = Math.max(0, Math.min(100, Math.round(dScore)));

    // 3. Technical score (0 - 100)
    let tScore = 30;
    if (item.techRating !== null) {
      tScore += item.techRating * 30;
      if (item.techRating >= 0.45) reasons.push("Teknikal Strong Buy");
      else if (item.techRating >= 0.1) reasons.push("Teknikal Buy");
    }
    if (item.ema20 !== null && item.close > item.ema20) {
      tScore += 12;
      if (item.sma50 !== null && item.close > item.sma50) {
        tScore += 10;
        reasons.push("Harga di atas EMA20 & SMA50");
      }
    }
    if (item.macd !== null && item.macdSignal !== null && item.macd > item.macdSignal) {
      tScore += 10;
      reasons.push("MACD Bullish Cross");
    }
    if (item.rsi14 !== null) {
      if (item.rsi14 >= 45 && item.rsi14 <= 68) {
        tScore += 8;
      } else if (item.rsi14 <= 32) {
        reasons.push(`Oversold RSI ${item.rsi14.toFixed(0)}`);
      }
    }
    const technicalScore = Math.max(0, Math.min(100, Math.round(tScore)));

    // Liquidity adjustment so active liquid IDX stocks rank cleanly
    const liquidityBonus =
      item.valueTraded >= 10e9 ? 8 : item.valueTraded >= 1e9 ? 4 : item.valueTraded >= 100e6 ? 0 : -12;

    const compositeScore = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          fundamentalScore * 0.45 + technicalScore * 0.3 + dividendScore * 0.25 + liquidityBonus
        )
      )
    );

    return {
      fundamentalScore,
      dividendScore,
      technicalScore,
      compositeScore,
      reasons: reasons.slice(0, 4),
    };
  }

  app.get("/api/recommendations", async (req: Request, res: Response) => {
    const refresh = req.query.refresh === "true";
    if (!refresh && recommendationsCache && recommendationsCache.expiresAt > Date.now()) {
      res.json(recommendationsCache.data);
      return;
    }

    try {
      const tvRes = await fetch("https://scanner.tradingview.com/indonesia/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": BROWSER_UA },
        body: JSON.stringify({
          filter: [{ left: "type", operation: "equal", right: "stock" }],
          options: { lang: "en" },
          columns: [
            "name",
            "description",
            "sector",
            "industry",
            "close",
            "change",
            "volume",
            "market_cap_basic",
            "price_earnings_ttm",
            "price_book_fq",
            "return_on_equity",
            "net_margin",
            "debt_to_equity",
            "dividends_yield_current",
            "dividend_payout_ratio_ttm",
            "RSI",
            "MACD.macd",
            "MACD.signal",
            "Recommend.All",
            "Recommend.MA",
            "Recommend.Other",
            "EMA20",
            "SMA50",
            "SMA200",
            "Perf.1M",
            "Perf.3M",
            "Perf.Y",
            "ADX",
          ],
          sort: { sortBy: "market_cap_basic", sortOrder: "desc" },
          range: [0, 1200],
        }),
      });

      if (!tvRes.ok) {
        throw new Error("Gagal mengambil data screener saham IDX.");
      }

      const json = await tvRes.json();
      const rows: any[] = Array.isArray(json?.data) ? json.data : [];

      const roundOpt = (v: number | null, dec = 2) =>
        v !== null ? Number(v.toFixed(dec)) : null;

      const stocks: ScreenerStockItem[] = rows
        .map((r) => {
          const d = Array.isArray(r?.d) ? r.d : [];
          const ticker = typeof d[0] === "string" ? d[0].trim().toUpperCase() : "";
          const close = toFiniteNumber(d[4]);
          if (!ticker || close === null || close <= 0) return null;

          const name = typeof d[1] === "string" ? d[1] : ticker;
          const tvSector = typeof d[2] === "string" ? d[2] : "";
          const industry = typeof d[3] === "string" ? d[3] : "";
          const changePercent = toFiniteNumber(d[5]);
          const volume = toFiniteNumber(d[6]) ?? 0;
          const valueTraded = close * volume;
          const marketCap = toFiniteNumber(d[7]);
          const peRatio = toFiniteNumber(d[8]);
          const pbvRatio = toFiniteNumber(d[9]);
          const roe = toFiniteNumber(d[10]);
          const netMargin = toFiniteNumber(d[11]);
          const debtToEquity = toFiniteNumber(d[12]);
          const dividendYield = toFiniteNumber(d[13]);
          const payoutRatio = toFiniteNumber(d[14]);
          const rsi14 = toFiniteNumber(d[15]);
          const macd = toFiniteNumber(d[16]);
          const macdSignal = toFiniteNumber(d[17]);
          const techRating = toFiniteNumber(d[18]);
          const maRating = toFiniteNumber(d[19]);
          const oscRating = toFiniteNumber(d[20]);
          const ema20 = toFiniteNumber(d[21]);
          const sma50 = toFiniteNumber(d[22]);
          const sma200 = toFiniteNumber(d[23]);
          const perf1M = toFiniteNumber(d[24]);
          const perf3M = toFiniteNumber(d[25]);
          const perf1Y = toFiniteNumber(d[26]);
          const adx = toFiniteNumber(d[27]);

          const scores = scoreScreenerStock({
            close,
            valueTraded,
            marketCap,
            peRatio,
            pbvRatio,
            roe,
            netMargin,
            debtToEquity,
            dividendYield,
            payoutRatio,
            rsi14,
            macd,
            macdSignal,
            techRating,
            ema20,
            sma50,
            sma200,
            perf1M,
          });

          return {
            symbol: `${ticker}.JK`,
            ticker,
            name,
            idxSector: mapToIdxIcSector(ticker, tvSector, industry),
            industry,
            close,
            changePercent: roundOpt(changePercent),
            volume,
            valueTraded,
            marketCap,
            peRatio: roundOpt(peRatio),
            pbvRatio: roundOpt(pbvRatio),
            roe: roundOpt(roe),
            netMargin: roundOpt(netMargin),
            debtToEquity: roundOpt(debtToEquity),
            dividendYield: roundOpt(dividendYield),
            payoutRatio: roundOpt(payoutRatio),
            rsi14: roundOpt(rsi14),
            macd: roundOpt(macd),
            macdSignal: roundOpt(macdSignal),
            techRating: roundOpt(techRating, 3),
            techSignalLabel: toTechSignalLabel(techRating),
            maRating: roundOpt(maRating, 3),
            oscRating: roundOpt(oscRating, 3),
            ema20: roundOpt(ema20),
            sma50: roundOpt(sma50),
            sma200: roundOpt(sma200),
            perf1M: roundOpt(perf1M),
            perf3M: roundOpt(perf3M),
            perf1Y: roundOpt(perf1Y),
            adx: roundOpt(adx),
            ...scores,
          } satisfies ScreenerStockItem;
        })
        .filter((x): x is ScreenerStockItem => x !== null)
        .sort((a, b) => b.compositeScore - a.compositeScore);

      const payload: RecommendationsResponse = {
        lastUpdated: new Date().toISOString(),
        totalScanned: stocks.length,
        sourceNote:
          "Agregasi kuantitatif real-time seluruh saham IDX (TradingView Scanner IDX & klasifikasi 11 Sektor IDX-IC)",
        stocks,
      };

      recommendationsCache = {
        expiresAt: Date.now() + 10 * 60 * 1000,
        data: payload,
      };

      res.json(payload);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Gagal memuat rekomendasi & screener saham.";
      res.status(502).json({ error: message });
    }
  });

  // Always return JSON for unmatched or errored /api/* routes (never HTML)
  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "Endpoint API tidak ditemukan." });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith("/api")) {
      const message = err instanceof Error ? err.message : "Terjadi kesalahan server.";
      res.status(500).json({ error: message });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Theta-Link server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
