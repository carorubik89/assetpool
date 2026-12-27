import { AssetItem, AssetTrend } from '../types/asset';

/**
 * Threshold for classifying an asset as "unchanged" (flat) vs down/up.
 * Using ±0.05% naturally captures pegged/stable assets like USDC and FDUSD
 * as well as zero-change reference feeds like ANBT.
 */
export const FLAT_THRESHOLD_PERCENT = 0.05;

export function getAssetTrend(change24h: number): AssetTrend {
  if (!Number.isFinite(change24h)) return AssetTrend.FLAT;
  if (change24h < -FLAT_THRESHOLD_PERCENT) return AssetTrend.DOWN;
  if (change24h > FLAT_THRESHOLD_PERCENT) return AssetTrend.UP;
  return AssetTrend.FLAT;
}

export function formatPriceUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  if (val >= 1000) {
    return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (val >= 1) {
    return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  return `$${val.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
}

export function formatChangePercent(val: number): string {
  if (!Number.isFinite(val)) return '0.00%';
  const prefix = val > FLAT_THRESHOLD_PERCENT ? '+' : '';
  return `${prefix}${val.toFixed(2)}%`;
}

/**
 * Arranges assets inside a cluster so the highest-liquidity asset converges
 * right at the horizontal center, with smaller assets alternating outward.
 * Example for liquidity-desc [A, B, C, D, E] -> [D, B, A, C, E].
 */
export function convergeByLiquidityCenter(items: AssetItem[]): AssetItem[] {
  if (items.length <= 1) return [...items];
  const sorted = [...items].sort((a, b) => b.liquidityUsd - a.liquidityUsd || a.symbol.localeCompare(b.symbol));
  const placed: AssetItem[] = [];

  sorted.forEach((asset, index) => {
    if (index === 0) {
      placed.push(asset);
    } else if (index % 2 === 1) {
      placed.unshift(asset);
    } else {
      placed.push(asset);
    }
  });

  return placed;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
