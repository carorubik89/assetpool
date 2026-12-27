import { AssetCategory, AssetItem, DailyCandle } from '../types/asset';

const ALLOWED_GITHUB_HOSTS = new Set([
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
]);

const ALLOWED_IMAGE_HOSTS = new Set([
  'raw.githubusercontent.com',
  'assets.coincap.io',
  'dd.dexscreener.com',
  'cdn.dexscreener.com',
]);

const MAX_ASSETS = 120;
const MAX_TEXT_LENGTH = 80;

/**
 * Safe localStorage / sessionStorage wrappers to handle privacy modes & quota errors.
 */
export function safeGetStorage(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetStorage(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode denial
  }
}

export function safeRemoveStorage(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Validates that a custom JSON feed URL strictly uses HTTPS and points to an allowlisted
 * GitHub raw content host, preventing arbitrary external tracking or malicious endpoints.
 */
export function validateGitHubJsonUrl(rawUrl: string): { valid: boolean; url: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, url: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: trimmed, error: 'Định dạng URL không hợp lệ.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, url: trimmed, error: 'Chỉ chấp nhận đường dẫn bắt đầu bằng https://.' };
  }

  if (!ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      valid: false,
      url: trimmed,
      error: 'Chỉ cho phép tệp từ raw.githubusercontent.com hoặc gist.githubusercontent.com.',
    };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, url: trimmed, error: 'URL không được chứa thông tin xác thực.' };
  }

  return { valid: true, url: parsed.toString() };
}

/**
 * Validates image URLs before passing them to <img src=...>.
 * Rejects javascript:, data:, http:, and untrusted domains.
 */
export function getSafeImageUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Strips CR/LF control characters to prevent mailto header injection or layout corruption.
 */
export function sanitizePlainText(input: unknown, maxLen = MAX_TEXT_LENGTH): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\r\n\t\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Sanitizes multi-line body text for contact messages (keeps single newlines, removes null/ctrl bytes).
 */
export function sanitizeMessageBody(input: string, maxLen = 1500): string {
  return input
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates EVM 0x contract addresses strictly (40 hex chars).
 */
export function isValidEvmAddress(addr: string | null | undefined): addr is string {
  if (!addr || typeof addr !== 'string') return false;
  return /^0x[a-fA-F0-9]{40}$/.test(addr.trim());
}

/**
 * Validates Binance spot symbol strictly (uppercase alphanumeric, 4-16 chars).
 */
export function isValidBinanceSymbol(sym: string | null | undefined): sym is string {
  if (!sym || typeof sym !== 'string') return false;
  return /^[A-Z0-9]{4,16}$/.test(sym.trim().toUpperCase());
}

/**
 * Parses human-readable USD liquidity strings (e.g. "$38.4B", "$412.0M", "$850K", "123456")
 * into a finite non-negative number for accurate grid scaling & sorting.
 */
export function parseLiquidityUsd(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return raw;
  }
  if (typeof raw !== 'string') return 0;

  const cleaned = raw.trim().toUpperCase().replace(/[$,\s]/g, '');
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([KMBT]?)$/);
  if (!match) return 0;

  const base = parseFloat(match[1]);
  if (!Number.isFinite(base) || base < 0) return 0;

  const multiplierMap: Record<string, number> = {
    '': 1,
    K: 1e3,
    M: 1e6,
    B: 1e9,
    T: 1e12,
  };
  return base * (multiplierMap[match[2]] ?? 1);
}

export function formatLiquidityUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

/**
 * Strictly normalizes and sanitizes untrusted asset records from GitHub JSON or localStorage.
 * Never persists raw HTML/SVG strings.
 */
