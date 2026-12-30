import {
  ConstellationTrajectoryPoint,
  TrajectorySnapshotPoint,
} from '../types/trajectory';
import { GRID_CELLS, HALF_WORLD, WORLD_SIZE } from '../components/CaroRubikGrid';

export const FORECAST_WEEKS = 12;
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Canonical KaTeX expressions for the One Truth +12W state-space forecast model */
export const FORECAST_FORMULAS_TEX = {
  velocity:
    '\\mathbf{v}_0 = \\frac{\\sum_{j=1}^{W} \\lambda^{j-1}\\,\\Delta \\mathbf{p}_j}{\\sum_{j=1}^{W} \\lambda^{j-1}}, \\quad \\lambda = 0.72,\\; W \\le 8',
  acceleration:
    '\\mathbf{a}_0 = \\mathrm{clamp}(\\mathbf{v}_{\\mathrm{recent}} - \\mathbf{v}_{\\mathrm{prior}},\\; -4,\\; 4)',
  drivingForce:
    '\\mathbf{u}_{\\mathrm{SV}} = \\begin{bmatrix} 3.2 F + 2.4 M_{\\mathrm{dir}} \\\\ 4.6 F (0.45 + 0.55\\kappa) - 2.8(\\mathcal{H} - 0.35) \\\\ -4.2 M_{\\mathrm{dir}} - 1.5 F \\end{bmatrix}',
  damping:
    '\\phi = \\mathrm{clamp}(0.76 + 0.14\\kappa - 0.12\\mathcal{H},\\; 0.65,\\; 0.90)',
  reversion:
    '\\gamma = 0.012 + 0.014(1 - \\kappa), \\qquad \\boldsymbol{\\mu} = \\frac{1}{K}\\sum_{i=n-K+1}^{n} \\mathbf{p}_i',
  step:
    '\\mathbf{v}_h = \\phi\\,\\mathbf{v}_{h-1} + 0.22\\,\\mathbf{a}_0 e^{-0.45 h} + 0.42\\,\\mathbf{u}_{\\mathrm{SV}} e^{-0.12 h} + \\gamma(\\boldsymbol{\mu} - \\hat{\\mathbf{p}}_{h-1})',
  position:
    '\\hat{\\mathbf{p}}_h = \\mathrm{clamp}(\\hat{\\mathbf{p}}_{h-1} + \\mathbf{v}_h,\\; 16,\\; 239), \\qquad h = 1,\\dots,12',
  psForecast:
    '\\widehat{\\mathrm{PS}}_h = \\mathrm{clamp}\\!\\left(\\mathrm{PS}_0 + 0.45(\\hat{Y}_h - Y_0) + 1.8 F(1 - e^{-0.22 h}),\\; 0,\\; 100\\right)',
  spreadForecast:
    '\\hat{R}_h = \\mathrm{clamp}\\!\\left(\\hat{R}_{h-1} + \\phi\\,v_{R,h-1} + 0.035(\\bar{R} - \\hat{R}_{h-1}),\\; 6,\\; 120\\right)',
  uncertainty:
    '\\sigma_h = \\sigma_0\\,\\sqrt{h}\\,(1 + 0.55\\mathcal{H})',
  confidence:
    '\\mathrm{Conf}_{12} = \\mathrm{clamp}\\!\\left(\\left(0.35 + 0.35\\min\\!\\left(\\tfrac{n}{16},1\\right) + 0.30\\kappa\\right)(1 - 0.35\\mathcal{H})\\cdot 100,\\; 18,\\; 92\\right)',
} as const;

export interface ForecastVec3 {
  col: number; // X [0..255]
  layer: number; // Y [0..255]
  row: number; // Z [0..255]
}

