import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { MarketSnapshot, PolicyMode } from '../types/asset';
import { formatSigned, getPolicyTone, getRegimeTone } from '../utils/stateVector';
import { buildMarketNarrative } from '../utils/narrative';

interface MarketSnapshotPanelProps {
  snapshot: MarketSnapshot;
}

export function MarketSnapshotPanel({ snapshot }: MarketSnapshotPanelProps) {
  const [expanded, setExpanded] = useState(false);

  const regimeTone = getRegimeTone(snapshot.regime);
  const domPolicyTone = getPolicyTone(snapshot.dominantPolicy);
  const narrative = buildMarketNarrative(snapshot);
  const fMktColor =
    snapshot.fMkt > 0.03
      ? 'text-emerald-700'
      : snapshot.fMkt < -0.03
        ? 'text-rose-700'
        : 'text-slate-700';

  const activePolicies = (Object.entries(snapshot.policyCounts) as [PolicyMode, number][])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  return (
    <section
      aria-label="Chỉ số tổng quan thị trường"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      {/* Main Compact Snapshot Grid */}
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Regime & Dominant Policy Anchor */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 shrink-0">
          <div>
            <span className="text-[11px] font-medium text-slate-500 block">Trạng thái thị trường</span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className={`text-sm font-semibold font-mono ${regimeTone.textClass}`}>
                {snapshot.regime}
              </span>
              <span className="text-xs text-slate-500">· {regimeTone.viLabel}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-slate-200 hidden sm:block" aria-hidden="true" />

          <div>
            <span className="text-[11px] font-medium text-slate-500 block">Policy nổi trội</span>
            <span className={`text-sm font-semibold font-mono mt-0.5 block ${domPolicyTone.textClass}`}>
              {snapshot.dominantPolicy}
            </span>
          </div>
        </div>

        {/* Core State Vector V1.1 Market Indices */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-x-5 gap-y-3 flex-grow lg:max-w-3xl">
          <div>
            <span className="text-[11px] text-slate-500 block" title="Dòng vốn suy luận trung bình [-1, 1]">
              F_mkt
            </span>
            <span className={`text-sm font-semibold font-mono tabular-nums ${fMktColor}`}>
              {formatSigned(snapshot.fMkt, 2)}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 block" title="Entropy phân tán / mức tập trung dòng vốn dương">
              H_F · F_conc
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.hF.toFixed(2)}
              <span className="text-slate-400 font-normal"> / {snapshot.fConc.toFixed(2)}</span>
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 block" title="Cường độ thanh khoản TB (mean LQ)">
              Turnover̄
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.turnoverAvg.toFixed(2)}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 block" title="Độ ổn định tổng hợp κ̄ (κ_alloc)">
              κ̄ · κ_alloc
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.kappaAvg.toFixed(2)}
              <span className="text-slate-400 font-normal"> / {snapshot.kAlloc.toFixed(2)}</span>
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 block" title="Năng lượng rủi ro TB ℋ̄ & gia tốc Δℋ">
              ℋ̄ · Δℋ
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.hamiltonianAvg.toFixed(2)}
              <span className="text-slate-400 font-normal"> ({formatSigned(snapshot.deltaHAvg, 2)})</span>
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 block" title="Điểm ưu tiên trung bình PS [0..100] & chất lượng Q_F">
              PS̄ · Q_F
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.psAvg.toFixed(0)}
              <span className="text-slate-400 font-normal"> · {snapshot.qF.toFixed(2)}</span>
            </span>
          </div>
        </div>

        {/* Expand toggle for detailed quality & policy breakdown */}
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="self-start lg:self-center inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer py-1"
        >
          <span>{expanded ? 'Thu gọn' : 'Chi tiết'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Cohesive Plain-Language Market Summary Sentence */}
      <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/40">
        <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
          {narrative.fullText}
        </p>
      </div>

      {/* Expandable Secondary Breakdown (Quality Q_F components, Breadth, Policy Distribution) */}
      {expanded && (
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/70 grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
          <div className="space-y-1.5">
            <span className="font-semibold text-slate-700 block">Chất lượng dòng vốn (Q_F)</span>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums text-slate-600">
              <span>Q_coverage: <strong className="text-slate-900">{snapshot.qCoverage.toFixed(2)}</strong></span>
              <span>Q_freshness: <strong className="text-slate-900">{snapshot.qFreshness.toFixed(2)}</strong></span>
              <span>Q_consistency: <strong className="text-slate-900">{snapshot.qConsistency.toFixed(2)}</strong></span>
              <span>Q_source: <strong className="text-slate-900">{snapshot.qSource.toFixed(2)}</strong></span>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Dữ liệu lịch sử sâu (≥20 nến ngày): {snapshot.deepCount}/{snapshot.universeCount} mã.
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="font-semibold text-slate-700 block">Độ rộng thị trường (24H)</span>
            <div className="flex items-center gap-4 font-mono tabular-nums">
              <span className="text-rose-700">Giảm: <strong>{snapshot.breadthDown}</strong></span>
              <span className="text-slate-600">Giữ: <strong>{snapshot.breadthFlat}</strong></span>
              <span className="text-emerald-700">Tăng: <strong>{snapshot.breadthUp}</strong></span>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Suy luận từ giá, khối lượng và spread công khai (không phải dữ liệu lệnh nội bộ hay dự báo giá).
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="font-semibold text-slate-700 block">Phân bổ Policy</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
              {activePolicies.map(([mode, count]) => {
                const tone = getPolicyTone(mode);
                return (
                  <span key={mode} className={tone.textClass}>
                    {mode}: <strong className="text-slate-900">{count}</strong>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
