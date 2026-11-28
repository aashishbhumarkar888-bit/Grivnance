'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  FileUp,
  HardHat,
  Headset,
  Info,
  Printer,
  RotateCcw,
  ShieldCheck,
  SquareCheck,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { CitizenShell } from '@/components/CitizenShell';
import { EscalationLadder } from '@/components/EscalationLadder';
import { PrintableReceiptModal } from '@/components/PrintableReceiptModal';
import { useAdminAccess } from '@/context/AdminAccessContext';
import { useJanSetu } from '@/context/JanSetuContext';
import { speakText, stopSpeaking } from '@/lib/speech';
import {
  uploadRawEvidenceFile,
  validateRawImageFile,
} from '@/src/lib/mediaUpload';

export default function ActiveGrievancePage() {
  const { adminUnlocked } = useAdminAccess();
  const {
    language,
    grievances,
    activeGrievance,
    setActiveGrievanceId,
    schemes,
    uploadMissingSchemeDoc,
    confirmCitizenDualKey,
    reopenCitizenGrievance,
    withdrawConsentAndErasePii,
    dpdpConsentTimestamp,
  } = useJanSetu();

  const [readingAudio, setReadingAudio] = useState(false);
  const [uploadModalSchemeId, setUploadModalSchemeId] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>(
    'Bank_Passbook_Aadhaar_Seeding.pdf'
  );
  const [uploadSuccessHash, setUploadSuccessHash] = useState<string | null>(null);
  const [sahayakOpen, setSahayakOpen] = useState(false);
  const [callbackRequested, setCallbackRequested] = useState(false);
  const [erasureNotice, setErasureNotice] = useState<string | null>(null);
  const [reopenNotice, setReopenNotice] = useState<string | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const handleAudioReadout = () => {
    if (readingAudio) {
      stopSpeaking();
      setReadingAudio(false);
      return;
    }

    const text =
      language === 'hi'
        ? `टिकट ${activeGrievance.ticketNumber}। ${activeGrievance.titleHi}। स्थिति: ${activeGrievance.status}। ${schemes
            .slice(0, 2)
            .map((s) => `${s.statusBadgeHi}। कारण: ${s.reasonHi}`)
            .join(' ')}`
        : `Ticket ${activeGrievance.ticketNumber}. ${activeGrievance.titleEn}. Status: ${activeGrievance.status}. ${schemes
            .slice(0, 2)
            .map((s) => `${s.statusBadgeEn}. Why: ${s.reasonEn}`)
            .join(' ')}`;

    setReadingAudio(true);
    const ok = speakText(text, language, () => setReadingAudio(false));
    if (!ok) setReadingAudio(false);
  };

  const missingDocScheme = schemes.find((s) => s.status === 'missing_doc');

  const handleConfirmUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadModalSchemeId) return;
    const hash = uploadMissingSchemeDoc(uploadModalSchemeId, selectedFileName);
    setUploadSuccessHash(hash);
    setUploadModalSchemeId(null);
  };

  const handleWithdrawAndErase = async () => {
    setErasing(true);
    try {
      const res = await withdrawConsentAndErasePii(
        activeGrievance.id,
        activeGrievance.receiptHash
      );
      setErasureNotice(
        language === 'hi'
          ? `DPDP अधिनियम 2023 के तहत सहमति वापस ली गई और ${res.erasedGrievanceCount} रिकॉर्ड से व्यक्तिगत डेटा हटाया गया। अनामित वार्ड सांख्यिकी सुरक्षित है।`
          : `Consent withdrawn under DPDP Act 2023. Personal transcript & photos scrubbed (${res.persistedTo}), while anonymized ward statistics remain preserved.`
      );
    } finally {
      setErasing(false);
    }
  };

  return (
    <CitizenShell>
      <div className="flex flex-col gap-5">
        {grievances.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-light-on-surface-variant">
              {language === 'hi' ? 'टिकट चुनें:' : 'Switch Ticket:'}
            </span>
            {grievances.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGrievanceId(g.id)}
                className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold transition-colors ${
                  g.id === activeGrievance.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-primary-container'
                }`}
              >
                {g.ticketNumber}
              </button>
            ))}
          </div>
        )}

        {uploadSuccessHash && (
          <div
            role="status"
            className="rounded-xl bg-light-tertiary-container text-light-on-tertiary-container px-4 py-3 text-sm font-semibold flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {language === 'hi'
                ? `दस्तावेज़ सत्यापित! नई SHA-256 रसीद ${uploadSuccessHash} जारी।`
                : `Document verified! New SHA-256 Receipt ${uploadSuccessHash} issued.`}
            </span>
            {adminUnlocked && (
              <Link href="/ledger" className="underline">
                {language === 'hi' ? 'पब्लिक लेजर में सत्यापित करें' : 'Verify on Public Ledger'}
              </Link>
            )}
          </div>
        )}

        {erasureNotice && (
          <div
            role="status"
            className="rounded-xl bg-light-primary-container text-light-on-primary-container border border-light-primary/20 px-4 py-3 text-sm font-semibold"
          >
            {erasureNotice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Active Grievance Summary Card */}
          <section aria-labelledby="grievance-heading" className="lg:col-span-6">
            <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 md:p-5 flex flex-col gap-4">
              <header className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-light-primary tabular-nums">
                      Ticket {activeGrievance.ticketNumber}
                    </span>
                    <span
                      role="status"
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        activeGrievance.status === 'Verified Closed'
                          ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                          : activeGrievance.status === 'Dual-Key Pending'
                          ? 'bg-light-warning-container text-light-on-warning-container'
                          : 'bg-light-secondary-container text-light-on-secondary-container'
                      }`}
                    >
                      {activeGrievance.status}
                    </span>
                  </div>
                  <h1
                    id="grievance-heading"
                    className="text-xl font-bold text-light-on-surface text-balance"
                  >
                    {language === 'hi'
                      ? activeGrievance.titleHi
                      : activeGrievance.titleEn}
                  </h1>
                  <p className="text-sm text-light-on-surface-variant">
                    {language === 'hi'
                      ? activeGrievance.filedMethodHi
                      : activeGrievance.filedMethodEn}
                  </p>
                </div>

                {/* Audio Read-Aloud Speaker Button */}
                <button
                  type="button"
                  onClick={handleAudioReadout}
                  aria-label="Read aloud grievance status in Hindi or English"
                  aria-pressed={readingAudio}
                  className={`w-12 h-12 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
                    readingAudio
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-primary-container text-light-primary hover:bg-light-surface-container'
                  }`}
                >
                  <Volume2 className="w-6 h-6" aria-hidden="true" />
                </button>
              </header>

              {/* Live Resolution Timeline */}
              <div className="pt-3 border-t border-light-surface-container-low flex flex-col gap-3">
                <h2 className="text-base font-semibold text-light-on-surface">
                  {language === 'hi' ? 'समाधान प्रगति' : 'Resolution Progress'}
                </h2>

                <ol className="flex flex-col gap-3.5">
                  {activeGrievance.steps.map((step) => {
                    const badgeStyle =
                      step.status === 'completed'
                        ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                        : step.status === 'active'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container text-light-outline';

                    const titleColor =
                      step.status === 'active'
                        ? 'text-light-primary'
                        : step.status === 'pending'
                        ? 'text-light-on-surface-variant'
                        : 'text-light-on-surface';

                    return (
                      <li key={step.id} className="flex items-start gap-3">
                        <span
                          className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${badgeStyle}`}
                        >
                          {step.iconName === 'check' ? (
                            <Check className="w-4 h-4" aria-hidden="true" />
                          ) : step.iconName === 'engineering' ? (
                            <HardHat className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <SquareCheck className="w-4 h-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="flex flex-col">
                          <span className={`text-base font-semibold ${titleColor}`}>
                            {language === 'hi' ? step.titleHi : step.titleEn}
                          </span>
                          <span className="text-sm text-light-on-surface-variant">
                            {language === 'hi' ? step.subtitleHi : step.subtitleEn}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {reopenNotice && (
                  <div
                    role="status"
                    className="rounded-xl bg-light-warning-container text-light-on-warning-container px-3.5 py-2.5 text-xs font-semibold"
                  >
                    {reopenNotice}
                  </div>
                )}

                <EscalationLadder
                  level={activeGrievance.escalationLevel}
                  history={activeGrievance.escalationHistory}
                  language={language}
                  compact
                />

                {activeGrievance.dualKeyRequested &&
                  !activeGrievance.citizenConfirmed && (
                    <div className="mt-2 rounded-xl bg-light-primary-container border border-light-primary/30 p-4 flex flex-col gap-3">
                      <div className="flex items-start gap-2.5">
                        <ShieldCheck
                          className="w-5 h-5 text-light-primary shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="text-sm font-bold text-light-on-primary-container">
                            {language === 'hi'
                              ? 'अधिकारी ने मरम्मत पूरी होने की रिपोर्ट दी है — आपकी पुष्टि आवश्यक है'
                              : 'Officer reported repair completed — Dual-Key Confirmation Required'}
                          </p>
                          <p className="text-xs text-light-on-surface-variant mt-0.5">
                            {language === 'hi'
                              ? 'केवल तभी पुष्टि करें जब पानी की पाइप की मरम्मत वास्तव में हो चुकी हो।'
                              : 'Only confirm once the physical pipe repair has been completed on site.'}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => confirmCitizenDualKey(activeGrievance.id)}
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-verified text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {language === 'hi'
                              ? 'हाँ, मरम्मत की पुष्टि करें'
                              : 'Confirm Physical Repair'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextLvl = reopenCitizenGrievance(
                              activeGrievance.id
                            );
                            setReopenNotice(
                              language === 'hi'
                                ? `टिकट पुनः खोला गया और CPGRAMS के अंतर्गत ${nextLvl} पर एस्केलेट किया गया।`
                                : `Ticket reopened and auto-escalated to ${nextLvl} for supervisory review.`
                            );
                          }}
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-warning-container border border-light-warning/40 text-light-on-warning-container text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
                        >
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {language === 'hi'
                              ? 'टिकट पुनः खोलें (काम अधूरा)'
                              : 'Reopen Ticket'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            </article>
          </section>

          {/* XAI Decision Receipt Breakdown */}
          <section
            aria-labelledby="xai-receipt-heading"
            className="lg:col-span-6 flex flex-col gap-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="xai-receipt-heading"
                className="text-xl font-bold text-light-on-surface"
              >
                {language === 'hi' ? 'XAI निर्णय रसीद' : 'XAI Decision Receipt'}
              </h2>
              <span className="font-mono text-xs font-medium text-light-tertiary tabular-nums">
                SHA-256 • {activeGrievance.receiptHash}
              </span>
            </div>

            <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 md:p-5 flex flex-col gap-4">
              {schemes.slice(0, 2).map((scheme, idx) => (
                <div
                  key={scheme.id}
                  className={`flex flex-col gap-2 ${
                    idx === 0
                      ? 'pb-4 border-b border-light-surface-container-low'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      role="status"
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${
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
                      {scheme.benefitLabel}
                    </span>
                  </div>

                  <p className="text-base text-light-on-surface-variant text-pretty">
                    <strong className="font-semibold text-light-on-surface">
                      {language === 'hi' ? 'कारण: ' : 'Why: '}
                    </strong>
                    {language === 'hi' ? scheme.reasonHi : scheme.reasonEn}
                  </p>
                  <p className="font-mono text-xs text-light-outline">
                    {scheme.goClause} · {scheme.ruleVersion}
                  </p>
                </div>
              ))}

              {/* Actions */}
              <footer className="flex flex-col gap-2.5 pt-1">
                {missingDocScheme ? (
                  <button
                    type="button"
                    onClick={() => setUploadModalSchemeId(missingDocScheme.id)}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-light-primary text-light-on-primary text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 hover:bg-light-on-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                  >
                    <FileUp className="w-5 h-5" aria-hidden="true" />
                    <span>
                      {language === 'hi'
                        ? '1 शेष दस्तावेज़ अपलोड करें'
                        : 'Upload 1 Missing Doc'}
                    </span>
                  </button>
                ) : adminUnlocked ? (
                  <Link
                    href="/ledger"
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-light-tertiary text-light-on-tertiary text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 hover:opacity-95"
                  >
                    <BadgeCheck className="w-5 h-5" aria-hidden="true" />
                    <span>
                      {language === 'hi'
                        ? 'सभी दस्तावेज़ सत्यापित • लेजर देखें'
                        : 'All Docs Verified • Inspect on Public Ledger'}
                    </span>
                  </Link>
                ) : (
                  <Link
                    href="/receipts"
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-light-tertiary text-light-on-tertiary text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 hover:opacity-95"
                  >
                    <BadgeCheck className="w-5 h-5" aria-hidden="true" />
                    <span>
                      {language === 'hi'
                        ? 'सभी दस्तावेज़ सत्यापित • रसीद देखें'
                        : 'All Docs Verified • View SHA-256 Receipts'}
                    </span>
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSahayakOpen(true);
                    setCallbackRequested(false);
                  }}
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant text-light-primary text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                >
                  <Headset className="w-5 h-5" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'स्थानीय सहायक से बात करें'
                      : 'Speak to Local Sahayak'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPrintModalOpen(true)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-primary-container border border-light-primary/25 text-light-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-surface-container transition-colors"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'आधिकारिक रसीद डाउनलोड / प्रिंट करें'
                      : 'Download / Print Official Receipt'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={erasing}
                  onClick={() => void handleWithdrawAndErase()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-error-container/60 border border-light-error/30 text-light-on-error-container text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-error-container transition-colors disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'DPDP सहमति वापस लें और PII हटाएं'
                      : 'Withdraw Consent & Erase PII'}
                  </span>
                </button>
              </footer>
            </article>
          </section>
        </div>
      </div>

      {/* Upload Missing Document Modal */}
      {uploadModalSchemeId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmUpload}
            className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="upload-modal-title"
                  className="text-lg font-bold text-light-on-surface"
                >
                  {language === 'hi'
                    ? 'आवश्यक दस्तावेज़ अपलोड करें'
                    : 'Upload Missing Document'}
                </h3>
                <p className="text-sm text-light-on-surface-variant">
                  {missingDocScheme?.missingDocName ||
                    'Bank Passbook Aadhaar-Seeding Page'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalSchemeId(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="rounded-xl border-2 border-dashed border-light-outline-variant bg-light-surface-container-low p-5 flex flex-col items-center justify-center gap-2 text-center cursor-pointer hover:bg-light-primary-container/40 transition-colors">
              <Upload className="w-7 h-7 text-light-primary" aria-hidden="true" />
              <span className="text-sm font-semibold text-light-on-surface">
                {selectedFileName}
              </span>
              <span className="text-xs text-light-on-surface-variant">
                {language === 'hi'
                  ? 'फ़ाइल चुनने के लिए टैप करें (PDF / JPG ≤ 4 MB)'
                  : 'Tap to choose file (PDF / JPG ≤ 4 MB) or submit sample'}
              </span>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const check = validateRawImageFile(f, { allowPdf: true });
                  if (!check.valid) {
                    setUploadError(
                      check.error || 'Selected file exceeds the 4 MB upload limit.'
                    );
                    e.target.value = '';
                    return;
                  }
                  setUploadError(null);
                  setSelectedFileName(f.name);
                  void uploadRawEvidenceFile(f, 'citizen-docs');
                }}
              />
            </label>

            {uploadError && (
              <div
                role="alert"
                className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs font-semibold"
              >
                {uploadError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadModalSchemeId(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-light-outline-variant text-sm font-semibold text-light-on-surface-variant"
              >
                {language === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-on-primary-container"
              >
                {language === 'hi'
                  ? 'सत्यापित करें और रसीद अपडेट करें'
                  : 'Verify & Update Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Local Sahayak Help Modal */}
      {sahayakOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sahayak-modal-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="sahayak-modal-title"
                  className="text-lg font-bold text-light-on-surface"
                >
                  {language === 'hi'
                    ? 'वार्ड 12 जनसेतु सहायक केंद्र'
                    : 'Ward 12 JanSetu Sahayak Kendra'}
                </h3>
                <p className="text-sm text-light-on-surface-variant">
                  {language === 'hi'
                    ? 'निःशुल्क दस्तावेज़ और आवाज़ सहायता'
                    : 'Free Assisted Document & Voice Support'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSahayakOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-1.5 text-sm">
              <p className="font-semibold text-light-on-surface">
                Sahayak: Sunita Patidar (Ward 12 E-3 Kendra)
              </p>
              <p className="text-light-on-surface-variant">
                Bhopal CM Helpline / Ward Desk:{' '}
                <span className="font-mono font-semibold">181 · Ext 1204</span>
              </p>
              <p className="text-light-on-surface-variant">
                Hours: 09:30 AM – 06:00 PM (Mon–Sat)
              </p>
            </div>

            {callbackRequested ? (
              <div
                role="status"
                className="rounded-xl bg-light-tertiary-container text-light-on-tertiary-container p-3 text-sm font-semibold"
              >
                {language === 'hi'
                  ? 'कॉलबैक अनुरोध दर्ज हो गया है। सहायक सुनीता पाटीदार 15 मिनट में कॉल करेंगी।'
                  : 'Callback booked. Sahayak Sunita Patidar will call your registered mobile within 15 minutes.'}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCallbackRequested(true)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold hover:bg-light-on-primary-container"
              >
                {language === 'hi'
                  ? '15 मिनट में वॉइस कॉलबैक बुक करें'
                  : 'Request Voice Callback in 15 Mins'}
              </button>
            )}
          </div>
        </div>
      )}
      <PrintableReceiptModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        grievance={activeGrievance}
        schemes={schemes}
        language={language}
        dpdpConsentTimestamp={dpdpConsentTimestamp}
      />
    </CitizenShell>
  );
}