export interface TrajectoryForecastStep {
  /** Horizon offset in weeks (0 = live anchor, 1..12 = predicted weeks) */
  weekOffset: number;
  /** Unix ms timestamp */
  t: number;
  /** Grid coordinate X [0..255] (rounded integer for display) */
  col: number;
  /** Grid coordinate Y [0..255] */
  layer: number;
  /** Grid coordinate Z [0..255] */
  row: number;
  /** Continuous floating-point coordinates for smooth 3D curves */
  rawCol: number;
  rawLayer: number;
  rawRow: number;
  /** Predicted Promotion Score [0..100] */
  ps: number;
  /** Predicted dispersion radius R (populated for clusters/constellation) */
  spreadRadius?: number;
  /** Estimated uncertainty radius in grid cells (grows with sqrt(h)) */
  sigmaCells: number;
}

export interface TrajectoryForecastResult {
  horizonWeeks: number;
  /** Continuous steps including weekOffset 0 (exact live anchor) through weekOffset 12 */
  steps: TrajectoryForecastStep[];
  /** Target endpoint at +12 weeks */
  target: TrajectoryForecastStep;
  /** Delta from live anchor (0) to +12 weeks */
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  deltaPs: number;
  deltaSpread?: number;
  /** Initial exponentially-weighted weekly velocity (cells/week) */
  v0: ForecastVec3;
  /** Clamped acceleration vector (cells/week^2) */
  a0: ForecastVec3;
  /** State-vector driving force vector */
  uSv: ForecastVec3;
  /** Mean-reversion historical corridor anchor */
  anchor: ForecastVec3;
  /** Damping coefficient phi in [0.58, 0.86] */
  phi: number;
  /** Mean-reversion pull gamma */
  gamma: number;
  /** Historical weekly residual dispersion (cells) */
  sigma0: number;
  /** Forecast confidence percentage [18..92] */
  confidencePct: number;
  /** Plain-language Vietnamese trend direction summary */
  trendLabel: string;
  trendTone: 'up' | 'down' | 'flat';
}

interface SeriesSample {
  t: number;
  col: number;
  layer: number;
  row: number;
  ps: number;
  spreadRadius?: number;
}

interface StateVectorInputs {
  kappa: number;
  hamiltonian: number;
  fAsset: number;
  mDir: number;
  maxStepPerWeek: number;
}

const CUBE_MIN = 16;
const CUBE_MAX = GRID_CELLS - 17; // 239
const CELL_TO_WORLD_SCALE = WORLD_SIZE / GRID_CELLS;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Shared damped state-space kinematic + mean-reversion engine.
 * Used identically for individual stars, sub-clusters (Crypto/DeFi/TradFi),
 * and the full constellation centroid to preserve One Truth math.
 */
