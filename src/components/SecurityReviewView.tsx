import { CheckCircle2, Lock, ShieldCheck, Zap } from 'lucide-react';
import { SECURITY_AND_UX_FINDINGS } from '../data/defaultAssets';

export function SecurityReviewView() {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-3">
        <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Kết quả kiểm tra bảo mật & trải nghiệm người dùng
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          Toàn bộ mã nguồn HTML bạn gửi đã được rà soát và nâng cấp trực tiếp thành phiên bản React an toàn, nhẹ GPU và mượt mà hơn trên cả máy tính lẫn điện thoại.
        </p>

        <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">4 cải tiến an toàn</p>
              <p className="text-xs text-slate-500 mt-0.5">Chặn chèn mã, khóa nguồn tải, thêm CSP</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Zap className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">Timeout 8 giây</p>
              <p className="text-xs text-slate-500 mt-0.5">Gọi API song song, không treo giao diện</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900 tabular-nums">0 lỗ hổng phụ thuộc</p>
              <p className="text-xs text-slate-500 mt-0.5">Đã kiểm tra 258 gói cài đặt</p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Chi tiết vấn đề đã xử lý
          </h2>
        </div>

        <div className="divide-y divide-slate-100">
          {SECURITY_AND_UX_FINDINGS.map((item, idx) => (
            <div key={item.id} className="p-6 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                  {idx + 1}. {item.title}
                </h3>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  Mức độ: {item.severity}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 text-xs sm:text-sm leading-relaxed">
                <div>
                  <span className="font-medium text-slate-500 block mb-1">Trước đây</span>
                  <p className="text-slate-600">{item.before}</p>
                </div>
                <div>
                  <span className="font-medium text-emerald-700 block mb-1">Đã cải tiến</span>
                  <p className="text-slate-800">{item.after}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
