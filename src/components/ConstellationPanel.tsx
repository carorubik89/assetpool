import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Orbit,
  PanelRightClose,
  RefreshCw,
  X,
} from 'lucide-react';
import { AssetCategory } from '../types/asset';
import { ResolvedConstellationTrajectory } from '../types/trajectory';
import {
  FORECAST_FORMULAS_TEX,
  TrajectoryForecastResult,
} from '../utils/trajectoryForecast';
import { SphereNode } from '../utils/geometryCoords';
import { copyToClipboard, formatChangePercent } from '../utils/formatters';
import { IndicatorSymbol, MathFormula } from './MathFormula';

export type ClusterScope = 'ALL' | AssetCategory;

export interface ClusterScopeOption {
  scope: ClusterScope;
  label: string;
  count: number;
  dotColor: string;
}

export interface ConstellationPanelProps {
  nodes: SphereNode[];
  trajectory: ResolvedConstellationTrajectory;
  forecast?: TrajectoryForecastResult;
  scope?: ClusterScope;
  availableScopes?: ClusterScopeOption[];
  onScopeChange?: (scope: ClusterScope) => void;
  isSyncingWeekly: boolean;
  onCollapse: () => void;
  onClose: () => void;
  onSelectAsset: (assetId: string) => void;
  onRefreshWeekly: () => void;
  onOpenGuide?: () => void;
}

