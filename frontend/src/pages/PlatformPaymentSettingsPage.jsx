import { useEffect, useState } from 'react';
import { adminAPI } from '../services/api';
import { toast } from '../context/ToastContext';
import { DotGridWaveLoader } from '../components/common/DotGridWaveLoader';

const DEFAULT_NIGHTLY_RATE = 50;

const sanitizeNightlyRate = (value) => {
  if (value === '') return '';
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : DEFAULT_NIGHTLY_RATE;
};

const getStoredPaymentSettings = () => {
 try {
 const raw = localStorage.getItem('stayhub_platform_payment_settings_cache');
 return raw ? JSON.parse(raw) : null;
 } catch {
 return null;
 }
};

const saveStoredPaymentSettings = (data) => {
 try {
 if (data) localStorage.setItem('stayhub_platform_payment_settings_cache', JSON.stringify(data));
 } catch (e) {
 console.warn('Failed to cache payment settings:', e);
 }
};

export default function PlatformPaymentSettingsPage() {
  const cached = getStoredPaymentSettings();
  const [form, setForm] = useState(() => ({
    payeeName: cached?.payeeName || '',
    upiId: cached?.upiId || '',
    nightlyBillingRate: sanitizeNightlyRate(cached?.nightlyBillingRate ?? DEFAULT_NIGHTLY_RATE),
  }));

  const [loading, setLoading] = useState(!cached);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    adminAPI
      .getPlatformPaymentSettings()
      .then(({ settings }) => {
        if (!mounted || !settings) return;
        const newForm = {
          payeeName: settings.payeeName || '',
          upiId: settings.upiId || '',
          nightlyBillingRate: sanitizeNightlyRate(settings.nightlyBillingRate ?? DEFAULT_NIGHTLY_RATE),
        };
        setForm(newForm);
        saveStoredPaymentSettings(newForm);
      })
      .catch((error) => toast.error(error.message || 'Could not load payment settings'))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, []);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const updateNightlyRate = (value) => {
    const num = value === '' ? '' : Math.max(0, Number(value));
    setForm((current) => ({
      ...current,
      nightlyBillingRate: num,
    }));
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (form.upiId && !/^[^\s@]+@[^\s@]+$/.test(form.upiId)) {
      toast.error('Enter valid UPI ID');
      return;
    }

    const rateVal = form.nightlyBillingRate;
    if (rateVal === '' || isNaN(Number(rateVal)) || Number(rateVal) < 0) {
      toast.error('Enter valid nightly billing amount');
      return;
    }

    setSaving(true);
    try {
      const cleanRate = Number(rateVal);
      const payload = {
        payeeName: form.payeeName,
        upiId: form.upiId,
        nightlyBillingRate: cleanRate,
      };

      const result = await adminAPI.updatePlatformPaymentSettings(payload);
      const updatedForm = {
        payeeName: result.settings?.payeeName || form.payeeName,
        upiId: result.settings?.upiId || form.upiId,
        nightlyBillingRate: sanitizeNightlyRate(result.settings?.nightlyBillingRate ?? cleanRate),
      };

      setForm(updatedForm);
      saveStoredPaymentSettings(updatedForm);
      toast.success('Settings saved');
    } catch (error) {
      toast.error(error.message || 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <DotGridWaveLoader fullScreen={false} className="min-h-[280px]" />;
  }

  const inputClass =
    'w-full min-h-[50px] rounded-2xl border border-stone-200 bg-white px-4 py-3 text-[15px] font-medium text-[#1f1b16] outline-none focus:border-[#1f1b16] shadow-xs transition-colors placeholder:text-stone-400';

  return (
    <section className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
      <form onSubmit={handleSave} className="w-full max-w-4xl space-y-5">
        {/* ── SECTION 1: PLATFORM UPI & PAYEE IDENTITY ── */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#faf8f4] border border-stone-200/80 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1f1b16]" aria-hidden="true" />
            <h2 className="font-semibold text-base sm:text-[17px] text-[#1f1b16]">
              Receiver Details
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-stone-600">
                Payee Name
              </span>
              <input
                className={inputClass}
                value={form.payeeName}
                onChange={(e) => updateField('payeeName', e.target.value)}
                placeholder="Harsh Chhikara"
                required
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-stone-600">
                UPI ID
              </span>
              <input
                className={`${inputClass} font-mono`}
                value={form.upiId}
                onChange={(e) => updateField('upiId', e.target.value)}
                placeholder="7988295563@ptyes"
                required
              />
            </label>
          </div>
        </div>

        {/* ── SECTION 2: NIGHTLY BILLING RATE ── */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#faf8f4] border border-stone-200/80 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0f766e]" aria-hidden="true" />
              <h2 className="font-semibold text-base sm:text-[17px] text-[#1f1b16]">
                Nightly Billing Rate
              </h2>
            </div>
            <span className="text-xs font-semibold text-[#0f766e] bg-emerald-50 border border-emerald-200/80 px-3 py-1 rounded-full">
              Hotel &amp; HomeStay
            </span>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-stone-600">
              Rate per booked night
            </span>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-500 text-base font-semibold">
                ₹
              </span>
              <input
                type="number"
                min="0"
                step="1"
                aria-label="Nightly billing amount per booked night"
                className="w-full min-h-[50px] rounded-2xl border border-stone-200 bg-white pl-9 pr-20 py-3 text-base font-bold font-mono tabular-nums text-[#1f1b16] outline-none focus:border-[#1f1b16] shadow-xs transition-colors"
                value={form.nightlyBillingRate}
                onChange={(e) => updateNightlyRate(e.target.value)}
                placeholder="50"
                required
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[13px] font-medium text-stone-400 pointer-events-none">
                / night
              </span>
            </div>
          </label>
        </div>

        {/* ── SAVE ACTION ── */}
        <div className="pt-1 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[50px] px-8 py-3 rounded-full bg-[#1f1b16] text-white font-bold text-[15px] sm:text-base hover:bg-[#0f766e] transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
          >
            {saving ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Saving…</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Save Settings</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
