import { GraiDimensions } from '@/lib/types';

export interface GraiBreakdown {
  composite: number;
  tier: 'Exemplary' | 'Moderate' | 'Needs Oversight';
  dimensions: Array<{
    key: keyof GraiDimensions;
    label: string;
    subtitle: string;
    score: number;
  }>;
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function computeGraiComposite(dims: GraiDimensions): number {
  const e = clampScore(dims.efficiency);
  const f = clampScore(dims.feedback);
  const d = clampScore(dims.domain);
  const o = clampScore(dims.organizationalCommitment);
  // Equal 25% DARPG GRAI pillar weighting normalized to 0-100
  return Math.round((e + f + d + o) / 4);
}

export function getGraiTier(composite: number): GraiBreakdown['tier'] {
  if (composite >= 85) return 'Exemplary';
  if (composite >= 65) return 'Moderate';
  return 'Needs Oversight';
}

export function buildGraiBreakdown(dims: GraiDimensions): GraiBreakdown {
  const composite = computeGraiComposite(dims);
  return {
    composite,
    tier: getGraiTier(composite),
    dimensions: [
      {
        key: 'efficiency',
        label: 'Efficiency',
        subtitle: '21-Day SLA Adherence',
        score: clampScore(dims.efficiency),
      },
      {
        key: 'feedback',
        label: 'Feedback',
        subtitle: 'Dual-Key Citizen Sign-Off',
        score: clampScore(dims.feedback),
      },
      {
        key: 'domain',
        label: 'Domain',
        subtitle: 'SRA First-Pass Quality',
        score: clampScore(dims.domain),
      },
      {
        key: 'organizationalCommitment',
        label: 'Org. Commitment',
        subtitle: 'Low Escalation Rate',
        score: clampScore(dims.organizationalCommitment),
      },
    ],
  };
}
