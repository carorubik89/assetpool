import { EnrichedAsset, MarketSnapshot, PolicyMode } from '../types/asset';
import { formatSigned } from './stateVector';

/**
 * Generates a natural Vietnamese market status phrase driven by average drawdown (DD) and regime.
 */
export function getMarketConditionFromDD(ddAvg: number, regime: MarketSnapshot['regime']): string {
  if (regime === 'SEVERE' || ddAvg >= 0.35) {
    return `đang giảm sâu (DD TB ${(ddAvg * 100).toFixed(1)}%)`;
  }
  if (regime === 'DOWNTREND') {
    return `đang trong xu hướng giảm (DD TB ${(ddAvg * 100).toFixed(1)}%)`;
  }
  if (regime === 'STRESS' || ddAvg >= 0.18) {
    return `đang chịu áp lực điều chỉnh (DD TB ${(ddAvg * 100).toFixed(1)}%)`;
  }
  if (ddAvg >= 0.08) {
    return `đang rung lắc nhẹ (DD TB ${(ddAvg * 100).toFixed(1)}%)`;
  }
  return `đang giữ nhịp ổn định (DD TB ${(ddAvg * 100).toFixed(1)}%)`;
}

function getShortMarketPhrase(ddAvg: number, regime: MarketSnapshot['regime']): string {
  if (regime === 'SEVERE' || ddAvg >= 0.35) return 'giảm sâu, rủi ro cao';
  if (regime === 'DOWNTREND') return 'trong nhịp giảm';
  if (regime === 'STRESS' || ddAvg >= 0.18) return 'đang điều chỉnh đáng kể';
  if (ddAvg >= 0.08) return 'rung lắc nhẹ';
  return 'khá ổn định';
}

function getFlowAssessment(fAsset: number, confidence: number): string {
  const confLabel =
    confidence >= 0.65
      ? 'độ tin cậy cao'
      : confidence >= 0.45
        ? 'độ tin cậy trung bình'
        : 'độ tin cậy còn thấp';

  if (fAsset >= 0.25) return `đang hút dòng vốn rõ rệt (${confLabel})`;
  if (fAsset >= 0.05) return `có lực vốn vào nhẹ (${confLabel})`;
  if (fAsset > -0.05) return `có dòng vốn cân bằng (${confLabel})`;
  if (fAsset > -0.25) return `chịu áp lực rút vốn nhẹ (${confLabel})`;
  return `đang bị rút vốn mạnh (${confLabel})`;
}

function getActionLabel(policy: PolicyMode): string {
  switch (policy) {
    case 'BUY_NOW':
      return 'MUA (BUY_NOW)';
    case 'ACCUMULATE':
      return 'GOM DẦN (ACCUMULATE)';
    case 'REBALANCE':
      return 'CÂN BẰNG LẠI (REBALANCE)';
    case 'RECONFIGURE':
      return 'CHỈNH BIÊN (RECONFIGURE)';
    case 'REDUCE':
      return 'GIẢM TỶ TRỌNG (REDUCE)';
    case 'PAUSE':
      return 'TẠM DỪNG (PAUSE)';
    case 'STOP':
      return 'DỪNG (STOP)';
    case 'FUTURE':
      return 'THEO DÕI PHÁI SINH (FUTURE)';
    case 'WAIT':
    default:
      return 'QUAN SÁT (WAIT)';
  }
}

