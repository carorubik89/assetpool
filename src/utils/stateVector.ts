import {
  AssetItem,
  AssetStateVector,
  AssetTrend,
  DailyCandle,
  EnrichedAsset,
  GammaBin,
  LevelBin,
  MarketRegime,
  MarketSnapshot,
  PolicyMode,
  PositionBin,
} from '../types/asset';
import { getAssetTrend } from './formatters';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function stdev(values: number[]): number {
  if (values.length <= 1) return 0;
  const avg = mean(values);
  const variance = values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Normalized Shannon entropy: -Σ(w_i * ln(w_i)) / ln(N), in [0, 1] */
function normalizedEntropy(rawWeights: number[]): number {
  const positives = rawWeights.filter((w) => Number.isFinite(w) && w > 0);
  if (positives.length <= 1) return 0;
  const total = positives.reduce((s, w) => s + w, 0);
  if (total <= 0) return 0;
  const norm = positives.map((w) => w / total);
  const h = -norm.reduce((s, w) => s + w * Math.log(w), 0);
  return clamp(h / Math.log(norm.length), 0, 1);
}

function getPositionBin(x: number): PositionBin {
  if (x < 0.2) return 'L';
  if (x < 0.4) return 'LM';
  if (x < 0.6) return 'C';
  if (x < 0.8) return 'MU';
  return 'U';
}

function getGammaBin(gamma: number): GammaBin {
  if (gamma < 0.5) return 'V1';
  if (gamma < 1.0) return 'V2';
  if (gamma < 2.0) return 'V3';
  return 'V4';
}

function getLevelBin(v: number): LevelBin {
  const absV = Math.abs(v);
  if (absV < 0.33) return 'LO';
  if (absV < 0.66) return 'MID';
  return 'HI';
}

/** Wilder 14-period RSI from closing prices */
function computeRsi14(closes: number[]): number | null {
  if (closes.length < 15) return null;
  const period = 14;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) avgGain += delta;
    else avgLoss -= delta;
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period + 1; i < closes.length; i += 1) {
    const delta = closes[i] - closes[i - 1];
    const gain = delta >= 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/** Wilder 14-period ADX from OHLC candles */
function computeAdx14(candles: DailyCandle[]): number | null {
  if (candles.length < 28) return null;
  const period = 14;
  const trs: number[] = [];
  const plusDMs: number[] = [];
  const minusDMs: number[] = [];

  for (let i = 1; i < candles.length; i += 1) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const upMove = curr.high - prev.high;
    const downMove = prev.low - curr.low;
    plusDMs.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDMs.push(downMove > upMove && downMove > 0 ? downMove : 0);
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trs.push(tr);
  }

  let trSmooth = trs.slice(0, period).reduce((s, v) => s + v, 0);
  let pSmooth = plusDMs.slice(0, period).reduce((s, v) => s + v, 0);
  let mSmooth = minusDMs.slice(0, period).reduce((s, v) => s + v, 0);

  const dxs: number[] = [];
  for (let i = period; i < trs.length; i += 1) {
    trSmooth = trSmooth - trSmooth / period + trs[i];
    pSmooth = pSmooth - pSmooth / period + plusDMs[i];
    mSmooth = mSmooth - mSmooth / period + minusDMs[i];

    const plusDI = trSmooth > 0 ? (100 * pSmooth) / trSmooth : 0;
    const minusDI = trSmooth > 0 ? (100 * mSmooth) / trSmooth : 0;
    const diSum = plusDI + minusDI;
    dxs.push(diSum > 0 ? (100 * Math.abs(plusDI - minusDI)) / diSum : 0);
  }

  if (dxs.length === 0) return null;
  if (dxs.length < period) return mean(dxs);

  let adx = dxs.slice(0, period).reduce((s, v) => s + v, 0) / period;
  for (let i = period; i < dxs.length; i += 1) {
    adx = (adx * (period - 1) + dxs[i]) / period;
  }
  return clamp(adx, 0, 100);
}

/** Kaufman Efficiency Ratio over n=10 closes */
function computeEfficiencyRatio(closes: number[], n = 10): number | null {
  if (closes.length <= n) return null;
  const end = closes.length - 1;
  const start = end - n;
  const netMove = Math.abs(closes[end] - closes[start]);
  let pathSum = 0;
  for (let i = start + 1; i <= end; i += 1) {
    pathSum += Math.abs(closes[i] - closes[i - 1]);
  }
  if (pathSum <= 0) return 0;
  return clamp(netMove / pathSum, 0, 1);
}