function formatWeekDate(ts: number): string {
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

function signed(val: number, digits = 0): string {
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${val.toFixed(digits)}`;
}

const CATEGORY_ORDER: AssetCategory[] = [
  AssetCategory.CRYPTO,
  AssetCategory.DEFI,
  AssetCategory.TRADFI,
];

export function ConstellationPanel({
  nodes,
  trajectory,
  forecast,
  scope = 'ALL',
  availableScopes = [],
  onScopeChange,
  isSyncingWeekly,
  onCollapse,
  onClose,
  onSelectAsset,
  onRefreshWeekly,
  onOpenGuide,
}: ConstellationPanelProps) {
  const [copied, setCopied] = useState(false);

  const scopeTitle =
    scope === 'ALL'
      ? 'Quỹ đạo chùm sao'
      : scope === AssetCategory.CRYPTO
      ? 'Cụm sao Crypto'
      : scope === AssetCategory.DEFI
      ? 'Cụm sao DeFi'
      : 'Cụm sao TradFi';

  const scopeAccentBorder =
    scope === AssetCategory.CRYPTO
      ? 'border-sky-400/45'
      : scope === AssetCategory.DEFI
      ? 'border-violet-400/45'
      : scope === AssetCategory.TRADFI
      ? 'border-teal-400/45'
      : 'border-amber-400/35';

  const scopeIconColor =
    scope === AssetCategory.CRYPTO
      ? 'text-sky-300'
      : scope === AssetCategory.DEFI
      ? 'text-violet-300'
      : scope === AssetCategory.TRADFI
      ? 'text-teal-300'
      : 'text-amber-300';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCollapse();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCollapse]);

  const latest = trajectory.points[trajectory.points.length - 1];

  const categoryCenters = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => {
      const list = nodes.filter((n) => n.asset.category === cat);
      if (list.length === 0) return null;
      const n = list.length;
      const avgX = Math.round(list.reduce((s, x) => s + x.col, 0) / n);
      const avgY = Math.round(list.reduce((s, x) => s + x.layer, 0) / n);
      const avgZ = Math.round(list.reduce((s, x) => s + x.row, 0) / n);
      const avgPs = list.reduce((s, x) => s + x.asset.sv.ps, 0) / n;
      return { category: cat, count: n, avgX, avgY, avgZ, avgPs };
    }).filter((item): item is NonNullable<typeof item> => item !== null);
  }, [nodes]);

  const { leaders, laggards } = useMemo(() => {
    const sorted = [...nodes].sort((a, b) => b.asset.sv.ps - a.asset.sv.ps);
    return {
      leaders: sorted.slice(0, 3),
      laggards: sorted.slice(-3).reverse(),
    };
  }, [nodes]);

  const avgPctInRange =
    trajectory.maxY > trajectory.minY
      ? Math.max(
          0,
          Math.min(
            100,
            ((trajectory.avgY - trajectory.minY) / (trajectory.maxY - trajectory.minY)) * 100
          )
        )
      : 50;

  const toneTextClass = (tone: ResolvedConstellationTrajectory['trendTone']) =>
    tone === 'up'
      ? 'text-emerald-400'
      : tone === 'down'
      ? 'text-rose-400'
      : tone === 'volatile'
      ? 'text-amber-300'
      : 'text-slate-300';

  const recentPoints = [...trajectory.points].reverse().slice(0, 10);

  const handleCopyReport = async () => {
    const catLines = categoryCenters
      .map(
        (c) =>
          `  - ${c.category} (${c.count} mã): Tâm [${c.avgX}, ${c.avgY}, ${c.avgZ}] | PS TB: ${c.avgPs.toFixed(1)}`
      )
      .join('\n');

    const leaderLines = leaders
      .map(
        (n) =>
          `  - ${n.asset.symbol}: PS ${n.asset.sv.ps.toFixed(1)} | Ô [${n.col},${n.layer},${n.row}] | ${formatChangePercent(n.asset.change24h)}`
      )
      .join('\n');

    const laggardLines = laggards
      .map(
        (n) =>
          `  - ${n.asset.symbol}: PS ${n.asset.sv.ps.toFixed(1)} | Ô [${n.col},${n.layer},${n.row}] | ${formatChangePercent(n.asset.change24h)}`
      )
      .join('\n');

    const logLines = [...trajectory.points]
      .reverse()
      .slice(0, 16)
      .map(
        (pt) =>
          `  - ${formatWeekDate(pt.t)} (${pt.contributingCount} mã) | Tâm [${pt.col},${pt.layer},${pt.row}] | PS TB: ${pt.avgPs.toFixed(1)} | R: ${pt.spreadRadius.toFixed(1)} | κ: ${pt.avgKappa.toFixed(2)}`
      )
      .join('\n');

    const report = [
      `=== PHÂN TÍCH ${scopeTitle.toUpperCase()} 3D (${nodes.length} TINH CẦU) ===`,
      `Tâm hiện tại (khối Rubik 256³): Ô [X=${latest.col}, Y=${latest.layer}, Z=${latest.row}]`,
      `Xu hướng chung: ${trajectory.trendLabel}`,
      `Độ tụ không gian: ${trajectory.cohesionLabel} (Bán kính phân tán R=${latest.spreadRadius.toFixed(1)} ô)`,
      ``,
      `1. TỔNG HỢP VỊ TRÍ & HÀNH LANG LỊCH SỬ`,
      `- ${trajectory.synthesisSentence}`,
      `- Hành lang tầng Y: ${trajectory.minY} → ${trajectory.maxY} (TB: ${trajectory.avgY.toFixed(0)}, vị thế hiện tại: ${trajectory.yPercentilePct.toFixed(0)}%)`,
      `- Biến thiên toàn kỳ (${trajectory.points.length} tuần): ΔX=${signed(trajectory.deltaX)}, ΔY=${signed(trajectory.deltaY)}, ΔZ=${signed(trajectory.deltaZ)}, ΔPS=${signed(trajectory.deltaPs, 1)}, ΔR=${signed(trajectory.deltaSpread, 1)} ô`,
      `- Quãng đường dịch chuyển tích lũy: ${trajectory.totalDistance.toFixed(1)} ô`,
      ``,
      `2. CHỈ SỐ VĨ MÔ TRUNG BÌNH ${scope === 'ALL' ? 'CHÙM SAO' : 'CỤM SAO'}`,
      `- PS TB: ${latest.avgPs.toFixed(1)} | κ TB: ${latest.avgKappa.toFixed(3)} | ℋ TB: ${latest.avgHamiltonian.toFixed(3)} | S_v TB: ${latest.avgSv.toFixed(3)}`,
      `- Dòng vốn F_mkt: ${signed(latest.avgFAsset, 3)} | Động lượng M_dir TB: ${signed(latest.avgMDir, 3)} | Tỉ lệ tăng: ${latest.pctUp.toFixed(0)}%`,
      ``,
      `3. TÂM CÁC PHÂN CỤM`,
      catLines,
      ``,
      `4. NHÓM DẪN DẮT (TOP 3 PS)`,
      leaderLines,
      ``,
      `5. NHÓM TỤT LẠI (BOT 3 PS)`,
      laggardLines,
      ``,
      `6. NHẬT KÝ TÂM ${scope === 'ALL' ? 'CHÙM SAO' : 'CỤM SAO'} (NẾN TUẦN 1W)`,
      logLines,
      ...(forecast
        ? [
            ``,
            `7. DỰ BÁO ${scopeTitle.toUpperCase()} +12 TUẦN (ĐỘNG HỌC GIẢM CHẤN + STATE VECTOR)`,
            `- Mục tiêu +12T: Tâm [${forecast.target.col}, ${forecast.target.layer}, ${forecast.target.row}] | ΔX=${signed(forecast.deltaX)}, ΔY=${signed(forecast.deltaY)}, ΔZ=${signed(forecast.deltaZ)}`,
            `- PS TB dự báo +12T: ${forecast.target.ps.toFixed(1)} (${signed(forecast.deltaPs, 1)}) | Bán kính R dự báo: ${(forecast.target.spreadRadius ?? 0).toFixed(1)} ô (${signed(forecast.deltaSpread ?? 0, 1)})`,
            `- Độ tin cậy: ${forecast.confidencePct}% | Sai số σ₁₂: ±${forecast.target.sigmaCells.toFixed(1)} ô | φ=${forecast.phi.toFixed(2)}`,
            `- Xu hướng dự báo: ${forecast.trendLabel}`,
          ]
        : []),
      ``,
      `Câu hỏi gợi ý cho AI: Dựa vào quỹ đạo dịch chuyển tâm ${scope === 'ALL' ? 'chùm sao' : scopeTitle.toLowerCase()}, dự báo +12 tuần, mức độ hội tụ/phân hóa (R), hãy đánh giá nhóm đang ở pha nào của chu kỳ và mã nào đang kéo tâm lên hoặc xuống?`,
    ].join('\n');

    const ok = await copyToClipboard(report);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <aside
      aria-label={`Bảng thông tin ${scopeTitle}`}
      className={`absolute top-4 right-4 bottom-4 z-30 w-[calc(100%-2rem)] sm:w-[356px] rounded-2xl bg-[#070c16]/96 border ${scopeAccentBorder} text-slate-100 flex flex-col overflow-hidden shadow-2xl`}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 space-y-2.5 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Orbit className={`w-4 h-4 shrink-0 ${scopeIconColor}`} />
              <h3 className="text-sm font-bold tracking-tight text-slate-50 truncate">
                {scopeTitle}
              </h3>
            </div>
            <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
              {nodes.length} tinh cầu · Tâm [{latest.col}, {latest.layer}, {latest.row}]
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              title={`Sao chép toàn bộ báo cáo ${scopeTitle.toLowerCase()} để hỏi AI`}
              aria-label={`Sao chép báo cáo ${scopeTitle}`}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                copied
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : 'bg-slate-800/80 border-slate-700/80 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onCollapse}
              title="Tạm đóng bảng để xem toàn cảnh quỹ đạo 3D"
              aria-label="Tạm đóng bảng thông tin"
              className="px-2 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <PanelRightClose className={`w-3.5 h-3.5 ${scopeIconColor}`} />
              <span>Tạm đóng</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng bảng thông tin"
              title="Đóng bảng thông tin"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scope switcher tabs: Toàn chùm sao / Crypto / DeFi / TradFi */}
        {availableScopes.length > 1 && onScopeChange && (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {availableScopes.map((opt) => {
              const active = scope === opt.scope;
              return (
                <button
                  key={opt.scope}
                  type="button"
                  onClick={() => onScopeChange(opt.scope)}
                  className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800 border-slate-500 text-white'
                      : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: opt.dotColor }}
                  />
                  <span>{opt.label}</span>
                  <span className="font-mono text-[9.5px] text-slate-400 tabular-nums">
                    {opt.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4 text-xs">
        {/* Main Synthesis Card */}
        <section className="rounded-xl bg-[#0c1424] border border-amber-400/25 p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-amber-300/90 font-semibold">
                Tâm chùm sao đang đi đâu?
              </span>
              <p className={`text-xs font-semibold mt-0.5 ${toneTextClass(trajectory.trendTone)}`}>
                {trajectory.trendLabel}
              </p>
            </div>
            <span className="shrink-0 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-slate-300">
              {trajectory.points.length}T
            </span>
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            {trajectory.synthesisSentence}
          </p>

          {/* Y-Axis Corridor Bar */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
              <span>Đáy Y: {trajectory.minY}</span>
              <span className="text-amber-300">{trajectory.zoneLabel}</span>
              <span>Đỉnh Y: {trajectory.maxY}</span>
            </div>
            <div className="relative h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-rose-500/70 via-amber-400/80 to-emerald-400/85"
                style={{ width: `${Math.max(4, trajectory.yPercentilePct)}%` }}
              />
              <div
                title={`Trung bình lịch sử Y = ${trajectory.avgY.toFixed(0)}`}
                className="absolute top-0 bottom-0 w-[2px] bg-slate-200/85"
                style={{ left: `${avgPctInRange}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
              <span>TB lịch sử: {trajectory.avgY.toFixed(0)}</span>
              <span>Vị thế: {trajectory.yPercentilePct.toFixed(0)}%</span>
            </div>
          </div>

          {/* Delta Strip */}
          <div className="grid grid-cols-5 gap-1.5 pt-1.5 border-t border-slate-800/90 font-mono text-[10px] tabular-nums text-center">
            <div className="rounded-lg bg-slate-900/80 py-1 px-1">
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_X" />
              </span>
              <span className="text-slate-200">{signed(trajectory.deltaX)}</span>
            </div>
            <div className="rounded-lg bg-slate-900/80 py-1 px-1">
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_Y" />
              </span>
              <span className={trajectory.deltaY >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {signed(trajectory.deltaY)}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/80 py-1 px-1">
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_Z" />
              </span>
              <span className="text-slate-200">{signed(trajectory.deltaZ)}</span>
            </div>
            <div className="rounded-lg bg-slate-900/80 py-1 px-1">
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_PS" />
              </span>
              <span className={trajectory.deltaPs >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {signed(trajectory.deltaPs, 1)}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/80 py-1 px-1">
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_R" />
              </span>
              <span className="text-amber-300">{signed(trajectory.deltaSpread, 1)}</span>
            </div>
          </div>
        </section>

        {/* Average Metrics & Dispersion */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Chỉ số trung bình & Độ tụ
            </h4>
            <span className="text-[10px] font-mono text-amber-300">{trajectory.cohesionLabel}</span>
          </div>
          <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
            <div className="rounded-lg bg-[#0b1320] border border-slate-800 px-2.5 py-2">
              <span className="block text-[9px] uppercase text-slate-400">
                <IndicatorSymbol id="PS_BAR" />
              </span>
              <span className="text-xs font-semibold text-slate-100">{latest.avgPs.toFixed(1)}</span>
            </div>
            <div className="rounded-lg bg-[#0b1320] border border-slate-800 px-2.5 py-2">
              <span className="block text-[9px] uppercase text-slate-400">
                Bán kính <IndicatorSymbol id="R_SPREAD" />
              </span>
              <span className="text-xs font-semibold text-amber-300">{latest.spreadRadius.toFixed(1)}</span>
            </div>
            <div className="rounded-lg bg-[#0b1320] border border-slate-800 px-2.5 py-2">
              <span className="block text-[9px] text-slate-400 inline-flex items-baseline gap-1">
                <IndicatorSymbol id="KAPPA" />
                <span>/</span>
                <IndicatorSymbol id="HAMILTONIAN" />
                <span>TB</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-200 block">
                {latest.avgKappa.toFixed(2)} / {latest.avgHamiltonian.toFixed(2)}
              </span>
            </div>
            <div className="rounded-lg bg-[#0b1320] border border-slate-800 px-2.5 py-2">
              <span className="block text-[9px] text-slate-400">
                <IndicatorSymbol id="F_MKT" />
              </span>
              <span className={latest.avgFAsset >= 0 ? 'text-xs font-semibold text-emerald-400' : 'text-xs font-semibold text-rose-400'}>
                {signed(latest.avgFAsset, 2)}
              </span>
            </div>
            <div className="rounded-lg bg-[#0b1320] border border-slate-800 px-2.5 py-2">
              <span className="block text-[9px] text-slate-400">
                <IndicatorSymbol id="M_DIR" suffix=" TB" />
              </span>
              <span className={latest.avgMDir >= 0 ? 'text-xs font-semibold text-emerald-400' : 'text-xs font-semibold text-rose-400'}>
                {signed(latest.avgMDir, 2)}
              </span>
            </div>
            <div
              title="Phần trăm tinh cầu đang có giá dương trong kỳ."
              className="rounded-lg bg-[#0b1320] border border-slate-800 px-2.5 py-2"
            >
              <span className="block text-[9px] uppercase text-slate-400">Tỷ lệ tăng</span>
              <span className="text-xs font-semibold text-slate-100">{latest.pctUp.toFixed(0)}%</span>
            </div>
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            <IndicatorSymbol id="R_SPREAD" className="text-amber-300" /> lớn cho thấy các tinh cầu phân tán rộng; <IndicatorSymbol id="KAPPA" className="text-sky-300" /> thấp đi kèm <IndicatorSymbol id="HAMILTONIAN" className="text-rose-300" /> cao cảnh báo cụm đang mong manh.
          </p>
        </section>

        {/* Sub-Cluster Centers */}
        <section className="space-y-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Tâm các phân cụm hiện tại
          </h4>
          <div className="space-y-1.5">
            {categoryCenters.map((c) => {
              const dotColor =
                c.category === AssetCategory.CRYPTO
                  ? '#38bdf8'
                  : c.category === AssetCategory.DEFI
                  ? '#a78bfa'
                  : '#2dd4bf';
              return (
                <div
                  key={c.category}
                  className="flex items-center justify-between rounded-lg bg-[#0b1320] border border-slate-800 px-3 py-2 font-mono text-[11px] tabular-nums"
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: dotColor }}
                    />
                    <span className="font-sans font-semibold text-slate-100">{c.category}</span>
                    <span className="text-[10px] text-slate-500">({c.count})</span>
                  </div>
                  <div className="text-slate-300">
                    [{c.avgX},{c.avgY},{c.avgZ}]
                    <span className="ml-2 text-amber-300">PS {c.avgPs.toFixed(1)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Leaders & Laggards */}
        <section className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              Dẫn dắt (PS)
            </h4>
            {leaders.map((n) => (
              <button
                key={n.asset.id}
                type="button"
                onClick={() => onSelectAsset(n.asset.id)}
                className="w-full text-left rounded-lg bg-[#0b1320] hover:bg-slate-800/90 border border-slate-800 px-2.5 py-1.5 font-mono text-[11px] flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="font-sans font-semibold text-slate-100">{n.asset.symbol}</span>
                <span className="text-emerald-400 tabular-nums">{n.asset.sv.ps.toFixed(1)}</span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-rose-400">
              Tụt lại (PS)
            </h4>
            {laggards.map((n) => (
              <button
                key={n.asset.id}
                type="button"
                onClick={() => onSelectAsset(n.asset.id)}
                className="w-full text-left rounded-lg bg-[#0b1320] hover:bg-slate-800/90 border border-slate-800 px-2.5 py-1.5 font-mono text-[11px] flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="font-sans font-semibold text-slate-100">{n.asset.symbol}</span>
                <span className="text-rose-400 tabular-nums">{n.asset.sv.ps.toFixed(1)}</span>
              </button>
            ))}
          </div>
        </section>

        {/* +12W Constellation Forecast */}
        {forecast && (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-white inline-flex items-center gap-1.5">
                <span className="inline-block w-3 h-[3px] rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)]" />
                <span>Dự báo tâm +12 tuần</span>
              </h4>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 border border-white/30 text-white tabular-nums">
                Tin cậy {forecast.confidencePct}%
              </span>
            </div>

            <div className="rounded-xl bg-[#0b1320] border border-white/25 p-3 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className={`text-[11px] font-semibold ${
                    forecast.trendTone === 'up'
                      ? 'text-emerald-300'
                      : forecast.trendTone === 'down'
                      ? 'text-rose-300'
                      : 'text-slate-200'
                  }`}
                >
                  {forecast.trendLabel}
                </span>
                <span className="font-mono text-[10px] text-white tabular-nums shrink-0">
                  [{forecast.target.col}, {forecast.target.layer}, {forecast.target.row}]
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono tabular-nums">
                <div className="rounded bg-slate-900/90 px-1.5 py-1 border border-slate-800">
                  <span className="block text-[9px] text-slate-400">
                    <IndicatorSymbol id="DELTA_X" />
                  </span>
                  <span className="text-slate-100">{signed(forecast.deltaX)}</span>
                </div>
                <div className="rounded bg-slate-900/90 px-1.5 py-1 border border-slate-800">
                  <span className="block text-[9px] text-slate-400">
                    <IndicatorSymbol id="DELTA_Y" />
                  </span>
                  <span className={forecast.deltaY >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {signed(forecast.deltaY)}
                  </span>
                </div>
                <div className="rounded bg-slate-900/90 px-1.5 py-1 border border-slate-800">
                  <span className="block text-[9px] text-slate-400">
                    <IndicatorSymbol id="FORECAST_PS12" />
                  </span>
                  <span className={forecast.deltaPs >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {forecast.target.ps.toFixed(1)}
                  </span>
                </div>
                <div className="rounded bg-slate-900/90 px-1.5 py-1 border border-slate-800">
                  <span className="block text-[9px] text-slate-400">
                    <IndicatorSymbol id="FORECAST_R12" />
                  </span>
                  <span className="text-amber-300">
                    {(forecast.target.spreadRadius ?? 0).toFixed(1)}
                  </span>
                </div>
              </div>

              <div className="rounded bg-slate-950/80 border border-slate-800/90 px-2 py-1.5 space-y-1">
                <MathFormula
                  display
                  tex={FORECAST_FORMULAS_TEX.step}
                  className="text-slate-200 text-[9px] overflow-x-auto"
                />
                <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 tabular-nums">
                  <span>
                    <IndicatorSymbol id="FORECAST_PHI" />={forecast.phi.toFixed(2)}
                  </span>
                  <span>
                    <IndicatorSymbol id="FORECAST_SIGMA" />=±{forecast.target.sigmaCells.toFixed(1)} ô
                  </span>
                  <span>γ={forecast.gamma.toFixed(3)}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums">
                {[4, 8, 12].map((wk) => {
                  const st = forecast.steps.find((s) => s.weekOffset === wk);
                  if (!st) return null;
                  return (
                    <div
                      key={`cfc-wk-${wk}`}
                      className="rounded bg-slate-900/75 border border-slate-800/80 px-1.5 py-1 text-center"
                    >
                      <span className="block text-[9px] text-white/80">+{wk}T</span>
                      <span className="text-[9px] text-slate-300 block">
                        [{st.col},{st.layer},{st.row}]
                      </span>
                      <span className="text-[9px] text-amber-300">
                        R {(st.spreadRadius ?? 0).toFixed(1)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Weekly Centroid Log */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Nhật ký tâm tuần (1w)
            </h4>
            <button
              type="button"
              onClick={onRefreshWeekly}
              disabled={isSyncingWeekly}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[10px] text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncingWeekly ? 'animate-spin' : ''}`} />
              <span>Lấy 1w</span>
            </button>
          </div>
          <div className="rounded-lg bg-[#0b1320] border border-slate-800 overflow-hidden">
            <table className="w-full text-[10px] font-mono tabular-nums">
              <thead className="bg-slate-900/90 text-slate-500 border-b border-slate-800">
                <tr>
                  <th className="py-1.5 px-2 text-left font-medium">Tuần</th>
                  <th className="py-1.5 px-1.5 text-center font-medium">Tâm [X,Y,Z]</th>
                  <th className="py-1.5 px-1.5 text-right font-medium">PS</th>
                  <th className="py-1.5 px-2 text-right font-medium">R</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {recentPoints.map((pt, idx) => (
                  <tr
                    key={`${pt.t}-${idx}`}
                    className={idx === 0 ? 'bg-amber-400/10 text-amber-100' : 'text-slate-300'}
                  >
                    <td className="py-1.5 px-2 whitespace-nowrap">{formatWeekDate(pt.t)}</td>
                    <td className="py-1.5 px-1.5 text-center whitespace-nowrap">
                      [{pt.col},{pt.layer},{pt.row}]
                    </td>
                    <td className="py-1.5 px-1.5 text-right">{pt.avgPs.toFixed(1)}</td>
                    <td className="py-1.5 px-2 text-right text-amber-300">
                      {pt.spreadRadius.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Footer Action to Open KaTeX Guide Modal */}
      {onOpenGuide && (
        <div className="px-4 py-2.5 border-t border-slate-800 bg-[#050911] shrink-0 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-300" />
            <span>Giải thích chỉ số & công thức</span>
          </button>
        </div>
      )}
    </aside>
  );
}
