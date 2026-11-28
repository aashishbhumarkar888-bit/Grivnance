'use client';

import React from 'react';
import { ArrowUpRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { EscalationHistoryEntry, EscalationLevel, Language } from '@/lib/types';
import { ESCALATION_TIERS, getEscalationIndex } from '@/src/lib/escalation';

export function EscalationLadder({
  level,
  history = [],
  language = 'en',
  compact = false,
}: {
  level: EscalationLevel;
  history?: EscalationHistoryEntry[];
  language?: Language;
  compact?: boolean;
}) {
  const currentIdx = getEscalationIndex(level);
  const latestEntry = history[history.length - 1];

  return (
    <div
      className={`rounded-xl border border-light-outline-variant bg-light-surface-container-low ${
        compact ? 'p-3' : 'p-3.5'
      } flex flex-col gap-2.5`}
      aria-label="CPGRAMS 4-tier escalation matrix"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface">
          <ArrowUpRight
            className={`w-4 h-4 ${
              currentIdx >= 1 ? 'text-light-warning' : 'text-light-primary'
            }`}
            aria-hidden="true"
          />
          <span>
            {language === 'hi'
              ? 'NextGen CPGRAMS 4-स्तरीय एस्केलेशन मैट्रिक्स'
              : 'NextGen CPGRAMS 4-Tier Escalation Matrix'}
          </span>
        </span>
        <span
          role="status"
          className={`px-2.5 py-0.5 rounded-full font-mono text-xs font-semibold tabular-nums ${
            currentIdx === 0
              ? 'bg-light-primary-container text-light-primary'
              : currentIdx === 1
              ? 'bg-light-warning-container text-light-on-warning-container'
              : 'bg-light-error-container text-light-on-error-container'
          }`}
        >
          {level}:{' '}
          {language === 'hi'
            ? ESCALATION_TIERS[currentIdx]?.roleTitleHi
            : ESCALATION_TIERS[currentIdx]?.roleTitle}
        </span>
      </div>

      {/* Horizontal 4-Step Escalation Ladder */}
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {ESCALATION_TIERS.map((tier, idx) => {
          const isCurrent = idx === currentIdx;
          const isPassed = idx < currentIdx;

          return (
            <li
              key={tier.level}
              className={`rounded-lg border px-2.5 py-2 flex flex-col gap-0.5 transition-colors ${
                isCurrent
                  ? currentIdx >= 2
                    ? 'bg-light-error-container/70 border-light-error text-light-on-error-container'
                    : currentIdx === 1
                    ? 'bg-light-warning-container/80 border-light-warning text-light-on-warning-container'
                    : 'bg-light-primary-container border-light-primary text-light-on-primary-container'
                  : isPassed
                  ? 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface-variant'
                  : 'bg-light-surface-container-lowest/60 border-light-outline-variant/60 text-light-outline'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] font-bold tabular-nums">
                  {tier.code}
                </span>
                {isPassed ? (
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-light-tertiary shrink-0"
                    aria-hidden="true"
                  />
                ) : isCurrent && currentIdx > 0 ? (
                  <ShieldAlert
                    className="w-3.5 h-3.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : null}
              </div>
              <span className="text-xs font-semibold leading-tight truncate">
                {language === 'hi' ? tier.roleTitleHi : tier.roleTitle}
              </span>
            </li>
          );
        })}
      </ol>

      {latestEntry && (
        <p className="text-xs text-light-on-surface-variant text-pretty">
          <strong className="font-semibold text-light-on-surface">
            {language === 'hi' ? 'ताज़ा स्थिति: ' : 'Latest Escalation Log: '}
          </strong>
          {latestEntry.reason}
        </p>
      )}
    </div>
  );
}