/** Conservative spread fallback when live bid/ask is unavailable */
function inferFallbackSpread(lq: number): number {
  // Higher-liquidity assets typically trade tighter; conservative floor
  return clamp(0.004 - lq * 0.0036, 0.0002, 0.004);
}

interface Pass1Intermediate {
  asset: AssetItem;
  candleCount: number;
  isDeepData: boolean;
  windowLabel: string;
  spread: number;
  lowRef: number;
  highRef: number;
  peakRef: number;
  x: number;
  xPrev: number;
  volAnn: number;
  gamma: number;
  gammaStar: number;
  dd: number;
  r24h: number;
  r20: number | null;
  r60: number | null;
  mDir: number;
  m: number;
  rsi14: number | null;
  rsiStar: number;
  adx14: number | null;
  adxStar: number;
  er: number;
  t: number;
  lq: number;
  s: number;
  bp: number;
  bpDir: number;
  jMove: number;
  jAtr: number;
  j: number;
  c: number;
  e: number;
  sv: number;
  fAsset: number;
  turnover: number;
  fImpact: number;
  fRisk: number;
  kState: number;
  deltaHProxy: number;
}

/**
 * Computes full State Vector V1.1 across all assets (Pass 1 → Market Snapshot → Pass 2).
 * Follows exact equations & engineering defaults from Lucas Vance's State Vector V1.1 PDF.
 */
