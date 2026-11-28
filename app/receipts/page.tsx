'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Check, Copy, ExternalLink, ShieldCheck, Trash2 } from 'lucide-react';
import { CitizenShell } from '@/components/CitizenShell';
import { useAdminAccess } from '@/context/AdminAccessContext';
import { useJanSetu } from '@/context/JanSetuContext';

export default function CitizenReceiptsPage() {
  const { adminUnlocked } = useAdminAccess();
  const {
    language,
    receipts,
    withdrawConsentAndErasePii,
    dpdpConsentWithdrawn,
    verifyHashInRegistry,
  } = useJanSetu();
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [erasureMsg, setErasureMsg] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState<string | null>(null);

  const handleCopy = (hash: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(hash).catch(() => {});
    }
    setCopiedHash(hash);
    setTimeout(() => setCopiedHash(null), 1800);
  };

  const handleVerifyInline = (hash: string) => {
    const rec = verifyHashInRegistry(hash);
    if (rec) {
      setVerifiedNotice(
        language === 'hi'
          ? `${rec.hash} क्रिप्टोग्राफिक रूप से सत्यापित (${rec.ruleVersion}) — ${rec.status}`
          : `${rec.hash} cryptographically verified (${rec.ruleVersion}) — ${rec.status}`
      );
    }
  };

  const handleWithdrawAll = async () => {
    const res = await withdrawConsentAndErasePii();
    setErasureMsg(
      language === 'hi'
        ? `DPDP अधिनियम 2023 सहमति वापस ली गई। ${res.erasedGrievanceCount} रिकॉर्ड से व्यक्तिगत डेटा हटाया गया, अनामित वार्ड सांख्यिकी सुरक्षित है।`
        : `DPDP Act 2023 consent withdrawn. Personal transcripts/photos erased (${res.persistedTo}) while anonymized ward statistics remain preserved.`
    );
  };

  return (
    <CitizenShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-light-on-surface">
              {language === 'hi'
                ? 'मेरी SHA-256 डिजिटल रसीदें'
                : 'My Tamper-Evident SHA-256 Receipts'}
            </h1>
            <p className="text-sm text-light-on-surface-variant">
              {language === 'hi'
                ? 'प्रत्येक शिकायत और योजना निर्णय के लिए क्रिप्टोग्राफिक SHA-256 रसीद हैश'
                : 'Cryptographic SHA-256 verification receipts issued for each grievance and scheme decision'}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => void handleWithdrawAll()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-light-error-container/70 border border-light-error/30 text-xs font-semibold text-light-on-error-container inline-flex items-center gap-1.5 hover:bg-light-error-container"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {language === 'hi'
                  ? 'सहमति वापस लें और PII हटाएं'
                  : 'Withdraw Consent & Erase PII'}
              </span>
            </button>
            {adminUnlocked && (
              <Link
                href="/ledger"
                className="text-sm font-semibold text-light-primary hover:underline inline-flex items-center gap-1"
              >
                <span>
                  {language === 'hi' ? 'पब्लिक लेजर खोलें' : 'Open Public Ledger'}
                </span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        {verifiedNotice && (
          <div
            role="status"
            className="rounded-xl bg-light-tertiary-container border border-emerald-verified/30 px-4 py-3 text-sm font-semibold text-light-on-tertiary-container flex items-center gap-2"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{verifiedNotice}</span>
          </div>
        )}

        {(erasureMsg || dpdpConsentWithdrawn) && (
          <div
            role="status"
            className="rounded-xl bg-light-primary-container border border-light-primary/20 px-4 py-3 text-sm font-semibold text-light-on-primary-container"
          >
            {erasureMsg ||
              (language === 'hi'
                ? 'सहमति वापस ली गई — व्यक्तिगत डेटा हटाया जा चुका है, अनामित वार्ड सांख्यिकी सुरक्षित हैं।'
                : 'Consent withdrawn — personal transcripts and photos erased while anonymized ward statistics remain preserved.')}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {receipts.map((receipt) => (
            <article
              key={receipt.hash + receipt.timestamp}
              className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-mono text-xs font-semibold tabular-nums">
                    <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{receipt.hash}</span>
                  </span>
                  <span className="font-mono text-xs text-light-primary font-semibold">
                    {receipt.ticketOrCheckId}
                  </span>
                  <span className="text-xs text-light-on-surface-variant">
                    {receipt.ruleVersion} · {receipt.timestamp}
                  </span>
                </div>
                <p className="text-base font-semibold text-light-on-surface text-pretty">
                  {receipt.summary}
                </p>
                <p className="text-xs text-light-on-surface-variant">
                  {receipt.ward} · {receipt.status}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(receipt.hash)}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-light-outline-variant bg-light-surface-container-low text-xs font-semibold text-light-on-surface inline-flex items-center gap-1.5 hover:bg-light-primary-container"
                >
                  {copiedHash === receipt.hash ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-verified" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Hash</span>
                    </>
                  )}
                </button>
                {adminUnlocked ? (
                  <Link
                    href={`/ledger?hash=${encodeURIComponent(receipt.hash)}`}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-light-on-primary-container"
                  >
                    <span>Verify</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleVerifyInline(receipt.hash)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-light-on-primary-container"
                  >
                    <span>Verify</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </CitizenShell>
  );
}
