'use client';

import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { Language } from '@/lib/types';

export function DpdpConsentModal({
  open,
  language,
  onAccept,
  onCancel,
}: {
  open: boolean;
  language: Language;
  onAccept: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dpdp-consent-title"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-light-tertiary-container text-light-on-tertiary-container inline-flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h3
                id="dpdp-consent-title"
                className="text-lg font-bold text-light-on-surface"
              >
                {language === 'hi'
                  ? 'DPDP अधिनियम 2023 सहमति सूचना'
                  : 'DPDP Act 2023 Consent Notice'}
              </h3>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Notice v1.0 · Digital Personal Data Protection Act
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close consent notice"
            className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 text-sm text-light-on-surface-variant flex flex-col gap-2">
          <p>
            {language === 'hi'
              ? 'जनसेतु AI आपकी शिकायत और योजना पात्रता जांच के लिए केवल आवश्यक विवरण प्रोसेस करता है।'
              : 'JanSetu AI processes your query strictly to route civic grievances and evaluate scheme eligibility.'}
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs">
            <li>
              {language === 'hi'
                ? 'AI से पहले आधार (12 अंक), मोबाइल, पैन और बैंक खाता संख्या स्वतः मास्क की जाती है।'
                : 'Aadhaar (12-digit), mobile numbers, PAN, and bank accounts are automatically masked before AI analysis.'}
            </li>
            <li>
              {language === 'hi'
                ? 'आप किसी भी समय "सहमति वापस लें और PII हटाएं" पर क्लिक करके अपना व्यक्तिगत डेटा मिटा सकते हैं।'
                : 'You can withdraw consent & erase personal transcripts/photos anytime from your Receipt view while preserving anonymized ward statistics.'}
            </li>
          </ul>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-light-outline-variant text-sm font-semibold text-light-on-surface-variant"
          >
            {language === 'hi' ? 'अस्वीकार करें' : 'Decline'}
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-on-primary-container"
          >
            {language === 'hi'
              ? 'सहमत हूँ और आगे बढ़ें'
              : 'I Agree & Continue'}
          </button>
        </div>
      </div>
    </div>
  );
}
