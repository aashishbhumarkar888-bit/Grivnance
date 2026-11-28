'use client';

import React, { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Landmark,
  Network,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SystemicBriefReport } from '@/lib/types';

export function SystemicBriefModal({
  open,
  onClose,
  report,
}: {
  open: boolean;
  onClose: () => void;
  report: SystemicBriefReport | null;
}) {
  useEffect(() => {
    if (!open) return;
    document.body.classList.add('printing-receipt-mode');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('printing-receipt-mode');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || !report) return null;

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="systemic-memo-title"
      className="print-memo-overlay fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="print-memo-sheet w-full max-w-3xl max-h-[90vh] rounded-xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col my-auto">
        {/* 2px Indian Tricolor Header Strip */}
        <div className="grid grid-cols-3 h-1 w-full shrink-0" aria-hidden="true">
          <div className="bg-tricolor-saffron" />
          <div className="bg-tricolor-white" />
          <div className="bg-tricolor-green" />
        </div>

        {/* Screen-only Top Bar */}
        <div className="no-print px-5 py-3 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs font-semibold text-light-on-surface-variant">
            UX4G Printable 1-Page Commissioner Systemic Brief
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-light-on-primary-container"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Print / Save 1-Page Executive Memo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Commissioner Systemic Brief"
              className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Executive Action Memo Body */}
        <div className="p-6 flex flex-col gap-4 text-light-on-surface overflow-y-auto">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-light-outline-variant pb-4">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-xl bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0">
                <Landmark className="w-6 h-6" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="systemic-memo-title"
                  className="text-lg font-bold text-light-primary leading-tight"
                >
                  Municipal Commissioner Executive Action Memo
                </h2>
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Bhopal Municipal Corporation • Systemic Root-Cause Correlation Brief
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <span className="font-mono text-xs font-bold text-light-primary">
                {report.briefId}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Zero-PII Sanitized ({report.redactedInputsCount} Clusters)</span>
              </span>
              <span className="font-mono text-[11px] text-light-on-surface-variant">
                {report.generatedAt}
              </span>
            </div>
          </header>

          {/* Executive Summary */}
          <section className="rounded-xl bg-light-primary-container/50 border border-light-primary/20 p-4 flex flex-col gap-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-light-primary">
              Executive Synthesis
            </h3>
            <p className="text-sm text-light-on-surface leading-relaxed">
              {report.executiveSummary}
            </p>
          </section>

          {/* Correlated Cross-Ward Patterns */}
          <section className="flex flex-col gap-2.5">
            <h3 className="text-sm font-bold text-light-on-surface inline-flex items-center gap-1.5">
              <Network className="w-4 h-4 text-light-primary" aria-hidden="true" />
              <span>Detected Cross-Ward Systemic Root Causes</span>
            </h3>
            <div className="grid grid-cols-1 gap-2.5">
              {report.crossWardPatterns.map((pattern, idx) => (
                <article
                  key={`${pattern.patternTitle}-${idx}`}
                  className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-light-on-surface inline-flex items-center gap-1.5">
                      <AlertTriangle
                        className="w-4 h-4 text-light-warning shrink-0"
                        aria-hidden="true"
                      />
                      <span>{pattern.patternTitle}</span>
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {pattern.affectedWards.map((wardLabel) => (
                        <span
                          key={wardLabel}
                          className="px-2 py-0.5 rounded-full bg-light-warning-container text-light-on-warning-container font-mono text-[11px] font-semibold"
                        >
                          {wardLabel}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-light-on-surface-variant leading-relaxed">
                    <strong className="text-light-on-surface">Root Cause: </strong>
                    {pattern.sharedRootCause}
                  </p>
                  <p className="text-xs text-light-tertiary font-semibold leading-relaxed">
                    <strong>Priority Engineering Fix: </strong>
                    {pattern.priorityAction}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* Numbered Executive Directives */}
          <section className="rounded-xl border border-light-outline-variant p-4 flex flex-col gap-2">
            <h3 className="text-sm font-bold text-light-on-surface inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-light-tertiary" aria-hidden="true" />
              <span>Immediate Commissioner Directives</span>
            </h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-xs text-light-on-surface">
              {report.recommendedOrders.map((order, idx) => (
                <li key={idx} className="leading-relaxed">
                  {order}
                </li>
              ))}
            </ol>
          </section>

          <footer className="pt-2 border-t border-light-outline-variant flex items-center justify-between text-[11px] text-light-on-surface-variant">
            <span>JanSetu AI Systemic Intelligence • DPDP Act 2023 Zero-PII Enforced</span>
            <span className="font-mono">BMC-EXEC-MEMO</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
