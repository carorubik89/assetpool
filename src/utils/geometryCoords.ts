import * as THREE from 'three';
import { AssetCategory, EnrichedAsset } from '../types/asset';
import { GRID_CELLS, HALF_WORLD, cellToWorld, worldToCell } from '../components/CaroRubikGrid';

export function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Deterministic FNV-1a 32-bit hash */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Vivid luminous palette designed for translucent 0.4 glass orbs on deep void (#05080f)
const COLOR_VIVID_RED = new THREE.Color('#ff2a5f');
const COLOR_VIVID_SLATE = new THREE.Color('#8da4c2');
const COLOR_VIVID_GREEN = new THREE.Color('#00f59b');
const TEMP_COLOR = new THREE.Color();

export function getVividChangeColorHex(change24h: number): string {
  const safe = Number.isFinite(change24h) ? change24h : 0;
  const t = clampNum(safe / 8, -1, 1);
  if (t < 0) {
    TEMP_COLOR.copy(COLOR_VIVID_RED).lerp(COLOR_VIVID_SLATE, 1 + t);
  } else {
    TEMP_COLOR.copy(COLOR_VIVID_SLATE).lerp(COLOR_VIVID_GREEN, t);
  }
  return `#${TEMP_COLOR.getHexString()}`;
}

export interface CategoryAnchor {
  baseCol: number;
  baseRow: number;
  label: string;
}

export function getCategoryAnchor(category: AssetCategory): CategoryAnchor {
  if (category === AssetCategory.CRYPTO) {
    return { baseCol: 78, baseRow: 90, label: 'Khu Crypto (X≈78, Z≈90)' };
  }
  if (category === AssetCategory.DEFI) {
    return { baseCol: 178, baseRow: 96, label: 'Khu DeFi (X≈178, Z≈96)' };
  }
  return { baseCol: 128, baseRow: 178, label: 'Khu TradFi (X≈128, Z≈178)' };
}

export interface RawCellCoords {
  col: number;
  layer: number;
  row: number;
  trendOffsetCol: number;
  momOffsetRow: number;
  qualityBaseLayer: number;
  hashU1: number;
  hashU2: number;
  hashU3: number;
}

/**
 * Computes the deterministic base [col, layer, row] coordinates inside [0..255]^3
 * from asset identity + category + real State Vector metrics.
 * Shared across live spheres AND historical trajectory snapshots so coordinates align identically.
 */
export function computeAssetBaseCoords(params: {
  id: string;
  symbol: string;
  category: AssetCategory;
  change24h: number;
  ps: number;
  kappa: number;
  mDir: number;
}): RawCellCoords {
  const h1 = hashString(params.id || params.symbol);
  const h2 = hashString(`${params.symbol}:${params.category}:row`);
  const h3 = hashString(`${params.symbol}:${params.category}:layer`);

  const hashU1 = ((h1 % 10000) / 10000) * 2 - 1; // [-1, 1]
  const hashU2 = ((h2 % 10000) / 10000) * 2 - 1;
  const hashU3 = ((h3 % 10000) / 10000) * 2 - 1;

  const { baseCol, baseRow } = getCategoryAnchor(params.category);

  const trendOffsetCol = clampNum(params.change24h / 10, -1, 1) * 18;
  const momOffsetRow = -clampNum(params.mDir, -1, 1) * 16;

  const col = Math.round(clampNum(baseCol + hashU1 * 48 + trendOffsetCol, 16, GRID_CELLS - 17));
  const row = Math.round(clampNum(baseRow + hashU2 * 44 + momOffsetRow, 16, GRID_CELLS - 17));

  const psNorm = clampNum(params.ps / 100, 0, 1);
  const kappaNorm = clampNum(params.kappa, 0, 1);
  const qualityBaseLayer = 36 + psNorm * 140 + kappaNorm * 48;
  const layer = Math.round(clampNum(qualityBaseLayer + hashU3 * 36, 18, GRID_CELLS - 19));

  return {
    col,
    layer,
    row,
    trendOffsetCol,
    momOffsetRow,
    qualityBaseLayer,
    hashU1,
    hashU2,
    hashU3,
  };
}

export interface SphereNode {
  asset: EnrichedAsset;
  col: number;   // X axis [0..255]
  layer: number; // Y axis [0..255]
  row: number;   // Z axis [0..255]
  baseCol: number;
  baseLayer: number;
  baseRow: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  colorHex: string;
  emissiveIntensity: number;
  haloStrength: number;
  haloColorHex: string;
  phaseOffset: number;
}

const COLOR_HALO_AMBER = new THREE.Color('#ffaa00');
const COLOR_HALO_ROSE = new THREE.Color('#ff2a5f');
const COLOR_HALO_CYAN = new THREE.Color('#00d4ff');

/**
 * Builds all 3D spheres inside the 256×256×256 Rubik cube with 3D collision relaxation.
 */
export function buildSphereNodes(assets: EnrichedAsset[]): SphereNode[] {
  if (assets.length === 0) return [];

  const maxLiq = assets.reduce(
    (acc, a) => Math.max(acc, Number.isFinite(a.liquidityUsd) ? Math.max(0, a.liquidityUsd) : 0),
    0
  );
  const logMax = Math.log1p(maxLiq);
  const rMin = 1.05;
  const rMax = 3.65;

  const nodes: SphereNode[] = assets.map((asset) => {
    const base = computeAssetBaseCoords({
      id: asset.id,
      symbol: asset.symbol,
      category: asset.category,
      change24h: asset.change24h,
      ps: asset.sv.ps,
      kappa: asset.sv.kappa,
      mDir: asset.sv.mDir,
    });

    const liq = Number.isFinite(asset.liquidityUsd) ? Math.max(0, asset.liquidityUsd) : 0;
    const liqNorm = logMax > 0 ? Math.log1p(liq) / logMax : 0;
    const radius = rMin + (rMax - rMin) * liqNorm;

    const x = cellToWorld(base.col);
    const y = cellToWorld(base.layer);
    const z = cellToWorld(base.row);

    const colorHex = getVividChangeColorHex(asset.change24h);
    const vitality = clampNum(asset.sv.kappa * 1.9 + asset.sv.sv * 0.45, 0, 1);
    const emissiveIntensity = 0.28 + 0.72 * vitality;

    const riskEnergy = clampNum(asset.sv.hamiltonian * 0.72 + asset.sv.j * 0.55, 0, 1);
    const haloStrength = riskEnergy > 0.28 ? clampNum((riskEnergy - 0.25) / 0.75, 0, 1) : 0;
    const haloColor =
      asset.sv.j > 0.55 || asset.sv.hamiltonian > 0.58
        ? COLOR_HALO_ROSE
        : asset.sv.hamiltonian > 0.42
        ? COLOR_HALO_AMBER
        : COLOR_HALO_CYAN;

    const h1 = hashString(asset.id || asset.symbol);

    return {
      asset,
      col: base.col,
      layer: base.layer,
      row: base.row,
      baseCol: base.col,
      baseLayer: base.layer,
      baseRow: base.row,
      x,
      y,
      z,
      radius,
      colorHex,
      emissiveIntensity,
      haloStrength,
      haloColorHex: `#${haloColor.getHexString()}`,
      phaseOffset: (h1 % 360) * (Math.PI / 180),
    };
  });

  // 3D spherical collision relaxation so no two translucent orbs overlap awkwardly
  const sorted = [...nodes].sort(
    (a, b) => b.radius - a.radius || a.asset.symbol.localeCompare(b.asset.symbol)
  );
  for (let pass = 0; pass < 6; pass += 1) {
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        const a = sorted[i];
        const b = sorted[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        const minDist = (a.radius + b.radius) * 1.25 + 2.4;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.01;
          const overlap = (minDist - dist) * 0.52;
          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;
          const nz = dist > 0.01 ? dz / dist : 0;

          const bLimit = HALF_WORLD - b.radius - 1.5;
          b.x = clampNum(b.x + nx * overlap, -bLimit, bLimit);
          b.y = clampNum(b.y + ny * overlap, -bLimit, bLimit);
          b.z = clampNum(b.z + nz * overlap, -bLimit, bLimit);

          if (a.radius < b.radius * 1.4) {
            const aLimit = HALF_WORLD - a.radius - 1.5;
            a.x = clampNum(a.x - nx * overlap * 0.4, -aLimit, aLimit);
            a.y = clampNum(a.y - ny * overlap * 0.4, -aLimit, aLimit);
            a.z = clampNum(a.z - nz * overlap * 0.4, -aLimit, aLimit);
          }
        }
      }
    }
  }

  for (const node of sorted) {
    node.col = worldToCell(node.x);
    node.layer = worldToCell(node.y);
    node.row = worldToCell(node.z);
  }

  return sorted;
}
