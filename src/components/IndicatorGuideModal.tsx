import { useEffect } from 'react';
import { BookOpen, X } from 'lucide-react';
import { MathFormula } from './MathFormula';
import { FORECAST_FORMULAS_TEX } from '../utils/trajectoryForecast';

export interface IndicatorGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function IndicatorGuideModal({ isOpen, onClose }: IndicatorGuideModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn đọc chỉ số và quỹ đạo 3D AssetPool"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[86vh] rounded-2xl bg-[#070c16] border border-slate-700/90 text-slate-100 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0 bg-[#050911]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
              <h2 className="text-base font-bold tracking-tight text-slate-50">
                Giải thích chỉ số & cách đọc quỹ đạo 3D
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Tổng hợp theo ngôn ngữ phổ thông từ tài liệu chú thích AssetPool (State Vector V1.1). Các con số dùng để hiểu vị thế cấu hình, không phải lời khuyên mua bán.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng giải thích chỉ số"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6 text-xs leading-relaxed text-slate-300">
          {/* 1. Space Coordinates [X, Y, Z] */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span className="w-1.5 h-4 rounded-full bg-sky-400" />
              <span>1. Ba trục tọa độ không gian 3D</span>
              <MathFormula tex="[X,\,Y,\,Z]" className="text-sky-300 text-xs" />
            </h3>
            <p>
              Tọa độ trên khối Rubik <MathFormula tex="256^3" className="text-slate-100" />{' '}
              <strong>không phải là giá USD</strong>. Đây là vị trí chiếu từ bộ chỉ số nội tại ra không gian ba chiều để mắt thường dễ nhận ra tài sản đang ở vùng nào, mạnh hay yếu và có đang dịch chuyển theo tuần hay không.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1">
                <div className="font-semibold text-sky-300">
                  Trục ngang <MathFormula tex="X" />
                </div>
                <p className="text-[11px] text-slate-300">
                  Vùng ngành (Crypto, DeFi, TradFi) cộng độ lệch theo biến động giá ngắn hạn. Khi <MathFormula tex="X" /> dịch xa khỏi tâm ngành kèm giá tăng, tài sản đang bứt ra khỏi nhóm.
                </p>
              </div>
              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1">
                <div className="font-semibold text-emerald-300">
                  Trục cao độ <MathFormula tex="Y" />
                </div>
                <p className="text-[11px] text-slate-300">
                  Chất lượng cấu hình dựa trên điểm ưu tiên <MathFormula tex="\mathrm{PS}" /> và độ ổn định <MathFormula tex="\kappa" />. Càng cao càng vững; ở sát đáy hành lang nghĩa là hệ thống chưa ưu tiên nâng tỷ trọng.
                </p>
              </div>
              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1">
                <div className="font-semibold text-indigo-300">
                  Trục chiều sâu <MathFormula tex="Z" />
                </div>
                <p className="text-[11px] text-slate-300">
                  Động lượng <MathFormula tex="M_{\mathrm{dir}}" /> kết hợp độ dày thanh khoản (kích thước tinh cầu tỷ lệ theo log khối lượng). Nếu <MathFormula tex="Z" /> cao mà <MathFormula tex="Y" /> thấp, giá đang chạy nhanh nhưng nền chất lượng chưa theo kịp.
                </p>
              </div>
            </div>
          </section>

          {/* 2. Weekly Deltas */}
          <section className="space-y-2.5 border-t border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span className="w-1.5 h-4 rounded-full bg-amber-400" />
              <span>2. Biến thiên quỹ đạo theo tuần (nến 1w)</span>
            </h3>
            <p>
              Mỗi đoạn nối trên đường quỹ đạo thể hiện sự thay đổi giữa hai tuần liền kề (cùng khung tham chiếu Binance 1w). Cần tránh nhầm tọa độ dịch chuyển với phần trăm lời/lỗ của giá.
            </p>
            <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3.5 space-y-2">
              <MathFormula
                display
                tex="\Delta X = X_t - X_{t-1w}, \quad \Delta Y = Y_t - Y_{t-1w}, \quad \Delta Z = Z_t - Z_{t-1w}"
                className="text-slate-100 text-xs"
              />
              <MathFormula
                display
                tex="\Delta \mathrm{PS} = \mathrm{PS}_t - \mathrm{PS}_{t-1w} \;\text{(điểm 0–100)}, \qquad \Delta R = R_t - R_{t-1w} \;\text{(bán kính phân tán)}"
                className="text-amber-200 text-xs"
              />
              <p className="text-[11px] text-slate-400 pt-1">
                <strong>Cách đọc nhanh:</strong> Nếu <MathFormula tex="\Delta Y < 0" /> và <MathFormula tex="\Delta \mathrm{PS} < 0" /> dù <MathFormula tex="\Delta Z > 0" />, tức là giá vẫn có đà nhưng chất lượng cấu hình đang trượt xuống — không nên vội đuổi theo. Với chùm sao, <MathFormula tex="\Delta R > 0" /> nghĩa là các tinh cầu đang xòe rộng (phân tán), không đồng nghĩa với thị trường tăng giá.
              </p>
            </div>
          </section>

          {/* 3. Core Indicators */}
          <section className="space-y-2.5 border-t border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span className="w-1.5 h-4 rounded-full bg-emerald-400" />
              <span>3. Bốn nhóm chỉ số cốt lõi</span>
            </h3>
            <div className="space-y-2.5">
              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">
                    Điểm ưu tiên phân bổ — <MathFormula tex="\mathrm{PS} \in [0, 100]" className="text-emerald-300" />
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Hạng PS so với toàn rổ</span>
                </div>
                <p className="text-[11px]">
                  Trả lời câu hỏi: <em>“Tài sản này có đáng được hệ thống ưu tiên nâng tỷ trọng trong trạng thái hiện tại hay không?”</em> Điểm cao không có nghĩa là chắc chắn tăng giá ngay; cần xem thêm dòng tiền tương đối <MathFormula tex="F_{\mathrm{rel}}" /> và độ ổn định <MathFormula tex="\kappa" />.
                </p>
              </div>

              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">
                    Độ ổn định cấu hình — <MathFormula tex="\kappa \in [0, 1]" className="text-sky-300" />
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Thấp = mong manh</span>
                </div>
                <MathFormula
                  display
                  tex="\kappa = \kappa_{\mathrm{alloc}} \cdot \kappa_{\mathrm{state}} \cdot \kappa_F"
                  className="text-sky-200 text-xs"
                />
                <p className="text-[11px]">
                  Gộp từ ba yếu tố: độ đa dạng phân bổ (<MathFormula tex="\kappa_{\mathrm{alloc}}" />), mức độ ít rung lắc của trạng thái (<MathFormula tex="\kappa_{\mathrm{state}}" />) và chất lượng dòng tiền (<MathFormula tex="\kappa_F" />). Khi <MathFormula tex="\kappa" /> rất thấp (ví dụ khoảng <MathFormula tex="0.15" />), cấu hình đang biến động mạnh nên ưu tiên quan sát thay vì gia tăng nhanh.
                </p>
              </div>

              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">
                    Năng lượng rủi ro tổng hợp — <MathFormula tex="\mathcal{H}" className="text-rose-300" />
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Thường trong khoảng ~0–1</span>
                </div>
                <p className="text-[11px]">
                  Phản ánh mức căng thẳng rủi ro từ sụt giảm (<MathFormula tex="\mathrm{DD}" />), cú sốc (<MathFormula tex="J" />), biến động và chất lượng khớp lệnh. Nếu <MathFormula tex="\Delta \mathcal{H} > 0" /> đi kèm <MathFormula tex="F_{\mathrm{mkt}} > 0" />, đó có thể là dòng tiền đổ vào nhưng rủi ro mở rộng nhanh hơn bình thường.
                </p>
              </div>

              <div className="rounded-xl bg-[#0b1320] border border-slate-800 p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">
                    Dòng tiền suy luận tương đối — <MathFormula tex="F_{\mathrm{rel}} \in [-1, 1]" className="text-violet-300" />
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">Hiển thị là “F vs TB”</span>
                </div>
                <MathFormula
                  display
                  tex="F_{\mathrm{rel}} = F_{\mathrm{asset}} - F_{\mathrm{mkt}}, \qquad F_{\mathrm{mkt}} = \frac{1}{N}\sum_{i=1}^{N} F_{\mathrm{asset},\,i}"
                  className="text-violet-200 text-xs"
                />
                <p className="text-[11px]">
                  So sánh lực hút vốn suy luận của một tài sản với mặt bằng chung của toàn cụm đang bật. Dương nghĩa là mạnh hơn trung bình, âm nghĩa là yếu hơn. <strong>Lưu ý:</strong> đây không phải dòng tiền on-chain thực tế và thanh khoản quay vòng cao (<MathFormula tex="\text{Turnover}" />) khi giá đi ngang có thể là phân phối.
                </p>
              </div>
            </div>
          </section>

          {/* 4. Sub-clusters & Checklist */}
          <section className="space-y-2.5 border-t border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span className="w-1.5 h-4 rounded-full bg-teal-400" />
              <span>4. Đọc chùm sao, cụm nhóm & những lỗi dễ hiểu sai</span>
            </h3>
            <p>
              Mỗi nhóm <span className="text-sky-300 font-medium">Crypto</span>, <span className="text-violet-300 font-medium">DeFi</span> và <span className="text-teal-300 font-medium">TradFi</span> có một quỹ đạo cụm nhỏ riêng phản ánh trọng tâm trung bình của các tinh cầu trong nhóm đó. Khi bạn tick ẩn/hiện một nhóm, tâm chùm sao lớn và bán kính phân tán <MathFormula tex="R" /> cũng tự động tính lại chỉ trên các nhóm đang bật.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0b1320]">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2 font-medium">Tình huống thấy trên màn hình</th>
                    <th className="px-3 py-2 font-medium">Cách hiểu ngắn gọn</th>
                    <th className="px-3 py-2 font-medium">Tránh kết luận vội</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-300">
                  <tr>
                    <td className="px-3 py-2">Giá tăng mạnh, <MathFormula tex="\mathrm{PS}" /> thấp, <MathFormula tex="Y" /> sát đáy</td>
                    <td className="px-3 py-2">Giao dịch ngắn hạn nóng nhưng chất lượng cấu hình chưa theo</td>
                    <td className="px-3 py-2 text-rose-300">“Đã bứt phá bền vững”</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2"><MathFormula tex="\mathrm{PS}" /> cao nhưng <MathFormula tex="F_{\mathrm{rel}} < 0" /></td>
                    <td className="px-3 py-2">Nội tại ổn nhưng lực dòng tiền tương đối đang yếu hơn nhóm</td>
                    <td className="px-3 py-2 text-rose-300">“Nâng tỷ trọng ngay”</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2"><MathFormula tex="\Delta Y < 0,\,\Delta \mathrm{PS} < 0,\,\Delta Z > 0" /></td>
                    <td className="px-3 py-2">Động lượng còn nhưng nền chất lượng đang trượt xuống</td>
                    <td className="px-3 py-2 text-rose-300">“Đuổi theo trục <MathFormula tex="Z" />”</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">Chùm sao tích cực nhưng <MathFormula tex="R" /> tăng mạnh</td>
                    <td className="px-3 py-2">Tâm chùm đi lên nhưng các tài sản phân hóa, xòe rộng</td>
                    <td className="px-3 py-2 text-rose-300">“Tất cả mã đều an toàn”</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2">Hạng thanh khoản (TT) cao, <MathFormula tex="\mathrm{PS}" /> thấp</td>
                    <td className="px-3 py-2">Nhiều người giao dịch nhưng chưa đủ điều kiện ưu tiên phân bổ</td>
                    <td className="px-3 py-2 text-rose-300">“Thanh khoản kém”</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-400">
              Lưu ý về màu sắc tinh cầu: màu <strong>Đỏ – Xám – Xanh lá</strong> luôn bám theo biến động giá 24H đồng nhất với Tab Trang chủ (không trộn chung với điểm trạng thái <MathFormula tex="\mathrm{PS}" /> hay rủi ro <MathFormula tex="\mathcal{H}" /> để tránh nhầm lẫn).
            </p>
          </section>

          {/* 5. +12-Week Forecast Model */}
          <section className="space-y-2.5 border-t border-slate-800 pt-5">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <span className="w-1.5 h-4 rounded-full bg-white" />
              <span>5. Công thức dự đoán quỹ đạo +12 tuần (đường nét đậm màu trắng)</span>
            </h3>
            <p>
              Phần đường <strong>màu trắng đậm nét</strong> nối tiếp từ vị trí hiện tại của mỗi tinh cầu, từng cụm nhóm và tâm chùm sao ra <strong>+12 tuần kế tiếp</strong>. Mô hình dùng chung một công thức động học giảm chấn kết hợp lực đẩy State Vector và hồi quy về tâm hành lang để tránh phóng vọt vô lý ra khỏi khối <MathFormula tex="256^3" />:
            </p>
            <div className="rounded-xl bg-[#0b1320] border border-slate-700/80 p-3.5 space-y-2.5">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                  Bước 1 — Vận tốc & gia tốc có trọng số theo thời gian
                </span>
                <MathFormula display tex={FORECAST_FORMULAS_TEX.velocity} className="text-slate-100 text-[11px]" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.acceleration} className="text-slate-200 text-[11px] mt-1" />
              </div>

              <div className="border-t border-slate-800 pt-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                  Bước 2 — Lực đẩy nội tại State Vector & hệ số giảm chấn
                </span>
                <MathFormula display tex={FORECAST_FORMULAS_TEX.drivingForce} className="text-sky-200 text-[11px]" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.damping} className="text-amber-200 text-[11px] mt-1" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.reversion} className="text-slate-200 text-[11px] mt-1" />
              </div>

              <div className="border-t border-slate-800 pt-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                  Bước 3 — Cập nhật vị trí +12 tuần & chỉ số đi kèm
                </span>
                <MathFormula display tex={FORECAST_FORMULAS_TEX.step} className="text-white text-[11px]" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.position} className="text-white text-[11px] mt-1" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.psForecast} className="text-emerald-200 text-[11px] mt-1" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.spreadForecast} className="text-amber-200 text-[11px] mt-1" />
              </div>

              <div className="border-t border-slate-800 pt-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                  Bước 4 — Sai số mở rộng & độ tin cậy
                </span>
                <MathFormula display tex={FORECAST_FORMULAS_TEX.uncertainty} className="text-rose-200 text-[11px]" />
                <MathFormula display tex={FORECAST_FORMULAS_TEX.confidence} className="text-slate-200 text-[11px] mt-1" />
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              <strong>Cách đọc ngắn gọn:</strong> đường trắng đi lên (<MathFormula tex="\Delta \hat{Y} > 0" />) cho thấy quán tính và dòng tiền đang kéo tài sản/cụm lên tầng chất lượng cao hơn; đường trắng đi ngang hoặc kéo ngược về tâm <MathFormula tex="\boldsymbol{\mu}" /> phản ánh lực hồi quy trung bình khi độ ổn định <MathFormula tex="\kappa" /> thấp hoặc rủi ro <MathFormula tex="\mathcal{H}" /> cao. Đây là ngoại suy cấu hình, <strong>không phải lời khuyên giao dịch hay cam kết giá</strong>.
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-[#050911] shrink-0 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            Nguồn: Tài liệu chú thích AssetPool × State Vector V1.1 (2026-12-29)
          </span>
        </div>
      </div>
    </div>
  );
}
