import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { AssetItem, AssetTrend } from '../types/asset';
import { TREND_COLORS, TREND_PALETTES } from '../constants/trendColors';
import {
  formatChangePercent,
  formatPriceUsd,
  getAssetTrend,
} from '../utils/formatters';
import { formatLiquidityUsd } from '../utils/security';

interface LiquidityGridChartProps {
  assets: AssetItem[];
  selectedAssetId: string | null;
  onSelectAsset: (assetId: string) => void;
}

const MIN_SQUARE_PX = 14;
const MAX_SQUARE_PX = 68;
const PACK_GAP_PX = 4;
const CLUSTER_STAGE_PX = 264;

interface ClusterMeta {
  trend: AssetTrend;
  label: string;
  accentHex: string;
  calloutHex: string;
  borderHex: string;
  icon: typeof ArrowDownRight;
}

const CLUSTER_CONFIGS: ClusterMeta[] = [
  {
    trend: AssetTrend.DOWN,
    label: TREND_COLORS[AssetTrend.DOWN].label,
    accentHex: TREND_COLORS[AssetTrend.DOWN].accentHex,
    calloutHex: TREND_COLORS[AssetTrend.DOWN].calloutHex,
    borderHex: TREND_COLORS[AssetTrend.DOWN].borderHex,
    icon: ArrowDownRight,
  },
  {
    trend: AssetTrend.FLAT,
    label: TREND_COLORS[AssetTrend.FLAT].label,
    accentHex: TREND_COLORS[AssetTrend.FLAT].accentHex,
    calloutHex: TREND_COLORS[AssetTrend.FLAT].calloutHex,
    borderHex: TREND_COLORS[AssetTrend.FLAT].borderHex,
    icon: Minus,
  },
  {
    trend: AssetTrend.UP,
    label: TREND_COLORS[AssetTrend.UP].label,
    accentHex: TREND_COLORS[AssetTrend.UP].accentHex,
    calloutHex: TREND_COLORS[AssetTrend.UP].calloutHex,
    borderHex: TREND_COLORS[AssetTrend.UP].borderHex,
    icon: ArrowUpRight,
  },
];

interface PackedNode {
  asset: AssetItem;
  trend: AssetTrend;
  sizePx: number;
  x: number; // center x relative to cluster center
  y: number; // center y relative to cluster center
  fillHex: string;
  isClusterPeak: boolean;
}

interface PreparedCluster {
  meta: ClusterMeta;
  nodes: PackedNode[];
  totalLiquidity: number;
  peakAsset: AssetItem | null;
  scale: number; // down-scale factor so the full constellation fits cleanly inside stage
}

function computeSquareSize(liquidityUsd: number, maxLiquidity: number): {
  sizePx: number;
  intensity: number;
} {
  if (maxLiquidity <= 0 || liquidityUsd <= 0) {
    return { sizePx: MIN_SQUARE_PX, intensity: 0 };
  }

  const sqrtRatio = Math.sqrt(liquidityUsd / maxLiquidity);
  const logRatio = Math.log10(1 + liquidityUsd / 1e6) / Math.log10(1 + maxLiquidity / 1e6);
  const blended = Math.max(0, Math.min(1, sqrtRatio * 0.62 + logRatio * 0.38));

  const sizePx = Math.round(MIN_SQUARE_PX + blended * (MAX_SQUARE_PX - MIN_SQUARE_PX));
  const intensity = Math.max(0, Math.min(3, Math.floor(blended * 3.99)));

  return { sizePx, intensity };
}

