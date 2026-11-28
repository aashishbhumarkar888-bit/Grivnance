'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, FileUp, Info, Volume2 } from 'lucide-react';
import { CitizenShell } from '@/components/CitizenShell';
import { useJanSetu } from '@/context/JanSetuContext';
import { speakText, stopSpeaking } from '@/lib/speech';

export default function CitizenSchemesPage() {
  const { language, schemes, uploadMissingSchemeDoc } = useJanSetu();
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [uploadedNotice, setUploadedNotice] = useState<string | null>(null);

  const handleSpeakScheme = (id: string, text: string) => {
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    const ok = speakText(text, language, () => setSpeakingId(null));
    if (!ok) setSpeakingId(null);
  };

  return (
    <CitizenShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-light-on-surface">
              {language === 'hi'
                ? 'मेरी पात्र योजनाएं और कारण'
                : 'My Eligible Schemes & XAI Reasons'}
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              {language === 'hi'
                ? 'प्रकाशित सरकारी नियमों (GO Clauses) के विरुद्ध रीयल-टाइम जांच'
                : 'Real-time eligibility evaluated against published Government Order (GO) clauses'}
            </p>
          </div>
          <Link
            href="/"
            className="text-sm font-semibold text-light-primary hover:underline"
          >
            {language === 'hi' ? 'नई योजना जांचें' : '+ Check Another Need'}
          </Link>
        </div>

        {uploadedNotice && (
          <div
            role="status"
            className="rounded-xl bg-light-tertiary-container text-light-on-tertiary-container px-4 py-3 text-sm font-semibold"
          >
            {uploadedNotice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {schemes.map((scheme) => {
            const speechText =
              language === 'hi'
                ? `${scheme.statusBadgeHi}। ${scheme.reasonHi}`
                : `${scheme.statusBadgeEn}. ${scheme.reasonEn}`;

            return (
              <article
                key={scheme.id}
                className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1.5">
                      <span
                        role="status"
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold w-fit ${
                          scheme.status === 'eligible'
                            ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                            : 'bg-light-warning-container text-light-on-warning-container'
                        }`}
                      >
                        {scheme.status === 'eligible' ? (
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Info className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>
                          {language === 'hi'
                            ? scheme.statusBadgeHi
                            : scheme.statusBadgeEn}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-light-tertiary">
                        {scheme.benefitLabel} · {scheme.goClause}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSpeakScheme(scheme.id, speechText)}
                      aria-label={`Read aloud ${scheme.name}`}
                      className={`w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 transition-colors ${
                        speakingId === scheme.id
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-primary-container text-light-primary hover:bg-light-surface-container'
                      }`}
                    >
                      <Volume2 className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>

                  <p className="text-base text-light-on-surface-variant text-pretty">
                    {language === 'hi' ? scheme.reasonHi : scheme.reasonEn}
                  </p>
                </div>

                {scheme.status === 'missing_doc' && (
                  <button
                    type="button"
                    onClick={() => {
                      const newHash = uploadMissingSchemeDoc(
                        scheme.id,
                        'Bank_Passbook_Aadhaar_Seeding.pdf'
                      );
                      setUploadedNotice(
                        language === 'hi'
                          ? `${scheme.name} सत्यापित! नई रसीद: ${newHash}`
                          : `${scheme.name} verified! New SHA-256 Receipt: ${newHash}`
                      );
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-on-primary-container"
                  >
                    <FileUp className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {language === 'hi'
                        ? 'पासबुक पृष्ठ अपलोड करें'
                        : 'Attach Aadhaar-Seeded Passbook'}
                    </span>
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </CitizenShell>
  );
}
