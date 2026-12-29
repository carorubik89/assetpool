import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Copy, Minus, SlidersHorizontal } from 'lucide-react';
import { AssetTrend, EnrichedAsset, MarketSnapshot } from '../types/asset';
import { copyToClipboard, formatChangePercent, formatPriceUsd, getAssetTrend } from '../utils/formatters';
import { buildAssetAgentReport, buildAssetNarrative } from '../utils/narrative';
import { formatSigned, getPolicyTone } from '../utils/stateVector';
import { AssetLogo } from './AssetLogo';
import { IndicatorSymbol } from './MathFormula';

interface AssetCardProps {
  asset: EnrichedAsset;
  marketSnapshot: MarketSnapshot;
  isSelected: boolean;
  onSelect: (assetId: string) => void;
  onOpenDetail: (assetId: string) => void;
}

const TREND_STYLES: Record<
  AssetTrend,
  {
    ringClass: string;
    changeTextClass: string;
    Icon: typeof ArrowUpRight;
  }
> = {
  [AssetTrend.UP]: {
    ringClass: 'ring-2 ring-emerald-500/80',
    changeTextClass: 'text-emerald-700',
    Icon: ArrowUpRight,
  },
  [AssetTrend.DOWN]: {
    ringClass: 'ring-2 ring-rose-500/80',
    changeTextClass: 'text-rose-700',
    Icon: ArrowDownRight,
  },
  [AssetTrend.FLAT]: {
    ringClass: 'ring-2 ring-slate-400/90',
    changeTextClass: 'text-slate-600',
    Icon: Minus,
  },
};

