import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { MarketSnapshot, PolicyMode } from '../types/asset';
import { formatSigned, getPolicyTone, getRegimeTone } from '../utils/stateVector';
import { buildMarketNarrative } from '../utils/narrative';
import { IndicatorSymbol } from './MathFormula';

interface MarketSnapshotPanelProps {
  snapshot: MarketSnapshot;
  onOpenGuide?: () => void;
}

export function MarketSnapshotPanel({ snapshot, onOpenGuide }: MarketSnapshotPanelProps) {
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
            <span className="text-[11px] text-slate-500 block">
              <IndicatorSymbol id="F_MKT" />
            </span>
            <span className={`text-sm font-semibold font-mono tabular-nums ${fMktColor}`}>
              {formatSigned(snapshot.fMkt, 2)}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-baseline gap-1">
              <IndicatorSymbol id="H_F" />
              <span aria-hidden="true" className="text-slate-300">·</span>
              <IndicatorSymbol id="F_CONC" />
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.hF.toFixed(2)}
              <span className="text-slate-400 font-normal"> / {snapshot.fConc.toFixed(2)}</span>
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 block">
              <IndicatorSymbol id="TURNOVER_BAR" />
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.turnoverAvg.toFixed(2)}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-baseline gap-1">
              <IndicatorSymbol id="KAPPA_BAR" />
              <span aria-hidden="true" className="text-slate-300">·</span>
              <IndicatorSymbol id="KAPPA_ALLOC" />
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.kappaAvg.toFixed(2)}
              <span className="text-slate-400 font-normal"> / {snapshot.kAlloc.toFixed(2)}</span>
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-baseline gap-1">
              <IndicatorSymbol id="HAMILTONIAN_BAR" />
              <span aria-hidden="true" className="text-slate-300">·</span>
              <IndicatorSymbol id="DELTA_H" />
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.hamiltonianAvg.toFixed(2)}
              <span className="text-slate-400 font-normal"> ({formatSigned(snapshot.deltaHAvg, 2)})</span>
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-baseline gap-1">
              <IndicatorSymbol id="PS_BAR" />
              <span aria-hidden="true" className="text-slate-300">·</span>
              <IndicatorSymbol id="Q_F" />
            </span>
            <span className="text-sm font-semibold font-mono text-slate-900 tabular-nums">
              {snapshot.psAvg.toFixed(0)}
              <span className="text-slate-400 font-normal"> · {snapshot.qF.toFixed(2)}</span>
            </span>
          </div>
        </div>

        {/* Actions: Guide button + Expand toggle */}
        <div className="self-start lg:self-center flex items-center gap-2 shrink-0">
          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              title="Giải thích chỉ số & công thức KaTeX"
              aria-label="Mở giải thích chỉ số và công thức KaTeX"
              className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer py-1"
          >
            <span>{expanded ? 'Thu gọn' : 'Chi tiết'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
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
            <span className="font-semibold text-slate-700 inline-flex items-baseline gap-1">
              <span>Chất lượng dòng vốn</span>
              <span>(</span>
              <IndicatorSymbol id="Q_F" />
              <span>)</span>
            </span>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums text-slate-600">
              <span><IndicatorSymbol id="Q_COVERAGE" />: <strong className="text-slate-900">{snapshot.qCoverage.toFixed(2)}</strong></span>
              <span><IndicatorSymbol id="Q_FRESHNESS" />: <strong className="text-slate-900">{snapshot.qFreshness.toFixed(2)}</strong></span>
              <span><IndicatorSymbol id="Q_CONSISTENCY" />: <strong className="text-slate-900">{snapshot.qConsistency.toFixed(2)}</strong></span>
              <span><IndicatorSymbol id="Q_SOURCE" />: <strong className="text-slate-900">{snapshot.qSource.toFixed(2)}</strong></span>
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
