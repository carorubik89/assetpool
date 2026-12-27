import { FormEvent, useState } from 'react';
import { Check, CheckCircle2, Copy, Info, Send, ShieldCheck } from 'lucide-react';
import { ADMIN_EMAIL } from '../data/defaultAssets';
import { copyToClipboard } from '../utils/formatters';
import { sanitizeMessageBody, sanitizePlainText } from '../utils/security';

export function AboutContactView() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = async () => {
    const ok = await copyToClipboard(ADMIN_EMAIL);
    if (ok) {
      setCopiedEmail(true);
      setStatusMessage(`Đã sao chép địa chỉ ${ADMIN_EMAIL} vào bộ nhớ tạm.`);
      window.setTimeout(() => setCopiedEmail(false), 2400);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const safeName = sanitizePlainText(name, 80);
    const safeEmail = sanitizePlainText(email, 120);
    const safeSubject = sanitizePlainText(subject, 120);
    const safeBody = sanitizeMessageBody(body, 1500);

    if (!safeName || !safeEmail || !safeSubject || !safeBody) {
      setStatusMessage('Vui lòng điền đầy đủ thông tin trước khi gửi.');
      return;
    }

    const composedBody = `Người gửi: ${safeName} (${safeEmail})\n\nNội dung:\n${safeBody}`;
    const mailtoUrl = `mailto:${encodeURIComponent(ADMIN_EMAIL)}?subject=${encodeURIComponent(
      `[AssetPool] ${safeSubject}`
    )}&body=${encodeURIComponent(composedBody)}`;

    const anchor = document.createElement('a');
    anchor.href = mailtoUrl;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setStatusMessage('Đã chuẩn bị thư liên hệ trong trình gửi thư mặc định của bạn.');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* About Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Giới thiệu AssetPool
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          AssetPool là không gian lưu trữ và theo dõi danh mục tương thích với hệ sinh thái Agent-to-Agent Economy và Mega Liquidity Pool. Danh sách tài sản được quản lý tập trung qua tệp JSON trên GitHub, còn giá và thanh khoản 24H được đồng bộ trực tiếp từ Binance API công khai và dữ liệu on-chain.
        </p>
        <div className="pt-4 border-t border-slate-100 flex items-start gap-3 text-xs sm:text-sm text-slate-600">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            <strong className="text-slate-900 font-semibold">Tuyên bố miễn trừ trách nhiệm:</strong>{' '}
            Trang web không thực hiện chức năng sàn giao dịch, không kêu gọi vốn và không cung cấp lời khuyên tài chính. Mọi số liệu giá và thanh khoản chỉ nhằm mục đích theo dõi và tham khảo.
          </p>
        </div>
      </section>

      {/* Contact Form Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Liên hệ quản trị viên</h2>
            <p className="text-sm text-slate-500 mt-1">
              Mọi góp ý hoặc đề xuất thêm tài sản sẽ được chuyển tới hộp thư của Admin.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyEmail}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            {copiedEmail ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedEmail ? 'Đã sao chép email' : 'Sao chép email'}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sender-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Tên của bạn
              </label>
              <input
                id="sender-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nhập tên..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
            <div>
              <label htmlFor="sender-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Email liên hệ
              </label>
              <input
                id="sender-email"
                type="email"
                required
                maxLength={120}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="email-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
              Chủ đề
            </label>
            <input
              id="email-subject"
              type="text"
              required
              maxLength={120}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ví dụ: Đề xuất thêm token vào AssetPool"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label htmlFor="email-body" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nội dung tin nhắn
            </label>
            <textarea
              id="email-body"
              rows={4}
              required
              maxLength={1500}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Nhập nội dung cần trao đổi với Admin..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 resize-none"
            />
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Gửi tin nhắn</span>
            </button>
          </div>
        </form>

        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs font-medium text-emerald-700"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
      </section>
    </div>
  );
}
