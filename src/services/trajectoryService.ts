import {
  ConstellationTrajectoryPoint,
  ResolvedAssetTrajectory,
  ResolvedConstellationTrajectory,
  TrajectoryHistoryFile,
  TrajectorySnapshotPoint,
} from '../types/trajectory';
import {
  SphereNode,
  clampNum,
  computeAssetBaseCoords,
} from '../utils/geometryCoords';
import {
  isValidBinanceSymbol,
  safeGetStorage,
  safeSetStorage,
} from '../utils/security';

export const TRAJECTORY_STORAGE_KEY = 'assetpool_trajectory_weekly_v2';

const MAX_WEEKS_PER_ASSET = 104; // Up to 2 full years of weekly candles
const BINANCE_WEEKLY_LIMIT = 52; // 1 full year of real Binance 1w history
const FETCH_TIMEOUT_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the exact UTC Monday 00:00:00 timestamp matching Binance's official 1w kline boundary.
 */
export function getWeekStartUtcMs(timestampMs = Date.now()): number {
  const d = new Date(timestampMs);
  const utcDay = d.getUTCDay();
  const daysSinceMonday = utcDay === 0 ? 6 : utcDay - 1;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysSinceMonday);
}

export function createEmptyTrajectoryFile(): TrajectoryHistoryFile {
  return {
    version: '2.0',
    interval: '1w',
    updatedAt: '',
    lastWeeklySyncAt: 0,
    assets: {},
  };
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizePoint(raw: unknown): TrajectorySnapshotPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isFiniteNum(r.t) || r.t <= 0) return null;
  if (!isFiniteNum(r.col) || !isFiniteNum(r.layer) || !isFiniteNum(r.row)) return null;

  return {
    t: getWeekStartUtcMs(Math.round(r.t)),
    col: Math.round(clampNum(r.col, 0, 255)),
    layer: Math.round(clampNum(r.layer, 0, 255)),
    row: Math.round(clampNum(r.row, 0, 255)),
    price: isFiniteNum(r.price) && r.price >= 0 ? r.price : 0,
    change24h: isFiniteNum(r.change24h) ? clampNum(r.change24h, -99.99, 10000) : 0,
    liquidityUsd: isFiniteNum(r.liquidityUsd) && r.liquidityUsd >= 0 ? r.liquidityUsd : 0,
    ps: isFiniteNum(r.ps) ? clampNum(r.ps, 0, 100) : 0,
    kappa: isFiniteNum(r.kappa) ? clampNum(r.kappa, 0, 1) : 0,
    hamiltonian: isFiniteNum(r.hamiltonian) ? clampNum(r.hamiltonian, 0, 2) : 0,
    fAsset: isFiniteNum(r.fAsset) ? clampNum(r.fAsset, -1, 1) : 0,
    mDir: isFiniteNum(r.mDir) ? clampNum(r.mDir, -1, 1) : 0,
    sv: isFiniteNum(r.sv) ? clampNum(r.sv, 0, 1) : 0,
  };
}

export function loadLocalTrajectoryHistory(): TrajectoryHistoryFile {
  const raw = safeGetStorage(window.localStorage, TRAJECTORY_STORAGE_KEY);
  if (!raw) return createEmptyTrajectoryFile();
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object' || !obj.assets || typeof obj.assets !== 'object') {
      return createEmptyTrajectoryFile();
    }
    const assetsOut: Record<string, TrajectorySnapshotPoint[]> = {};
    for (const [rawId, rawList] of Object.entries(obj.assets as Record<string, unknown>)) {
      if (!Array.isArray(rawList)) continue;
      const dedup = new Map<number, TrajectorySnapshotPoint>();
      for (const item of rawList.slice(-MAX_WEEKS_PER_ASSET * 2)) {
        const pt = sanitizePoint(item);
        if (pt) dedup.set(pt.t, pt);
      }
      const sorted = Array.from(dedup.values())
        .sort((a, b) => a.t - b.t)
        .slice(-MAX_WEEKS_PER_ASSET);
      if (sorted.length > 0) assetsOut[rawId] = sorted;
    }
    return {
      version: '2.0',
      interval: '1w',
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt.slice(0, 40) : '',
      lastWeeklySyncAt:
        isFiniteNum(obj.lastWeeklySyncAt) && obj.lastWeeklySyncAt > 0
          ? Math.round(obj.lastWeeklySyncAt)
          : 0,
      assets: assetsOut,
    };
  } catch {
    return createEmptyTrajectoryFile();
  }
}

export function saveLocalTrajectoryHistory(history: TrajectoryHistoryFile): void {
  safeSetStorage(window.localStorage, TRAJECTORY_STORAGE_KEY, JSON.stringify(history));
}

