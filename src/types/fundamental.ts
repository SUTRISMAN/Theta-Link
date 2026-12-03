export interface StockQuote {
  price: number | null;
  change: number | null;
  changePercent: number | null;
  previousClose: number | null;
  high52w: number | null;
  low52w: number | null;
  volume: number | null;
  avgVolume: number | null;
}

export interface PricePoint {
  date: string;
  close: number;
  volume: number | null;
}

export interface DividendEvent {
  date: string;
  amount: number;
}

export interface KeyStatistics {
  marketCap: number | null;
  enterpriseValue: number | null;
  peRatio: number | null;
  forwardPe: number | null;
  pbvRatio: number | null;
  priceToSales: number | null;
  evToEbitda: number | null;
  pegRatio: number | null;
  epsTtm: number | null;
  bvps: number | null;
  roe: number | null;
  roa: number | null;
  roic: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  netProfitMargin: number | null;
  debtToEquity: number | null;
  debtToAssets: number | null;
  currentRatio: number | null;
  quickRatio: number | null;
  interestCoverage: number | null;
  dividendYield: number | null;
  dividendPerShare: number | null;
  payoutRatio: number | null;
  dividendFrequencyPerYear: number | null;
  recentDividends: DividendEvent[];
  freeCashFlowTtm: number | null;
  operatingCashFlowTtm: number | null;
  beta: number | null;
  sharesOutstanding: number | null;
}

export interface AnnualFinancialPeriod {
  period: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  ebitda: number | null;
  netIncome: number | null;
  eps: number | null;
  cashAndEquivalents: number | null;
  totalCurrentAssets: number | null;
  totalAssets: number | null;
  totalCurrentLiabilities: number | null;
  totalDebt: number | null;
  totalLiabilities: number | null;
  totalEquity: number | null;
  operatingCashFlow: number | null;
  investingCashFlow: number | null;
  financingCashFlow: number | null;
  capex: number | null;
  freeCashFlow: number | null;
  dividendsPaid: number | null;
}

export interface AnalystConsensus {
  targetHigh: number | null;
  targetLow: number | null;
  targetMean: number | null;
  targetMedian: number | null;
  numberOfAnalysts: number | null;
  recommendationKey: string | null;
  recommendationMean: number | null;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  earningsGrowthNextYearPct: number | null;
}

export interface FundamentalAnalysisSummary {
  headline: string;
  valuationVerdict: 'Undervalued' | 'Wajar' | 'Overvalued' | 'Netral';
  executiveSummary: string;
  catalysts: string[];
  risks: string[];
  valuationNote: string;
  financialHealthNote: string;
}

export interface DataSourceCitation {
  title: string;
  url: string;
  domain: string;
}

export interface StockDataResponse {
  symbol: string;
  companyName: string;
  exchange: string;
  sector: string;
  industry: string;
  currency: string;
  unitScale: string;
  description: string;
  lastUpdated: string;
  quote: StockQuote;
  priceHistory: PricePoint[];
  keyStatistics: KeyStatistics;
  financialStatements: AnnualFinancialPeriod[];
  consensus: AnalystConsensus;
  analysis: FundamentalAnalysisSummary;
  sources: DataSourceCitation[];
  priceSource: 'Yahoo Finance Chart API' | 'Web Grounding';
}

export interface ComputedPeriodRatios {
  period: string;
  grossMargin: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
  roe: number | null;
  roa: number | null;
  der: number | null;
  currentRatio: number | null;
  fcfMargin: number | null;
  cashConversion: number | null;
  assetTurnover: number | null;
  equityMultiplier: number | null;
  revenueGrowthYoY: number | null;
  netIncomeGrowthYoY: number | null;
}

export interface ReportAnalysisResult {
  companyName: string;
  ticker: string;
  reportTitle: string;
  currency: string;
  unitScale: string;
  periods: AnnualFinancialPeriod[];
  computedRatios: ComputedPeriodRatios[];
  executiveSummary: string;
  earningsQuality: string;
  balanceSheetHealth: string;
  cashFlowInsight: string;
  strengths: string[];
  redFlags: string[];
  investorTakeaway: string;
}

