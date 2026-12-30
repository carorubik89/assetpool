import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  PanelRightClose,
  RefreshCw,
  X,
} from 'lucide-react';
import { ResolvedAssetTrajectory } from '../types/trajectory';
import {
  FORECAST_FORMULAS_TEX,
  TrajectoryForecastResult,
} from '../utils/trajectoryForecast';
import { IndicatorSymbol, MathFormula } from './MathFormula';
import {
  SphereNode,
  computeAssetBaseCoords,
  getCategoryAnchor,
} from '../utils/geometryCoords';
import {
  copyToClipboard,
  formatChangePercent,
  formatPriceUsd,
} from '../utils/formatters';
import { buildPositionTrajectoryInsight } from '../services/trajectoryService';

export interface NeighborCorrelation {
  node: SphereNode;
  distance: number;
  deltaPs: number;
  sameCategory: boolean;
}

export interface TrajectoryPanelProps {
  node: SphereNode;
  allNodes: SphereNode[];
  trajectory: ResolvedAssetTrajectory;
  forecast?: TrajectoryForecastResult;
  neighbors: NeighborCorrelation[];
  totalAssets: number;
  psRank: number;
  liqRank: number;
  marketAvgPs: number;
  marketFMkt: number;
  historyCount: number;
  syncNote: string | null;
  isSyncingWeekly: boolean;
  onCollapse: () => void;
  onClose: () => void;
  onSelectNeighbor: (assetId: string) => void;
  onOpenFullDetail: (assetId: string) => void;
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

export function TrajectoryPanel({
  node,
  allNodes,
  trajectory,
  forecast,
  neighbors,
  totalAssets,
  psRank,
  liqRank,
  marketAvgPs,
  marketFMkt,
  historyCount,
  syncNote,
  isSyncingWeekly,
  onCollapse,
  onClose,
  onSelectNeighbor,
  onOpenFullDetail,
  onRefreshWeekly,
  onOpenGuide,
}: TrajectoryPanelProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [node.asset.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCollapse();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCollapse]);

  const anchor = getCategoryAnchor(node.asset.category);
  const coordsExplain = computeAssetBaseCoords({
    id: node.asset.id,
    symbol: node.asset.symbol,
    category: node.asset.category,
    change24h: node.asset.change24h,
    ps: node.asset.sv.ps,
    kappa: node.asset.sv.kappa,
    mDir: node.asset.sv.mDir,
  });

  const insight = useMemo(
    () => buildPositionTrajectoryInsight(node, trajectory, marketAvgPs),
    [node, trajectory, marketAvgPs]
  );

  const deltaPsVsMarket = node.asset.sv.ps - marketAvgPs;
  const deltaFlowVsMarket = node.asset.sv.fAsset - marketFMkt;

  const sameCatNodes = allNodes.filter((n) => n.asset.category === node.asset.category);
  const catAvgPs =
    sameCatNodes.length > 0
      ? sameCatNodes.reduce((s, n) => s + n.asset.sv.ps, 0) / sameCatNodes.length
      : marketAvgPs;

  const toneTextClass = (tone: 'up' | 'down' | 'flat' | 'volatile') =>
    tone === 'up'
      ? 'text-emerald-400'
      : tone === 'down'
      ? 'text-rose-400'
      : tone === 'volatile'
      ? 'text-amber-300'
      : 'text-slate-300';

  const recentPoints = [...trajectory.points].reverse().slice(0, 10);
  const avgPctInRange =
    insight.maxY > insight.minY
      ? Math.max(0, Math.min(100, ((insight.avgY - insight.minY) / (insight.maxY - insight.minY)) * 100))
      : 50;

