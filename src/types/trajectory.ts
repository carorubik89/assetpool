export interface TrajectorySnapshotPoint {
  /** Unix ms timestamp snapped to UTC Monday 00:00:00 (matching Binance 1w klines) */
  t: number;
  /** X grid coordinate [0..255] */
  col: number;
  /** Y grid coordinate [0..255] */
  layer: number;
  /** Z grid coordinate [0..255] */
  row: number;
  price: number;
  change24h: number;
  liquidityUsd: number;
  ps: number;
  kappa: number;
  hamiltonian: number;
  fAsset: number;
  mDir: number;
  sv: number;
}

export interface TrajectoryHistoryFile {
  version: string;
  interval: '1w';
  updatedAt: string;
  lastWeeklySyncAt: number;
  assets: Record<string, TrajectorySnapshotPoint[]>;
}

export type TrajectoryDataSource = 'weekly_binance' | 'weekly_snapshot' | 'single';

export interface ResolvedAssetTrajectory {
  assetId: string;
  source: TrajectoryDataSource;
  points: TrajectorySnapshotPoint[];
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  deltaPs: number;
  deltaPricePct: number;
  totalDistance: number;
  trendLabel: string;
  trendTone: 'up' | 'down' | 'flat' | 'volatile';
}

export interface ConstellationTrajectoryPoint {
  t: number;
  col: number;
  layer: number;
  row: number;
  avgPs: number;
  avgKappa: number;
  avgHamiltonian: number;
  avgFAsset: number;
  avgMDir: number;
  avgSv: number;
  totalLiquidityUsd: number;
  /** RMS 3D distance (in grid cells) of assets around the weekly centroid */
  spreadRadius: number;
  contributingCount: number;
  pctUp: number;
}

export interface ResolvedConstellationTrajectory {
  points: ConstellationTrajectoryPoint[];
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  deltaPs: number;
  deltaSpread: number;
  totalDistance: number;
  recentDeltaY: number;
  recentDeltaPs: number;
  recentDeltaSpread: number;
  recentWeeksCount: number;
  minY: number;
  maxY: number;
  avgY: number;
  yPercentilePct: number;
  zoneLabel: string;
  trendLabel: string;
  trendTone: 'up' | 'down' | 'flat' | 'volatile';
  cohesionLabel: string;
  synthesisSentence: string;
}