export interface MarketQuoteItem {
  symbol: string;
  name: string;
  regionOrUnit: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
}

export interface IdxMoverItem {
  symbol: string;
  ticker: string;
  name: string;
  idxSector: string;
  close: number;
  changePercent: number;
  volume: number;
  valueTraded: number;
  marketCap: number | null;
}

export interface MarketOverviewResponse {
  lastUpdated: string;
  ihsg: {
    price: number | null;
    change: number | null;
    changePercent: number | null;
    high52w: number | null;
    low52w: number | null;
    history: PricePoint[];
  };
  usdIdr: {
    price: number | null;
    changePercent: number | null;
  };
  idxSummary: {
    totalStocks: number;
    advancers: number;
    decliners: number;
    unchanged: number;
    totalVolume: number;
    totalTurnoverIdr: number;
    totalMarketCapIdr: number;
    sourceNote: string;
  };
  idxIndices: MarketQuoteItem[];
  globalIndices: MarketQuoteItem[];
  commodities: MarketQuoteItem[];
  topGainers: IdxMoverItem[];
  topLosers: IdxMoverItem[];
  mostActive: IdxMoverItem[];
}

export interface IdxStockDirectoryItem {
  symbol: string;
  ticker: string;
  name: string;
  idxSector: string;
  tvSector: string;
  industry: string;
  close: number | null;
  changePercent: number | null;
  marketCap: number | null;
}

export interface MajorShareholderItem {
  name: string;
  category: "Pengendali" | "Pemerintah" | "Institusi / Korporasi" | "Direksi / Komisaris" | "Publik / Masyarakat" | "Lainnya";
  shares: number | null;
  percentage: number;
  isController: boolean;
  changeNote?: string;
}

export interface InstitutionalHolderItem {
  organization: string;
  shares: number | null;
  value: number | null;
  pctHeld: number | null;
  pctChange: number | null;
  reportDate: string | null;
}

export interface InsiderHolderItem {
  name: string;
  relation: string;
  positionDirect: number | null;
  latestTransDate: string | null;
}

export interface ShareholderCountPoint {
  period: string;
  label: string;
  totalShareholders: number;
  changeAbs: number | null;
  changePct: number | null;
  source: string;
}

export interface ShareholdersResponse {
  symbol: string;
  companyName: string;
  exchange: string;
  currency: string;
  lastUpdated: string;
  isin: string | null;
  parentCompany: string | null;
  summary: {
    totalSharesOutstanding: number | null;
    freeFloatShares: number | null;
    freeFloatPct: number | null;
    insidersPct: number | null;
    institutionsPct: number | null;
    institutionsFloatPct: number | null;
    institutionsCount: number | null;
    sharesChangeYoYPct: number | null;
    sharesChangeQoQPct: number | null;
  };
  majorShareholders: MajorShareholderItem[];
  institutionalHolders: InstitutionalHolderItem[];
  fundHolders: InstitutionalHolderItem[];
  insiderHolders: InsiderHolderItem[];
  shareholderCountHistory: ShareholderCountPoint[];
  historyStatus: {
    available: boolean;
    sourceName: string;
    note: string;
  };
  sources: DataSourceCitation[];
}

export type TechnicalSignalLabel =
  | "Strong Buy"
  | "Buy"
  | "Netral"
  | "Sell"
  | "Strong Sell";

export interface ScreenerStockItem {
  symbol: string;
  ticker: string;
  name: string;
  idxSector: string;
  industry: string;
  close: number;
  changePercent: number | null;
  volume: number;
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
  techSignalLabel: TechnicalSignalLabel;
  maRating: number | null;
  oscRating: number | null;
  ema20: number | null;
  sma50: number | null;
  sma200: number | null;
  perf1M: number | null;
  perf3M: number | null;
  perf1Y: number | null;
  adx: number | null;
  compositeScore: number;
  fundamentalScore: number;
  dividendScore: number;
  technicalScore: number;
  reasons: string[];
}

export interface RecommendationsResponse {
  lastUpdated: string;
  totalScanned: number;
  sourceNote: string;
  stocks: ScreenerStockItem[];
}

