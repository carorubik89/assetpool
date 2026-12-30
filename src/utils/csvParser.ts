import { AssetCategory, AssetItem } from '../types/asset';
import { formatLiquidityUsd, isValidEvmAddress, sanitizePlainText } from './security';

/**
 * Verified Binance Spot USDT pairs from the official asset list.
 * Using only confirmed spot symbols prevents HTTP 400 errors on Binance's batched ticker endpoint.
 */
const VERIFIED_BINANCE_MAP: Record<string, string> = {
  FDUSD: 'FDUSDUSDT',
  PAXG: 'PAXGUSDT',
  LINK: 'LINKUSDT',
  NEAR: 'NEARUSDT',
  UNI: 'UNIUSDT',
  AAVE: 'AAVEUSDT',
  FET: 'FETUSDT',
  IOTX: 'IOTXUSDT',
  TAO: 'TAOUSDT',
  RENDER: 'RENDERUSDT',
  CAKE: 'CAKEUSDT',
  WLD: 'WLDUSDT',
  IO: 'IOUSDT',
  FIL: 'FILUSDT',
};

/**
 * Short display names extracted cleanly from the CSV summary when first clause is verbose.
 */
const DISPLAY_NAME_OVERRIDES: Record<string, string> = {
  FDUSD: 'First Digital USD',
  USD1: 'World Liberty Financial USD',
  USDY: 'Ondo US Dollar Yield',
  PYUSD: 'PayPal USD',
  PAXG: 'PAX Gold',
  LINK: 'Chainlink',
  NEAR: 'NEAR Protocol',
  UNI: 'Uniswap',
  AAVE: 'Aave',
  FET: 'Fetch.ai',
  IOTX: 'IoTeX',
  PEAQ: 'peaq Network',
  TAO: 'Bittensor',
  RENDER: 'Render Network',
  BUIDL: 'BlackRock BUIDL',
  TSLA: 'Tesla, Inc.',
  MSFT: 'Microsoft Corp.',
  V: 'Visa Inc.',
  CAKE: 'PancakeSwap',
  USDS: 'Sky Dollar',
  USDE: 'Ethena USDe',
  RLUSD: 'Ripple USD',
  XAUT: 'Tether Gold',
  ONDO: 'Ondo Finance',
  VIRTUAL: 'Virtuals Protocol',
  WLD: 'World (Worldcoin)',
  HNT: 'Helium Network',
  AKT: 'Akash Network',
  MA: 'Mastercard Inc.',
  COIN: 'Coinbase Global',
  PLTR: 'Palantir Technologies',
  ISRG: 'Intuitive Surgical',
  USYC: 'Hashnote / Circle USYC',
  SYRUPUSDC: 'Maple syrupUSDC',
  USDG: 'Paxos Global Dollar',
  OLAS: 'Olas (Autonolas)',
  GEOD: 'GEODNET',
  AUKI: 'Auki Labs / posemesh',
  IO: 'io.net',
  FIL: 'Filecoin',
  CRCLB: 'Circle bStock',
  NVDAB: 'NVIDIA bStock',
  TSLAB: 'Tesla bStock',
  MUB: 'Micron bStock',
  USDC: 'USD Coin',
  USDT: 'Tether USD',
  DAI: 'Dai Token',
  SUSDE: 'Ethena Staked USDe',
  BENJI: 'Franklin OnChain U.S. Gov Fund',
  COMP: 'Compound',
  NATIX: 'NATIX Network',
  SPCXB: 'SpaceX bStock',
  GOOGLB: 'Alphabet bStock',
  QQQB: 'Invesco QQQ bStock',
  MSTRB: 'Strategy bStock',
  AAPLB: 'Apple bStock',
  PYTH: 'Pyth Network',
  AERO: 'Aerodrome Finance',
  PENDLE: 'Pendle Finance',
  GRT: 'The Graph',
  OUSG: 'Ondo Short-Term US Gov Bond',
  AMDB: 'AMD bStock',
  INTCB: 'Intel bStock',
  SPYB: 'SPDR S&P 500 bStock',
  COINB: 'Coinbase bStock',
  CEG: 'Constellation Energy',
  BNB: 'BNB',
  ETH: 'Ethereum',
  SOL: 'Solana',
  MORPHO: 'Morpho Protocol',
  CRV: 'Curve DAO',
  MSFTB: 'Microsoft bStock',
  METAB: 'Meta bStock',
  VST: 'Vistra Corp.',
};

/**
 * Minimal RFC 4180 CSV parser supporting UTF-8 BOM, CRLF/LF, quoted fields with commas/newlines,
 * and escaped double quotes ("").
 */
function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function mapLayerToCategory(layer: string): AssetCategory {
  const up = layer.toUpperCase();
  if (up.includes('TRADFI') || up.includes('BSTOCK') || up.includes('RWA')) {
    return AssetCategory.TRADFI;
  }
  if (up.includes('STABLECOIN') || up.includes('DEFI') || up.includes('DEX') || up.includes('LENDING') || up.includes('YIELD')) {
    return AssetCategory.DEFI;
  }
  return AssetCategory.CRYPTO;
}

function extractFirstEvmAddress(raw: string): string | null {
  if (!raw) return null;
  const match = raw.match(/0x[a-fA-F0-9]{40}/);
  if (match && isValidEvmAddress(match[0])) {
    return match[0];
  }
  return null;
}

function extractSafeHttpsUrls(text: string): string[] {
  const matches = text.match(/https:\/\/[^\s);,"']+/gi) ?? [];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        const clean = parsed.toString();
        if (!seen.has(clean)) {
          seen.add(clean);
          valid.push(clean);
        }
      }
    } catch {
      // Skip malformed URLs
    }
  }
  return valid.slice(0, 4);
}