function runStateSpaceForecast(
  samples: SeriesSample[],
  sv: StateVectorInputs,
  horizonWeeks = FORECAST_WEEKS
): TrajectoryForecastResult {
  const n = samples.length;
  const last: SeriesSample =
    n > 0
      ? samples[n - 1]
      : { t: Date.now(), col: 128, layer: 128, row: 128, ps: 50 };

  const kappa = clamp(sv.kappa, 0, 1);
  const hamiltonian = clamp(sv.hamiltonian, 0, 1);
  const f = clamp(sv.fAsset, -1, 1);
  const mDir = clamp(sv.mDir, -1, 1);

  // 1. Weekly deltas
  const deltas: Array<{ dx: number; dy: number; dz: number; dr: number }> = [];
  for (let i = 1; i < n; i += 1) {
    const prev = samples[i - 1];
    const curr = samples[i];
    deltas.push({
      dx: curr.col - prev.col,
      dy: curr.layer - prev.layer,
      dz: curr.row - prev.row,
      dr:
        curr.spreadRadius !== undefined && prev.spreadRadius !== undefined
          ? curr.spreadRadius - prev.spreadRadius
          : 0,
    });
  }

  // 2. Exponentially-weighted weekly velocity v_0 (lambda = 0.72, up to W = 8 recent deltas)
  const lambda = 0.72;
  const W = Math.min(deltas.length, 8);
  let vx0 = 0;
  let vy0 = 0;
  let vz0 = 0;
  let vr0 = 0;
  if (W > 0) {
    let weightSum = 0;
    for (let j = 1; j <= W; j += 1) {
      const w = Math.pow(lambda, j - 1);
      const d = deltas[deltas.length - j];
      vx0 += w * d.dx;
      vy0 += w * d.dy;
      vz0 += w * d.dz;
      vr0 += w * d.dr;
      weightSum += w;
    }
    if (weightSum > 0) {
      vx0 /= weightSum;
      vy0 /= weightSum;
      vz0 /= weightSum;
      vr0 /= weightSum;
    }
  }

  // 3. Smoothed acceleration a_0 (recent half vs prior half window, clamped [-4, +4])
  let ax0 = 0;
  let ay0 = 0;
  let az0 = 0;
  if (W >= 4) {
    const half = Math.floor(W / 2);
    const slice = deltas.slice(deltas.length - W);
    const prior = slice.slice(0, W - half);
    const recent = slice.slice(W - half);
    const avg = (arr: typeof slice, key: 'dx' | 'dy' | 'dz') =>
      arr.reduce((s, d) => s + d[key], 0) / Math.max(1, arr.length);

    ax0 = clamp(avg(recent, 'dx') - avg(prior, 'dx'), -4, 4);
    ay0 = clamp(avg(recent, 'dy') - avg(prior, 'dy'), -4, 4);
    az0 = clamp(avg(recent, 'dz') - avg(prior, 'dz'), -4, 4);
  }

  // 4. Historical mean-reversion corridor anchor mu (up to last 26 weeks)
  const K = Math.min(n, 26);
  const anchorSlice = n > 0 ? samples.slice(n - K) : [last];
  const muX = anchorSlice.reduce((s, p) => s + p.col, 0) / anchorSlice.length;
  const muY = anchorSlice.reduce((s, p) => s + p.layer, 0) / anchorSlice.length;
  const muZ = anchorSlice.reduce((s, p) => s + p.row, 0) / anchorSlice.length;

  const hasSpread = last.spreadRadius !== undefined;
  const meanSpread = hasSpread
    ? anchorSlice.reduce((s, p) => s + (p.spreadRadius ?? last.spreadRadius ?? 20), 0) /
      anchorSlice.length
    : 0;

  // 5. Historical residual volatility sigma_0 (RMS weekly step around v_0)
  let sigma0 = 3.2; // Safe default when history is shallow
  if (W >= 2) {
    let sqSum = 0;
    for (let j = 1; j <= W; j += 1) {
      const d = deltas[deltas.length - j];
      const rx = d.dx - vx0;
      const ry = d.dy - vy0;
      const rz = d.dz - vz0;
      sqSum += rx * rx + ry * ry + rz * rz;
    }
    sigma0 = clamp(Math.sqrt(sqSum / W), 1.4, 16);
  }

  // 6. State Vector driving force u_SV (aligned with geometryCoords.ts axis conventions!)
  const uX = 3.2 * f + 2.4 * mDir;
  const uY = 4.6 * f * (0.45 + 0.55 * kappa) - 2.8 * (hamiltonian - 0.35);
  const uZ = -4.2 * mDir - 1.5 * f; // Positive M_dir shifts row/Z downward in grid space

  // 7. Stability-aware damping phi & gentle mean-reversion pull gamma (Holt-Winters damped trend)
  const phi = clamp(0.76 + 0.14 * kappa - 0.12 * hamiltonian, 0.65, 0.9);
  const gamma = 0.012 + 0.014 * (1 - kappa);

  // 8. Recursive rollout h = 1..12
  let px = last.col;
  let py = last.layer;
  let pz = last.row;
  let vx = vx0;
  let vy = vy0;
  let vz = vz0;
  let pr = last.spreadRadius ?? 0;
  let vr = vr0;

  const steps: TrajectoryForecastStep[] = [
    {
      weekOffset: 0,
      t: last.t,
      col: Math.round(px),
      layer: Math.round(py),
      row: Math.round(pz),
      rawCol: px,
      rawLayer: py,
      rawRow: pz,
      ps: last.ps,
      spreadRadius: hasSpread ? pr : undefined,
      sigmaCells: 0,
    },
  ];

  const vCap = sv.maxStepPerWeek;
  for (let h = 1; h <= horizonWeeks; h += 1) {
    const accelDecay = Math.exp(-0.45 * h);
    const forceDecay = Math.exp(-0.12 * h);

    vx = clamp(
      phi * vx + 0.22 * ax0 * accelDecay + 0.42 * uX * forceDecay + gamma * (muX - px),
      -vCap,
      vCap
    );
    vy = clamp(
      phi * vy + 0.22 * ay0 * accelDecay + 0.42 * uY * forceDecay + gamma * (muY - py),
      -vCap,
      vCap
    );
    vz = clamp(
      phi * vz + 0.22 * az0 * accelDecay + 0.42 * uZ * forceDecay + gamma * (muZ - pz),
      -vCap,
      vCap
    );

    px = clamp(px + vx, CUBE_MIN, CUBE_MAX);
    py = clamp(py + vy, CUBE_MIN, CUBE_MAX);
    pz = clamp(pz + vz, CUBE_MIN, CUBE_MAX);

    const psPred = clamp(
      last.ps + 0.45 * (py - last.layer) + 1.8 * f * (1 - Math.exp(-0.22 * h)),
      0,
      100
    );

    if (hasSpread) {
      vr = clamp(phi * vr + 0.035 * (meanSpread - pr), -4.5, 4.5);
      pr = clamp(pr + vr, 6, 120);
    }

    const sigmaCells = sigma0 * Math.sqrt(h) * (1 + 0.55 * hamiltonian);

    steps.push({
      weekOffset: h,
      t: last.t + h * WEEK_MS,
      col: Math.round(px),
      layer: Math.round(py),
      row: Math.round(pz),
      rawCol: px,
      rawLayer: py,
      rawRow: pz,
      ps: psPred,
      spreadRadius: hasSpread ? pr : undefined,
      sigmaCells,
    });
  }

  const target = steps[steps.length - 1];
  const deltaX = target.col - steps[0].col;
  const deltaY = target.layer - steps[0].layer;
  const deltaZ = target.row - steps[0].row;
  const deltaPs = target.ps - steps[0].ps;
  const deltaSpread =
    hasSpread && target.spreadRadius !== undefined && steps[0].spreadRadius !== undefined
      ? target.spreadRadius - steps[0].spreadRadius
      : undefined;

  // 9. Forecast confidence [18..92%]
  const depthFactor = Math.min(1, n / 16);
  const rawConf = (0.35 + 0.35 * depthFactor + 0.3 * kappa) * (1 - 0.35 * hamiltonian) * 100;
  const confidencePct = Math.round(clamp(rawConf, 18, 92));

  // 10. Plain-language Vietnamese trend direction summary
  let trendLabel = 'Đi ngang tích lũy quanh hành lang';
  let trendTone: 'up' | 'down' | 'flat' = 'flat';
  if (deltaY >= 6 && deltaPs >= 2.5) {
    trendLabel = 'Hướng lên vùng chất lượng cao hơn';
    trendTone = 'up';
  } else if (deltaY <= -6 && deltaPs <= -2.5) {
    trendLabel = 'Xu hướng trượt về vùng phòng thủ';
    trendTone = 'down';
  } else if (deltaY >= 3) {
    trendLabel = 'Nhích lên nhẹ theo quán tính cấu hình';
    trendTone = 'up';
  } else if (deltaY <= -3) {
    trendLabel = 'Chỉnh nhẹ về vùng cân bằng thấp hơn';
    trendTone = 'down';
  }

  return {
    horizonWeeks,
    steps,
    target,
    deltaX,
    deltaY,
    deltaZ,
    deltaPs,
    deltaSpread,
    v0: { col: vx0, layer: vy0, row: vz0 },
    a0: { col: ax0, layer: ay0, row: az0 },
    uSv: { col: uX, layer: uY, row: uZ },
    anchor: { col: muX, layer: muY, row: muZ },
    phi,
    gamma,
    sigma0,
    confidencePct,
    trendLabel,
    trendTone,
  };
}

