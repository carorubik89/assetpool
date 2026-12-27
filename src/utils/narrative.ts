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
