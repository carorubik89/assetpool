import { FormEvent, useEffect, useState } from 'react';
import { Check, Copy, FileSpreadsheet, X } from 'lucide-react';
import { DEFAULT_LOCAL_CSV_URL } from '../data/defaultAssets';
import { copyToClipboard } from '../utils/formatters';
import { validateGitHubJsonUrl } from '../utils/security';

interface SourceModalProps {
  isOpen: boolean;
  currentUrl: string;
  onClose: () => void;
  onSave: (validUrl: string) => void;
  onResetDefault: () => void;
}

const CSV_HEADER_EXAMPLE =
  'Mã asset,Layer,Nhóm thuộc Layer,Địa chỉ hợp đồng,Địa chỉ nhà phát triển,Thông tin tóm tắt asset,Định vị chức năng trong Mega Liquidity Pool,Định vị chức năng trong A2A,Định vị chức năng trong R2R,Kiểm định từ Inspecter Agent';

export function SourceModal({
  isOpen,
  currentUrl,
  onClose,
  onSave,
  onResetDefault,
}: SourceModalProps) {
  const [urlInput, setUrlInput] = useState(currentUrl);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(currentUrl);
      setErrorMsg(null);
      setCopied(false);
    }
  }, [isOpen, currentUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = validateGitHubJsonUrl(urlInput);
    if (!check.valid) {
      setErrorMsg(check.error ?? 'Đường dẫn không hợp lệ.');
      return;
    }
    setErrorMsg(null);
    onSave(check.url);
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(CSV_HEADER_EXAMPLE);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl p-6 space-y-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="source-modal-title" className="text-base font-semibold text-slate-900">
                Nguồn danh sách Asset (CSV / GitHub)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mặc định đọc tệp chính thức <span className="font-mono text-slate-700">{DEFAULT_LOCAL_CSV_URL}</span> được đồng bộ cùng repo GitHub.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="github-source-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              URL Raw GitHub (.csv hoặc .json — tùy chọn ghi đè)
            </label>
            <input
              id="github-source-url"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="https://raw.githubusercontent.com/username/repo/main/public/data/assets.csv"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            {errorMsg ? (
              <p role="alert" className="text-xs text-rose-600 mt-1.5 font-medium">
                {errorMsg}
              </p>
            ) : (
              <p className="text-xs text-slate-500 mt-1.5">
                Chỉ chấp nhận HTTPS từ <span className="font-mono text-slate-700">raw.githubusercontent.com</span> hoặc{' '}
                <span className="font-mono text-slate-700">gist.githubusercontent.com</span> (tối đa 512KB).
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={onResetDefault}
              className="text-xs font-medium text-rose-600 hover:text-rose-700 underline underline-offset-2 cursor-pointer"
            >
              Dùng tệp CSV chính thức
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Đã sao chép' : 'Copy dòng tiêu đề'}</span>
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Lưu & Đồng bộ</span>
              </button>
            </div>
          </div>
        </form>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-600 block">
            Định dạng cột chính thức (asset.csv — chỉ đọc cột Layer, bỏ qua Nhóm thuộc Layer & Kiểm định)
          </span>
          <pre className="text-[11px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3.5 overflow-x-auto leading-relaxed">
            {CSV_HEADER_EXAMPLE.split(',').map((col, idx) => `${idx + 1}. ${col}`).join('\n')}
          </pre>
        </div>
      </div>
    </div>
  );
}
