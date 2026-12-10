import { useState } from 'react';
import { Mail, Copy, Check, ExternalLink } from 'lucide-react';
import { InfoPageLayout } from '../components/common/InfoPageLayout';
import { toast } from '../context/ToastContext';

const CONTACT_EMAIL = 'harshchhikara1516@gmail.com';
const INSTAGRAM_HANDLE = 'chhikara5731';
const INSTAGRAM_URL = 'https://www.instagram.com/chhikara5731/';

export function ContactPage() {
  const [copiedField, setCopiedField] = useState('');

  const handleCopy = async (value, fieldKey, label) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      toast.success(`${label} copied`);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? '' : prev));
      }, 2000);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  return (
    <InfoPageLayout
      badgeLabel=""
      statusLabel=""
      title="Contact Us"
      activePath="/contact"
      showTrustBanner={false}
    >
      {/* Direct Contact Channels */}
      <section aria-label="Direct contact channels" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Email Card */}
        <div className="rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" aria-hidden="true" />
              </span>
              <h2 className="text-lg font-bold text-[#1f1b16] tracking-tight">
                Email
              </h2>
            </div>

            <div className="px-3.5 py-2.5 rounded-2xl bg-[#f7f4ee] border border-slate-200/80 text-xs sm:text-sm font-semibold text-[#1f1b16] break-all select-all">
              {CONTACT_EMAIL}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="flex-1 h-10 px-4 rounded-full bg-[#1f1b16] hover:bg-[#0f766e] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-95"
            >
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send Email</span>
            </a>

            <button
              type="button"
              onClick={() => handleCopy(CONTACT_EMAIL, 'email', 'Email ID')}
              className="h-10 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 shrink-0"
              aria-label="Copy email address"
            >
              {copiedField === 'email' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Instagram Card */}
        <div className="rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0">
                <svg
                  aria-hidden="true"
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
              </span>
              <h2 className="text-lg font-bold text-[#1f1b16] tracking-tight">
                Instagram
              </h2>
            </div>

            <div className="px-3.5 py-2.5 rounded-2xl bg-[#f7f4ee] border border-slate-200/80 text-xs sm:text-sm font-semibold text-[#1f1b16] select-all">
              @{INSTAGRAM_HANDLE}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 h-10 px-4 rounded-full bg-[#1f1b16] hover:bg-rose-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-95"
            >
              <span>Open Instagram</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => handleCopy(`@${INSTAGRAM_HANDLE}`, 'insta', 'Instagram ID')}
              className="h-10 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200/90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 shrink-0"
              aria-label="Copy Instagram handle"
            >
              {copiedField === 'insta' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </InfoPageLayout>
  );
}

export default ContactPage;