function getSizingHint(asset: EnrichedAsset): string {
  const { ps, x, policy, policyDowngraded, isDeepData } = asset.sv;
  const xText = `x = ${x.toFixed(2)}`;

  if (policy === 'STOP' || policy === 'PAUSE') {
    return 'và ưu tiên giữ tiền mặt, tránh mở mới';
  }
  if (policy === 'REDUCE') {
    return x > 0.7
      ? `về vùng phòng thủ (0%–20% mục tiêu) khi giá gần trần (${xText})`
      : 'về mức phòng thủ (0%–20% mục tiêu)';
  }
  if (policy === 'RECONFIGURE') {
    return x < 0.05
      ? `do giá sát cận dưới biên (${xText})`
      : `do giá sát cận trên biên (${xText})`;
  }
  if (policy === 'REBALANCE') {
    return `quanh mức cân bằng (35%–50% mục tiêu, ${xText})`;
  }
  if (policy === 'BUY_NOW') {
    if (ps >= 65 && x <= 0.65) {
      return `với tỷ trọng tham khảo 60%–80% mục tiêu (${xText}, PS ${ps.toFixed(0)})`;
    }
    if (x > 0.75) {
      return `nhưng chỉ thăm dò 20%–35% mục tiêu vì giá gần trần (${xText})`;
    }
    return `với tỷ trọng tham khảo 40%–60% mục tiêu (${xText}, PS ${ps.toFixed(0)})`;
  }
  if (policy === 'ACCUMULATE') {
    if (x <= 0.4) {
      return `chia nhỏ 30%–50% mục tiêu ở vùng thấp (${xText})`;
    }
    return `giải ngân từng phần 15%–30% mục tiêu (${xText})`;
  }
  // WAIT
  if (policyDowngraded || !isDeepData) {
    return 'và giữ nguyên vị thế do dữ liệu lịch sử còn ngắn';
  }
  if (ps >= 50 && x <= 0.45) {
    return `chờ xác nhận dòng vốn trước khi nâng tỷ trọng (${xText})`;
  }
  if (x >= 0.8) {
    return `tránh mua đuổi khi giá sát đỉnh biên (${xText})`;
  }
  return `và giữ tỷ trọng an toàn (${xText}, PS ${ps.toFixed(0)})`;
}

/**
 * One cohesive Vietnamese summary sentence for the overall market state.
 */
export function buildMarketNarrative(snapshot: MarketSnapshot): {
  condition: string;
  flowPhrase: string;
  actionPhrase: string;
  fullText: string;
} {
  const condition = getMarketConditionFromDD(snapshot.ddAvg, snapshot.regime);

  const flowPhrase =
    snapshot.fMkt >= 0.12
      ? `dòng vốn vào lan tỏa (F_mkt ${formatSigned(snapshot.fMkt, 2)})`
      : snapshot.fMkt >= 0.03
        ? `dòng vốn hơi nghiêng về chiều vào (F_mkt ${formatSigned(snapshot.fMkt, 2)})`
        : snapshot.fMkt <= -0.12
          ? `áp lực rút vốn chiếm ưu thế (F_mkt ${formatSigned(snapshot.fMkt, 2)})`
          : snapshot.fMkt <= -0.03
            ? `lực vốn suy yếu nhẹ (F_mkt ${formatSigned(snapshot.fMkt, 2)})`
            : `dòng vốn tổng thể đi ngang (F_mkt ${formatSigned(snapshot.fMkt, 2)})`;

  const concentrationNote =
    snapshot.fConc >= 0.65
      ? 'tập trung vào số ít mã dẫn dắt'
      : 'phân bổ tương đối đều';

  const actionPhrase = getActionLabel(snapshot.dominantPolicy);
  const fullText = `Thị trường ${condition}, ${flowPhrase} và ${concentrationNote} (${snapshot.breadthUp} tăng / ${snapshot.breadthFlat} giữ / ${snapshot.breadthDown} giảm), nên mặt bằng chung ưu tiên trạng thái ${actionPhrase} với điểm PS trung bình ${snapshot.psAvg.toFixed(0)}/100.`;

  return { condition, flowPhrase, actionPhrase, fullText };
}

/**
 * One cohesive Vietnamese template sentence per asset:
 * "Thị trường [trạng thái từ DD], riêng [Mã Asset] [đánh giá từ F_asset & Conf] nên ưu tiên [hành động] [gợi ý tỷ trọng từ PS & x]."
 */
