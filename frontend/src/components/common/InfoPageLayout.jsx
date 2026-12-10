import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  FileText,
  ArrowUp,
  CheckCircle2,
  Building2,
  KeyRound,
  AlertCircle,
} from 'lucide-react';
import { Left } from '../navbar/Left';

/**
 * Shared editorial layout shell for Stay In informational and legal pages
 * (/terms, /policy, /contact).
 */
export function InfoPageLayout({
  badgeLabel = 'STAY IN • Legal & Info',
  statusLabel = 'Updated Dec 2026',
  title,
  subtitle,
  highlights = [],
  sections = [],
  activePath = '/terms',
  showTrustBanner = true,
  children,
}) {
  const navigate = useNavigate();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#f7f4ee] text-[#1f1b16] selection:bg-emerald-600 selection:text-white">
      {/* Top Back + Brand Navigation */}
      <header className="relative z-40">
        <Left showBrand={true} showBack={true} showBadge={false} fallbackUrl="/explore" />
        {statusLabel && (
          <div className="fixed top-3.5 sm:top-6 right-3 sm:right-6 z-40">
            <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/85 backdrop-blur-md border border-slate-200/90 text-[11px] sm:text-xs font-semibold text-slate-700 shadow-xs">
              <FileText className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>{statusLabel}</span>
            </span>
          </div>
        )}
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 pb-16 sm:pb-20 space-y-6 sm:space-y-8">
        {/* Hero Header */}
        <section className="space-y-3 sm:space-y-4">
          {badgeLabel && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200/90 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-900">
                {badgeLabel}
              </span>
            </div>
          )}

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-[#1f1b16] leading-[1.08]">
            {title}
          </h1>

          {subtitle && (
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              {subtitle}
            </p>
          )}
        </section>

        {/* Optional Key Takeaways Strip */}
        {highlights.length > 0 && (
          <section aria-label="Key highlights" className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-2.5"
                >
                  <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${item.accent}`}>
                    <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                  </div>
                  <h2 className="text-sm sm:text-[15px] font-bold text-[#1f1b16] tracking-tight">
                    {item.title}
                  </h2>
                  <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </section>
        )}

        {/* Custom Page Content Slot (e.g. Contact Cards) */}
        {children}

        {/* Quick Jump Table of Contents */}
        {sections.length > 0 && (
          <nav
            aria-label="Page sections"
            className="rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-6 shadow-2xs space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Quick Navigation
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                {sections.length} Sections
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-zinc-900 text-slate-700 hover:text-white border border-slate-200/80 hover:border-zinc-900 text-xs font-semibold transition-colors"
                >
                  <span className="font-mono text-[10.5px] opacity-70">{section.number}</span>
                  <span>{section.shortTitle || section.title.split('&')[0].trim()}</span>
                </a>
              ))}
            </div>
          </nav>
        )}

        {/* Numbered Document Sections */}
        {sections.length > 0 && (
          <div className="space-y-4 sm:space-y-5">
            {sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-heading`}
                className="scroll-mt-24 rounded-3xl bg-white border border-slate-200/90 p-5 sm:p-7 shadow-2xs space-y-3.5"
              >
                <div className="flex items-start gap-3 sm:gap-4">
                  <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-[#1f1b16] text-white font-mono text-xs sm:text-sm font-bold flex items-center justify-center shrink-0">
                    {section.number}
                  </span>
                  <div className="min-w-0">
                    <h2
                      id={`${section.id}-heading`}
                      className="text-lg sm:text-xl font-bold text-[#1f1b16] tracking-tight leading-snug"
                    >
                      {section.title}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
                      {section.summary}
                    </p>
                  </div>
                </div>

                <ul className="space-y-2.5 pt-1 pl-0 sm:pl-14 list-none m-0">
                  {section.points.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs sm:text-[14px] text-slate-700 leading-relaxed"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {/* Summary Trust & Related Links Banner */}
        {showTrustBanner && (
          <section className="rounded-3xl bg-[#1f1b16] text-white p-6 sm:p-8 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300 uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Direct &amp; Transparent Stays</span>
              </div>
              <div className="flex items-center gap-3 text-xs font-semibold">
                {activePath !== '/terms' && (
                  <Link to="/terms" className="text-white/80 hover:text-white underline underline-offset-4">
                    Terms &amp; Conditions
                  </Link>
                )}
                {activePath !== '/policy' && (
                  <Link to="/policy" className="text-white/80 hover:text-white underline underline-offset-4">
                    Privacy Policy
                  </Link>
                )}
                {activePath !== '/contact' && (
                  <Link to="/contact" className="text-white/80 hover:text-white underline underline-offset-4">
                    Contact Us
                  </Link>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs sm:text-[13px] text-white/80">
              <div className="flex items-start gap-2.5">
                <Building2 className="w-4 h-4 text-white shrink-0 mt-0.5" aria-hidden="true" />
                <span>0% platform brokerage on every PG, flat, or hotel inquiry.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-white shrink-0 mt-0.5" aria-hidden="true" />
                <span>8-digit Entry Pass + original Govt. ID verification at check-in.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-white shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Need help? Email{' '}
                  <a
                    href="mailto:harshchhikara1516@gmail.com"
                    className="text-white underline underline-offset-2 hover:text-emerald-300 break-all"
                  >
                    harshchhikara1516@gmail.com
                  </a>
                  .
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Bottom Actions & Footer */}
        <footer className="pt-4 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-500 font-medium text-center sm:text-left">
            © 2026 STAY IN Inc. All Rights Reserved.
          </div>

          <div className="flex items-center gap-2.5 flex-wrap justify-center">
            {sections.length > 0 && (
              <button
                type="button"
                onClick={scrollToTop}
                className="h-10 px-4 rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95"
              >
                <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Top</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/explore'))}
              className="h-10 px-4 rounded-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold cursor-pointer transition-colors active:scale-95"
            >
              Go Back
            </button>

            <Link
              to="/explore"
              className="h-10 px-5 rounded-full bg-[#1f1b16] hover:bg-[#0f766e] text-white text-xs font-semibold inline-flex items-center justify-center transition-colors active:scale-95"
            >
              Explore Stays
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}

export default InfoPageLayout;
