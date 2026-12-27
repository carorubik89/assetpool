import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileJson, RefreshCw, Search, X } from 'lucide-react';
import {
  DEFAULT_ASSETS,
  DEFAULT_GITHUB_JSON_URL,
  REFRESH_INTERVAL_MS,
  STORAGE_KEYS,
} from './data/defaultAssets';
import { fetchAssetsFromGitHub, fetchLiveMarketData } from './services/marketService';
import { AssetCategory, AssetItem, SortField, SyncStatus } from './types/asset';
import {
  safeGetStorage,
  safeRemoveStorage,
  safeSetStorage,
  sanitizeAssetList,
} from './utils/security';
import { computeStateVectors } from './utils/stateVector';
import { AboutContactView } from './components/AboutContactView';
import { AssetCard } from './components/AssetCard';
import { AssetDetailModal } from './components/AssetDetailModal';
import { LiquidityGridChart } from './components/LiquidityGridChart';
import { MarketSnapshotPanel } from './components/MarketSnapshotPanel';
import { SecurityReviewView } from './components/SecurityReviewView';
import { SourceModal } from './components/SourceModal';

type AppTab = 'home' | 'about' | 'audit';
type CategoryFilter = 'ALL' | AssetCategory;

function loadInitialAssets(): AssetItem[] {
  const raw = safeGetStorage(window.localStorage, STORAGE_KEYS.assetsCache);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      const clean = sanitizeAssetList(parsed, DEFAULT_ASSETS);
      if (clean.length > 0) return clean;
    } catch {
      // Fallback to default curated list
    }
  }
  return DEFAULT_ASSETS.map((a) => ({ ...a }));
}

