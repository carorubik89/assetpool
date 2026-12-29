import { ReactNode, useEffect, useState } from 'react';
import { BookOpen, Check, Copy, ExternalLink, X } from 'lucide-react';
import { EnrichedAsset, MarketSnapshot } from '../types/asset';
import { copyToClipboard, formatChangePercent, formatPriceUsd } from '../utils/formatters';
import { buildAssetAgentReport, buildAssetNarrative } from '../utils/narrative';
import { formatSigned, getPolicyTone } from '../utils/stateVector';
import { AssetLogo } from './AssetLogo';
import { IndicatorSymbol } from './MathFormula';

interface AssetDetailModalProps {
  asset: EnrichedAsset | null;
  marketSnapshot: MarketSnapshot;
  onClose: () => void;
  onOpenGuide?: () => void;
}

interface MetricRowProps {
  label: ReactNode;
  value: string;
  note?: ReactNode;
  valueClass?: string;
}

function MetricRow({ label, value, note, valueClass = 'text-slate-900' }: MetricRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-1.5 border-b border-slate-100 last:border-b-0">
      <div className="min-w-0 flex items-baseline flex-wrap gap-x-1.5">
        <span className="text-xs font-mono text-slate-700 inline-flex items-baseline gap-1">{label}</span>
        {note && <span className="text-[11px] text-slate-400 inline-flex items-baseline gap-1">{note}</span>}
      </div>
      <span className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${valueClass}`}>
        {value}
      </span>
    </div>
  );
}

export function AssetDetailModal({ asset, marketSnapshot, onClose, onOpenGuide }: AssetDetailModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [asset?.id]);

  useEffect(() => {
    if (!asset) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [asset, onClose]);

  if (!asset) return null;

  const handleCopyReport = async () => {
    const report = buildAssetAgentReport(asset, marketSnapshot, formatPriceUsd, formatChangePercent);
    const ok = await copyToClipboard(report);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const { sv } = asset;
  const policyTone = getPolicyTone(sv.policy);
  const narrative = buildAssetNarrative(asset, marketSnapshot);
  const fAssetClass =
    sv.fAsset > 0.03 ? 'text-emerald-700' : sv.fAsset < -0.03 ? 'text-rose-700' : 'text-slate-700';
  const fRelClass =
    sv.fRel > 0.03 ? 'text-emerald-700' : sv.fRel < -0.03 ? 'text-rose-700' : 'text-slate-700';
  const hClass =
    sv.hamiltonian > 0.62 ? 'text-rose-700' : sv.hamiltonian > 0.45 ? 'text-amber-700' : 'text-emerald-700';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <AssetLogo asset={asset} sizeClass="w-10 h-10" />
            <div className="min-w-0">
              <div className="flex items-baseline gap-2 flex-wrap">
                <h2 id="asset-detail-title" className="text-lg font-semibold text-slate-900">
                  {asset.symbol}
                </h2>
                <span className="text-xs text-slate-500">{asset.name}</span>
                <span className="text-xs font-mono text-slate-400">· {asset.category}</span>
              </div>
              <p className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                {formatPriceUsd(asset.price)} · {formatChangePercent(asset.change24h)} · Thanh khoản {asset.liquidity24h} · Dữ liệu: {sv.windowLabel}
                {!sv.isDeepData && ' (giới hạn nến, Q_state giảm)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              title={copied ? 'Đã sao chép chi tiết!' : 'Sao chép toàn bộ nội dung chi tiết để hỏi Agent'}
              aria-label={`Sao chép toàn bộ nội dung chi tiết của ${asset.symbol} để hỏi Agent`}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                copied
                  ? 'text-emerald-700 bg-emerald-50'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                title="Giải thích chỉ số & công thức KaTeX"
                aria-label="Mở giải thích chỉ số và công thức KaTeX"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết chỉ số"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* High-Level Decision Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pb-5 border-b border-slate-100">
            <div>
              <span className="text-[11px] text-slate-500 block">Policy</span>
              <span className={`text-sm font-semibold font-mono ${policyTone.textClass}`}>
                {sv.policy}
              </span>
              {sv.policyDowngraded && (
                <span className="text-[10px] text-amber-700 inline-flex items-baseline gap-0.5">
                  Hạ về WAIT (<IndicatorSymbol id="Q_X" /> &lt; 0.4)
                </span>
              )}
            </div>
            <div>
              <span className="text-[11px] text-slate-500 inline-flex items-baseline gap-1">
                <span>Promotion</span>
                <IndicatorSymbol id="PS" />
              </span>
              <span className="text-base font-semibold font-mono text-slate-900 tabular-nums block">
                {sv.ps.toFixed(1)}<span className="text-xs text-slate-400 font-normal">/100</span>
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 inline-flex items-baseline gap-1">
                <span>Risk-Energy</span>
                <IndicatorSymbol id="HAMILTONIAN" />
              </span>
              <span className={`text-base font-semibold font-mono tabular-nums block ${hClass}`}>
                {sv.hamiltonian.toFixed(3)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 inline-flex items-baseline gap-1">
                <span>Stability</span>
                <IndicatorSymbol id="KAPPA" />
              </span>
              <span className="text-base font-semibold font-mono text-slate-900 tabular-nums block">
                {sv.kappa.toFixed(3)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">
                <IndicatorSymbol id="CONF" />
              </span>
              <span className="text-base font-semibold font-mono text-slate-900 tabular-nums block">
                {(sv.confidence * 100).toFixed(0)}%
              </span>
            </div>
          </div>

          {/* Seamless Plain-Language Summary */}
          <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-100 rounded-xl px-4 py-3">
            Thị trường {narrative.marketPart}, riêng <strong className="font-semibold text-slate-900">{asset.symbol}</strong> {narrative.assetPart} nên ưu tiên <strong className={`font-semibold font-mono ${policyTone.textClass}`}>{narrative.actionLabel}</strong> {narrative.sizingPart}.
          </p>

          {/* Detailed Blocks Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
            {/* Block 2.1 Position & Risk */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Vị trí & Rủi ro ({sv.windowLabel})
              </h3>
              <MetricRow label={<IndicatorSymbol id="X_RANGE" />} note={`vị trí biên · ${sv.xBin}`} value={sv.x.toFixed(3)} />
              <MetricRow
                label={<><IndicatorSymbol id="GAMMA" /><span className="text-slate-300">/</span><IndicatorSymbol id="GAMMA_STAR" /></>}
                note={`vol ${(sv.volAnn * 100).toFixed(1)}% · ${sv.gammaBin}`}
                value={`${sv.gamma.toFixed(2)} / ${sv.gammaStar.toFixed(2)}`}
              />
              <MetricRow label={<IndicatorSymbol id="DD" />} note={`từ đỉnh ${formatPriceUsd(sv.peakRef)}`} value={`${(sv.dd * 100).toFixed(2)}%`} />
              <MetricRow
                label={<IndicatorSymbol id="RANGE_LH" />}
                note="vùng quan sát"
                value={`${formatPriceUsd(sv.lowRef)} – ${formatPriceUsd(sv.highRef)}`}
              />
            </div>

            {/* Block 2.2 Momentum & Trend */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Momentum & Xu hướng
              </h3>
              <MetricRow
                label={<><IndicatorSymbol id="M_DIR" /><span className="text-slate-300">/</span><IndicatorSymbol id="M_MAG" /></>}
                note={sv.r20 !== null ? `r20 ${formatSigned(sv.r20 * 100, 1)}%` : 'proxy 24h'}
                value={`${formatSigned(sv.mDir, 2)} / ${sv.m.toFixed(2)}`}
              />
              <MetricRow
                label={<IndicatorSymbol id="RSI_STAR" />}
                note={sv.rsi14 !== null ? `RSI ${sv.rsi14.toFixed(1)}` : 'proxy'}
                value={sv.rsiStar.toFixed(2)}
              />
              <MetricRow
                label={<IndicatorSymbol id="ADX_STAR" />}
                note={sv.adx14 !== null ? `ADX ${sv.adx14.toFixed(1)}` : 'proxy'}
                value={sv.adxStar.toFixed(2)}
              />
              <MetricRow label={<IndicatorSymbol id="ER" />} note="Kaufman n=10" value={sv.er.toFixed(2)} />
              <MetricRow
                label={<IndicatorSymbol id="TREND_T" />}
                note={`trend dài · ${sv.tBin}`}
                value={formatSigned(sv.t, 2)}
              />
            </div>

            {/* Block 2.3 & 2.4 Execution & Dynamics */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Khớp lệnh, Biên & Động lực
              </h3>
              <MetricRow label={<IndicatorSymbol id="LQ" />} note="log volume 24h" value={sv.lq.toFixed(3)} />
              <MetricRow
                label={<IndicatorSymbol id="SPREAD_S" />}
                note={`spread ${(sv.spread * 10000).toFixed(1)} bps`}
                value={sv.s.toFixed(3)}
              />
              <MetricRow
                label={<><IndicatorSymbol id="BP" /><span className="text-slate-300">/</span><IndicatorSymbol id="BP_DIR" /></>}
                note="áp lực biên"
                value={`${sv.bp.toFixed(2)} / ${formatSigned(sv.bpDir, 2)}`}
              />
              <MetricRow
                label={<><IndicatorSymbol id="CONVERGENCE_C" /><span className="text-slate-300">/</span><IndicatorSymbol id="EXPANSION_E" /></>}
                note={`hội tụ (${sv.cBin}) · giãn nở (${sv.eBin})`}
                value={`${sv.c.toFixed(2)} / ${sv.e.toFixed(2)}`}
              />
              <MetricRow
                label={<IndicatorSymbol id="SHOCK_J" />}
                note={`shock · ${sv.jBin}`}
                value={sv.j.toFixed(2)}
                valueClass={sv.j > 0.6 ? 'text-rose-700' : 'text-slate-900'}
              />
              <MetricRow label={<IndicatorSymbol id="S_V" />} note="khả năng chịu đựng" value={sv.sv.toFixed(3)} />
            </div>

            {/* Block 3 & 4 Capital Flow & Quality */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Capital Flow & Chất lượng
              </h3>
              <MetricRow
                label={<IndicatorSymbol id="F_ASSET" />}
                note="dòng vốn suy luận"
                value={formatSigned(sv.fAsset, 3)}
                valueClass={fAssetClass}
              />
              <MetricRow
                label={<IndicatorSymbol id="F_REL" />}
                note={<>so với <IndicatorSymbol id="F_MKT" /></>}
                value={formatSigned(sv.fRel, 3)}
                valueClass={fRelClass}
              />
              <MetricRow
                label={<IndicatorSymbol id="TURNOVER" />}
                note={<>cường độ (= <IndicatorSymbol id="LQ" />)</>}
                value={sv.turnover.toFixed(3)}
              />
              <MetricRow
                label={<><IndicatorSymbol id="F_IMPACT" /><span className="text-slate-300">/</span><IndicatorSymbol id="F_RISK" /></>}
                note="spread · flow×shock"
                value={`${sv.fImpact.toFixed(2)} / ${sv.fRisk.toFixed(2)}`}
              />
              <MetricRow
                label={<><IndicatorSymbol id="KAPPA_STATE" /><span className="text-slate-300">/</span><IndicatorSymbol id="KAPPA_F" /></>}
                note="vận tốc · cấu trúc flow"
                value={`${sv.kState.toFixed(2)} / ${sv.kF.toFixed(2)}`}
              />
              <MetricRow
                label={<><IndicatorSymbol id="Q_STATE" /><span className="text-slate-300">/</span><IndicatorSymbol id="Q_X" /></>}
                note={<><IndicatorSymbol id="Q_F" /> {sv.qF.toFixed(2)}</>}
                value={`${sv.qState.toFixed(2)} / ${sv.qX.toFixed(2)}`}
              />
            </div>
          </div>

          {(asset.summary || asset.megaLpRole || asset.a2aRole || asset.r2rRole || asset.contractRaw) && (
            <div className="pt-5 border-t border-slate-100 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Hồ sơ kiến trúc (The Second Economy)
                </h3>
                {asset.layer && (
                  <span className="text-[11px] font-mono text-slate-500">{asset.layer}</span>
                )}
              </div>

              {asset.summary && (
                <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                  {asset.summary}
                </p>
              )}

              {(asset.contractRaw || asset.devAddress) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] font-mono bg-slate-50 border border-slate-100 rounded-xl p-3">
                  {asset.contractRaw && (
                    <div className="min-w-0">
                      <span className="text-slate-400 block font-sans font-medium mb-0.5">Địa chỉ hợp đồng</span>
                      <span className="text-slate-800 break-all">{asset.contractRaw}</span>
                    </div>
                  )}
                  {asset.devAddress && (
                    <div className="min-w-0">
                      <span className="text-slate-400 block font-sans font-medium mb-0.5">Địa chỉ nhà phát triển</span>
                      <span className="text-slate-800 break-all">{asset.devAddress}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
                {asset.megaLpRole && (
                  <div>
                    <span className="font-semibold text-slate-800 block mb-1">Mega Liquidity Pool</span>
                    <p className="text-slate-600">{asset.megaLpRole}</p>
                  </div>
                )}
                {asset.a2aRole && (
                  <div>
                    <span className="font-semibold text-slate-800 block mb-1">A2A Economy</span>
                    <p className="text-slate-600">{asset.a2aRole}</p>
                  </div>
                )}
                {asset.r2rRole && (
                  <div>
                    <span className="font-semibold text-slate-800 block mb-1">R2R Economy</span>
                    <p className="text-slate-600">{asset.r2rRole}</p>
                  </div>
                )}
              </div>

              {asset.referenceUrls && asset.referenceUrls.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px]">
                  <span className="text-slate-400 font-medium">Nguồn tham chiếu:</span>
                  {asset.referenceUrls.map((url) => {
                    let host = url;
                    try {
                      host = new URL(url).hostname.replace(/^www\./, '');
                    } catch {
                      // keep raw
                    }
                    return (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 underline underline-offset-2"
                      >
                        <span>{host}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
            Ghi chú: Áp dụng bộ công thức State Vector V1.1 (engineering defaults, chưa hiệu chỉnh thống kê). Bảng tổng hợp tài sản chỉ nhằm đánh giá mức độ tương thích kiến trúc kỹ thuật và vận hành, không phải lời khuyên đầu tư tài chính.
          </p>
        </div>
      </div>
    </div>
  );
}
