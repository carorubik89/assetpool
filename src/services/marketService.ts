import { AssetItem, DailyCandle } from '../types/asset';
import { DEFAULT_LOCAL_CSV_URL } from '../data/defaultAssets';
import { parseOfficialAssetsCsv } from '../utils/csvParser';
import {
  formatLiquidityUsd,
  getSafeImageUrl,
  isValidBinanceSymbol,
  isValidEvmAddress,
  sanitizeAssetList,
  validateGitHubJsonUrl,
} from '../utils/security';

const FETCH_TIMEOUT_MS = 8000;
const MAX_PAYLOAD_BYTES = 512 * 1024; // 512 KB cap to prevent oversized payloads
const KLINES_LIMIT = 65; // Enough for 60d range, r_60, ADX(14), RSI(14), ER(10)

async function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  spacingMs: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    await Promise.allSettled(slice.map(worker));
    if (i + batchSize < items.length && spacingMs > 0) {
      await delay(spacingMs);
    }
  }
}

export interface SourceSyncResult {
  status: 'local_csv' | 'github_csv' | 'github_json' | 'error';
  assets?: AssetItem[];
  count?: number;
  error?: string;
}

/**
 * Step 1: Load the official asset list from local "/data/assets.csv" (synced with GitHub repo)
 * or from a custom allowlisted GitHub Raw URL (.csv or .json).
 */
