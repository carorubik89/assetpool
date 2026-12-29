import * as THREE from 'three';
import { AssetTrend } from '../types/asset';

/**
 * SINGLE SOURCE OF TRUTH (One Truth) for Red (DOWN) · Gray (FLAT) · Green (UP)
 * color palettes and gradients shared across Tab Trang chủ (LiquidityGridChart, AssetCard)
 * and Tab Hình học tối (3D spheres, nucleus dots, single trails, Waypoints, and legends).
 */

/**
 * Threshold for classifying an asset as "unchanged" (flat) vs down/up.
 * Using ±0.05% captures pegged/stable assets (USDC, FDUSD) and zero-change feeds.
 */
export const TREND_FLAT_THRESHOLD_PERCENT = 0.05;

/** Full saturation % for intensity scaling within the DOWN (red) or UP (green) ramps. */
export const TREND_MAX_CHANGE_PERCENT = 6;

/**
 * 4-stop discrete ramps aligned 1:1 with Tab Trang chủ cluster palettes.
 */
export const TREND_PALETTES: Record<AssetTrend, readonly [string, string, string, string]> = {
  [AssetTrend.DOWN]: ['#7F1D1D', '#B91C1C', '#DC2626', '#EF4444'],
  [AssetTrend.FLAT]: ['#334155', '#475569', '#64748B', '#94A3B8'],
  [AssetTrend.UP]: ['#14532D', '#15803D', '#16A34A', '#22C55E'],
};

/**
 * Canonical semantic colors per trend state for UI accents, callouts, and borders.
 */
export const TREND_COLORS: Record<
  AssetTrend,
  {
    label: string;
    accentHex: string;
    calloutHex: string;
    borderHex: string;
    /** Deep starting color of historical trajectory tails */
    trailStartHex: string;
    /** Clear base color for small non-zero moves (>0.05% or <-0.05%) */
    orbBaseHex: string;
    /** Luminous peak color for strong moves inside dark WebGL void */
    orbVividHex: string;
  }
> = {
  [AssetTrend.DOWN]: {
    label: 'Giảm giá',
    accentHex: '#DC2626',
    calloutHex: '#F87171',
    borderHex: '#FCA5A5',
    trailStartHex: '#7F1D1D',
    orbBaseHex: '#DC2626',
    orbVividHex: '#FF3B5C',
  },
  [AssetTrend.FLAT]: {
    label: 'Giữ nguyên',
    accentHex: '#64748B',
    calloutHex: '#CBD5E1',
    borderHex: '#E2E8F0',
    trailStartHex: '#334155',
    orbBaseHex: '#94A3B8',
    orbVividHex: '#94A3B8',
  },
  [AssetTrend.UP]: {
    label: 'Tăng giá',
    accentHex: '#16A34A',
    calloutHex: '#4ADE80',
    borderHex: '#86EFAC',
    trailStartHex: '#14532D',
    orbBaseHex: '#16A34A',
    orbVividHex: '#22E574',
  },
};

/** CSS gradient string for legends & bars representing DOWN → FLAT → UP */
export const TREND_LEGEND_GRADIENT_CSS = `linear-gradient(to right, ${TREND_COLORS[AssetTrend.DOWN].orbVividHex}, ${TREND_COLORS[AssetTrend.FLAT].orbBaseHex}, ${TREND_COLORS[AssetTrend.UP].orbVividHex})`;

const _startColor = new THREE.Color();
const _endColor = new THREE.Color();
const _tempColor = new THREE.Color();

export function resolveTrendFromChange(change24h: number): AssetTrend {
  if (!Number.isFinite(change24h)) return AssetTrend.FLAT;
  if (change24h < -TREND_FLAT_THRESHOLD_PERCENT) return AssetTrend.DOWN;
  if (change24h > TREND_FLAT_THRESHOLD_PERCENT) return AssetTrend.UP;
  return AssetTrend.FLAT;
}

/**
 * Returns a vivid, unmistakable trend color hex for any 3D sphere or endpoint:
 * - DOWN (<-0.05%): pure red ramp (#DC2626 → #FF3B5C), NEVER muddied with gray!
 * - FLAT (|Δ|<=0.05%): clean neutral gray (#94A3B8).
 * - UP (>+0.05%): pure green ramp (#16A34A → #22E574), NEVER muddied with gray!
 */
export function resolveTrendColorHex(change24h: number): string {
  const trend = resolveTrendFromChange(change24h);
  const spec = TREND_COLORS[trend];
  if (trend === AssetTrend.FLAT) return spec.orbBaseHex;

  const absMag = Math.abs(change24h);
  const norm = Math.max(
    0,
    Math.min(1, (absMag - TREND_FLAT_THRESHOLD_PERCENT) / (TREND_MAX_CHANGE_PERCENT - TREND_FLAT_THRESHOLD_PERCENT))
  );

  _startColor.set(spec.orbBaseHex);
  _endColor.set(spec.orbVividHex);
  _tempColor.copy(_startColor).lerp(_endColor, norm);
  return `#${_tempColor.getHexString()}`;
}

/**
 * Returns the deep historical tail start color matching an asset's trend family.
 */
export function resolveTrendTrailStartHex(change24h: number): string {
  return TREND_COLORS[resolveTrendFromChange(change24h)].trailStartHex;
}

/**
 * Returns the mid-ramp accent color matching an asset's trend family.
 */
export function resolveTrendAccentHex(change24h: number): string {
  return TREND_COLORS[resolveTrendFromChange(change24h)].accentHex;
}