function overlapsAny(
  cx: number,
  cy: number,
  size: number,
  placed: { x: number; y: number; sizePx: number }[],
  gap: number
): boolean {
  const half = size / 2;
  for (const p of placed) {
    const pHalf = p.sizePx / 2;
    const dx = Math.abs(cx - p.x);
    const dy = Math.abs(cy - p.y);
    if (dx < half + pHalf + gap && dy < half + pHalf + gap) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic 2D satellite constellation packer:
 * Anchors the highest-liquidity asset right at (0, 0), then tightly packs
 * every smaller asset around it without overlap using golden-angle orbital rays.
 */
function packSatelliteCluster(
  items: AssetItem[],
  trend: AssetTrend,
  maxGlobalLiquidity: number
): { nodes: PackedNode[]; scale: number } {
  if (items.length === 0) return { nodes: [], scale: 1 };

  const sorted = [...items].sort(
    (a, b) => b.liquidityUsd - a.liquidityUsd || a.symbol.localeCompare(b.symbol)
  );
  const palette = TREND_PALETTES[trend];
  const placed: PackedNode[] = [];
  const goldenAngle = 2.399963229728653; // ~137.5° for balanced orbital spread

  sorted.forEach((asset, index) => {
    const { sizePx, intensity } = computeSquareSize(asset.liquidityUsd, maxGlobalLiquidity);
    const isClusterPeak = index === 0;
    const fillHex = palette[isClusterPeak ? 3 : intensity];

    if (index === 0) {
      placed.push({ asset, trend, sizePx, x: 0, y: 0, fillHex, isClusterPeak });
      return;
    }

    let bestX = 0;
    let bestY = 0;
    let bestScore = Infinity;

    const rayCount = 24;
    const startAngle = index * goldenAngle;
    const minPossibleR = placed[0].sizePx / 2 + sizePx / 2 + PACK_GAP_PX;

    for (let rIdx = 0; rIdx < rayCount; rIdx += 1) {
      const angle = startAngle + (rIdx / rayCount) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Step outward from center to hug existing cluster tightly
      for (let r = minPossibleR; r <= 320; r += 2) {
        const cx = cosA * r;
        const cy = sinA * r;
        if (!overlapsAny(cx, cy, sizePx, placed, PACK_GAP_PX)) {
          // Slightly favor balanced circular/horizontal cluster
          const score = Math.hypot(cx * 0.96, cy * 1.04);
          if (score < bestScore) {
            bestScore = score;
            bestX = cx;
            bestY = cy;
          }
          break;
        }
      }
    }

    placed.push({ asset, trend, sizePx, x: bestX, y: bestY, fillHex, isClusterPeak });
  });

  // Compute bounding box and center the whole constellation cleanly around (0, 0)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const n of placed) {
    minX = Math.min(minX, n.x - n.sizePx / 2);
    maxX = Math.max(maxX, n.x + n.sizePx / 2);
    minY = Math.min(minY, n.y - n.sizePx / 2);
    maxY = Math.max(maxY, n.y + n.sizePx / 2);
  }

  const offsetX = (minX + maxX) / 2;
  const offsetY = (minY + maxY) / 2;
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);

  const centeredNodes = placed.map((n) => ({
    ...n,
    x: n.x - offsetX,
    y: n.y - offsetY,
  }));

  const fitScale = Math.min(1, (CLUSTER_STAGE_PX - 16) / Math.max(width, height));

  return { nodes: centeredNodes, scale: fitScale };
}

