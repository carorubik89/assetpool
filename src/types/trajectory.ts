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