export function sanitizeAssetList(rawList: unknown, previousList: AssetItem[] = []): AssetItem[] {
  if (!Array.isArray(rawList)) return [];

  const prevMap = new Map<string, AssetItem>();
  previousList.forEach((a) => {
    prevMap.set(a.id, a);
    prevMap.set(a.symbol, a);
  });

  const seenIds = new Set<string>();
  const result: AssetItem[] = [];

  for (const item of rawList.slice(0, MAX_ASSETS)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;

    const rawSymbol = sanitizePlainText(record.symbol, 16).toUpperCase().replace(/[^A-Z0-9._-]/g, '');
    if (!rawSymbol) continue;

    const rawId = sanitizePlainText(record.id, 32).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const id = rawId || rawSymbol.toLowerCase().replace(/[^a-z0-9]/g, '_');
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const categoryRaw = sanitizePlainText(record.category, 12).toUpperCase();
    const category: AssetCategory =
      categoryRaw === AssetCategory.DEFI
        ? AssetCategory.DEFI
        : categoryRaw === AssetCategory.TRADFI
          ? AssetCategory.TRADFI
          : AssetCategory.CRYPTO;

    const rawBinance = typeof record.binanceSymbol === 'string' ? record.binanceSymbol.trim().toUpperCase() : null;
    const binanceSymbol = isValidBinanceSymbol(rawBinance) ? rawBinance : null;

    const rawContract = typeof record.contractAddress === 'string' ? sanitizePlainText(record.contractAddress, 64) : null;
    const contractAddress = rawContract || binanceSymbol;

    const prev = prevMap.get(id) ?? prevMap.get(rawSymbol);

    const price =
      typeof record.price === 'number' && Number.isFinite(record.price) && record.price >= 0
        ? record.price
        : prev?.price ?? 0;

    const change24h =
      typeof record.change24h === 'number' && Number.isFinite(record.change24h)
        ? Math.max(-99.99, Math.min(10000, record.change24h))
        : prev?.change24h ?? 0;

    const liquidityFromNumeric =
      typeof record.liquidityUsd === 'number' && Number.isFinite(record.liquidityUsd) && record.liquidityUsd >= 0
        ? record.liquidityUsd
        : 0;
    const liquidityFromString = parseLiquidityUsd(record.liquidity24h);
    const liquidityUsd = liquidityFromNumeric || liquidityFromString || prev?.liquidityUsd || 0;
    const liquidity24h = liquidityUsd > 0 ? formatLiquidityUsd(liquidityUsd) : '—';

    const source =
      sanitizePlainText(record.source, 40) ||
      (binanceSymbol
        ? `Binance Spot (${binanceSymbol})`
        : isValidEvmAddress(contractAddress)
          ? `Contract ${contractAddress.slice(0, 6)}...${contractAddress.slice(-4)}`
          : 'Nguồn tham khảo');

    const name = sanitizePlainText(record.name, 48) || rawSymbol;
    const logoUrl = getSafeImageUrl(typeof record.logoUrl === 'string' ? record.logoUrl : null);

    const high24h =
      typeof record.high24h === 'number' && Number.isFinite(record.high24h) && record.high24h > 0
        ? record.high24h
        : prev?.high24h;
    const low24h =
      typeof record.low24h === 'number' && Number.isFinite(record.low24h) && record.low24h > 0
        ? record.low24h
        : prev?.low24h;
    const spreadPct =
      typeof record.spreadPct === 'number' &&
      Number.isFinite(record.spreadPct) &&
      record.spreadPct >= 0 &&
      record.spreadPct <= 0.1
        ? record.spreadPct
        : prev?.spreadPct;

    let candles: DailyCandle[] | undefined = prev?.candles;
    if (Array.isArray(record.candles)) {
      const cleaned: DailyCandle[] = [];
      for (const c of record.candles.slice(-65)) {
        if (!c || typeof c !== 'object') continue;
        const cc = c as Record<string, unknown>;
        const openTime = Number(cc.openTime);
        const open = Number(cc.open);
        const high = Number(cc.high);
        const low = Number(cc.low);
        const close = Number(cc.close);
        const volume = Number(cc.volume);
        if (
          Number.isFinite(openTime) &&
          Number.isFinite(open) && open > 0 &&
          Number.isFinite(high) && high > 0 &&
          Number.isFinite(low) && low > 0 &&
          Number.isFinite(close) && close > 0 &&
          Number.isFinite(volume) && volume >= 0
        ) {
          cleaned.push({ openTime, open, high, low, close, volume });
        }
      }
      if (cleaned.length >= 2) {
        candles = cleaned;
      }
    }

    const layer = typeof record.layer === 'string' ? sanitizePlainText(record.layer, 36) : prev?.layer;
    const contractRaw =
      typeof record.contractRaw === 'string' ? sanitizePlainText(record.contractRaw, 180) : prev?.contractRaw;
    const devAddress =
      typeof record.devAddress === 'string' ? sanitizePlainText(record.devAddress, 120) : prev?.devAddress ?? null;
    const summary =
      typeof record.summary === 'string' ? sanitizePlainText(record.summary, 650) : prev?.summary;
    const megaLpRole =
      typeof record.megaLpRole === 'string' ? sanitizePlainText(record.megaLpRole, 450) : prev?.megaLpRole;
    const a2aRole =
      typeof record.a2aRole === 'string' ? sanitizePlainText(record.a2aRole, 450) : prev?.a2aRole;
    const r2rRole =
      typeof record.r2rRole === 'string' ? sanitizePlainText(record.r2rRole, 450) : prev?.r2rRole;

    let referenceUrls: string[] | undefined = prev?.referenceUrls;
    if (Array.isArray(record.referenceUrls)) {
      const safeUrls: string[] = [];
      for (const u of record.referenceUrls.slice(0, 4)) {
        if (typeof u !== 'string') continue;
        try {
          const parsed = new URL(u);
          if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
            safeUrls.push(parsed.toString());
          }
        } catch {
          // skip invalid
        }
      }
      referenceUrls = safeUrls;
    }

    result.push({
      id,
      symbol: rawSymbol,
      binanceSymbol,
      contractAddress,
      name,
      category,
      price,
      liquidityUsd,
      liquidity24h,
      change24h,
      source,
      logoUrl,
      high24h,
      low24h,
      spreadPct,
      candles,
      layer,
      contractRaw,
      devAddress,
      summary,
      referenceUrls,
      megaLpRole,
      a2aRole,
      r2rRole,
    });
  }

  return result;
}