export function computeStateVectors(assets: AssetItem[]): {
  enriched: EnrichedAsset[];
  market: MarketSnapshot;
} {
  if (assets.length === 0) {
    const emptyPolicyCounts: Record<PolicyMode, number> = {
      BUY_NOW: 0,
      FUTURE: 0,
      WAIT: 0,
      ACCUMULATE: 0,
      REDUCE: 0,
      REBALANCE: 0,
      RECONFIGURE: 0,
      PAUSE: 0,
      STOP: 0,
    };
    return {
      enriched: [],
      market: {
        universeCount: 0,
        deepCount: 0,
        fMkt: 0,
        hF: 0,
        fConc: 1,
        turnoverAvg: 0,
        kAlloc: 0,
        kappaAvg: 0,
        hamiltonianAvg: 0,
        psAvg: 0,
        ddAvg: 0,
        deltaHAvg: 0,
        qCoverage: 0.4,
        qFreshness: 0.9,
        qConsistency: 0.35,
        qSource: 0.82,
        qF: 0,
        dominantPolicy: 'WAIT',
        policyCounts: emptyPolicyCounts,
        regime: 'NORMAL',
        breadthUp: 0,
        breadthFlat: 0,
        breadthDown: 0,
      },
    };
  }

  // ---------- PASS 1: Per-asset Z vector + F_asset ----------
  const pass1: Pass1Intermediate[] = assets.map((asset) => {
    const candles = Array.isArray(asset.candles) ? asset.candles : [];
    const candleCount = candles.length;
    const isDeepData = candleCount >= 20;
    const window60 = candleCount > 60 ? candles.slice(-60) : candles;
    const closes = candles.map((c) => c.close).filter((p) => Number.isFinite(p) && p > 0);
    const lastPrice = asset.price > 0 ? asset.price : closes[closes.length - 1] ?? 1;
    const r24h = Number.isFinite(asset.change24h) ? asset.change24h / 100 : 0;

    // Reference range [low, high] and peak (60d window when candles exist, else 24h proxy)
    let lowRef = lastPrice;
    let highRef = lastPrice;
    let peakRef = lastPrice;
    let windowLabel = '24h proxy';

    if (window60.length >= 2) {
      lowRef = Math.min(...window60.map((c) => c.low), lastPrice);
      highRef = Math.max(...window60.map((c) => c.high), lastPrice);
      peakRef = Math.max(...window60.map((c) => c.high), lastPrice);
      windowLabel = `${window60.length}d`;
    } else if (
      typeof asset.low24h === 'number' &&
      typeof asset.high24h === 'number' &&
      asset.high24h > asset.low24h &&
      asset.low24h > 0
    ) {
      lowRef = Math.min(asset.low24h, lastPrice);
      highRef = Math.max(asset.high24h, lastPrice);
      peakRef = highRef;
      windowLabel = '24h';
    } else {
      // Minimal shallow fallback: symmetric ±5% synthetic band centered near open
      const openEst = r24h !== -1 ? lastPrice / (1 + r24h) : lastPrice;
      lowRef = Math.min(openEst, lastPrice) * 0.985;
      highRef = Math.max(openEst, lastPrice) * 1.015;
      peakRef = Math.max(openEst, lastPrice);
    }

    const rangeSpan = highRef - lowRef;
    const x = rangeSpan > 0 ? clamp((lastPrice - lowRef) / rangeSpan, 0, 1) : 0.5;
    const prevClose = closes.length >= 2 ? closes[closes.length - 2] : lastPrice / (1 + r24h || 1);
    const xPrev = rangeSpan > 0 ? clamp((prevClose - lowRef) / rangeSpan, 0, 1) : x;

    // Annualized volatility Γ & Γ*
    let volAnn = Math.abs(r24h) * Math.sqrt(365);
    if (closes.length >= 10) {
      const logReturns: number[] = [];
      for (let i = 1; i < closes.length; i += 1) {
        if (closes[i] > 0 && closes[i - 1] > 0) {
          logReturns.push(Math.log(closes[i] / closes[i - 1]));
        }
      }
      volAnn = stdev(logReturns) * Math.sqrt(365);
    }
    const gamma = Math.max(0, volAnn / 0.55);
    const gammaStar = clamp(gamma / (gamma + 1), 0, 1);

    // Drawdown DD
    const dd = peakRef > 0 ? clamp((peakRef - lastPrice) / peakRef, 0, 1) : 0;

    // Momentum & Trend
    const r20 =
      closes.length >= 21 && closes[closes.length - 21] > 0
        ? (lastPrice - closes[closes.length - 21]) / closes[closes.length - 21]
        : null;
    const r60 =
      closes.length >= 60 && closes[closes.length - 60] > 0
        ? (lastPrice - closes[closes.length - 60]) / closes[closes.length - 60]
        : closes.length >= 30 && closes[0] > 0
          ? (lastPrice - closes[0]) / closes[0]
          : null;

    const effR20 = r20 ?? r24h;
    const effR60 = r60 ?? effR20;

    const mDir = clamp(effR20 / 0.08, -1, 1);
    const m = clamp(Math.abs(effR20) / 0.12, 0, 1);
    const rsi14 = computeRsi14(closes);
    const rsiStar = rsi14 !== null ? clamp(rsi14 / 100, 0, 1) : clamp(0.5 + r24h * 3.5, 0, 1);
    const adx14 = computeAdx14(candles);
    const adxStar = adx14 !== null ? clamp(adx14 / 100, 0, 1) : clamp(Math.abs(effR20) / 0.2, 0, 1);
    const erRaw = computeEfficiencyRatio(closes, 10);
    const er = erRaw ?? clamp(Math.abs(r24h) / 0.06, 0, 1);
    const t = clamp(effR60 / 0.2, -1, 1);

    // Execution quality LQ & S
    const lq = clamp(Math.log10(Math.max(asset.liquidityUsd, 1)) / 9, 0, 1);
    const spread =
      typeof asset.spreadPct === 'number' && Number.isFinite(asset.spreadPct) && asset.spreadPct >= 0
        ? asset.spreadPct
        : inferFallbackSpread(lq);
    const s = clamp(0.7 * (1 - spread / 0.008) + 0.3 * lq, 0, 1);

    // Boundary & Dynamics
    const bp = clamp(Math.abs(x - 0.5) * 2, 0, 1);
    const bpDir = clamp((x - 0.5) * 2, -1, 1);

    // Shock J from |Δ24h| or daily ATR%
    let atrPctDay = 0;
    if (candles.length >= 2) {
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2];
      const tr = Math.max(
        last.high - last.low,
        Math.abs(last.high - prev.close),
        Math.abs(last.low - prev.close)
      );
      atrPctDay = lastPrice > 0 ? tr / lastPrice : 0;
    } else if (typeof asset.high24h === 'number' && typeof asset.low24h === 'number' && lastPrice > 0) {
      atrPctDay = (asset.high24h - asset.low24h) / lastPrice;
    }
    const jMove = clamp(Math.abs(r24h) / 0.08, 0, 1);
    const jAtr = clamp((atrPctDay - 0.035) / 0.08, 0, 1);
    const j = Math.max(jMove, jAtr);

    const c = clamp((1 - er) * (1 - Math.min(1, gamma / 2)) * (1 - 0.35 * j), 0, 1);
    const e = clamp(0.55 * gammaStar + 0.45 * er, 0, 1);
    const sv = clamp(0.4 * (1 - dd) + 0.25 * (1 - gammaStar) + 0.2 * lq + 0.15 * s, 0, 1);

    // Capital Flow proxy F_asset
    const aFlow = clamp(r24h / 0.05, -1, 1);
    const bFlow = clamp(effR20 / 0.1, -1, 1);
    const fAsset = clamp((0.6 * aFlow + 0.4 * bFlow) * (0.55 + 0.45 * lq), -1, 1);
    const turnover = lq;
    const fImpact = clamp(spread / 0.004, 0, 1);
    const fRisk = clamp(Math.abs(fAsset) * (0.35 + 0.65 * j), 0, 1);

    // κ_state from velocity ∇
    const vX = clamp(Math.abs(x - xPrev) / 0.25, 0, 1);
    const vRet = clamp(Math.abs(r24h) / 0.06, 0, 1);
    const vShock = clamp(Math.abs(r24h) / 0.05, 0, 1);
    const kState = clamp(1 - mean([vX, vRet, vShock]), 0, 1);

    // Return acceleration proxy for Δℋ
    const rPrevDay =
      closes.length >= 3 && closes[closes.length - 3] > 0
        ? (closes[closes.length - 2] - closes[closes.length - 3]) / closes[closes.length - 3]
        : 0;
    const deltaHProxy = clamp(Math.abs(r24h) - Math.abs(rPrevDay), -0.5, 0.5);

    return {
      asset,
      candleCount,
      isDeepData,
      windowLabel,
      spread,
      lowRef,
      highRef,
      peakRef,
      x,
      xPrev,
      volAnn,
      gamma,
      gammaStar,
      dd,
      r24h,
      r20,
      r60,
      mDir,
      m,
      rsi14,
      rsiStar,
      adx14,
      adxStar,
      er,
      t,
      lq,
      s,
      bp,
      bpDir,
      jMove,
      jAtr,
      j,
      c,
      e,
      sv,
      fAsset,
      turnover,
      fImpact,
      fRisk,
      kState,
      deltaHProxy,
    };
  });

  // ---------- MARKET SNAPSHOT (Section 6) ----------
  const nUniverse = pass1.length;
  const fValues = pass1.map((p) => p.fAsset);
  const fMkt = clamp(mean(fValues), -1, 1);
  const positiveFlows = pass1.map((p) => Math.max(p.fAsset, 0));
  const hF = normalizedEntropy(positiveFlows);
  const fConc = clamp(1 - hF, 0, 1);
  const turnoverAvg = mean(pass1.map((p) => p.turnover));

  // Target weights proxied by 24h liquidity share (documented honestly)
  const kAlloc = normalizedEntropy(pass1.map((p) => Math.max(0, p.asset.liquidityUsd)));

  // Q_F quality (§3 page 5)
  const qCoverage = clamp(nUniverse / 36, 0.4, 1);
  const qFreshness = 0.9;
  const qConsistency = clamp(1 - stdev(fValues) / 1.15, 0.35, 1);
  const qSource = 0.82;
  const qF = clamp(qCoverage * qFreshness * qConsistency * qSource, 0, 1);

  // ---------- PASS 2: Relative Flow, κ, ℋ, PS, Policy, Confidence ----------
  const policyCounts: Record<PolicyMode, number> = {
    BUY_NOW: 0,
    FUTURE: 0,
    WAIT: 0,
    ACCUMULATE: 0,
    REDUCE: 0,
    REBALANCE: 0,
    RECONFIGURE: 0,
    PAUSE: 0,
    STOP: 0,
  };

  let breadthUp = 0;
  let breadthFlat = 0;
  let breadthDown = 0;
  let deepCount = 0;

  const enriched: EnrichedAsset[] = pass1.map((p) => {
    const trend = getAssetTrend(p.asset.change24h);
    if (trend === AssetTrend.UP) breadthUp += 1;
    else if (trend === AssetTrend.DOWN) breadthDown += 1;
    else breadthFlat += 1;
    if (p.isDeepData) deepCount += 1;

    const fRel = clamp(p.fAsset - fMkt, -1, 1);

    // κ_F & κ total (§4 page 6)
    let kF = clamp(0.45 * hF + 0.3 * qF + 0.25 * (1 - 0.55 * Math.abs(fRel)), 0, 1);
    if (qF < 0.4) kF *= 0.85;
    const kappa = clamp(kAlloc * p.kState * kF, 0, 1);

    // ℋ Hamiltonian risk-energy (§4 page 6)
    const hamiltonian = clamp(
      0.16 * p.gammaStar +
        0.16 * p.dd +
        0.12 * p.bp +
        0.14 * p.j +
        0.12 * (1 - p.s) +
        0.16 * (1 - hF) +
        0.14 * p.fRisk,
      0,
      1
    );

    // Quality Q_state & Q_X (§5 page 8)
    const qState = p.isDeepData ? 0.9 : 0.5;
    const qX = clamp(qState * qF * 1, 0, 1);

    // Promotion Score PS (§4 page 7)
    const pTarget = clamp(
      0.15 +
        0.3 * p.sv +
        0.2 * ((p.t + 1) / 2) +
        0.2 * ((fRel + 1) / 2) +
        0.15 * (1 - p.j) -
        0.2 * p.dd,
      0,
      1
    );
    // Transparent engine score proxy from survivability, unified quality & execution quality
    const qEngine = clamp(0.5 * p.sv + 0.3 * qX + 0.2 * p.s, 0, 1);
    const ps =
      100 *
      clamp(
        0.22 * qEngine +
          0.12 * kappa +
          0.18 * fRel +
          0.16 * pTarget +
          0.1 * p.c -
          0.1 * hamiltonian -
          0.06 * p.j -
          0.06 * p.dd,
        0,
        1
      );

    // Policy π — Hard constraints first (§5 page 8)
    let policy: PolicyMode;
    if (p.j > 0.82) policy = 'STOP';
    else if (p.sv < 0.28) policy = 'PAUSE';
    else if (p.x < 0.05 || p.x > 0.95) policy = 'RECONFIGURE';
    else if (p.dd > 0.45 && p.sv < 0.42) policy = 'REDUCE';
    else if (hamiltonian > 0.62 && (fRel < 0 || p.j > 0.45)) policy = 'REDUCE';
    else if (ps >= 54 && hamiltonian < 0.48 && fRel > 0.05 && p.j < 0.45 && p.sv > 0.45) {
      policy = 'BUY_NOW';
    } else if (ps >= 40 && p.dd > 0.06 && p.sv > 0.4 && fRel > -0.25 && p.j < 0.55) {
      policy = 'ACCUMULATE';
    } else if (p.c > 0.62 && p.j < 0.35 && Math.abs(p.t) < 0.35 && fConc > 0.72) {
      policy = 'REBALANCE';
    } else {
      policy = 'WAIT';
    }

    let policyDowngraded = false;
    if (qX < 0.4 && (policy === 'BUY_NOW' || policy === 'ACCUMULATE')) {
      policy = 'WAIT';
      policyDowngraded = true;
    }

    policyCounts[policy] += 1;

    // Confidence (§5 page 8)
    let confidence = clamp(
      0.34 * qX + 0.24 * pTarget + 0.22 * (ps / 100) + 0.2 * kappa - 0.15 * Math.max(0, p.deltaHProxy),
      0,
      1
    );
    if (qF < 0.4) confidence *= 0.75;
    if (p.j > 0.6) confidence *= 0.7;
    confidence = clamp(confidence, 0, 1);

    const sv: AssetStateVector = {
      candleCount: p.candleCount,
      isDeepData: p.isDeepData,
      windowLabel: p.windowLabel,
      spread: p.spread,
      lowRef: p.lowRef,
      highRef: p.highRef,
      peakRef: p.peakRef,
      x: p.x,
      xBin: getPositionBin(p.x),
      volAnn: p.volAnn,
      gamma: p.gamma,
      gammaStar: p.gammaStar,
      gammaBin: getGammaBin(p.gamma),
      dd: p.dd,
      r20: p.r20,
      r60: p.r60,
      mDir: p.mDir,
      m: p.m,
      rsi14: p.rsi14,
      rsiStar: p.rsiStar,
      adx14: p.adx14,
      adxStar: p.adxStar,
      er: p.er,
      t: p.t,
      tBin: getLevelBin(p.t),
      lq: p.lq,
      s: p.s,
      bp: p.bp,
      bpDir: p.bpDir,
      c: p.c,
      cBin: getLevelBin(p.c),
      e: p.e,
      eBin: getLevelBin(p.e),
      jMove: p.jMove,
      jAtr: p.jAtr,
      j: p.j,
      jBin: getLevelBin(p.j),
      sv: p.sv,
      fAsset: p.fAsset,
      fRel,
      turnover: p.turnover,
      fImpact: p.fImpact,
      fRisk: p.fRisk,
      kState: p.kState,
      kF,
      kappa,
      hamiltonian,
      deltaH: p.deltaHProxy,
      pTarget,
      ps,
      qState,
      qF,
      qX,
      policy,
      policyDowngraded,
      confidence,
    };

    return {
      ...p.asset,
      sv,
    };
  });

  const kappaAvg = mean(enriched.map((a) => a.sv.kappa));
  const hamiltonianAvg = mean(enriched.map((a) => a.sv.hamiltonian));
  const psAvg = mean(enriched.map((a) => a.sv.ps));
  const deltaHAvg = mean(enriched.map((a) => a.sv.deltaH));
  const ddAvg = mean(enriched.map((a) => a.sv.dd));

  let dominantPolicy: PolicyMode = 'WAIT';
  let maxCount = -1;
  (Object.entries(policyCounts) as [PolicyMode, number][]).forEach(([mode, count]) => {
    if (count > maxCount) {
      maxCount = count;
      dominantPolicy = mode;
    }
  });

  // Market Regime classification (legacy summary from mean DD, breadth & ℋ)
  const breadthDownRatio = nUniverse > 0 ? breadthDown / nUniverse : 0;
  let regime: MarketRegime = 'NORMAL';
  if (hamiltonianAvg >= 0.62 || ddAvg >= 0.4) regime = 'SEVERE';
  else if (fMkt < -0.25 && breadthDownRatio >= 0.55) regime = 'DOWNTREND';
  else if (hamiltonianAvg >= 0.46 || ddAvg >= 0.22) regime = 'STRESS';

  return {
    enriched,
    market: {
      universeCount: nUniverse,
      deepCount,
      fMkt,
      hF,
      fConc,
      turnoverAvg,
      kAlloc,
      kappaAvg,
      hamiltonianAvg,
      psAvg,
      ddAvg,
      deltaHAvg,
      qCoverage,
      qFreshness,
      qConsistency,
      qSource,
      qF,
      dominantPolicy,
      policyCounts,
      regime,
      breadthUp,
      breadthFlat,
      breadthDown,
    },
  };
}

