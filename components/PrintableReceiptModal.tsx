'use client';

import React, { useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  BadgeCheck,
  ExternalLink,
  Landmark,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CitizenGrievance, Language, SchemeEligibility } from '@/lib/types';

const subscribeNoop = () => () => {};

function useClientOrigin(): string {
  return useSyncExternalStore(
    subscribeNoop,
    () =>
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://jansetu.gov.in',
    () => 'https://jansetu.gov.in'
  );
}

function QrSvg({ value }: { value: string }) {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const size = qr.modules.size;
      const cells: Array<{ x: number; y: number }> = [];
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          if (qr.modules.get(y, x)) {
            cells.push({ x, y });
          }
        }
      }
      return { size, cells };
    } catch {
      return { size: 21, cells: [] };
    }
  }, [value]);

  const quiet = 2;
  const total = matrix.size + quiet * 2;

  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      className="w-28 h-28 bg-white p-1 rounded-lg border border-light-outline-variant shrink-0"
      role="img"
      aria-label={`QR verification code for ${value}`}
    >
      <rect x={0} y={0} width={total} height={total} fill="#FFFFFF" />
      {matrix.cells.map((cell) => (
        <rect
          key={`${cell.x}-${cell.y}`}
          x={cell.x + quiet}
          y={cell.y + quiet}
          width={1}
          height={1}
          fill="#0F172A"
        />
      ))}
    </svg>
  );
}

export function PrintableReceiptModal({
  open,
  onClose,
  grievance,
  schemes = [],
  language = 'en',
  dpdpConsentTimestamp,
}: {
  open: boolean;
  onClose: () => void;
  grievance: CitizenGrievance;
  schemes?: SchemeEligibility[];
  language?: Language;
  dpdpConsentTimestamp?: string;
}) {
  const origin = useClientOrigin();

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('printing-receipt-mode');
    return () => {
      document.body.classList.remove('printing-receipt-mode');
    };
  }, [open]);

  if (!open) return null;

  const verifyPath = `/ledger?verify=${encodeURIComponent(grievance.receiptHash)}`;
  const qrUrl = `${origin}${verifyPath}`;
  const consentTime =
    grievance.dpdpConsentTimestamp ||
    dpdpConsentTimestamp ||
    '2026-11-28T04:12:00.000Z';
  const ruleVer = grievance.ruleVersion || schemes[0]?.ruleVersion || 'Rule v2.4';

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="printable-receipt-title"
      className="print-receipt-overlay fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="print-receipt-sheet w-full max-w-2xl rounded-xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col">
        {/* 2px Indian Tricolor Header Strip */}
        <div className="grid grid-cols-3 h-1 w-full" aria-hidden="true">
          <div className="bg-tricolor-saffron" />
          <div className="bg-tricolor-white" />
          <div className="bg-tricolor-green" />
        </div>

        {/* Screen-only Top Modal Controls */}
        <div className="no-print px-5 py-3 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-light-on-surface-variant">
            {language === 'hi'
              ? 'UX4G आधिकारिक मुद्रण योग्य डिजिटल रसीद'
              : 'UX4G Official Printable Citizen Receipt'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-light-on-primary-container"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>
                {language === 'hi' ? 'प्रिंट / PDF सहेजें' : 'Print / Save PDF'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close printable receipt"
              className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Official UX4G Receipt Body */}
        <div className="p-6 flex flex-col gap-5 text-light-on-surface">
          <header className="flex items-start justify-between gap-4 border-b border-light-outline-variant pb-4">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-xl bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0">
                <Landmark className="w-6 h-6" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="printable-receipt-title"
                  className="text-lg font-bold text-light-primary leading-tight"
                >
                  JanSetu AI — आधिकारिक नागरिक रसीद / Official Citizen Receipt
                </h2>
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Bhopal Municipal Corporation • UX4G Digital Public Infrastructure
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-xs font-semibold shrink-0">
              <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verified Intake</span>
            </span>
          </header>

          {/* Tracking + Cryptographic Hash + QR Verifier */}
          <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs flex-1">
              <div>
                <dt className="text-light-on-surface-variant font-semibold">
                  Tracking Ticket Code / टिकट संख्या
                </dt>
                <dd className="font-mono text-sm font-bold text-light-primary tabular-nums">
                  {grievance.ticketNumber}
                </dd>
              </div>
              <div>
                <dt className="text-light-on-surface-variant font-semibold">
                  SHA-256 Receipt Hash / रसीद हैश
                </dt>
                <dd className="font-mono text-sm font-bold text-light-tertiary tabular-nums">
                  {grievance.receiptHash}
                </dd>
              </div>
              <div>
                <dt className="text-light-on-surface-variant font-semibold">
                  DPDP Consent Timestamp / सहमति समय
                </dt>
                <dd className="font-mono text-xs font-semibold text-light-on-surface tabular-nums">
                  {consentTime}
                </dd>
              </div>
              <div>
                <dt className="text-light-on-surface-variant font-semibold">
                  Policy Rule Version &amp; Escalation
                </dt>
                <dd className="font-mono text-xs font-semibold text-light-on-surface">
                  {ruleVer} · {grievance.escalationLevel}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col items-center gap-1.5 self-center sm:self-auto">
              <QrSvg value={qrUrl} />
              <span className="font-mono text-[10px] font-semibold text-light-on-surface-variant text-center">
                Scan to Verify on Ledger
              </span>
            </div>
          </div>

          {/* Bilingual Summary */}
          <div className="flex flex-col gap-2 text-sm">
            <div className="rounded-lg border border-light-outline-variant p-3">
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Grievance / Service Summary (English &amp; हिंदी)
              </p>
              <p className="font-semibold text-light-on-surface mt-0.5">
                {grievance.titleEn}
              </p>
              <p className="text-light-on-surface-variant text-xs mt-0.5">
                {grievance.titleHi}
              </p>
              <p className="text-xs text-light-on-surface-variant mt-1.5">
                Department: <strong className="text-light-on-surface">{grievance.department}</strong> ·
                Ward: <strong className="text-light-on-surface">{grievance.ward}</strong> ·
                Status: <strong className="text-light-on-surface">{grievance.status}</strong>
              </p>
            </div>

            {schemes.length > 0 && (
              <div className="rounded-lg border border-light-outline-variant p-3 flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Matched XAI Eligibility Decisions ({ruleVer})
                </p>
                {schemes.slice(0, 2).map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-light-on-surface">
                      {s.statusBadgeEn} ({s.benefitLabel})
                    </span>
                    <span className="font-mono text-light-outline">{s.goClause}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Verification Link */}
          <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs text-light-on-surface-variant">
            <span className="inline-flex items-center gap-1.5 text-light-tertiary font-semibold">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>DPDPA 2023 Zero-PII Compliant • Tamper-Evident Audit</span>
            </span>
            <Link
              href={verifyPath}
              onClick={onClose}
              className="no-print font-semibold text-light-primary hover:underline inline-flex items-center gap-1"
            >
              <span>Verify via QR Target</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </footer>
        </div>
      </div>
    </div>
  );
}