export function LiquidityGridChart({
  assets,
  selectedAssetId,
  onSelectAsset,
}: LiquidityGridChartProps) {
  const [hoveredAssetId, setHoveredAssetId] = useState<string | null>(null);

  const { clusters, globalPeak, totalLiquidity } = useMemo(() => {
    const maxLiq = assets.reduce((m, a) => Math.max(m, a.liquidityUsd), 0);
    const sumLiq = assets.reduce((s, a) => s + Math.max(0, a.liquidityUsd), 0);
    const peak = assets.reduce<AssetItem | null>(
      (best, curr) => (!best || curr.liquidityUsd > best.liquidityUsd ? curr : best),
      null
    );

    const grouped: Record<AssetTrend, AssetItem[]> = {
      [AssetTrend.DOWN]: [],
      [AssetTrend.FLAT]: [],
      [AssetTrend.UP]: [],
    };

    assets.forEach((asset) => {
      grouped[getAssetTrend(asset.change24h)].push(asset);
    });

    const prepared: PreparedCluster[] = CLUSTER_CONFIGS.map((meta) => {
      const items = grouped[meta.trend];
      const { nodes, scale } = packSatelliteCluster(items, meta.trend, maxLiq);
      const clusterPeak = items.reduce<AssetItem | null>(
        (best, curr) => (!best || curr.liquidityUsd > best.liquidityUsd ? curr : best),
        null
      );
      const clusterLiq = items.reduce((acc, a) => acc + Math.max(0, a.liquidityUsd), 0);

      return {
        meta,
        nodes,
        totalLiquidity: clusterLiq,
        peakAsset: clusterPeak,
        scale,
      };
    });

    return {
      clusters: prepared,
      globalPeak: peak,
      totalLiquidity: sumLiq,
    };
  }, [assets]);

  const activeAsset = useMemo(() => {
    const focusId = hoveredAssetId ?? selectedAssetId;
    if (focusId) {
      return assets.find((a) => a.id === focusId) ?? globalPeak;
    }
    return globalPeak;
  }, [hoveredAssetId, selectedAssetId, assets, globalPeak]);

  const activeTrend = activeAsset ? getAssetTrend(activeAsset.change24h) : AssetTrend.UP;
  const activeColor =
    activeTrend === AssetTrend.DOWN
      ? '#F87171'
      : activeTrend === AssetTrend.FLAT
        ? '#CBD5E1'
        : '#4ADE80';

  const activeShare =
    activeAsset && totalLiquidity > 0
      ? ((activeAsset.liquidityUsd / totalLiquidity) * 100).toFixed(1)
      : '0.0';

  const rulerTickCount = 61;

  return (
    <section
      aria-label="Biểu đồ cụm thanh khoản"
      className="rounded-2xl bg-[#101112] border border-[#24262a] text-neutral-100 p-4 sm:p-6"
    >
      {/* Compact Active / Peak Readout Only */}
      {activeAsset && (
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-4 border-b border-[#1f2226] font-mono text-xs tabular-nums"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-semibold text-white text-sm">{activeAsset.symbol}</span>
            <span className="text-neutral-400">{activeAsset.name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-neutral-300">{formatPriceUsd(activeAsset.price)}</span>
            <span className="text-neutral-600" aria-hidden="true">·</span>
            <span className="font-semibold text-white">{activeAsset.liquidity24h}</span>
            <span className="text-neutral-500">({activeShare}%)</span>
            <span className="text-neutral-600" aria-hidden="true">·</span>
            <span style={{ color: activeColor }} className="font-semibold">
              {formatChangePercent(activeAsset.change24h)}
            </span>
          </div>
        </div>
      )}

      {/* Responsive 3-Cluster Satellite Constellation Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#23262b] pt-2">
        {clusters.map((cluster) => {
          const Icon = cluster.meta.icon;
          return (
            <div
              key={cluster.meta.trend}
              className="flex flex-col items-center py-4 md:py-3 px-2 sm:px-3"
            >
              {/* Minimal Cluster Header */}
              <div className="w-full flex items-center justify-between gap-2 mb-2 px-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: cluster.meta.calloutHex }}
                  />
                  <span className="text-[11px] font-mono font-medium uppercase tracking-wider text-neutral-300 truncate">
                    {cluster.meta.label}
                  </span>
                  <span className="text-[11px] font-mono text-neutral-500">
                    {cluster.nodes.length}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-neutral-500 tabular-nums whitespace-nowrap">
                  {cluster.totalLiquidity > 0 ? formatLiquidityUsd(cluster.totalLiquidity) : '—'}
                </span>
              </div>

              {/* Satellite Orbital Stage — Scales Cleanly on Laptop & Phone */}
              <div
                className="relative w-full flex items-center justify-center overflow-hidden"
                style={{ height: `${CLUSTER_STAGE_PX}px` }}
              >
                {cluster.nodes.length === 0 ? (
                  <span className="block w-8 h-8 rounded-[4px] bg-[#1a1c20] border border-[#26292e]" />
                ) : (
                  <div
                    className="relative shrink-0"
                    style={{
                      width: `${CLUSTER_STAGE_PX}px`,
                      height: `${CLUSTER_STAGE_PX}px`,
                      transform: `scale(${cluster.scale})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    {cluster.nodes.map((node) => {
                      const isActive =
                        hoveredAssetId === node.asset.id ||
                        selectedAssetId === node.asset.id;
                      const isDimmed =
                        (hoveredAssetId !== null && hoveredAssetId !== node.asset.id) ||
                        (hoveredAssetId === null &&
                          selectedAssetId !== null &&
                          selectedAssetId !== node.asset.id);

                      const left = CLUSTER_STAGE_PX / 2 + node.x - node.sizePx / 2;
                      const top = CLUSTER_STAGE_PX / 2 + node.y - node.sizePx / 2;

                      return (
                        <button
                          key={node.asset.id}
                          type="button"
                          onClick={() => onSelectAsset(node.asset.id)}
                          onMouseEnter={() => setHoveredAssetId(node.asset.id)}
                          onMouseLeave={() => setHoveredAssetId(null)}
                          onFocus={() => setHoveredAssetId(node.asset.id)}
                          onBlur={() => setHoveredAssetId(null)}
                          aria-label={`${node.asset.symbol}: ${node.asset.liquidity24h}, ${formatChangePercent(node.asset.change24h)}`}
                          style={{
                            left: `${left}px`,
                            top: `${top}px`,
                            width: `${node.sizePx}px`,
                            height: `${node.sizePx}px`,
                            backgroundColor: node.fillHex,
                            borderColor: isActive
                              ? cluster.meta.borderHex
                              : 'rgba(255,255,255,0.12)',
                            zIndex: isActive ? 20 : node.isClusterPeak ? 10 : 1,
                          }}
                          className={`absolute rounded-[5px] border flex flex-col items-center justify-center p-0.5 transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                            isDimmed ? 'opacity-30' : 'opacity-100'
                          } ${isActive ? 'scale-[1.07] shadow-lg' : 'hover:scale-[1.05]'}`}
                        >
                          {node.sizePx >= 48 ? (
                            <>
                              <span className="font-mono text-[11px] font-bold text-white leading-none tracking-tight">
                                {node.asset.symbol}
                              </span>
                              <span className="font-mono text-[9px] text-white/85 tabular-nums mt-0.5 leading-none">
                                {node.asset.liquidity24h}
                              </span>
                            </>
                          ) : node.sizePx >= 28 ? (
                            <span className="font-mono text-[8px] font-semibold text-white/95 leading-none tracking-tight truncate max-w-full px-0.5">
                              {node.asset.symbol}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle Precision Ruler Scale (Echoing Reference Screenshot) */}
      <div className="mt-2 pt-2 border-t border-[#26292e]">
        <div className="flex items-start justify-between" aria-hidden="true">
          {Array.from({ length: rulerTickCount }).map((_, idx) => {
            const isMajor = idx % 10 === 0;
            const norm = idx / (rulerTickCount - 1);
            let accent: string | null = null;
            if (Math.abs(norm - 0.165) < 0.012) accent = '#DC2626';
            else if (Math.abs(norm - 0.5) < 0.012) accent = '#64748B';
            else if (Math.abs(norm - 0.835) < 0.012) accent = '#16A34A';

            return (
              <span
                key={idx}
                className="block w-px"
                style={{
                  height: accent ? '10px' : isMajor ? '7px' : '4px',
                  backgroundColor: accent ?? (isMajor ? '#525866' : '#2a2e35'),
                }}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