function cleanCsvProse(raw: string, maxLen = 600): string {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function stripInlineParentheticalUrls(raw: string): string {
  return raw
    .replace(/\(\s*https?:\/\/[^)]+\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses the official asset.csv schema into sanitized AssetItem records,
 * reading only the `Layer` column (explicitly skipping `Nhóm thuộc Layer` and
 * `Kiểm định từ Inspecter Agent`) and preserving cached live market prices/candles
 * when matched by id or symbol.
 */
export function parseOfficialAssetsCsv(
  rawCsv: string,
  previousAssets: AssetItem[] = []
): AssetItem[] {
  const rows = parseCsvRows(rawCsv);
  if (rows.length === 0) return [];

  // Find header row containing "Mã asset" (skips preamble title/note lines)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 12); i += 1) {
    const firstCell = (rows[i][0] ?? '').trim().toLowerCase();
    if (firstCell.includes('mã asset') || firstCell === 'symbol' || firstCell === 'mã') {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) return [];

  // Resolve columns dynamically by normalized header name.
  // Explicitly ignores "Nhóm thuộc Layer" and "Kiểm định từ Inspecter Agent".
  const headers = rows[headerIdx].map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const findCol = (predicate: (h: string) => boolean, fallback = -1): number => {
    const idx = headers.findIndex(predicate);
    return idx !== -1 ? idx : fallback;
  };

  const symbolIdx = findCol((h) => h.includes('mã asset') || h === 'symbol' || h === 'mã', 0);
  const layerIdx = findCol((h) => h === 'layer' || h === 'phân loại layer', 1);
  const contractIdx = findCol((h) => h.includes('địa chỉ hợp đồng') || h.includes('contract'));
  const devIdx = findCol((h) => h.includes('địa chỉ nhà phát triển') || h.includes('dev'));
  const summaryIdx = findCol((h) => h.includes('thông tin tóm tắt') || h.includes('summary'));
  const megaLpIdx = findCol((h) => h.includes('mega liquidity pool') || h.includes('mega lp'));
  const a2aIdx = findCol((h) => h.includes('trong a2a') || h === 'a2a');
  const r2rIdx = findCol((h) => h.includes('trong r2r') || h === 'r2r');

  const cellAt = (cols: string[], idx: number): string => (idx >= 0 ? (cols[idx] ?? '') : '');

  const prevMap = new Map<string, AssetItem>();
  previousAssets.forEach((a) => {
    prevMap.set(a.id.toLowerCase(), a);
    prevMap.set(a.symbol.toUpperCase(), a);
  });

  const seenIds = new Set<string>();
  const result: AssetItem[] = [];

  for (let i = headerIdx + 1; i < rows.length && result.length < 200; i += 1) {
    const cols = rows[i];
    const rawSymbol = sanitizePlainText(cellAt(cols, symbolIdx), 20).replace(/[^A-Za-z0-9._-]/g, '');
    if (!rawSymbol) continue;

    const id = rawSymbol.toLowerCase().replace(/[^a-z0-9]/g, '_');
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const upper = rawSymbol.toUpperCase();
    const layer = sanitizePlainText(cellAt(cols, layerIdx) || 'CRYPTO', 32) || 'CRYPTO';
    const contractRaw = cleanCsvProse(cellAt(cols, contractIdx), 180);
    const devRaw = cleanCsvProse(cellAt(cols, devIdx), 120);
    const summaryRaw = cleanCsvProse(cellAt(cols, summaryIdx), 700);
    const megaLpRole = cleanCsvProse(cellAt(cols, megaLpIdx), 450);
    const a2aRole = cleanCsvProse(cellAt(cols, a2aIdx), 450);
    const r2rRole = cleanCsvProse(cellAt(cols, r2rIdx), 450);

    const referenceUrls = extractSafeHttpsUrls(summaryRaw);
    const summary = stripInlineParentheticalUrls(summaryRaw);
    const evmAddress = extractFirstEvmAddress(contractRaw);
    const binanceSymbol = VERIFIED_BINANCE_MAP[upper] ?? null;
    const category = mapLayerToCategory(layer);
    const prev = prevMap.get(id) ?? prevMap.get(upper);

    const name =
      DISPLAY_NAME_OVERRIDES[upper] ??
      (summary.split('.')[0]?.slice(0, 36).trim() || rawSymbol);

    const source = binanceSymbol
      ? `Binance Spot (${binanceSymbol})`
      : evmAddress
        ? `On-chain (${evmAddress.slice(0, 6)}...${evmAddress.slice(-4)})`
        : contractRaw
          ? contractRaw.slice(0, 34)
          : 'Danh sách chính thức CSV';

    const liquidityUsd = prev?.liquidityUsd ?? 0;

    result.push({
      id,
      symbol: rawSymbol,
      binanceSymbol,
      contractAddress: evmAddress ?? (binanceSymbol || contractRaw || null),
      name,
      category,
      price: prev?.price ?? 0,
      liquidityUsd,
      liquidity24h: liquidityUsd > 0 ? formatLiquidityUsd(liquidityUsd) : '—',
      change24h: prev?.change24h ?? 0,
      source,
      logoUrl: prev?.logoUrl ?? null,
      high24h: prev?.high24h,
      low24h: prev?.low24h,
      spreadPct: prev?.spreadPct,
      candles: prev?.candles,
      layer,
      contractRaw,
      devAddress: devRaw || null,
      summary,
      referenceUrls,
      megaLpRole,
      a2aRole,
      r2rRole,
    });
  }

  return result;
}