export function AssetCard({ asset, marketSnapshot, isSelected, onSelect, onOpenDetail }: AssetCardProps) {
  const [copied, setCopied] = useState(false);
  const trend = getAssetTrend(asset.change24h);
  const style = TREND_STYLES[trend];
  const TrendIcon = style.Icon;
  const { sv } = asset;
  const policyTone = getPolicyTone(sv.policy);
  const narrative = buildAssetNarrative(asset, marketSnapshot);

  const handleCopyReport = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const report = buildAssetAgentReport(asset, marketSnapshot, formatPriceUsd, formatChangePercent);
    const ok = await copyToClipboard(report);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const flowClass =
    sv.fAsset > 0.03 ? 'text-emerald-700' : sv.fAsset < -0.03 ? 'text-rose-700' : 'text-slate-700';
  const hClass =
    sv.hamiltonian > 0.62 ? 'text-rose-700' : sv.hamiltonian > 0.45 ? 'text-amber-700' : 'text-slate-800';

  return (
    <article
      id={`asset-card-${asset.id}`}
      onClick={() => onSelect(asset.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(asset.id);
        }
      }}
      aria-pressed={isSelected}
      className={`group rounded-2xl bg-white p-5 transition-all duration-200 cursor-pointer flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
        isSelected
          ? 'border border-slate-900 ring-1 ring-slate-900 shadow-sm'
          : 'border border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* Top Row: Logo, Name & Unboxed Category Metadata */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className={`p-0.5 rounded-full bg-white shrink-0 ${style.ringClass}`}>
            <AssetLogo asset={asset} sizeClass="w-9 h-9" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 tracking-tight truncate">
              {asset.symbol}
            </h3>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              <span>{asset.name}</span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
              <span>{asset.layer || asset.category}</span>
            </p>
          </div>
        </div>

        {/* Clean Unboxed Trend Change with Icon + Color */}
        <div className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums shrink-0 ${style.changeTextClass}`}>
          <TrendIcon className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formatChangePercent(asset.change24h)}</span>
        </div>
      </div>

      {/* Price & Liquidity Row */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-baseline justify-between gap-3">
        <div>
          <span className="text-[11px] font-medium text-slate-500 block">Giá tham chiếu (USD)</span>
          <span className="text-xl font-semibold font-mono text-slate-900 tabular-nums tracking-tight">
            {formatPriceUsd(asset.price)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[11px] font-medium text-slate-500 block">Thanh khoản 24H</span>
          <span className="text-sm font-semibold font-mono text-slate-700 tabular-nums">
            {asset.liquidity24h}
          </span>
        </div>
      </div>

      {/* State Vector V1.1 Compact Summary Strip */}
      <div className="mt-3.5 pt-3 border-t border-slate-100 space-y-2.5">
        {/* Policy, Promotion Score & Confidence */}
        <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
          <span className={`font-semibold ${policyTone.textClass}`} title="Policy Mode (State Vector V1.1)">
            {sv.policy}
          </span>
          <div className="flex items-center gap-2 text-slate-600">
            <span className="inline-flex items-baseline gap-1">
              <IndicatorSymbol id="PS" />
              <strong className="text-slate-900">{sv.ps.toFixed(0)}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="inline-flex items-baseline gap-1">
              <IndicatorSymbol id="CONF" />
              <strong className="text-slate-900">{(sv.confidence * 100).toFixed(0)}%</strong>
            </span>
          </div>
        </div>

        {/* Range position x visual track */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
            <span className="inline-flex items-baseline gap-1">
              <IndicatorSymbol id="X_RANGE" />
              <strong className="text-slate-800">{sv.x.toFixed(2)}</strong>
              <span className="text-slate-400">({sv.xBin} · {sv.windowLabel})</span>
            </span>
            <span className="inline-flex items-baseline gap-1">
              <IndicatorSymbol id="DD" />
              <span>{(sv.dd * 100).toFixed(1)}%</span>
            </span>
          </div>
          <div className="relative h-1.5 w-full rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-slate-700 transition-all duration-200"
              style={{ width: `${Math.max(4, Math.min(100, sv.x * 100))}%` }}
            />
          </div>
        </div>

        {/* 4 Compact Quantitative Metrics */}
        <div className="grid grid-cols-4 gap-2 pt-0.5 text-[11px] font-mono tabular-nums">
          <div>
            <span className="text-slate-500 block">
              <IndicatorSymbol id="F_ASSET" />
            </span>
            <span className={`font-semibold ${flowClass}`}>{formatSigned(sv.fAsset, 2)}</span>
          </div>
          <div>
            <span className="text-slate-500 block">
              <IndicatorSymbol id="HAMILTONIAN" />
            </span>
            <span className={`font-semibold ${hClass}`}>{sv.hamiltonian.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-slate-500 block">
              <IndicatorSymbol id="KAPPA" />
            </span>
            <span className="font-semibold text-slate-800">{sv.kappa.toFixed(2)}</span>
          </div>
          <div>
            <span className="text-slate-500 block">
              <IndicatorSymbol id="S_V" />
            </span>
            <span className="font-semibold text-slate-800">{sv.sv.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Dynamic Seamless Summary Sentence */}
      <p className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
        Thị trường {narrative.marketPart}, riêng <strong className="font-semibold text-slate-900">{asset.symbol}</strong> {narrative.assetPart} nên ưu tiên <strong className={`font-semibold font-mono ${policyTone.textClass}`}>{narrative.actionLabel}</strong> {narrative.sizingPart}.
      </p>

      {/* Footer: Source, Copy Report & Detail Trigger */}
      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span className="truncate" title={asset.contractAddress ?? asset.source}>
          {asset.source}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => void handleCopyReport(e)}
            title={copied ? 'Đã sao chép chi tiết!' : 'Sao chép toàn bộ nội dung chi tiết để hỏi Agent'}
            aria-label={`Sao chép toàn bộ nội dung chi tiết của ${asset.symbol} để hỏi Agent`}
            className={`inline-flex items-center justify-center p-1 rounded-md transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
              copied
                ? 'text-emerald-700 bg-emerald-50'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetail(asset.id);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer py-0.5 px-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Chi tiết</span>
          </button>
        </div>
      </div>
    </article>
  );
}
