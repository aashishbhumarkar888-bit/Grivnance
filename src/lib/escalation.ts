import { EscalationHistoryEntry, EscalationLevel } from '@/lib/types';

export interface EscalationTierMeta {
  level: EscalationLevel;
  code: EscalationLevel;
  roleTitle: string;
  roleTitleHi: string;
  slaLabel: string;
}

export const ESCALATION_TIERS: EscalationTierMeta[] = [
  {
    level: 'EL-0',
    code: 'EL-0',
    roleTitle: 'Ward GRO',
    roleTitleHi: 'वार्ड GRO',
    slaLabel: '0–48h Intake',
  },
  {
    level: 'EL-1',
    code: 'EL-1',
    roleTitle: 'Zonal Officer',
    roleTitleHi: 'जोनल अधिकारी',
    slaLabel: 'Zonal Review',
  },
  {
    level: 'EL-2',
    code: 'EL-2',
    roleTitle: 'Dept Head',
    roleTitleHi: 'विभाग प्रमुख',
    slaLabel: 'Directorate',
  },
  {
    level: 'EL-3',
    code: 'EL-3',
    roleTitle: 'Municipal Commissioner',
    roleTitleHi: 'नगर आयुक्त',
    slaLabel: 'Apex Oversight',
  },
];

const ORDER: EscalationLevel[] = ['EL-0', 'EL-1', 'EL-2', 'EL-3'];

export function getEscalationTierMeta(level: EscalationLevel): EscalationTierMeta {
  return ESCALATION_TIERS.find((t) => t.level === level) ?? ESCALATION_TIERS[0];
}

export function getEscalationIndex(level: EscalationLevel): number {
  const idx = ORDER.indexOf(level);
  return idx === -1 ? 0 : idx;
}

export function escalateTier(params: {
  currentLevel: EscalationLevel;
  reason: string;
  triggeredBy: EscalationHistoryEntry['triggeredBy'];
  history: EscalationHistoryEntry[];
  timestamp?: string;
}): {
  nextLevel: EscalationLevel;
  nextHistory: EscalationHistoryEntry[];
  escalated: boolean;
} {
  const { currentLevel, reason, triggeredBy, history, timestamp } = params;
  const idx = getEscalationIndex(currentLevel);
  const nextIdx = Math.min(ORDER.length - 1, idx + 1);
  const nextLevel = ORDER[nextIdx];
  const escalated = nextIdx > idx;
  const meta = getEscalationTierMeta(nextLevel);

  const entry: EscalationHistoryEntry = {
    level: nextLevel,
    roleLabel: `${nextLevel}: ${meta.roleTitle}`,
    reason: escalated
      ? reason
      : `${reason} (Already at Apex Tier EL-3: Municipal Commissioner)`,
    triggeredBy,
    timestamp: timestamp ?? new Date().toISOString(),
  };

  return {
    nextLevel,
    nextHistory: [...history, entry],
    escalated,
  };
}

export function evaluateAutoEscalationTrigger(params: {
  currentLevel: EscalationLevel;
  hollowBlockCount: number;
  slaHoursRemaining?: number;
  reopenRequested?: boolean;
}): {
  shouldEscalate: boolean;
  triggeredBy: EscalationHistoryEntry['triggeredBy'] | null;
  reason: string | null;
} {
  const { currentLevel, hollowBlockCount, slaHoursRemaining, reopenRequested } = params;

  if (reopenRequested) {
    return {
      shouldEscalate: currentLevel !== 'EL-3',
      triggeredBy: 'citizen_reopen',
      reason:
        'Citizen rejected desk closure and reopened ticket during Dual-Key Confirmation (+1 tier auto-escalation).',
    };
  }

  if (typeof slaHoursRemaining === 'number' && slaHoursRemaining < 48) {
    return {
      shouldEscalate: currentLevel !== 'EL-3',
      triggeredBy: 'sla_breach',
      reason: `SLA remaining dropped below 48 hours (${slaHoursRemaining}h left) — CPGRAMS auto-escalation triggered.`,
    };
  }

  if (hollowBlockCount >= 2) {
    return {
      shouldEscalate: currentLevel !== 'EL-3',
      triggeredBy: 'sra_hollow_block',
      reason: `${hollowBlockCount} SRA hollow-closure blocks intercepted — escalated to senior oversight.`,
    };
  }

  return {
    shouldEscalate: false,
    triggeredBy: null,
    reason: null,
  };
}