/** Forecast +12 weeks trajectory for a single SphereNode asset */
export function computeAssetForecast(
  points: TrajectorySnapshotPoint[],
  liveCoords: { col: number; layer: number; row: number },
  liveSv: { ps: number; kappa: number; hamiltonian: number; fAsset: number; mDir: number },
  horizonWeeks = FORECAST_WEEKS
): TrajectoryForecastResult {
  const samples: SeriesSample[] = points.map((pt, idx) =>
    idx === points.length - 1
      ? {
          t: pt.t,
          col: liveCoords.col,
          layer: liveCoords.layer,
          row: liveCoords.row,
          ps: liveSv.ps,
        }
      : {
          t: pt.t,
          col: pt.col,
          layer: pt.layer,
          row: pt.row,
          ps: pt.ps,
        }
  );

  if (samples.length === 0) {
    samples.push({
      t: Date.now(),
      col: liveCoords.col,
      layer: liveCoords.layer,
      row: liveCoords.row,
      ps: liveSv.ps,
    });
  }

  return runStateSpaceForecast(
    samples,
    {
      kappa: liveSv.kappa,
      hamiltonian: liveSv.hamiltonian,
      fAsset: liveSv.fAsset,
      mDir: liveSv.mDir,
      maxStepPerWeek: 9.5,
    },
    horizonWeeks
  );
}