interface RawWeeklyCandle {
  openTime: number;
  high: number;
  low: number;
  close: number;
  quoteVolume: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function fetchBinanceWeeklyKlines(symbol: string): Promise<RawWeeklyCandle[]> {
  if (!isValidBinanceSymbol(symbol)) return [];
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(
      symbol.toUpperCase()
    )}&interval=1w&limit=${BINANCE_WEEKLY_LIMIT}`;
    const res = await fetch(url, {
      method: 'GET',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];

    const out: RawWeeklyCandle[] = [];
    for (const row of data) {
      if (!Array.isArray(row) || row.length < 8) continue;
      const openTime = Number(row[0]);
      const high = Number(row[2]);
      const low = Number(row[3]);
      const close = Number(row[4]);
      const quoteVolume = Number(row[7]);
      if (
        Number.isFinite(openTime) &&
        Number.isFinite(high) && high > 0 &&
        Number.isFinite(low) && low > 0 &&
        Number.isFinite(close) && close > 0 &&
        Number.isFinite(quoteVolume) && quoteVolume >= 0
      ) {
        out.push({ openTime, high, low, close, quoteVolume });
      }
    }
    return out;
  } catch {
    return [];
  } finally {
    window.clearTimeout(timeout);
  }
}

function mapWeeklyKlinesToPoints(
  node: SphereNode,
  candles: RawWeeklyCandle[]
): TrajectorySnapshotPoint[] {
  if (candles.length < 2) return [];

  const rawPts: TrajectorySnapshotPoint[] = [];
  for (let idx = 0; idx < candles.length; idx += 1) {
    const c = candles[idx];
    const prev = candles[Math.max(0, idx - 1)];
    const winStart = Math.max(0, idx - 11);
    const slice = candles.slice(winStart, idx + 1);

    const changePct = prev.close > 0 ? ((c.close - prev.close) / prev.close) * 100 : 0;
    const baseOpen = slice[0].close;
    const rRoll = baseOpen > 0 ? (c.close - baseOpen) / baseOpen : 0;
    const mDir = clampNum(rRoll / 0.2, -1, 1);

    let winHigh = -Infinity;
    let winLow = Infinity;
    for (const w of slice) {
      if (w.high > winHigh) winHigh = w.high;
      if (w.low < winLow) winLow = w.low;
    }
    const rangePos = winHigh > winLow ? clampNum((c.close - winLow) / (winHigh - winLow), 0, 1) : 0.5;
    const dd = winHigh > 0 ? clampNum((winHigh - c.close) / winHigh, 0, 1) : 0;

    const ps = clampNum(32 + (mDir * 0.5 + 0.5) * 34 + rangePos * 18 - dd * 22, 8, 94);
    const kappa = clampNum(node.asset.sv.kappa * (0.85 + 0.3 * (1 - dd)), 0.08, 0.96);

    const coords = computeAssetBaseCoords({
      id: node.asset.id,
      symbol: node.asset.symbol,
      category: node.asset.category,
      change24h: clampNum(changePct / 2.2, -12, 12),
      ps,
      kappa,
      mDir,
    });

    rawPts.push({
      t: getWeekStartUtcMs(c.openTime),
      col: coords.col,
      layer: coords.layer,
      row: coords.row,
      price: Number(c.close.toFixed(6)),
      change24h: Number(changePct.toFixed(2)),
      liquidityUsd: Math.round(c.quoteVolume / 7),
      ps: Number(ps.toFixed(2)),
      kappa: Number(kappa.toFixed(4)),
      hamiltonian: Number(clampNum(node.asset.sv.hamiltonian * (0.85 + dd * 0.4), 0.05, 1.2).toFixed(4)),
      fAsset: Number(clampNum(mDir * 0.7, -1, 1).toFixed(4)),
      mDir: Number(mDir.toFixed(4)),
      sv: Number(clampNum(1 - dd * 0.65, 0.1, 0.98).toFixed(4)),
    });
  }

  const last = rawPts[rawPts.length - 1];
  const offCol = node.col - last.col;
  const offLayer = node.layer - last.layer;
  const offRow = node.row - last.row;

  return rawPts.map((pt, i) => {
    if (i === rawPts.length - 1) {
      return {
        ...pt,
        col: node.col,
        layer: node.layer,
        row: node.row,
        price: node.asset.price > 0 ? Number(node.asset.price.toFixed(6)) : pt.price,
        ps: Number(node.asset.sv.ps.toFixed(2)),
        kappa: Number(node.asset.sv.kappa.toFixed(4)),
        hamiltonian: Number(node.asset.sv.hamiltonian.toFixed(4)),
        fAsset: Number(node.asset.sv.fAsset.toFixed(4)),
        mDir: Number(node.asset.sv.mDir.toFixed(4)),
        sv: Number(node.asset.sv.sv.toFixed(4)),
      };
    }
    return {
      ...pt,
      col: Math.round(clampNum(pt.col + offCol, 4, 251)),
      layer: Math.round(clampNum(pt.layer + offLayer, 4, 251)),
      row: Math.round(clampNum(pt.row + offRow, 4, 251)),
    };
  });
}

export function isWeeklySyncNeeded(history: TrajectoryHistoryFile, nowMs = Date.now()): boolean {
  const currentWeek = getWeekStartUtcMs(nowMs);
  const lastWeek = history.lastWeeklySyncAt > 0 ? getWeekStartUtcMs(history.lastWeeklySyncAt) : 0;
  const hasAnyMultiWeekData = Object.values(history.assets).some((list) => list.length >= 2);
  return !hasAnyMultiWeekData || lastWeek < currentWeek;
}

export async function syncWeeklyTrajectoryFromBinance(
  current: TrajectoryHistoryFile,
  nodes: SphereNode[],
  options?: { force?: boolean }
): Promise<{ history: TrajectoryHistoryFile; fetchedBinanceCount: number; skipped: boolean }> {
  const nowMs = Date.now();
  const force = options?.force ?? false;

  if (!force && !isWeeklySyncNeeded(current, nowMs)) {
    return { history: current, fetchedBinanceCount: 0, skipped: true };
  }

  const weekBucket = getWeekStartUtcMs(nowMs);
  const nextAssets: Record<string, TrajectorySnapshotPoint[]> = { ...current.assets };

  const binanceNodes = nodes.filter(
    (n) => n.asset.binanceSymbol && isValidBinanceSymbol(n.asset.binanceSymbol)
  );
  let fetchedBinanceCount = 0;

  const batchSize = 4;
  for (let i = 0; i < binanceNodes.length; i += batchSize) {
    const slice = binanceNodes.slice(i, i + batchSize);
    await Promise.allSettled(
      slice.map(async (node) => {
        const sym = node.asset.binanceSymbol;
        if (!sym) return;
        const candles = await fetchBinanceWeeklyKlines(sym);
        if (candles.length < 2) return;
        const weeklyPts = mapWeeklyKlinesToPoints(node, candles);
        if (weeklyPts.length >= 2) {
          fetchedBinanceCount += 1;
          const mergedMap = new Map<number, TrajectorySnapshotPoint>();
          for (const existing of nextAssets[node.asset.id] ?? []) {
            mergedMap.set(getWeekStartUtcMs(existing.t), existing);
          }
          for (const pt of weeklyPts) {
            mergedMap.set(pt.t, pt);
          }
          nextAssets[node.asset.id] = Array.from(mergedMap.values())
            .sort((a, b) => a.t - b.t)
            .slice(-MAX_WEEKS_PER_ASSET);
        }
      })
    );
    if (i + batchSize < binanceNodes.length) {
      await delay(150);
    }
  }

  // Record current week snapshot for non-Binance assets with live price data
  for (const node of nodes) {
    if (node.asset.binanceSymbol) continue;
    if (!Number.isFinite(node.asset.price) || node.asset.price <= 0) continue;

    const prevList = nextAssets[node.asset.id] ? [...nextAssets[node.asset.id]] : [];
    const point: TrajectorySnapshotPoint = {
      t: weekBucket,
      col: node.col,
      layer: node.layer,
      row: node.row,
      price: Number(node.asset.price.toFixed(6)),
      change24h: Number(node.asset.change24h.toFixed(2)),
      liquidityUsd: Math.round(node.asset.liquidityUsd),
      ps: Number(node.asset.sv.ps.toFixed(2)),
      kappa: Number(node.asset.sv.kappa.toFixed(4)),
      hamiltonian: Number(node.asset.sv.hamiltonian.toFixed(4)),
      fAsset: Number(node.asset.sv.fAsset.toFixed(4)),
      mDir: Number(node.asset.sv.mDir.toFixed(4)),
      sv: Number(node.asset.sv.sv.toFixed(4)),
    };

    const existingIdx = prevList.findIndex((p) => getWeekStartUtcMs(p.t) === weekBucket);
    if (existingIdx >= 0) prevList[existingIdx] = point;
    else prevList.push(point);

    nextAssets[node.asset.id] = prevList.sort((a, b) => a.t - b.t).slice(-MAX_WEEKS_PER_ASSET);
  }

  const updated: TrajectoryHistoryFile = {
    version: '2.0',
    interval: '1w',
    updatedAt: new Date(nowMs).toISOString(),
    lastWeeklySyncAt: fetchedBinanceCount > 0 ? nowMs : current.lastWeeklySyncAt,
    assets: nextAssets,
  };

  return { history: updated, fetchedBinanceCount, skipped: false };
}

export function resolveAssetTrajectory(
  node: SphereNode,
  history: TrajectoryHistoryFile
): ResolvedAssetTrajectory {
  const savedWeekly = history.assets[node.asset.id] ?? [];

  let source: ResolvedAssetTrajectory['source'] = 'single';
  let points: TrajectorySnapshotPoint[] = [];

  const currentWeek = getWeekStartUtcMs(Date.now());
  const livePoint: TrajectorySnapshotPoint = {
    t: currentWeek,
    col: node.col,
    layer: node.layer,
    row: node.row,
    price: node.asset.price,
    change24h: node.asset.change24h,
    liquidityUsd: node.asset.liquidityUsd,
    ps: node.asset.sv.ps,
    kappa: node.asset.sv.kappa,
    hamiltonian: node.asset.sv.hamiltonian,
    fAsset: node.asset.sv.fAsset,
    mDir: node.asset.sv.mDir,
    sv: node.asset.sv.sv,
  };

  if (savedWeekly.length >= 2) {
    source = node.asset.binanceSymbol ? 'weekly_binance' : 'weekly_snapshot';
    const lastSaved = savedWeekly[savedWeekly.length - 1];
    if (getWeekStartUtcMs(lastSaved.t) < currentWeek) {
      // Newer week started: keep historical points intact and connect smoothly to current live node
      points = [...savedWeekly, livePoint];
    } else {
      // Same week: shift trail gently so the latest point stays locked to the live sphere after hourly updates / 3D relaxation
      const offCol = node.col - lastSaved.col;
      const offLayer = node.layer - lastSaved.layer;
      const offRow = node.row - lastSaved.row;
      points = savedWeekly.map((pt, idx) => {
        if (idx === savedWeekly.length - 1) return livePoint;
        return {
          ...pt,
          col: Math.round(clampNum(pt.col + offCol, 4, 251)),
          layer: Math.round(clampNum(pt.layer + offLayer, 4, 251)),
          row: Math.round(clampNum(pt.row + offRow, 4, 251)),
        };
      });
    }
  } else if (savedWeekly.length === 1) {
    const only = savedWeekly[0];
    if (getWeekStartUtcMs(only.t) < currentWeek) {
      source = 'weekly_snapshot';
      points = [only, livePoint];
    } else {
      source = 'single';
      points = [livePoint];
    }
  } else {
    source = 'single';
    points = [livePoint];
  }

  const first = points[0];
  const last = points[points.length - 1];
  const deltaX = last.col - first.col;
  const deltaY = last.layer - first.layer;
  const deltaZ = last.row - first.row;
  const deltaPs = last.ps - first.ps;
  const deltaPricePct =
    first.price > 0 ? ((last.price - first.price) / first.price) * 100 : 0;

  let totalDistance = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i].col - points[i - 1].col;
    const dy = points[i].layer - points[i - 1].layer;
    const dz = points[i].row - points[i - 1].row;
    totalDistance += Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  let trendLabel = 'Chưa có đủ ≥2 nến tuần (đồng bộ đầu mỗi tuần)';
  let trendTone: ResolvedAssetTrajectory['trendTone'] = 'flat';
  if (points.length >= 2) {
    if (deltaY >= 6 && deltaX >= 2) {
      trendLabel = 'Xu hướng tuần tăng chất lượng & động lượng (vươn lên tầng cao)';
      trendTone = 'up';
    } else if (deltaY >= 5) {
      trendLabel = 'Tích lũy nâng hạng theo tuần (PS / κ cải thiện)';
      trendTone = 'up';
    } else if (deltaY <= -6 && deltaX <= -2) {
      trendLabel = 'Suy yếu kép theo tuần (giá & điểm chất lượng cùng lùi)';
      trendTone = 'down';
    } else if (deltaY <= -5) {
      trendLabel = 'Hạ tầng chất lượng theo tuần (áp lực chốt lời / biến động tăng)';
      trendTone = 'down';
    } else if (totalDistance >= 80) {
      trendLabel = 'Biến động rộng theo tuần quanh vùng hiện tại (chưa rõ hướng)';
      trendTone = 'volatile';
    } else {
      trendLabel = 'Quỹ đạo tuần đi ngang ổn định quanh tọa độ hiện tại';
      trendTone = 'flat';
    }
  }

  return {
    assetId: node.asset.id,
    source,
    points,
    deltaX,
    deltaY,
    deltaZ,
    deltaPs,
    deltaPricePct,
    totalDistance,
    trendLabel,
    trendTone,
  };
}

export interface PositionTrajectoryInsight {
  minY: number;
  maxY: number;
  avgY: number;
  yPercentilePct: number; // 0..100 inside its own historical range
  minPs: number;
  maxPs: number;
  avgPs: number;
  recentDeltaY: number;
  recentDeltaPs: number;
  recentWeeksCount: number;
  zoneLabel: string;
  momentumRelation: string;
  synthesisSentence: string;
  tone: 'up' | 'down' | 'flat' | 'volatile';
}

/**
 * Explains explicitly what the relationship between the sphere's CURRENT position
 * and its HISTORICAL weekly trajectory reveals (percentile in its own corridor,
 * recent acceleration vs fading, mean reversion vs breakout).
 */
export function buildPositionTrajectoryInsight(
  node: SphereNode,
  trajectory: ResolvedAssetTrajectory,
  marketAvgPs: number
): PositionTrajectoryInsight {
  const pts = trajectory.points;
  const curY = node.layer;
  const curPs = node.asset.sv.ps;

  if (pts.length < 2) {
    return {
      minY: curY,
      maxY: curY,
      avgY: curY,
      yPercentilePct: 50,
      minPs: curPs,
      maxPs: curPs,
      avgPs: curPs,
      recentDeltaY: 0,
      recentDeltaPs: 0,
      recentWeeksCount: 1,
      zoneLabel: 'Mốc khởi đầu',
      momentumRelation: 'Chưa đủ dữ liệu đa tuần để so sánh',
      synthesisSentence: `${node.asset.symbol} hiện đứng ở tầng Y=${curY} (PS ${curPs.toFixed(
        1
      )}, ${curPs >= marketAvgPs ? 'cao hơn' : 'thấp hơn'} trung bình thị trường ${Math.abs(
        curPs - marketAvgPs
      ).toFixed(1)} điểm). Cần thêm ít nhất một mốc tuần mới để đối chiếu vị trí hiện tại với quỹ đạo dịch chuyển.`,
      tone: 'flat',
    };
  }

  let minY = Infinity;
  let maxY = -Infinity;
  let sumY = 0;
  let minPs = Infinity;
  let maxPs = -Infinity;
  let sumPs = 0;

  for (const p of pts) {
    if (p.layer < minY) minY = p.layer;
    if (p.layer > maxY) maxY = p.layer;
    sumY += p.layer;
    if (p.ps < minPs) minPs = p.ps;
    if (p.ps > maxPs) maxPs = p.ps;
    sumPs += p.ps;
  }

  const avgY = sumY / pts.length;
  const avgPs = sumPs / pts.length;
  const spanY = maxY - minY;
  const yPercentilePct = spanY > 0 ? clampNum(((curY - minY) / spanY) * 100, 0, 100) : 50;

  // Compare latest ~4 weeks against current point to read recent trajectory slope
  const lookbackIdx = Math.max(0, pts.length - Math.min(4, pts.length));
  const recentAnchor = pts[lookbackIdx];
  const recentWeeksCount = Math.max(1, pts.length - 1 - lookbackIdx);
  const recentDeltaY = curY - recentAnchor.layer;
  const recentDeltaPs = curPs - recentAnchor.ps;

  // Also ensure the current live node falls inside the displayed corridor
  const displayMinY = Math.min(minY, curY);
  const displayMaxY = Math.max(maxY, curY);

  let zoneLabel = 'Vùng cân bằng giữa biên độ';
  if (yPercentilePct >= 75) zoneLabel = 'Sát đỉnh hành lang lịch sử';
  else if (yPercentilePct >= 55) zoneLabel = 'Nửa trên hành lang lịch sử';
  else if (yPercentilePct <= 25) zoneLabel = 'Sát đáy hành lang lịch sử';
  else if (yPercentilePct <= 45) zoneLabel = 'Nửa dưới hành lang lịch sử';

  let momentumRelation = 'Đang giữ vị thế ổn định quanh trung bình';
  let tone: PositionTrajectoryInsight['tone'] = 'flat';
  let implication = '';

  const isRisingNow = recentDeltaY >= 3 || recentDeltaPs >= 2;
  const isFallingNow = recentDeltaY <= -3 || recentDeltaPs <= -2;

  if (yPercentilePct >= 75) {
    if (isRisingNow) {
      momentumRelation = `Đang mở rộng lên vùng cao mới (+${recentDeltaY} ô Y trong ${recentWeeksCount} tuần gần nhất)`;
      tone = 'up';
      implication =
        'Cho thấy xu hướng dẫn dắt rõ rệt: tài sản không chỉ đứng cao hơn quá khứ mà lực đẩy gần đây vẫn đang củng cố, tuy nhiên cần lưu ý rủi ro quá mua nếu biến động/ℋ tăng nhanh.';
    } else if (isFallingNow) {
      momentumRelation = `Vùng cao nhưng có dấu hiệu chững/lùi nhẹ (${recentDeltaY} ô Y gần đây)`;
      tone = 'volatile';
      implication =
        'Cho thấy tinh cầu vẫn ở tầng chất lượng cao so với lịch sử nhưng quỹ đạo ngắn hạn bắt đầu suy yếu từ đỉnh — thường phản ánh áp lực chốt lời hoặc giai đoạn phân phối trước khi xác nhận hướng mới.';
    } else {
      momentumRelation = 'Neo giữ bền vững ở vùng cao lịch sử';
      tone = 'up';
      implication =
        'Cho thấy nền tảng chất lượng và động lượng được duy trì tốt, tinh cầu đang tích lũy ngang ngay gần đỉnh hành lang thay vì rơi sâu.';
    }
  } else if (yPercentilePct <= 25) {
    if (isRisingNow) {
      momentumRelation = `Bắt đầu nhấc lên từ đáy (+${recentDeltaY} ô Y trong ${recentWeeksCount} tuần gần nhất)`;
      tone = 'up';
      implication =
        'Cho thấy tín hiệu hồi phục sớm: dù tọa độ vẫn thấp hơn trung bình lịch sử nhưng quỹ đạo đã bẻ hướng đi lên, phù hợp theo dõi xác nhận dòng tiền F_asset.';
    } else if (isFallingNow) {
      momentumRelation = `Tiếp tục trượt về vùng thấp (${recentDeltaY} ô Y trong ${recentWeeksCount} tuần gần nhất)`;
      tone = 'down';
      implication =
        'Cho thấy quán tính suy yếu còn chiếm ưu thế: vị trí hiện tại nằm gần đáy hành lang và quỹ đạo vẫn hướng xuống, nên ưu tiên phòng thủ thay vì bắt đáy sớm.';
    } else {
      momentumRelation = 'Nén đi ngang ở vùng thấp lịch sử';
      tone = 'flat';
      implication =
        'Cho thấy áp lực giảm đã chậm lại nhưng chưa đủ lực kéo tinh cầu quay về vùng trung bình lịch sử — trạng thái chờ chất xúc tác mới.';
    }
  } else {
    if (isRisingNow) {
      momentumRelation = `Đang tiến lên trong hành lang (+${recentDeltaY} ô Y / ${recentDeltaPs >= 0 ? '+' : ''}${recentDeltaPs.toFixed(1)} PS)`;
      tone = 'up';
      implication =
        'Cho thấy sự chuyển dịch tích cực từ vùng trung tính hướng về nửa trên lịch sử; quỹ đạo có dư địa trước khi chạm vùng kháng cự chất lượng trước đó.';
    } else if (isFallingNow) {
      momentumRelation = `Đang điều chỉnh lùi (${recentDeltaY} ô Y / ${recentDeltaPs.toFixed(1)} PS)`;
      tone = 'down';
      implication =
        'Cho thấy tinh cầu rời khỏi tầng cao và trôi xuống nửa dưới hành lang; cần quan sát xem quỹ đạo có giữ được mốc trung bình hay lùi tiếp về đáy cũ.';
    } else {
      momentumRelation = 'Dao động cân bằng quanh trung bình lịch sử';
      tone = 'flat';
      implication =
        'Cho thấy vị thế hiện tại phản ánh đúng trạng thái trung tính của chu kỳ tuần vừa qua, chưa xuất hiện phá vỡ rõ rệt so với quỹ đạo cũ.';
    }
  }

  const vsMarketText =
    curPs >= marketAvgPs
      ? `cao hơn TB thị trường +${(curPs - marketAvgPs).toFixed(1)} PS`
      : `thấp hơn TB thị trường ${(curPs - marketAvgPs).toFixed(1)} PS`;

  const synthesisSentence = `${node.asset.symbol} đang nằm ở mức ${yPercentilePct.toFixed(
    0
  )}% của biên độ tầng Y lịch sử (Y=${curY}, trong khoảng ${displayMinY}–${displayMaxY}, TB ${avgY.toFixed(
    0
  )}) và ${vsMarketText}. ${implication}`;

  return {
    minY: displayMinY,
    maxY: displayMaxY,
    avgY,
    yPercentilePct,
    minPs,
    maxPs,
    avgPs,
    recentDeltaY,
    recentDeltaPs,
    recentWeeksCount,
    zoneLabel,
    momentumRelation,
    synthesisSentence,
    tone,
  };
}

function buildLiveConstellationPoint(
  nodes: SphereNode[],
  timestampMs: number
): ConstellationTrajectoryPoint {
  const n = nodes.length;
  if (n === 0) {
    return {
      t: getWeekStartUtcMs(timestampMs),
      col: 128,
      layer: 128,
      row: 128,
      avgPs: 0,
      avgKappa: 0,
      avgHamiltonian: 0,
      avgFAsset: 0,
      avgMDir: 0,
      avgSv: 0,
      totalLiquidityUsd: 0,
      spreadRadius: 0,
      contributingCount: 0,
      pctUp: 0,
    };
  }

  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let sumPs = 0;
  let sumKappa = 0;
  let sumH = 0;
  let sumF = 0;
  let sumM = 0;
  let sumSv = 0;
  let totalLiq = 0;
  let upCount = 0;

  for (const node of nodes) {
    sumX += node.col;
    sumY += node.layer;
    sumZ += node.row;
    sumPs += node.asset.sv.ps;
    sumKappa += node.asset.sv.kappa;
    sumH += node.asset.sv.hamiltonian;
    sumF += node.asset.sv.fAsset;
    sumM += node.asset.sv.mDir;
    sumSv += node.asset.sv.sv;
    totalLiq += node.asset.liquidityUsd;
    if (node.asset.change24h > 0) upCount += 1;
  }

  const col = sumX / n;
  const layer = sumY / n;
  const row = sumZ / n;

  let sqDistSum = 0;
  for (const node of nodes) {
    const dx = node.col - col;
    const dy = node.layer - layer;
    const dz = node.row - row;
    sqDistSum += dx * dx + dy * dy + dz * dz;
  }

  return {
    t: getWeekStartUtcMs(timestampMs),
    col: Math.round(clampNum(col, 0, 255)),
    layer: Math.round(clampNum(layer, 0, 255)),
    row: Math.round(clampNum(row, 0, 255)),
    avgPs: Number((sumPs / n).toFixed(2)),
    avgKappa: Number((sumKappa / n).toFixed(4)),
    avgHamiltonian: Number((sumH / n).toFixed(4)),
    avgFAsset: Number((sumF / n).toFixed(4)),
    avgMDir: Number((sumM / n).toFixed(4)),
    avgSv: Number((sumSv / n).toFixed(4)),
    totalLiquidityUsd: Math.round(totalLiq),
    spreadRadius: Number(Math.sqrt(sqDistSum / n).toFixed(2)),
    contributingCount: n,
    pctUp: Number(((upCount / n) * 100).toFixed(1)),
  };
}

/**
 * Computes the aggregate weekly centroid trajectory and spatial dispersion (RMS spread)
 * across the entire constellation of spheres in the 256×256×256 cube.
 */
export function resolveConstellationTrajectory(
  nodes: SphereNode[],
  history: TrajectoryHistoryFile
): ResolvedConstellationTrajectory {
  const currentWeek = getWeekStartUtcMs(Date.now());
  const livePoint = buildLiveConstellationPoint(nodes, currentWeek);

  const buckets = new Map<number, TrajectorySnapshotPoint[]>();
  const nodeIds = new Set(nodes.map((n) => n.asset.id));

  for (const [assetId, list] of Object.entries(history.assets)) {
    if (!nodeIds.has(assetId)) continue;
    for (const pt of list) {
      const wk = getWeekStartUtcMs(pt.t);
      if (wk >= currentWeek) continue; // Current week uses exact live centroid
      const existing = buckets.get(wk);
      if (existing) existing.push(pt);
      else buckets.set(wk, [pt]);
    }
  }

  const points: ConstellationTrajectoryPoint[] = [];
  const sortedWeeks = Array.from(buckets.keys()).sort((a, b) => a - b);

  for (const wk of sortedWeeks) {
    const list = buckets.get(wk);
    if (!list || list.length < 2) continue;
    const n = list.length;

    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let sumPs = 0;
    let sumKappa = 0;
    let sumH = 0;
    let sumF = 0;
    let sumM = 0;
    let sumSv = 0;
    let totalLiq = 0;
    let upCount = 0;

    for (const p of list) {
      sumX += p.col;
      sumY += p.layer;
      sumZ += p.row;
      sumPs += p.ps;
      sumKappa += p.kappa;
      sumH += p.hamiltonian;
      sumF += p.fAsset;
      sumM += p.mDir;
      sumSv += p.sv;
      totalLiq += p.liquidityUsd;
      if (p.change24h > 0) upCount += 1;
    }

    const col = sumX / n;
    const layer = sumY / n;
    const row = sumZ / n;

    let sqDistSum = 0;
    for (const p of list) {
      const dx = p.col - col;
      const dy = p.layer - layer;
      const dz = p.row - row;
      sqDistSum += dx * dx + dy * dy + dz * dz;
    }

    points.push({
      t: wk,
      col: Math.round(clampNum(col, 0, 255)),
      layer: Math.round(clampNum(layer, 0, 255)),
      row: Math.round(clampNum(row, 0, 255)),
      avgPs: Number((sumPs / n).toFixed(2)),
      avgKappa: Number((sumKappa / n).toFixed(4)),
      avgHamiltonian: Number((sumH / n).toFixed(4)),
      avgFAsset: Number((sumF / n).toFixed(4)),
      avgMDir: Number((sumM / n).toFixed(4)),
      avgSv: Number((sumSv / n).toFixed(4)),
      totalLiquidityUsd: Math.round(totalLiq),
      spreadRadius: Number(Math.sqrt(sqDistSum / n).toFixed(2)),
      contributingCount: n,
      pctUp: Number(((upCount / n) * 100).toFixed(1)),
    });
  }

  points.push(livePoint);

  if (points.length < 2) {
    return {
      points,
      deltaX: 0,
      deltaY: 0,
      deltaZ: 0,
      deltaPs: 0,
      deltaSpread: 0,
      totalDistance: 0,
      recentDeltaY: 0,
      recentDeltaPs: 0,
      recentDeltaSpread: 0,
      recentWeeksCount: 1,
      minY: livePoint.layer,
      maxY: livePoint.layer,
      avgY: livePoint.layer,
      yPercentilePct: 50,
      zoneLabel: 'Mốc khởi đầu',
      trendLabel: 'Chưa đủ dữ liệu đa tuần để dựng quỹ đạo chùm sao',
      trendTone: 'flat',
      cohesionLabel: 'Ổn định',
      synthesisSentence: `Tâm chùm sao (${nodes.length} tinh cầu) hiện ở Ô [${livePoint.col}, ${livePoint.layer}, ${livePoint.row}] với PS trung bình ${livePoint.avgPs.toFixed(1)} và bán kính phân tán R=${livePoint.spreadRadius.toFixed(1)} ô. Hãy đồng bộ nến tuần (1w) để theo dõi hướng dịch chuyển toàn thị trường.`,
    };
  }

  const first = points[0];
  const last = points[points.length - 1];
  const deltaX = last.col - first.col;
  const deltaY = last.layer - first.layer;
  const deltaZ = last.row - first.row;
  const deltaPs = last.avgPs - first.avgPs;
  const deltaSpread = last.spreadRadius - first.spreadRadius;

  let totalDistance = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumY = 0;

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (pt.layer < minY) minY = pt.layer;
    if (pt.layer > maxY) maxY = pt.layer;
    sumY += pt.layer;
    if (i > 0) {
      const dx = pt.col - points[i - 1].col;
      const dy = pt.layer - points[i - 1].layer;
      const dz = pt.row - points[i - 1].row;
      totalDistance += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
  }

  const avgY = sumY / points.length;
  const spanY = maxY - minY;
  const yPercentilePct = spanY > 0 ? clampNum(((last.layer - minY) / spanY) * 100, 0, 100) : 50;

  const lookbackIdx = Math.max(0, points.length - Math.min(4, points.length));
  const recentAnchor = points[lookbackIdx];
  const recentWeeksCount = Math.max(1, points.length - 1 - lookbackIdx);
  const recentDeltaY = last.layer - recentAnchor.layer;
  const recentDeltaPs = last.avgPs - recentAnchor.avgPs;
  const recentDeltaSpread = last.spreadRadius - recentAnchor.spreadRadius;

  let zoneLabel = 'Vùng cân bằng giữa biên độ';
  if (yPercentilePct >= 75) zoneLabel = 'Sát đỉnh hành lang thị trường';
  else if (yPercentilePct >= 55) zoneLabel = 'Nửa trên hành lang thị trường';
  else if (yPercentilePct <= 25) zoneLabel = 'Sát đáy hành lang thị trường';
  else if (yPercentilePct <= 45) zoneLabel = 'Nửa dưới hành lang thị trường';

  let trendLabel = 'Chùm sao đi ngang cân bằng';
  let trendTone: ResolvedConstellationTrajectory['trendTone'] = 'flat';
  if (recentDeltaY >= 4 || (deltaY >= 6 && recentDeltaY >= 0)) {
    trendLabel = 'Chùm sao đồng thuận nâng tầng chất lượng (Risk-On)';
    trendTone = 'up';
  } else if (recentDeltaY <= -4 || (deltaY <= -6 && recentDeltaY <= 0)) {
    trendLabel = 'Toàn chùm sao đang hạ tầng phòng thủ (Risk-Off)';
    trendTone = 'down';
  } else if (totalDistance >= 45) {
    trendLabel = 'Chùm sao luân chuyển mạnh nhưng chưa phá vỡ rõ xu hướng';
    trendTone = 'volatile';
  }

  let cohesionLabel = 'Độ tụ ổn định';
  let cohesionNote = 'Khoảng cách giữa các tinh cầu giữ tương đối ổn định.';
  if (recentDeltaSpread <= -2.5) {
    cohesionLabel = 'Đang hội tụ (đồng pha)';
    cohesionNote = `Bán kính phân tán thu hẹp ${Math.abs(recentDeltaSpread).toFixed(1)} ô trong ${recentWeeksCount} tuần — các tinh cầu có xu hướng di chuyển đồng pha hơn.`;
  } else if (recentDeltaSpread >= 2.5) {
    cohesionLabel = 'Đang phân hóa (tách pha)';
    cohesionNote = `Bán kính phân tán mở rộng +${recentDeltaSpread.toFixed(1)} ô trong ${recentWeeksCount} tuần — thị trường phân hóa rõ giữa nhóm dẫn dắt và nhóm suy yếu.`;
  }

  const synthesisSentence = `Tâm chùm sao (${last.contributingCount} tinh cầu) đang ở tầng Y=${last.layer} (${yPercentilePct.toFixed(0)}% biên độ ${minY}–${maxY}, TB ${avgY.toFixed(0)}) với PS trung bình ${last.avgPs.toFixed(1)} (${recentDeltaPs >= 0 ? '+' : ''}${recentDeltaPs.toFixed(1)} PS trong ${recentWeeksCount} tuần gần nhất). ${cohesionNote}`;

  return {
    points,
    deltaX,
    deltaY,
    deltaZ,
    deltaPs,
    deltaSpread,
    totalDistance,
    recentDeltaY,
    recentDeltaPs,
    recentDeltaSpread,
    recentWeeksCount,
    minY,
    maxY,
    avgY,
    yPercentilePct,
    zoneLabel,
    trendLabel,
    trendTone,
    cohesionLabel,
    synthesisSentence,
  };
}