  const handleCopyFullReport = async () => {
    const sv = node.asset.sv;
    const neighborLines = neighbors
      .map(
        (nb) =>
          `  - ${nb.node.asset.symbol} (${nb.sameCategory ? 'Cùng nhóm' : nb.node.asset.category}): d=${nb.distance.toFixed(1)}, PS=${nb.node.asset.sv.ps.toFixed(1)}, ΔPS=${signed(nb.deltaPs, 1)}, giá=${formatPriceUsd(nb.node.asset.price)} (${formatChangePercent(nb.node.asset.change24h)})`
      )
      .join('\n');

    const historyLines = [...trajectory.points]
      .reverse()
      .slice(0, 16)
      .map(
        (pt) =>
          `  - ${formatWeekDate(pt.t)} | Ô [${pt.col},${pt.layer},${pt.row}] | Giá: ${formatPriceUsd(pt.price)} | PS: ${pt.ps.toFixed(1)} | κ: ${pt.kappa.toFixed(2)} | F: ${signed(pt.fAsset, 2)}`
      )
      .join('\n');

    const sourceText =
      trajectory.source === 'weekly_binance'
        ? `Binance API Free nến tuần (1w), ${trajectory.points.length} tuần`
        : trajectory.source === 'weekly_snapshot'
        ? `Lưu mốc tuần thực tế, ${trajectory.points.length} tuần`
        : `Mốc khởi đầu (${historyCount})`;

    const report = [
      `=== PHÂN TÍCH TINH CẦU 3D: ${node.asset.symbol} (${node.asset.name}) ===`,
      `Nhóm: ${node.asset.category}${node.asset.layer ? ` | Layer: ${node.asset.layer}` : ''}`,
      `Giá hiện tại: ${formatPriceUsd(node.asset.price)} | Biến động 24h: ${formatChangePercent(node.asset.change24h)} | Thanh khoản 24h: ${node.asset.liquidity24h}`,
      `Tọa độ khối Rubik 256³: Ô [X=${node.col}, Y=${node.layer}, Z=${node.row}]`,
      ``,
      `1. CHỈ SỐ STATE VECTOR V1.1 HIỆN TẠI`,
      `- Promotion Score (PS): ${sv.ps.toFixed(1)} (Hạng #${psRank}/${totalAssets}, TB thị trường: ${marketAvgPs.toFixed(1)}, TB nhóm ${node.asset.category}: ${catAvgPs.toFixed(1)})`,
      `- Policy hiện tại: ${sv.policy} | Độ tin cậy (Conf): ${(sv.confidence * 100).toFixed(0)}%`,
      `- Ổn định κ: ${sv.kappa.toFixed(3)} | Rủi ro năng lượng ℋ: ${sv.hamiltonian.toFixed(3)} | Độ bền S_v: ${sv.sv.toFixed(3)}`,
      `- Dòng vốn F_asset: ${signed(sv.fAsset, 3)} (vs F_mkt ${signed(marketFMkt, 3)} → lệch ${signed(deltaFlowVsMarket, 3)})`,
      `- Động lượng M_dir: ${signed(sv.mDir, 3)} | Drawdown DD: ${(sv.dd * 100).toFixed(1)}% | Shock J: ${sv.j.toFixed(2)} | Hội tụ C: ${sv.c.toFixed(2)} | Giãn nở E: ${sv.e.toFixed(2)}`,
      ``,
      `2. GIẢI THÍCH VỊ TRÍ TỌA ĐỘ [X, Y, Z]`,
      `- Trục X = ${node.col}: ${anchor.label}, lệch ${signed(coordsExplain.trendOffsetCol, 1)} ô theo biến động giá (${formatChangePercent(node.asset.change24h)}).`,
      `- Trục Y = ${node.layer}: Cao độ từ PS=${sv.ps.toFixed(1)} và κ=${sv.kappa.toFixed(2)} (${deltaPsVsMarket >= 0 ? 'cao hơn' : 'thấp hơn'} TB thị trường ${signed(deltaPsVsMarket, 1)} điểm).`,
      `- Trục Z = ${node.row}: Động lượng M_dir=${signed(sv.mDir, 2)} (dịch ${signed(coordsExplain.momOffsetRow, 1)} ô). Bán kính tỉ lệ log thanh khoản (${node.asset.liquidity24h}).`,
      ``,
      `3. MỐI LIÊN HỆ VỊ TRÍ HIỆN TẠI & QUỸ ĐẠO LỊCH SỬ`,
      `- Nguồn dữ liệu: ${sourceText}`,
      `- Dịch chuyển toàn kỳ: ΔX=${signed(trajectory.deltaX)}, ΔY=${signed(trajectory.deltaY)}, ΔZ=${signed(trajectory.deltaZ)}, ΔPS=${signed(trajectory.deltaPs, 1)}, ΔGiá=${signed(trajectory.deltaPricePct, 1)}%`,
      `- Biên độ tầng Y lịch sử: Thấp nhất=${insight.minY} | TB=${insight.avgY.toFixed(0)} | Cao nhất=${insight.maxY} | Hiện tại=${node.layer} (phân vị ${insight.yPercentilePct.toFixed(0)}%)`,
      `- Vùng hiện tại: ${insight.zoneLabel}`,
      `- Tương quan gần nhất: ${insight.momentumRelation}`,
      `- Nhận định tổng hợp: ${insight.synthesisSentence}`,
      ``,
      `4. TƯƠNG QUAN VỚI 3 TINH CẦU GẦN NHẤT TRONG KHỐI 256³`,
      neighborLines || '  (Không có dữ liệu)',
      ``,
      `5. LỊCH SỬ NẾN TUẦN GẦN NHẤT (tối đa 16 tuần)`,
      historyLines || '  (Không có dữ liệu)',
      ...(forecast
        ? [
            ``,
            `6. DỰ BÁO QUỸ ĐẠO +12 TUẦN (ĐỘNG HỌC GIẢM CHẤN + STATE VECTOR)`,
            `- Mục tiêu +12T: Ô [${forecast.target.col}, ${forecast.target.layer}, ${forecast.target.row}] | ΔX=${signed(forecast.deltaX)}, ΔY=${signed(forecast.deltaY)}, ΔZ=${signed(forecast.deltaZ)}`,
            `- PS dự báo +12T: ${forecast.target.ps.toFixed(1)} (${signed(forecast.deltaPs, 1)}) | Độ tin cậy: ${forecast.confidencePct}% | Sai số σ₁₂: ±${forecast.target.sigmaCells.toFixed(1)} ô`,
            `- Hệ số giảm chấn φ=${forecast.phi.toFixed(2)} | Hồi quy γ=${forecast.gamma.toFixed(3)} | Xu hướng: ${forecast.trendLabel}`,
          ]
        : []),
      ``,
      `Câu hỏi gợi ý: Dựa trên tọa độ hiện tại, quỹ đạo tuần, dự báo +12 tuần, tương quan với các tài sản lân cận và bộ chỉ số State Vector V1.1 ở trên, hãy đánh giá xu hướng thực sự, vị thế tương đối và các kịch bản rủi ro/cơ hội của ${node.asset.symbol}.`,
    ].join('\n');

    const ok = await copyToClipboard(report);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <aside
      aria-label={`Quỹ đạo tuần và tương quan của ${node.asset.symbol}`}
      className="absolute top-4 right-4 bottom-16 z-30 w-[calc(100%-2rem)] sm:w-[356px] max-w-[372px] rounded-xl bg-[#070c16]/95 border border-slate-700/85 text-slate-100 flex flex-col overflow-hidden shadow-2xl"
    >
      {/* Header: Symbol + Copy button + Tạm đóng + X */}
      <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: node.colorHex }}
            />
            <h3 className="text-sm font-bold tracking-tight truncate">
              {node.asset.symbol}
            </h3>
            <span className="text-[11px] text-slate-400 truncate">
              {node.asset.name}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2.5 font-mono text-xs tabular-nums">
            <span className="text-slate-100 font-semibold">
              {formatPriceUsd(node.asset.price)}
            </span>
            <span
              className={
                node.asset.change24h > 0.05
                  ? 'text-emerald-400 font-semibold'
                  : node.asset.change24h < -0.05
                  ? 'text-rose-400 font-semibold'
                  : 'text-slate-400'
              }
            >
              {formatChangePercent(node.asset.change24h)}
            </span>
            <span className="text-[10px] text-slate-500">
              [{node.col}, {node.layer}, {node.row}]
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyFullReport()}
            aria-label="Sao chép toàn bộ thông tin để hỏi AI"
            title={copied ? 'Đã sao chép toàn bộ thông tin!' : 'Sao chép toàn bộ dữ liệu bảng để hỏi AI'}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              copied
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onCollapse}
            title="Tạm đóng bảng để xem rõ quỹ đạo 3D (Esc)"
            className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 text-[10px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <PanelRightClose className="w-3.5 h-3.5" />
            <span>Tạm đóng</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng và bỏ chọn tinh cầu"
            title="Bỏ chọn & ẩn quỹ đạo"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4 text-xs">
        {/* 1. Prominent Insight: Relationship between Current Position & Historical Trajectory */}
        <section className="space-y-2 rounded-lg bg-slate-900/90 border border-slate-700/75 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-sky-300">
              Vị trí hiện tại nói gì so với quỹ đạo?
            </span>
            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
              {insight.yPercentilePct.toFixed(0)}% biên độ
            </span>
          </div>

          <p className={`text-[11px] font-semibold leading-snug ${toneTextClass(insight.tone)}`}>
            {insight.zoneLabel} · {insight.momentumRelation}
          </p>

          {/* Visual Corridor Bar for Y (Quality Layer) */}
          {trajectory.points.length >= 2 && (
            <div className="space-y-1 pt-0.5">
              <div className="relative h-2 w-full rounded-full bg-slate-800 overflow-visible">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-violet-500 via-sky-400 to-emerald-400 opacity-75"
                  style={{ width: `${insight.yPercentilePct}%` }}
                />
                {/* Historical Average Marker */}
                <span
                  aria-hidden="true"
                  title={`Trung bình lịch sử Y=${insight.avgY.toFixed(0)}`}
                  className="absolute top-[-2px] h-3 w-[2px] bg-slate-200/80"
                  style={{ left: `${avgPctInRange}%` }}
                />
                {/* Current Position Marker */}
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[#070c16]"
                  style={{
                    left: `${insight.yPercentilePct}%`,
                    backgroundColor: node.colorHex,
                  }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[9px] text-slate-500 tabular-nums">
                <span>Đáy Y={insight.minY}</span>
                <span>TB {insight.avgY.toFixed(0)}</span>
                <span>Đỉnh Y={insight.maxY}</span>
              </div>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-slate-200 pt-0.5">
            {insight.synthesisSentence}
          </p>
        </section>

        {/* 2. Weekly Trajectory Delta Strip */}
        <section className="space-y-2 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Dịch chuyển quỹ đạo (1w)
            </span>
            <span className="text-[10px] font-mono text-slate-500 tabular-nums">
              {trajectory.source === 'weekly_binance'
                ? `Binance 1w (${trajectory.points.length}T)`
                : trajectory.source === 'weekly_snapshot'
                ? `Lưu tuần (${trajectory.points.length}T)`
                : `Chờ tuần mới (${historyCount})`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-slate-900/85 border border-slate-800 p-2 font-mono text-[11px] tabular-nums">
            <div>
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_X" />
              </span>
              <span className={trajectory.deltaX > 0 ? 'text-emerald-400' : trajectory.deltaX < 0 ? 'text-rose-400' : 'text-slate-300'}>
                {signed(trajectory.deltaX)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_Y" />
              </span>
              <span className={trajectory.deltaY > 0 ? 'text-emerald-400' : trajectory.deltaY < 0 ? 'text-rose-400' : 'text-slate-300'}>
                {signed(trajectory.deltaY)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_Z" />
              </span>
              <span className={trajectory.deltaZ > 0 ? 'text-emerald-400' : trajectory.deltaZ < 0 ? 'text-rose-400' : 'text-slate-300'}>
                {signed(trajectory.deltaZ)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">
                <IndicatorSymbol id="DELTA_PS" />
              </span>
              <span className={trajectory.deltaPs > 0 ? 'text-emerald-400' : trajectory.deltaPs < 0 ? 'text-rose-400' : 'text-slate-300'}>
                {signed(trajectory.deltaPs, 1)}
              </span>
            </div>
          </div>
        </section>

        {/* 3. Why this sphere is at [X, Y, Z] */}
        <section className="space-y-1.5 border-t border-slate-800 pt-3">
          <h4
            title="Tọa độ hình học State — không phải giá USD."
            className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 flex items-center gap-1.5"
          >
            <span>Cấu trúc tọa độ</span>
            <MathFormula tex={`[${node.col},\\,${node.layer},\\,${node.row}]`} className="text-slate-200 normal-case" />
          </h4>
          <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-300">
            <li>
              <strong className="text-sky-300 font-mono">
                <MathFormula tex={`X=${node.col}`} />:
              </strong>{' '}
              Thuộc {anchor.label}, lệch{' '}
              <span className="font-mono tabular-nums text-slate-100">
                {signed(coordsExplain.trendOffsetCol, 1)} ô
              </span>{' '}
              theo biến động giá ({formatChangePercent(node.asset.change24h)}).
            </li>
            <li>
              <strong className="text-emerald-300 font-mono">
                <MathFormula tex={`Y=${node.layer}`} />:
              </strong>{' '}
              Chất lượng{' '}
              <span className="font-mono tabular-nums text-slate-100">
                <IndicatorSymbol id="PS" />={node.asset.sv.ps.toFixed(1)}
              </span>{' '}
              & ổn định{' '}
              <span className="font-mono tabular-nums text-slate-100">
                <IndicatorSymbol id="KAPPA" />={node.asset.sv.kappa.toFixed(2)}
              </span>{' '}
              ({deltaPsVsMarket >= 0 ? 'cao hơn' : 'thấp hơn'} TB thị trường{' '}
              <span className="font-mono tabular-nums">{signed(deltaPsVsMarket, 1)}</span>).
            </li>
            <li>
              <strong className="text-indigo-300 font-mono">
                <MathFormula tex={`Z=${node.row}`} />:
              </strong>{' '}
              Động lượng{' '}
              <span className="font-mono tabular-nums text-slate-100">
                <IndicatorSymbol id="M_DIR" />={signed(node.asset.sv.mDir, 2)}
              </span>{' '}
              (dịch{' '}
              <span className="font-mono tabular-nums text-slate-100">
                {signed(coordsExplain.momOffsetRow, 1)} ô
              </span>
              ). Bán kính tỉ lệ log thanh khoản ({node.asset.liquidity24h}).
            </li>
          </ul>
          <p className="text-[10px] text-slate-400 pt-0.5">
            Tọa độ là vị trí cấu hình nội tại, không phải giá USD; giúp nhìn nhanh sự cân bằng giữa chất lượng và động lượng.
          </p>
        </section>

        {/* 4. Relative Correlation with Market & Nearest Spheres */}
        <section className="space-y-2 border-t border-slate-800 pt-3">
          <h4 className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
            Tương quan với tinh cầu khác
          </h4>

          <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums text-slate-300">
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2">
              <span className="block text-[9px] text-slate-500">Hạng <IndicatorSymbol id="PS" /></span>
              <span className="text-slate-100 font-semibold">#{psRank}</span>/{totalAssets}
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2">
              <span className="block text-[9px] text-slate-500">Hạng TT</span>
              <span className="text-slate-100 font-semibold">#{liqRank}</span>/{totalAssets}
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2">
              <span className="block text-[9px] text-slate-400">
                F vs TB (<IndicatorSymbol id="F_REL" />)
              </span>
              <span className={deltaFlowVsMarket >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                {signed(deltaFlowVsMarket, 2)}
              </span>
            </div>
          </div>

          <p className="text-[10px] text-slate-400">
            TB nhóm {node.asset.category}: PS{' '}
            <span className="font-mono text-slate-200 tabular-nums">{catAvgPs.toFixed(1)}</span>{' '}
            · 3 tinh cầu gần nhất:
          </p>

          <div className="space-y-1">
            {neighbors.map((nb) => (
              <button
                key={nb.node.asset.id}
                type="button"
                onClick={() => onSelectNeighbor(nb.node.asset.id)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-800/90 border border-slate-800 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: nb.node.colorHex }}
                  />
                  <span className="font-semibold text-[11px] text-slate-100">
                    {nb.node.asset.symbol}
                  </span>
                  <span className="text-[10px] text-slate-500 truncate">
                    {nb.sameCategory ? 'Cùng nhóm' : nb.node.asset.category}
                  </span>
                </div>
                <div className="font-mono text-[10px] tabular-nums text-slate-300 shrink-0">
                  d={nb.distance.toFixed(0)} · PS {nb.node.asset.sv.ps.toFixed(0)}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 4b. +12W State-Space Forecast */}
        {forecast && (
          <section className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[10px] uppercase tracking-wider font-semibold text-white inline-flex items-center gap-1.5">
                <span className="inline-block w-3 h-[3px] rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]" />
                <span>Dự báo +12 tuần</span>
                <IndicatorSymbol id="FORECAST_P" className="text-white normal-case" />
              </h4>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 border border-white/30 text-white tabular-nums">
                Tin cậy {forecast.confidencePct}%
              </span>
            </div>

            <div className="rounded-lg bg-[#0b1320] border border-white/25 p-2.5 space-y-2">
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
                    <IndicatorSymbol id="DELTA_Z" />
                  </span>
                  <span className="text-slate-100">{signed(forecast.deltaZ)}</span>
                </div>
                <div className="rounded bg-slate-900/90 px-1.5 py-1 border border-slate-800">
                  <span className="block text-[9px] text-slate-400">
                    <IndicatorSymbol id="FORECAST_PS12" />
                  </span>
                  <span className={forecast.deltaPs >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {forecast.target.ps.toFixed(0)}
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

              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums pt-0.5">
                {[4, 8, 12].map((wk) => {
                  const st = forecast.steps.find((s) => s.weekOffset === wk);
                  if (!st) return null;
                  return (
                    <div
                      key={`fc-wk-${wk}`}
                      className="rounded bg-slate-900/75 border border-slate-800/80 px-1.5 py-1 text-center"
                    >
                      <span className="block text-[9px] text-white/80">+{wk}T</span>
                      <span className="text-[9px] text-slate-300 block">
                        [{st.col},{st.layer},{st.row}]
                      </span>
                      <span className="text-[9px] text-emerald-300">PS {st.ps.toFixed(0)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* 5. Compact Weekly History Log */}
        <section className="space-y-1.5 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Các tuần gần nhất ({recentPoints.length})
            </h4>
            <button
              type="button"
              onClick={onRefreshWeekly}
              disabled={isSyncingWeekly}
              title="Lấy lại nến tuần (1w) từ Binance API Free"
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-[10px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-2.5 h-2.5 ${isSyncingWeekly ? 'animate-spin' : ''}`} />
              <span>{isSyncingWeekly ? 'Đang tải' : 'Lấy 1w'}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[10px] font-mono tabular-nums text-slate-300">
              <thead>
                <tr className="text-slate-500 border-b border-slate-800 text-left">
                  <th className="py-1 pr-2 font-medium">Tuần (T2)</th>
                  <th className="py-1 pr-2 font-medium">Ô [X,Y,Z]</th>
                  <th className="py-1 pr-2 font-medium text-right">Giá</th>
                  <th className="py-1 font-medium text-right">PS</th>
                </tr>
              </thead>
              <tbody>
                {recentPoints.map((pt, idx) => (
                  <tr
                    key={`${pt.t}-${idx}`}
                    className="border-b border-slate-800/50 last:border-b-0"
                  >
                    <td className="py-1 pr-2 text-slate-400 whitespace-nowrap">
                      {formatWeekDate(pt.t)}
                    </td>
                    <td className="py-1 pr-2 whitespace-nowrap">
                      [{pt.col},{pt.layer},{pt.row}]
                    </td>
                    <td className="py-1 pr-2 text-right whitespace-nowrap">
                      {formatPriceUsd(pt.price)}
                    </td>
                    <td className="py-1 text-right text-slate-100 whitespace-nowrap">
                      {pt.ps.toFixed(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {syncNote && (
            <p className="text-[10px] text-slate-400 pt-1">{syncNote}</p>
          )}
        </section>
      </div>

      {/* Footer CTA + Admin Handbook PDF link */}
      <div className="px-4 py-2.5 border-t border-slate-800 bg-[#050911] shrink-0 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenFullDetail(node.asset.id)}
          className="flex-1 py-2 rounded-lg bg-slate-100 hover:bg-white text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <span>Xem hồ sơ State Vector & CSV</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
        {onOpenGuide && (
          <button
            type="button"
            onClick={onOpenGuide}
            title="Mở hướng dẫn giải thích chỉ số (KaTeX)"
            aria-label="Mở hướng dẫn giải thích chỉ số"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </aside>
  );
}