export function buildAssetNarrative(
  asset: EnrichedAsset,
  snapshot: MarketSnapshot
): {
  marketPart: string;
  assetPart: string;
  actionLabel: string;
  sizingPart: string;
  fullText: string;
} {
  const marketPart = getShortMarketPhrase(snapshot.ddAvg, snapshot.regime);
  const assetPart = getFlowAssessment(asset.sv.fAsset, asset.sv.confidence);
  const actionLabel = getActionLabel(asset.sv.policy);
  const sizingPart = getSizingHint(asset);

  const fullText = `Thị trường ${marketPart}, riêng ${asset.symbol} ${assetPart} nên ưu tiên ${actionLabel} ${sizingPart}.`;

  return { marketPart, assetPart, actionLabel, sizingPart, fullText };
}

/**
 * Formats complete asset details (State Vector V1.1 metrics, market context,
 * Second Economy profile, and a suggested question) into a clean report for asking an Agent.
 */
export function buildAssetAgentReport(
  asset: EnrichedAsset,
  snapshot: MarketSnapshot,
  formatPrice: (price: number) => string,
  formatChange: (change: number) => string
): string {
  const { sv } = asset;
  const narrative = buildAssetNarrative(asset, snapshot);

  const lines: string[] = [
    `=== HỒ SƠ CHI TIẾT TÀI SẢN: ${asset.symbol} (${asset.name}) ===`,
    `Nhóm: ${asset.category}${asset.layer ? ` | Layer: ${asset.layer}` : ''} | Nguồn: ${asset.source}`,
    `Giá tham chiếu: ${formatPrice(asset.price)} | Biến động 24H: ${formatChange(asset.change24h)} | Thanh khoản 24H: ${asset.liquidity24h}`,
    `Dữ liệu cửa sổ: ${sv.windowLabel}${!sv.isDeepData ? ' (giới hạn nến, Q_state giảm)' : ''}`,
    ``,
    `1. TÓM TẮT ĐIỀU HÀNH`,
    `- ${narrative.fullText}`,
    `- Bối cảnh thị trường (${snapshot.regime}): F_mkt=${formatSigned(snapshot.fMkt, 3)} | PS TB=${snapshot.psAvg.toFixed(1)} | κ TB=${snapshot.kappaAvg.toFixed(3)} | ℋ TB=${snapshot.hamiltonianAvg.toFixed(3)} (Δℋ ${formatSigned(snapshot.deltaHAvg, 3)}) | Độ rộng: ${snapshot.breadthUp} tăng / ${snapshot.breadthFlat} giữ / ${snapshot.breadthDown} giảm`,
    ``,
    `2. QUYẾT ĐỊNH & CHỈ SỐ CHÍNH (STATE VECTOR V1.1)`,
    `- Policy: ${sv.policy}${sv.policyDowngraded ? ' (đã hạ về WAIT do Q_X < 0.4)' : ''}`,
    `- Promotion Score (PS): ${sv.ps.toFixed(1)}/100`,
    `- Risk-Energy (ℋ): ${sv.hamiltonian.toFixed(3)}`,
    `- Stability (κ): ${sv.kappa.toFixed(3)} (κ_state=${sv.kState.toFixed(2)}, κ_F=${sv.kF.toFixed(2)})`,
    `- Confidence (Conf): ${(sv.confidence * 100).toFixed(0)}%`,
    ``,
    `3. VỊ TRÍ & RỦI RO`,
    `- x (vị trí biên): ${sv.x.toFixed(3)} (${sv.xBin})`,
    `- Γ / Γ*: ${sv.gamma.toFixed(2)} / ${sv.gammaStar.toFixed(2)} (vol ${(sv.volAnn * 100).toFixed(1)}%, ${sv.gammaBin})`,
    `- DD (sụt giảm từ đỉnh ${formatPrice(sv.peakRef)}): ${(sv.dd * 100).toFixed(2)}%`,
    `- Biên quan sát [L, H]: ${formatPrice(sv.lowRef)} – ${formatPrice(sv.highRef)}`,
    ``,
    `4. MOMENTUM & XU HƯỚNG`,
    `- M_dir / M: ${formatSigned(sv.mDir, 2)} / ${sv.m.toFixed(2)} (${sv.r20 !== null ? `r20 ${formatSigned(sv.r20 * 100, 1)}%` : 'proxy 24h'})`,
    `- RSI*: ${sv.rsiStar.toFixed(2)}${sv.rsi14 !== null ? ` (RSI ${sv.rsi14.toFixed(1)})` : ' (proxy)'}`,
    `- ADX*: ${sv.adxStar.toFixed(2)}${sv.adx14 !== null ? ` (ADX ${sv.adx14.toFixed(1)})` : ' (proxy)'}`,
    `- ER (Kaufman n=10): ${sv.er.toFixed(2)}`,
    `- T (trend dài): ${formatSigned(sv.t, 2)} (${sv.tBin})`,
    ``,
    `5. KHỚP LỆNH, BIÊN & ĐỘNG LỰC`,
    `- LQ (log volume 24h): ${sv.lq.toFixed(3)}`,
    `- S (spread ${(sv.spread * 10000).toFixed(1)} bps): ${sv.s.toFixed(3)}`,
    `- BP / BP_dir: ${sv.bp.toFixed(2)} / ${formatSigned(sv.bpDir, 2)}`,
    `- C / E: ${sv.c.toFixed(2)} / ${sv.e.toFixed(2)} (hội tụ ${sv.cBin} · giãn nở ${sv.eBin})`,
    `- J (shock): ${sv.j.toFixed(2)} (${sv.jBin})`,
    `- S_v (khả năng chịu đựng): ${sv.sv.toFixed(3)}`,
    ``,
    `6. CAPITAL FLOW & CHẤT LƯỢNG DỮ LIỆU`,
    `- F_asset: ${formatSigned(sv.fAsset, 3)} | F_rel (so với F_mkt): ${formatSigned(sv.fRel, 3)}`,
    `- Turnover (= LQ): ${sv.turnover.toFixed(3)}`,
    `- F_impact / F_risk: ${sv.fImpact.toFixed(2)} / ${sv.fRisk.toFixed(2)}`,
    `- Q_state / Q_X / Q_F: ${sv.qState.toFixed(2)} / ${sv.qX.toFixed(2)} / ${sv.qF.toFixed(2)}`,
  ];

  if (asset.summary || asset.megaLpRole || asset.a2aRole || asset.r2rRole || asset.contractRaw || asset.devAddress) {
    lines.push(``, `7. HỒ SƠ KIẾN TRÚC (THE SECOND ECONOMY)`);
    if (asset.summary) lines.push(`- Tóm lược: ${asset.summary}`);
    if (asset.contractRaw) lines.push(`- Địa chỉ hợp đồng: ${asset.contractRaw}`);
    if (asset.devAddress) lines.push(`- Địa chỉ nhà phát triển: ${asset.devAddress}`);
    if (asset.megaLpRole) lines.push(`- Mega Liquidity Pool: ${asset.megaLpRole}`);
    if (asset.a2aRole) lines.push(`- A2A Economy: ${asset.a2aRole}`);
    if (asset.r2rRole) lines.push(`- R2R Economy: ${asset.r2rRole}`);
    if (asset.referenceUrls && asset.referenceUrls.length > 0) {
      lines.push(`- Nguồn tham chiếu: ${asset.referenceUrls.join(', ')}`);
    }
  }

  lines.push(
    ``,
    `Câu hỏi gợi ý cho Agent: Dựa vào bộ chỉ số State Vector V1.1, bối cảnh thị trường và vai trò kiến trúc của ${asset.symbol} ở trên, hãy đánh giá vị thế hiện tại (cơ hội vs rủi ro), lý do Policy đang là ${sv.policy}, và các tín hiệu cần theo dõi tiếp theo.`
  );

  return lines.join('\n');
}