export function formatSigned(val: number, digits = 2): string {
  if (!Number.isFinite(val)) return '0.00';
  const sign = val > 0.0005 ? '+' : '';
  return `${sign}${val.toFixed(digits)}`;
}

export function getPolicyTone(mode: PolicyMode): { textClass: string; dotHex: string; label: string } {
  switch (mode) {
    case 'BUY_NOW':
      return { textClass: 'text-emerald-700', dotHex: '#16A34A', label: 'BUY_NOW' };
    case 'ACCUMULATE':
      return { textClass: 'text-emerald-700', dotHex: '#22C55E', label: 'ACCUMULATE' };
    case 'REBALANCE':
      return { textClass: 'text-sky-700', dotHex: '#0284C7', label: 'REBALANCE' };
    case 'FUTURE':
      return { textClass: 'text-indigo-700', dotHex: '#4F46E5', label: 'FUTURE' };
    case 'RECONFIGURE':
      return { textClass: 'text-amber-700', dotHex: '#D97706', label: 'RECONFIGURE' };
    case 'REDUCE':
      return { textClass: 'text-rose-700', dotHex: '#E11D48', label: 'REDUCE' };
    case 'PAUSE':
      return { textClass: 'text-rose-700', dotHex: '#DC2626', label: 'PAUSE' };
    case 'STOP':
      return { textClass: 'text-red-800', dotHex: '#991B1B', label: 'STOP' };
    case 'WAIT':
    default:
      return { textClass: 'text-slate-600', dotHex: '#64748B', label: 'WAIT' };
  }
}

export function getRegimeTone(regime: MarketRegime): { textClass: string; viLabel: string } {
  switch (regime) {
    case 'SEVERE':
      return { textClass: 'text-red-700', viLabel: 'Rủi ro cao' };
    case 'DOWNTREND':
      return { textClass: 'text-rose-700', viLabel: 'Xu hướng giảm' };
    case 'STRESS':
      return { textClass: 'text-amber-700', viLabel: 'Căng thẳng' };
    case 'NORMAL':
    default:
      return { textClass: 'text-emerald-700', viLabel: 'Bình thường' };
  }
}