function getActiveJsonUrl(): string {
  const custom = (safeGetStorage(window.localStorage, STORAGE_KEYS.customJsonUrl) ?? '').trim();
  return custom || DEFAULT_GITHUB_JSON_URL;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [assets, setAssets] = useState<AssetItem[]>(() => loadInitialAssets());
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('liquidity');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('Đang tải...');
  const [isSourceModalOpen, setIsSourceModalOpen] = useState(false);
  const [customJsonUrl, setCustomJsonUrl] = useState<string>(() => getActiveJsonUrl());
  const [localVisits, setLocalVisits] = useState<number>(1);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    phase: 'idle',
    message: 'Binance API & dữ liệu on-chain (15 phút)',
    sourceNote: 'Nguồn danh mục: Mặc định',
  });

  const syncingRef = useRef(false);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  // Record a privacy-respecting local visit count (no external IP tracking)
  useEffect(() => {
    const rawCount = safeGetStorage(window.localStorage, STORAGE_KEYS.localVisits);
    let count = rawCount ? parseInt(rawCount, 10) : 0;
    if (!Number.isFinite(count) || count < 0) count = 0;

    if (!safeGetStorage(window.sessionStorage, STORAGE_KEYS.sessionVisited)) {
      count += 1;
      safeSetStorage(window.localStorage, STORAGE_KEYS.localVisits, String(count));
      safeSetStorage(window.sessionStorage, STORAGE_KEYS.sessionVisited, '1');
    }
    setLocalVisits(Math.max(1, count));
  }, []);

  const syncAllData = useCallback(async (overrideUrl?: string) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setIsSyncing(true);

    const activeUrl = overrideUrl !== undefined ? overrideUrl : getActiveJsonUrl();

    try {
      let workingAssets = assetsRef.current;
      let sourceNote = 'Nguồn danh mục: Mặc định';
      let githubError: string | null = null;

      if (activeUrl) {
        setSyncStatus({
          phase: 'loading',
          message: 'Bước 1/2: Đang cập nhật danh mục từ GitHub JSON...',
          sourceNote,
        });
        const ghResult = await fetchAssetsFromGitHub(activeUrl, workingAssets);
        if (ghResult.status === 'ok' && ghResult.assets) {
          workingAssets = ghResult.assets;
          sourceNote = `Nguồn danh mục: GitHub JSON (${ghResult.count} tài sản)`;
        } else if (ghResult.status === 'error') {
          githubError = ghResult.error ?? 'Không đọc được tệp JSON';
          sourceNote = `Nguồn danh mục: Bản lưu cục bộ (${githubError})`;
        }
      }

      setSyncStatus({
        phase: 'loading',
        message: 'Bước 2/2: Đang đồng bộ giá, spread & nến 60d từ Binance API...',
        sourceNote,
      });

      const market = await fetchLiveMarketData(workingAssets);
      setAssets(market.assets);
      safeSetStorage(window.localStorage, STORAGE_KEYS.assetsCache, JSON.stringify(market.assets));

      if (githubError) {
        setSyncStatus({
          phase: 'warning',
          message: 'Lỗi đọc GitHub JSON, đang hiển thị bản dự phòng',
          sourceNote,
        });
      } else if (market.warning) {
        setSyncStatus({
          phase: 'warning',
          message: 'Binance API tạm chưa phản hồi, giữ giá gần nhất',
          sourceNote,
        });
      } else if (activeUrl) {
        setSyncStatus({
          phase: 'ok',
          message: `Đã đồng bộ ${market.assets.length} tài sản từ GitHub & giá thị trường`,
          sourceNote,
        });
      } else {
        setSyncStatus({
          phase: 'ok',
          message: `Đồng bộ trực tiếp ${market.liveCount} mã từ Binance API & on-chain`,
          sourceNote,
        });
      }
    } finally {
      setLastUpdated(new Date().toLocaleTimeString('vi-VN'));
      setIsSyncing(false);
      syncingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void syncAllData();
    const intervalId = window.setInterval(() => {
      void syncAllData();
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [syncAllData]);

  // Compute full State Vector V1.1 across universe (Pass 1 → Market Snapshot → Pass 2)
  const { enriched: enrichedAssets, market: marketSnapshot } = useMemo(
    () => computeStateVectors(assets),
    [assets]
  );

  const detailAsset = useMemo(
    () => (detailAssetId ? enrichedAssets.find((a) => a.id === detailAssetId) ?? null : null),
    [detailAssetId, enrichedAssets]
  );

  const handleSaveJsonUrl = (validUrl: string) => {
    if (validUrl) {
      safeSetStorage(window.localStorage, STORAGE_KEYS.customJsonUrl, validUrl);
    } else {
      safeRemoveStorage(window.localStorage, STORAGE_KEYS.customJsonUrl);
    }
    setCustomJsonUrl(validUrl);
    setIsSourceModalOpen(false);
    void syncAllData(validUrl);
  };

  const handleResetDefault = () => {
    safeRemoveStorage(window.localStorage, STORAGE_KEYS.customJsonUrl);
    setCustomJsonUrl('');
    const resetList = DEFAULT_ASSETS.map((a) => ({ ...a }));
    setAssets(resetList);
    assetsRef.current = resetList;
    safeSetStorage(window.localStorage, STORAGE_KEYS.assetsCache, JSON.stringify(resetList));
    setIsSourceModalOpen(false);
    void syncAllData('');
  };

  const handleSelectAssetFromChart = (assetId: string) => {
    setSelectedAssetId((prev) => {
      const next = prev === assetId ? null : assetId;
      if (next) {
        setCategoryFilter('ALL');
        setSearchQuery('');
        window.requestAnimationFrame(() => {
          const el = document.getElementById(`asset-card-${next}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
      return next;
    });
  };

  const categoryCounts = useMemo(() => {
    return {
      ALL: enrichedAssets.length,
      [AssetCategory.CRYPTO]: enrichedAssets.filter((a) => a.category === AssetCategory.CRYPTO).length,
      [AssetCategory.DEFI]: enrichedAssets.filter((a) => a.category === AssetCategory.DEFI).length,
      [AssetCategory.TRADFI]: enrichedAssets.filter((a) => a.category === AssetCategory.TRADFI).length,
    };
  }, [enrichedAssets]);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedAssets.filter((asset) => {
      if (categoryFilter !== 'ALL' && asset.category !== categoryFilter) return false;
      if (q) {
        return (
          asset.symbol.toLowerCase().includes(q) ||
          asset.name.toLowerCase().includes(q) ||
          asset.source.toLowerCase().includes(q) ||
          asset.sv.policy.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'price':
        sorted.sort((a, b) => b.price - a.price);
        break;
      case 'changeDesc':
        sorted.sort((a, b) => b.change24h - a.change24h);
        break;
      case 'changeAsc':
        sorted.sort((a, b) => a.change24h - b.change24h);
        break;
      case 'psDesc':
        sorted.sort((a, b) => b.sv.ps - a.sv.ps);
        break;
      case 'flowDesc':
        sorted.sort((a, b) => b.sv.fAsset - a.sv.fAsset);
        break;
      case 'riskAsc':
        sorted.sort((a, b) => a.sv.hamiltonian - b.sv.hamiltonian);
        break;
      case 'svDesc':
        sorted.sort((a, b) => b.sv.sv - a.sv.sv);
        break;
      case 'symbol':
        sorted.sort((a, b) => a.symbol.localeCompare(b.symbol));
        break;
      case 'liquidity':
      default:
        sorted.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
        break;
    }
    return sorted;
  }, [enrichedAssets, categoryFilter, searchQuery, sortBy]);

  const filterTabs: { key: CategoryFilter; label: string }[] = [
    { key: 'ALL', label: `Tất cả (${categoryCounts.ALL})` },
    { key: AssetCategory.CRYPTO, label: `Crypto (${categoryCounts[AssetCategory.CRYPTO]})` },
    { key: AssetCategory.DEFI, label: `DeFi (${categoryCounts[AssetCategory.DEFI]})` },
    { key: AssetCategory.TRADFI, label: `TradFi (${categoryCounts[AssetCategory.TRADFI]})` },
  ];

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'home', label: 'Trang chủ' },
    { id: 'about', label: 'Giới thiệu' },
    { id: 'audit', label: 'Bảo mật' },
  ];

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#f6f7f9] text-slate-900">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
          >
            AssetPool
          </button>

          {/* Zone 2: Clean typographic navigation links */}
          <nav aria-label="Điều hướng chính" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded ${
                    isActive
                      ? 'text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-slate-900"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={() => void syncAllData()}
            disabled={isSyncing}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Đang tải' : 'Làm mới'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeTab === 'home' && (
          <div className="space-y-6">
            {/* TOP OF HOME: 3-Cluster Satellite Liquidity Chart */}
            <LiquidityGridChart
              assets={assets}
              selectedAssetId={selectedAssetId}
              onSelectAsset={handleSelectAssetFromChart}
            />

            {/* State Vector V1.1 Market Snapshot Overview */}
            <MarketSnapshotPanel snapshot={marketSnapshot} />

            {/* Toolbar: Segmented Filter Tabs, Search, Sort & JSON Source */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <div
                role="tablist"
                aria-label="Lọc theo nhóm tài sản"
                className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto w-fit max-w-full"
              >
                {filterTabs.map((tab) => {
                  const active = categoryFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => setCategoryFilter(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-grow sm:flex-grow-0 sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã, tên hoặc policy..."
                    aria-label="Tìm kiếm tài sản"
                    className="w-full pl-8 pr-7 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa tìm kiếm"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortField)}
                  aria-label="Sắp xếp tài sản"
                  className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 cursor-pointer"
                >
                  <option value="liquidity">Thanh khoản cao nhất</option>
                  <option value="psDesc">Điểm PS cao nhất</option>
                  <option value="flowDesc">Dòng vốn F_asset cao nhất</option>
                  <option value="riskAsc">Rủi ro ℋ thấp nhất</option>
                  <option value="svDesc">Độ bền S_v cao nhất</option>
                  <option value="price">Giá cao nhất</option>
                  <option value="changeDesc">Tăng mạnh nhất (24H)</option>
                  <option value="changeAsc">Giảm mạnh nhất (24H)</option>
                  <option value="symbol">Theo mã (A–Z)</option>
                </select>

                <button
                  type="button"
                  onClick={() => setIsSourceModalOpen(true)}
                  className="px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 text-slate-600" />
                  <span>Nguồn JSON</span>
                </button>
              </div>
            </div>

            {/* Active Selection Reset Hint */}
            {selectedAssetId && (
              <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                <span>
                  Đang làm nổi bật tài sản từ bản đồ thanh khoản.
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedAssetId(null)}
                  className="font-medium text-slate-900 underline underline-offset-2 cursor-pointer"
                >
                  Bỏ chọn
                </button>
              </div>
            )}

            {/* Watchlist Grid */}
            {filteredAssets.length === 0 ? (
              <div className="py-14 px-6 text-center bg-white border border-slate-200 rounded-2xl space-y-3">
                <p className="text-sm text-slate-600">
                  Không tìm thấy tài sản phù hợp với bộ lọc hiện tại.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
                >
                  Xem tất cả tài sản
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredAssets.map((asset) => (
                  <AssetCard
                    key={asset.id}
                    asset={asset}
                    marketSnapshot={marketSnapshot}
                    isSelected={selectedAssetId === asset.id}
                    onSelect={handleSelectAssetFromChart}
                    onOpenDetail={setDetailAssetId}
                  />
                ))}
              </div>
            )}

            {/* Sync Info Row (Quiet, Unboxed Metadata) */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {syncStatus.sourceNote}
                <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
                <span className={syncStatus.phase === 'warning' ? 'text-amber-700 font-medium' : ''}>
                  {syncStatus.message}
                </span>
              </span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                Cập nhật: {lastUpdated} · Tự động 15 phút
              </span>
            </div>
          </div>
        )}

        {activeTab === 'about' && <AboutContactView />}
        {activeTab === 'audit' && <SecurityReviewView />}
      </main>

      {/* Quiet, Privacy-Respecting Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900">AssetPool</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>State Vector V1.1 · Chỉ theo dõi danh mục, không giao dịch</span>
          </div>
          <div className="font-mono tabular-nums text-slate-500">
            Lượt truy cập cục bộ: <strong className="text-slate-900">{localVisits.toLocaleString('en-US')}</strong>
            <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
            <span>Không gửi IP bên thứ ba</span>
          </div>
        </div>
      </footer>

      {/* Accessible GitHub JSON Config Modal */}
      <SourceModal
        isOpen={isSourceModalOpen}
        currentUrl={customJsonUrl}
        onClose={() => setIsSourceModalOpen(false)}
        onSave={handleSaveJsonUrl}
        onResetDefault={handleResetDefault}
      />

      {/* Full State Vector V1.1 Inspector Modal */}
      <AssetDetailModal
        asset={detailAsset}
        marketSnapshot={marketSnapshot}
        onClose={() => setDetailAssetId(null)}
      />
    </div>
  );
}
