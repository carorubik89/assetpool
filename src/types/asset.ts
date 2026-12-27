export enum AssetCategory {
  CRYPTO = 'CRYPTO',
  DEFI = 'DEFI',
  TRADFI = 'TRADFI',
}

export enum AssetTrend {
  DOWN = 'DOWN',
  FLAT = 'FLAT',
  UP = 'UP',
}

export type PolicyMode =
  | 'BUY_NOW'
  | 'FUTURE'
  | 'WAIT'
  | 'ACCUMULATE'
  | 'REDUCE'
  | 'REBALANCE'
  | 'RECONFIGURE'
  | 'PAUSE'
  | 'STOP';

export type MarketRegime = 'NORMAL' | 'STRESS' | 'DOWNTREND' | 'SEVERE';

export type PositionBin = 'L' | 'LM' | 'C' | 'MU' | 'U';
export type GammaBin = 'V1' | 'V2' | 'V3' | 'V4';
export type LevelBin = 'LO' | 'MID' | 'HI';

/** Raw daily OHLC candle from Binance public klines API */
export interface DailyCandle {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * Full State Vector V1.1 (17+ components) computed per asset from real market data
 * (or conservative shallow-data proxy when < 20 daily candles are available).
 */
export interface AssetStateVector {
  // Data provenance & quality
  candleCount: number;
  isDeepData: boolean; // >= 20 daily candles
  windowLabel: string; // e.g. '60d' | '24h proxy'
  spread: number; // fractional spread e.g. 0.0005 = 5 bps
  lowRef: number;
  highRef: number;
  peakRef: number;

  // 2.1 Position & Risk
  x: number; // [0, 1]
  xBin: PositionBin;
  volAnn: number; // annualized volatility
  gamma: number; // [0, inf)
  gammaStar: number; // [0, 1]
  gammaBin: GammaBin;
  dd: number; // Drawdown [0, 1]

  // 2.2 Momentum & Trend
  r20: number | null;
  r60: number | null;
  mDir: number; // [-1, 1]
  m: number; // [0, 1]
  rsi14: number | null;
  rsiStar: number; // [0, 1]
  adx14: number | null;
  adxStar: number; // [0, 1]
  er: number; // [0, 1]
  t: number; // [-1, 1]
  tBin: LevelBin;

  // 2.3 Execution Quality
  lq: number; // [0, 1]
  s: number; // [0, 1]

  // 2.4 Boundary & Dynamics
  bp: number; // [0, 1]
  bpDir: number; // [-1, 1]
  c: number; // Convergence [0, 1]
  cBin: LevelBin;
  e: number; // Expansion [0, 1]
  eBin: LevelBin;
  jMove: number; // [0, 1]
  jAtr: number; // [0, 1]
  j: number; // Shock [0, 1]
  jBin: LevelBin;
  sv: number; // Survivability [0, 1]

  // 3. Capital Flow State F
  fAsset: number; // [-1, 1]
  fRel: number; // [-1, 1]
  turnover: number; // = LQ [0, 1]
  fImpact: number; // [0, 1]
  fRisk: number; // [0, 1]

  // 4. High-Level Indices
  kState: number; // [0, 1]
  kF: number; // [0, 1]
  kappa: number; // κ = κ_alloc * κ_state * κ_F [0, 1]
  hamiltonian: number; // ℋ [0, ~1]
  deltaH: number; // proxy recent change in risk-energy
  pTarget: number; // [0, 1]
  ps: number; // Promotion Score [0, 100]

  // 5. Quality, Policy & Confidence
  qState: number; // 0.9 if deep candles else 0.5
  qF: number; // [0, 1]
  qX: number; // unified quality [0, 1]
  policy: PolicyMode;
  policyDowngraded: boolean;
  confidence: number; // [0, 1]
}

/** Section 6: Market Snapshot computed across the full asset universe */
export interface MarketSnapshot {
  universeCount: number;
  deepCount: number;
  fMkt: number; // [-1, 1]
  hF: number; // [0, 1] entropy of positive flow
  fConc: number; // [0, 1] = 1 - H_F
  turnoverAvg: number; // mean LQ [0, 1]
  kAlloc: number; // [0, 1] normalized entropy of liquidity weights
  kappaAvg: number; // mean κ [0, 1]
  hamiltonianAvg: number; // mean ℋ
  psAvg: number; // mean PS [0, 100]
  ddAvg: number; // mean DD [0, 1]
  deltaHAvg: number; // mean Δℋ
  qCoverage: number;
  qFreshness: number;
  qConsistency: number;
  qSource: number;
  qF: number; // [0, 1]
  dominantPolicy: PolicyMode;
  policyCounts: Record<PolicyMode, number>;
  regime: MarketRegime;
  breadthUp: number;
  breadthFlat: number;
  breadthDown: number;
}

export interface AssetItem {
  id: string;
  symbol: string;
  binanceSymbol: string | null;
  contractAddress: string | null;
  name: string;
  category: AssetCategory;
  price: number;
  /** Numeric 24h liquidity/volume in USD used for proportional grid scaling and sorting */
  liquidityUsd: number;
  /** Display string (derived from liquidityUsd or validated fallback) */
  liquidity24h: string;
  change24h: number;
  source: string;
  /** Optional validated HTTPS logo URL (never raw HTML/SVG strings) */
  logoUrl: string | null;
  /** Optional 24h high/low & live spread from Binance ticker */
  high24h?: number;
  low24h?: number;
  spreadPct?: number; // fractional e.g. 0.0004
  /** Optional daily OHLC candles (up to 65d) cached for State Vector V1.1 */
  candles?: DailyCandle[];
  /** Official CSV architecture metadata (The Second Economy) */
  layer?: string;
  contractRaw?: string;
  devAddress?: string | null;
  summary?: string;
  referenceUrls?: string[];
  megaLpRole?: string;
  a2aRole?: string;
  r2rRole?: string;
}

export interface EnrichedAsset extends AssetItem {
  sv: AssetStateVector;
}

export type SyncPhase = 'idle' | 'loading' | 'ok' | 'warning';

export interface SyncStatus {
  phase: SyncPhase;
  message: string;
  sourceNote: string;
}

export type SortField =
  | 'liquidity'
  | 'price'
  | 'changeDesc'
  | 'changeAsc'
  | 'psDesc'
  | 'flowDesc'
  | 'riskAsc'
  | 'svDesc'
  | 'symbol';
