/**
 * ONE TRUTH — Canonical KaTeX expressions and plain-language tooltips
 * for all AssetPool × State Vector V1.1 & 3D Geometry indicators.
 *
 * Update formulas, ranges, or tooltips here to keep Home and Dark Geometry
 * synchronized everywhere automatically.
 */

export interface IndicatorMeta {
  /** Canonical LaTeX/KaTeX expression */
  tex: string;
  /** Short Vietnamese name */
  label: string;
  /** Single-line plain-language tooltip (meaning + range + caution) */
  tooltip: string;
  /** Optional value range tag */
  range?: string;
}

export const INDICATOR_META = {
  // Core State Vector & Allocation Priority
  PS: {
    tex: '\\mathrm{PS}',
    label: 'Promotion Score',
    tooltip: 'Điểm ưu tiên phân bổ (0–100). Không phải dự báo giá tăng.',
    range: '[0, 100]',
  },
  PS_BAR: {
    tex: '\\overline{\\mathrm{PS}}',
    label: 'PS trung bình',
    tooltip: 'Điểm ưu tiên phân bổ trung bình toàn thị trường hoặc cụm đang bật (0–100).',
    range: '[0, 100]',
  },
  CONF: {
    tex: '\\mathrm{Conf}',
    label: 'Độ tin cậy',
    tooltip: 'Mức độ tin cậy của trạng thái hiện tại dựa trên chất lượng và độ đầy đủ dữ liệu.',
    range: '[0%, 100%]',
  },
  KAPPA: {
    tex: '\\kappa',
    label: 'Ổn định cấu hình',
    tooltip: 'Độ ổn định cấu hình = phân bổ × trạng thái × dòng tiền (0–1). Thấp = mong manh.',
    range: '[0, 1]',
  },
  KAPPA_BAR: {
    tex: '\\bar{\\kappa}',
    label: 'κ trung bình',
    tooltip: 'Độ ổn định cấu hình trung bình toàn thị trường (0–1).',
    range: '[0, 1]',
  },
  KAPPA_ALLOC: {
    tex: '\\kappa_{\\mathrm{alloc}}',
    label: 'Ổn định phân bổ',
    tooltip: 'Entropy phân bổ danh mục phản ánh mức độ đa dạng hóa trọng số (0–1).',
    range: '[0, 1]',
  },
  KAPPA_STATE: {
    tex: '\\kappa_{\\mathrm{state}}',
    label: 'Ổn định trạng thái',
    tooltip: '1 trừ vận tốc thay đổi trạng thái (ít nhảy = ổn định hơn).',
    range: '[0, 1]',
  },
  KAPPA_F: {
    tex: '\\kappa_F',
    label: 'Ổn định dòng tiền',
    tooltip: 'Cấu trúc và chất lượng dòng tiền suy luận (gộp từ H_F, Q_F, |F_rel|).',
    range: '[0, 1]',
  },
  HAMILTONIAN: {
    tex: '\\mathcal{H}',
    label: 'Năng lượng rủi ro',
    tooltip: 'Năng lượng rủi ro tổng hợp (biến động, sụt giảm, cú sốc, dòng tiền...). Cao = căng thẳng.',
    range: '~[0, 1]',
  },
  HAMILTONIAN_BAR: {
    tex: '\\bar{\\mathcal{H}}',
    label: 'ℋ trung bình',
    tooltip: 'Năng lượng rủi ro tổng hợp trung bình toàn thị trường (~0–1).',
    range: '~[0, 1]',
  },
  DELTA_H: {
    tex: '\\Delta \\mathcal{H}',
    label: 'Gia tốc rủi ro',
    tooltip: 'Mức tăng/giảm của năng lượng rủi ro ℋ so với mốc trước. Dương lớn kèm F_mkt > 0 cần thận trọng.',
  },
  S_V: {
    tex: 'S_v',
    label: 'Độ bền chịu đựng',
    tooltip: 'Khả năng chịu đựng của trạng thái trước biến động ngắn hạn (0–1).',
    range: '[0, 1]',
  },

  // Flow & Liquidity
  F_MKT: {
    tex: 'F_{\\mathrm{mkt}}',
    label: 'Áp lực dòng tiền thị trường',
    tooltip: 'Áp lực flow suy luận trung bình toàn cụm đang bật [−1, 1]. Dương ≈ xu hướng risk-on.',
    range: '[−1, 1]',
  },
  F_ASSET: {
    tex: 'F_{\\mathrm{asset}}',
    label: 'Dòng tiền suy luận',
    tooltip: 'Flow suy luận tại 1 tài sản từ giá, xu hướng và thanh khoản [−1, 1] (không phải netflow on-chain).',
    range: '[−1, 1]',
  },
  F_REL: {
    tex: 'F_{\\mathrm{rel}}',
    label: 'F vs TB',
    tooltip: 'Flow tài sản trừ flow thị trường (F_asset − F_mkt). Dương = mạnh hơn trung bình.',
    range: '[−1, 1]',
  },
  F_IMPACT: {
    tex: 'F_{\\mathrm{impact}}',
    label: 'Tác động khớp lệnh',
    tooltip: 'Độ nhạy tác động chi phí/spread khi dòng tiền dịch chuyển.',
  },
  F_RISK: {
    tex: 'F_{\\mathrm{risk}}',
    label: 'Rủi ro dòng tiền',
    tooltip: 'Thành phần rủi ro sinh ra từ tương tác giữa cường độ dòng tiền và cú sốc.',
  },
  H_F: {
    tex: 'H_F',
    label: 'Entropy dòng tiền',
    tooltip: 'Mức độ phân tán dòng tiền dương trên toàn rổ (0 = tập trung, 1 = lan tỏa đều).',
    range: '[0, 1]',
  },
  F_CONC: {
    tex: 'F_{\\mathrm{conc}}',
    label: 'Độ tập trung dòng tiền',
    tooltip: 'Mức độ tập trung dòng tiền dương vào một số ít tài sản.',
    range: '[0, 1]',
  },
  TURNOVER: {
    tex: '\\mathrm{Turnover}',
    label: 'Cường độ thanh khoản',
    tooltip: 'Cường độ khối lượng quay vòng (log). Cao khi giá đi ngang có thể là phân phối.',
    range: '[0, 1]',
  },
  TURNOVER_BAR: {
    tex: '\\overline{\\mathrm{Turnover}}',
    label: 'Thanh khoản TB',
    tooltip: 'Cường độ thanh khoản trung bình toàn thị trường (mean LQ).',
    range: '[0, 1]',
  },
  LQ: {
    tex: '\\mathrm{LQ}',
    label: 'Thanh khoản (log)',
    tooltip: 'Độ dày khối lượng 24H quy đổi thang logarit; dùng cho bán kính tinh cầu 3D.',
    range: '[0, 1]',
  },

  // Data Quality
  Q_F: {
    tex: 'Q_F',
    label: 'Chất lượng dòng tiền',
    tooltip: 'Điểm chất lượng dữ liệu dòng tiền tổng hợp (độ phủ, độ tươi, nhất quán, nguồn).',
    range: '[0, 1]',
  },
  Q_STATE: {
    tex: 'Q_{\\mathrm{state}}',
    label: 'Chất lượng trạng thái',
    tooltip: 'Mức độ đầy đủ của dữ liệu lịch sử để ước lượng trạng thái (giảm nếu ít nến ngày).',
    range: '[0, 1]',
  },
  Q_X: {
    tex: 'Q_X',
    label: 'Chất lượng vị trí biên',
    tooltip: 'Độ tin cậy của vị trí trong vùng quan sát. Nếu Q_X < 0.4, Policy tự hạ về WAIT.',
    range: '[0, 1]',
  },
  Q_COVERAGE: {
    tex: 'Q_{\\mathrm{coverage}}',
    label: 'Độ phủ dữ liệu',
    tooltip: 'Tỷ lệ tài sản có đủ dữ liệu giá và khối lượng để tính toán.',
    range: '[0, 1]',
  },
  Q_FRESHNESS: {
    tex: 'Q_{\\mathrm{freshness}}',
    label: 'Độ mới dữ liệu',
    tooltip: 'Đánh giá mức độ cập nhật gần nhất của nguồn dữ liệu.',
    range: '[0, 1]',
  },
  Q_CONSISTENCY: {
    tex: 'Q_{\\mathrm{consistency}}',
    label: 'Tính nhất quán',
    tooltip: 'Mức độ ổn định và ít nhiễu giữa các bản ghi thị trường.',
    range: '[0, 1]',
  },
  Q_SOURCE: {
    tex: 'Q_{\\mathrm{source}}',
    label: 'Độ tin cậy nguồn',
    tooltip: 'Hệ số tin cậy của nguồn dữ liệu công khai (Binance API / on-chain).',
    range: '[0, 1]',
  },

  // Position, Risk & Dynamics
  X_RANGE: {
    tex: 'x',
    label: 'Vị trí biên',
    tooltip: 'Vị trí giá hiện tại trong hành lang đáy–đỉnh [0, 1]. 0 = sát đáy, 1 = sát đỉnh.',
    range: '[0, 1]',
  },
  DD: {
    tex: '\\mathrm{DD}',
    label: 'Sụt giảm từ đỉnh',
    tooltip: 'Mức sụt giảm hiện tại so với đỉnh tham chiếu trong cửa sổ quan sát.',
  },
  GAMMA: {
    tex: '\\Gamma',
    label: 'Cường độ biến động',
    tooltip: 'Hệ số cường độ biến động chuẩn hóa theo năm.',
  },
  GAMMA_STAR: {
    tex: '\\Gamma^*',
    label: 'Biến động chuẩn hóa',
    tooltip: 'Biến động đã chuẩn hóa về thang đo so sánh [0, 1].',
    range: '[0, 1]',
  },
  RANGE_LH: {
    tex: '[L,\\,H]',
    label: 'Biên quan sát',
    tooltip: 'Mức thấp nhất (L) và cao nhất (H) trong cửa sổ lịch sử quan sát.',
  },
  M_DIR: {
    tex: 'M_{\\mathrm{dir}}',
    label: 'Hướng động lượng',
    tooltip: 'Hướng momentum chuẩn hóa [−1, 1]. Dương mạnh = đà tăng rõ.',
    range: '[−1, 1]',
  },
  M_MAG: {
    tex: 'M',
    label: 'Độ lớn động lượng',
    tooltip: 'Cường độ động lượng không phân biệt chiều tăng/giảm.',
    range: '[0, 1]',
  },
  RSI_STAR: {
    tex: '\\mathrm{RSI}^*',
    label: 'RSI chuẩn hóa',
    tooltip: 'Chỉ số RSI(14) chuẩn hóa để đưa vào State Vector.',
  },
  ADX_STAR: {
    tex: '\\mathrm{ADX}^*',
    label: 'ADX chuẩn hóa',
    tooltip: 'Chỉ số sức mạnh xu hướng ADX(14) chuẩn hóa.',
  },
  ER: {
    tex: '\\mathrm{ER}',
    label: 'Hiệu quả xu hướng',
    tooltip: 'Kaufman Efficiency Ratio (n=10). Càng gần 1 thì giá đi càng mượt theo một hướng.',
    range: '[0, 1]',
  },
  TREND_T: {
    tex: 'T',
    label: 'Xu hướng dài',
    tooltip: 'Xu hướng dài hạn chuẩn hóa [−1, 1].',
    range: '[−1, 1]',
  },
  SPREAD_S: {
    tex: 'S',
    label: 'Spread chuẩn hóa',
    tooltip: 'Độ giãn chênh lệch mua–bán (spread) đã chuẩn hóa.',
    range: '[0, 1]',
  },
  BP: {
    tex: '\\mathrm{BP}',
    label: 'Áp lực biên',
    tooltip: 'Cường độ áp lực giá tại vùng biên.',
  },
  BP_DIR: {
    tex: '\\mathrm{BP}_{\\mathrm{dir}}',
    label: 'Hướng áp lực biên',
    tooltip: 'Chiều đẩy của áp lực biên (dương = ép lên, âm = ép xuống).',
  },
  CONVERGENCE_C: {
    tex: 'C',
    label: 'Hội tụ',
    tooltip: 'Mức độ hội tụ đồng pha giữa các tín hiệu cấu hình.',
    range: '[0, 1]',
  },
  EXPANSION_E: {
    tex: 'E',
    label: 'Giãn nở',
    tooltip: 'Mức độ giãn nở biên độ biến động.',
    range: '[0, 1]',
  },
  SHOCK_J: {
    tex: 'J',
    label: 'Cú sốc',
    tooltip: 'Cường độ cú sốc giá/biến động đột ngột. Cao = rủi ro giật mạnh.',
    range: '[0, 1]',
  },

  // 3D Geometry & Trajectory
  COORD_XYZ: {
    tex: '[X,\\,Y,\\,Z]',
    label: 'Tọa độ hình học',
    tooltip: 'Tọa độ chiếu State Vector trong khối Rubik 256³ — không phải giá USD.',
  },
  AXIS_X: {
    tex: 'X',
    label: 'Trục X',
    tooltip: 'Khu vực ngành (Crypto/DeFi/TradFi) cộng độ lệch theo biến động giá ngắn hạn.',
  },
  AXIS_Y: {
    tex: 'Y',
    label: 'Trục Y',
    tooltip: 'Chất lượng cấu hình dựa trên điểm PS và độ ổn định κ.',
  },
  AXIS_Z: {
    tex: 'Z',
    label: 'Trục Z',
    tooltip: 'Động lượng M_dir kết hợp độ dày thanh khoản (log volume).',
  },
  DELTA_X: {
    tex: '\\Delta X',
    label: 'Dịch chuyển X',
    tooltip: 'Chênh lệch tọa độ X so với đầu kỳ (cùng đơn vị ô, không phải % giá).',
  },
  DELTA_Y: {
    tex: '\\Delta Y',
    label: 'Dịch chuyển Y',
    tooltip: 'Chênh lệch tầng chất lượng Y (PS / κ) so với đầu kỳ.',
  },
  DELTA_Z: {
    tex: '\\Delta Z',
    label: 'Dịch chuyển Z',
    tooltip: 'Chênh lệch trục động lượng & thanh khoản Z so với đầu kỳ.',
  },
  DELTA_PS: {
    tex: '\\Delta \\mathrm{PS}',
    label: 'Thay đổi PS',
    tooltip: 'Điểm PS tuần này trừ đầu kỳ (thang 0–100, không phải % lợi nhuận).',
  },
  DELTA_R: {
    tex: '\\Delta R',
    label: 'Thay đổi bán kính phân tán',
    tooltip: 'Bán kính cụm tăng (ΔR > 0) nghĩa là các tinh cầu phân tán rộng hơn, không phải tăng giá.',
  },
  R_SPREAD: {
    tex: 'R',
    label: 'Bán kính phân tán',
    tooltip: 'Độ phân tán của các tinh cầu quanh tâm chùm sao. R tăng = phân tán; R giảm = co cụm.',
  },

  // +12W State-Space Trajectory Forecast
  FORECAST_P: {
    tex: '\\hat{\\mathbf{p}}_{+12\\mathrm{T}}',
    label: 'Tọa độ dự báo +12 tuần',
    tooltip: 'Tọa độ dự đoán sau 12 tuần theo mô hình động học giảm chấn kết hợp lực đẩy State Vector và hồi quy trung bình.',
  },
  FORECAST_PHI: {
    tex: '\\phi',
    label: 'Hệ số giảm chấn quán tính',
    tooltip: 'Độ giữ đà vận tốc giữa các tuần kế tiếp [0.58, 0.86]. κ cao giữ đà lâu hơn; ℋ cao hãm đà nhanh hơn.',
    range: '[0.58, 0.86]',
  },
  FORECAST_SIGMA: {
    tex: '\\sigma_{12}',
    label: 'Độ bất định dự báo (+12T)',
    tooltip: 'Bán kính vùng sai số ước lượng tại tuần +12 (mở rộng theo √h và rủi ro ℋ).',
  },
  FORECAST_CONF: {
    tex: '\\mathrm{Conf}_{12}',
    label: 'Độ tin cậy dự báo +12T',
    tooltip: 'Độ tin cậy mô hình dự báo (18–92%) dựa trên độ sâu lịch sử tuần, độ ổn định κ và năng lượng rủi ro ℋ.',
    range: '[18%, 92%]',
  },
  FORECAST_PS12: {
    tex: '\\widehat{\\mathrm{PS}}_{+12\\mathrm{T}}',
    label: 'PS dự báo +12 tuần',
    tooltip: 'Điểm ưu tiên phân bổ ước lượng ở tuần +12 dựa theo độ dịch tầng Y và dòng tiền F.',
    range: '[0, 100]',
  },
  FORECAST_R12: {
    tex: '\\hat{R}_{+12\\mathrm{T}}',
    label: 'Bán kính phân tán dự báo',
    tooltip: 'Độ phân tán dự đoán của cụm sao/chùm sao tại tuần +12 theo vận tốc giảm chấn và hồi quy trung bình.',
  },
} as const satisfies Record<string, IndicatorMeta>;

export type IndicatorKey = keyof typeof INDICATOR_META;