/** Forecast +12 weeks centroid trajectory for a sub-cluster (Crypto/DeFi/TradFi) or full constellation */
export function computeConstellationForecast(
  points: ConstellationTrajectoryPoint[],
  options?: { isSubCluster?: boolean; horizonWeeks?: number }
): TrajectoryForecastResult {
  const isSubCluster = options?.isSubCluster ?? false;
  const horizonWeeks = options?.horizonWeeks ?? FORECAST_WEEKS;
  const last = points[points.length - 1];

  const samples: SeriesSample[] = points.map((pt) => ({
    t: pt.t,
    col: pt.col,
    layer: pt.layer,
    row: pt.row,
    ps: pt.avgPs,
    spreadRadius: pt.spreadRadius,
  }));

  return runStateSpaceForecast(
    samples,
    {
      kappa: last?.avgKappa ?? 0.5,
      hamiltonian: last?.avgHamiltonian ?? 0.35,
      fAsset: last?.avgFAsset ?? 0,
      mDir: last?.avgMDir ?? 0,
      maxStepPerWeek: isSubCluster ? 6.5 : 5.0,
    },
    horizonWeeks
  );
}

/**
 * Converts a forecast's cell-space steps to world-space coordinates anchored with
 * ZERO GAP directly at the exact live 3D sphere or centroid position.
 */
export function forecastToWorldOffsets(
  forecast: TrajectoryForecastResult,
  liveWorldX: number,
  liveWorldY: number,
  liveWorldZ: number
): Array<{ x: number; y: number; z: number; weekOffset: number }> {
  const base = forecast.steps[0];
  if (!base) return [];
  const limit = HALF_WORLD - 2.2;

  return forecast.steps.map((step) => {
    if (step.weekOffset === 0) {
      return { x: liveWorldX, y: liveWorldY, z: liveWorldZ, weekOffset: 0 };
    }
    return {
      x: clamp(liveWorldX + (step.rawCol - base.rawCol) * CELL_TO_WORLD_SCALE, -limit, limit),
      y: clamp(liveWorldY + (step.rawLayer - base.rawLayer) * CELL_TO_WORLD_SCALE, -limit, limit),
      z: clamp(liveWorldZ + (step.rawRow - base.rawRow) * CELL_TO_WORLD_SCALE, -limit, limit),
      weekOffset: step.weekOffset,
    };
  });
}