export async function fetchOfficialAssetList(
  customGitHubUrl: string,
  previousAssets: AssetItem[]
): Promise<SourceSyncResult> {
  const trimmed = customGitHubUrl.trim();

  // Case A: Custom allowlisted GitHub Raw URL (.csv or .json)
  if (trimmed) {
    const checked = validateGitHubJsonUrl(trimmed);
    if (!checked.valid) {
      return { status: 'error', error: checked.error ?? 'URL không hợp lệ.' };
    }

    try {
      const separator = checked.url.includes('?') ? '&' : '?';
      const response = await fetchWithTimeout(`${checked.url}${separator}t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        return { status: 'error', error: `HTTP ${response.status}` };
      }

      const rawText = await response.text();
      if (rawText.length > MAX_PAYLOAD_BYTES) {
        return { status: 'error', error: 'Tệp vượt quá giới hạn 512KB.' };
      }

      const looksLikeCsv =
        /\.csv(\?|$)/i.test(checked.url) ||
        rawText.trimStart().startsWith(',') ||
        rawText.toLowerCase().includes('mã asset');

      if (looksLikeCsv) {
        const parsedCsv = parseOfficialAssetsCsv(rawText, previousAssets);
        if (parsedCsv.length === 0) {
          return { status: 'error', error: 'Tệp CSV rỗng hoặc sai cấu trúc cột Mã asset.' };
        }
        return { status: 'github_csv', assets: parsedCsv, count: parsedCsv.length };
      }

      const parsed: unknown = JSON.parse(rawText);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { assets?: unknown }).assets)
          ? (parsed as { assets: unknown[] }).assets
          : null;

      if (!list || list.length === 0) {
        return { status: 'error', error: 'Tệp JSON rỗng hoặc sai cấu trúc mảng.' };
      }

      const normalized = sanitizeAssetList(list, previousAssets);
      if (normalized.length === 0) {
        return { status: 'error', error: 'Không tìm thấy tài sản hợp lệ trong tệp JSON.' };
      }

      return { status: 'github_json', assets: normalized, count: normalized.length };
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Hết thời gian chờ (8s)'
          : err instanceof Error
            ? err.message
            : 'Không thể đọc tệp nguồn';
      return { status: 'error', error: message };
    }
  }

  // Case B: Default official CSV bundled with repository ("/data/assets.csv")
  try {
    const response = await fetchWithTimeout(DEFAULT_LOCAL_CSV_URL, { cache: 'no-cache' });
    if (!response.ok) {
      return { status: 'error', error: `Không đọc được CSV chính thức (HTTP ${response.status})` };
    }
    const csvText = await response.text();
    if (csvText.length > MAX_PAYLOAD_BYTES) {
      return { status: 'error', error: 'Tệp CSV vượt quá giới hạn 512KB.' };
    }
    const parsed = parseOfficialAssetsCsv(csvText, previousAssets);
    if (parsed.length === 0) {
      return { status: 'error', error: 'Tệp CSV chính thức không có bản ghi hợp lệ.' };
    }
    return { status: 'local_csv', assets: parsed, count: parsed.length };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Lỗi tải tệp CSV chính thức',
    };
  }
}

interface BinanceTicker {
  symbol?: unknown;
  lastPrice?: unknown;
  priceChangePercent?: unknown;
  quoteVolume?: unknown;
  highPrice?: unknown;
  lowPrice?: unknown;
  bidPrice?: unknown;
  askPrice?: unknown;
}

interface DexPair {
  priceUsd?: unknown;
  priceChange?: { h24?: unknown };
  volume?: { h24?: unknown };
  liquidity?: { usd?: unknown };
  info?: { imageUrl?: unknown };
}

function parseBinanceKlines(raw: unknown): DailyCandle[] {
  if (!Array.isArray(raw)) return [];
  const candles: DailyCandle[] = [];
  for (const row of raw.slice(-KLINES_LIMIT)) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const openTime = Number(row[0]);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (
      Number.isFinite(openTime) &&
      Number.isFinite(open) && open > 0 &&
      Number.isFinite(high) && high > 0 &&
      Number.isFinite(low) && low > 0 &&
      Number.isFinite(close) && close > 0 &&
      Number.isFinite(volume) && volume >= 0
    ) {
      candles.push({ openTime, open, high, low, close, volume });
    }
  }
  return candles;
}

/**
 * Step 2: Fetch live 24h market prices, spread, liquidity, and 60d daily OHLC candles
 * from Binance Spot free API (batched & gently throttled) and DexScreener on-chain.
 */
export async function fetchLiveMarketData(
  currentAssets: AssetItem[]
): Promise<{ assets: AssetItem[]; warning: boolean; liveCount: number }> {
  const updated = currentAssets.map((a) => ({ ...a }));
  let warning = false;
  let liveCount = 0;

  const binanceSymbols = Array.from(
    new Set(
      updated
        .map((a) => a.binanceSymbol)
        .filter((s): s is string => isValidBinanceSymbol(s))
    )
  );

  const onchainTargets = updated.filter(
    (a) => !a.binanceSymbol && isValidEvmAddress(a.contractAddress)
  );

  // 2a. Single batched Binance 24hr ticker call for all verified spot pairs
  const binanceTickerTask = async () => {
    if (binanceSymbols.length === 0) return;
    try {
      const encoded = encodeURIComponent(JSON.stringify(binanceSymbols));
      const res = await fetchWithTimeout(
        `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`
      );
      if (!res.ok) {
        warning = true;
        return;
      }
      const data: unknown = await res.json();
      if (!Array.isArray(data)) {
        warning = true;
        return;
      }

      const tickerMap = new Map<string, BinanceTicker>();
      data.forEach((item) => {
        if (item && typeof item === 'object' && typeof (item as BinanceTicker).symbol === 'string') {
          tickerMap.set(String((item as BinanceTicker).symbol).toUpperCase(), item as BinanceTicker);
        }
      });

      updated.forEach((asset) => {
        if (!asset.binanceSymbol) return;
        const ticker = tickerMap.get(asset.binanceSymbol);
        if (!ticker) return;

        const price = Number(ticker.lastPrice);
        const change = Number(ticker.priceChangePercent);
        const vol = Number(ticker.quoteVolume);
        const high = Number(ticker.highPrice);
        const low = Number(ticker.lowPrice);
        const bid = Number(ticker.bidPrice);
        const ask = Number(ticker.askPrice);

        if (Number.isFinite(price) && price > 0) asset.price = price;
        if (Number.isFinite(change)) asset.change24h = change;
        if (Number.isFinite(vol) && vol > 0) {
          asset.liquidityUsd = vol;
          asset.liquidity24h = formatLiquidityUsd(vol);
        }
        if (Number.isFinite(high) && high > 0) asset.high24h = high;
        if (Number.isFinite(low) && low > 0) asset.low24h = low;
        if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask >= bid) {
          const mid = (bid + ask) / 2;
          asset.spreadPct = mid > 0 ? Math.min(0.05, (ask - bid) / mid) : undefined;
        }
        liveCount += 1;
      });
    } catch {
      warning = true;
    }
  };

  await binanceTickerTask();

  // 2b. Gently throttled batches (4 symbols at a time, 150ms spacing) for 60d daily klines
  await runInBatches(binanceSymbols, 4, 150, async (symbol) => {
    try {
      const res = await fetchWithTimeout(
        `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1d&limit=${KLINES_LIMIT}`
      );
      if (!res.ok) return;
      const json: unknown = await res.json();
      const candles = parseBinanceKlines(json);
      if (candles.length >= 2) {
        updated.forEach((asset) => {
          if (asset.binanceSymbol === symbol) {
            asset.candles = candles;
          }
        });
      }
    } catch {
      // Keep cached or shallow fallback (Q_state accurately reflects depth)
    }
  });

  // 2c. Gently throttled batches (3 tokens at a time, 200ms spacing) for DexScreener EVM assets
  await runInBatches(onchainTargets, 3, 200, async (target) => {
    if (!isValidEvmAddress(target.contractAddress)) return;
    try {
      const res = await fetchWithTimeout(
        `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(target.contractAddress)}`
      );
      if (!res.ok) return;
      const json: unknown = await res.json();
      const pairs = (json as { pairs?: unknown })?.pairs;
      if (!Array.isArray(pairs) || pairs.length === 0) return;

      const sortedPairs = [...(pairs as DexPair[])].sort(
        (a, b) => (Number(b.liquidity?.usd) || 0) - (Number(a.liquidity?.usd) || 0)
      );
      const best = sortedPairs[0];
      if (!best) return;

      const priceUsd = Number(best.priceUsd);
      if (Number.isFinite(priceUsd) && priceUsd > 0) target.price = priceUsd;

      const change24h = Number(best.priceChange?.h24);
      if (Number.isFinite(change24h)) target.change24h = change24h;

      const volH24 = Number(best.volume?.h24);
      if (Number.isFinite(volH24) && volH24 > 0) {
        target.liquidityUsd = volH24;
        target.liquidity24h = formatLiquidityUsd(volH24);
      }

      const safeLogo = getSafeImageUrl(
        typeof best.info?.imageUrl === 'string' ? best.info.imageUrl : null
      );
      if (safeLogo) target.logoUrl = safeLogo;

      liveCount += 1;
    } catch {
      // Keep previous valid values
    }
  });

  return { assets: updated, warning, liveCount };
}
