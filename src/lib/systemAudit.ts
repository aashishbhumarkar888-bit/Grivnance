import { WardMetric } from '@/lib/types';

export type AuditTrendFilter = 'focus' | 'deteriorating' | 'all';

export type WardTrendStatus = 'deteriorating' | 'watch' | 'improving';

export interface WardSeriesMeta {
  id: string;
  code: string;
  name: string;
  fullTitle: string;
  color: string;
  startRate: number;
  currentRate: number;
  delta30d: number;
  delta7d: number;
  status: WardTrendStatus;
  signalNote: string;
}

export interface DailyAuditPoint {
  dayIndex: number;
  dateLabel: string;
  municipalAvg: number;
  [wardCode: string]: number | string;
}

export interface SystemAuditDataset {
  points: DailyAuditPoint[];
  wardSummaries: WardSeriesMeta[];
  deterioratingWards: WardSeriesMeta[];
  municipalStartRate: number;
  municipalCurrentRate: number;
  municipalDelta30d: number;
  benchmarkRate: number;
}

interface WardTrajectoryProfile {
  startRate: number;
  color: string;
  curveBias: number;
  signalNote: string;
}

const WARD_TRAJECTORY_PROFILES: Record<string, WardTrajectoryProfile> = {
  'W-12': {
    startRate: 76.0,
    color: '#BA1A1A',
    curveBias: 1.35,
    signalNote: 'Drop driven by Arera water main bursts & SRA blocks',
  },
  'W-16': {
    startRate: 71.0,
    color: '#A73A00',
    curveBias: 1.25,
    signalNote: 'Low Dual-Key sign-off & delayed field verification',
  },
  'W-14': {
    startRate: 81.0,
    color: '#904D00',
    curveBias: 1.15,
    signalNote: 'Zone-4 water turbidity backlog lowering SLA score',
  },
  'W-04': {
    startRate: 82.0,
    color: '#B45309',
    curveBias: 1.05,
    signalNote: 'Mild dip from pending lighting contractor proofs',
  },
  'W-08': {
    startRate: 83.0,
    color: '#475569',
    curveBias: 0.95,
    signalNote: 'Steady culvert clearance keeping rate near target',
  },
  'W-10': {
    startRate: 87.0,
    color: '#2563EB',
    curveBias: 0.9,
    signalNote: 'Consistent EXIF compliance across Kolar North',
  },
  'W-01': {
    startRate: 88.0,
    color: '#0D9488',
    curveBias: 0.95,
    signalNote: 'Strong SLA adherence and prompt citizen confirmations',
  },
  'W-09': {
    startRate: 89.0,
    color: '#059669',
    curveBias: 0.85,
    signalNote: 'Top performing ward with 94% Dual-Key verification',
  },
};

const BENCHMARK_TARGET_RATE = 85;
const TOTAL_DAYS = 30;
const END_DATE_UTC = Date.UTC(2026, 10, 28); // 28 Nov 2026

function formatUtcShortDate(timestampMs: number): string {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const dt = new Date(timestampMs);
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${months[dt.getUTCMonth()]} ${day}`;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampRate(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return round1(Math.max(0, Math.min(100, value)));
}

/**
 * Deterministically builds a 30-day verified resolution rate dataset for all Bhopal wards,
 * preserving each ward's live current rate while revealing deteriorating 30-day slopes.
 */
export function buildWard30DayTrend(
  wards: WardMetric[],
  liveMunicipalRate?: number
): SystemAuditDataset {
  const safeWards = wards.length > 0 ? wards : [];
  const points: DailyAuditPoint[] = [];

  for (let day = 0; day < TOTAL_DAYS; day += 1) {
    const progress = day / (TOTAL_DAYS - 1);
    const dateMs = END_DATE_UTC - (TOTAL_DAYS - 1 - day) * 86_400_000;
    const point: DailyAuditPoint = {
      dayIndex: day + 1,
      dateLabel: formatUtcShortDate(dateMs),
      municipalAvg: 0,
    };

    let sumRates = 0;
    for (let wIdx = 0; wIdx < safeWards.length; wIdx += 1) {
      const ward = safeWards[wIdx];
      const profile = WARD_TRAJECTORY_PROFILES[ward.code] ?? {
        startRate: ward.verifiedRate,
        color: '#475569',
        curveBias: 1.0,
        signalNote: 'Routine ward verification cadence',
      };

      const start = profile.startRate;
      const end = ward.verifiedRate;
      const shapedProgress = Math.pow(progress, profile.curveBias);
      // Subtle deterministic micro-wave that zeroes out at day 0 and day 29
      const wave =
        day === 0 || day === TOTAL_DAYS - 1
          ? 0
          : Math.sin((day + wIdx * 1.7) * 0.65) * 0.9;
      const value = clampRate(start + (end - start) * shapedProgress + wave);

      point[ward.code] = value;
      sumRates += value;
    }

    const computedAvg = safeWards.length > 0 ? round1(sumRates / safeWards.length) : 0;
    if (
      day === TOTAL_DAYS - 1 &&
      typeof liveMunicipalRate === 'number' &&
      Number.isFinite(liveMunicipalRate)
    ) {
      point.municipalAvg = clampRate(liveMunicipalRate);
    } else {
      // Shift historical average smoothly toward liveMunicipalRate if adjusted by closures
      const baseEndAvg =
        safeWards.length > 0
          ? safeWards.reduce((acc, w) => acc + w.verifiedRate, 0) / safeWards.length
          : 0;
      const liveOffset =
        typeof liveMunicipalRate === 'number' && Number.isFinite(liveMunicipalRate)
          ? (liveMunicipalRate - baseEndAvg) * progress
          : 0;
      point.municipalAvg = clampRate(computedAvg + liveOffset);
    }

    points.push(point);
  }

  const firstPoint = points[0];
  const weekAgoPoint = points[Math.max(0, points.length - 8)];
  const lastPoint = points[points.length - 1];

  const wardSummaries: WardSeriesMeta[] = safeWards.map((ward) => {
    const profile = WARD_TRAJECTORY_PROFILES[ward.code] ?? {
      startRate: ward.verifiedRate,
      color: '#475569',
      curveBias: 1.0,
      signalNote: 'Routine ward verification cadence',
    };
    const startRate = Number(firstPoint?.[ward.code] ?? profile.startRate);
    const weekAgoRate = Number(weekAgoPoint?.[ward.code] ?? ward.verifiedRate);
    const currentRate = Number(lastPoint?.[ward.code] ?? ward.verifiedRate);
    const delta30d = round1(currentRate - startRate);
    const delta7d = round1(currentRate - weekAgoRate);

    let status: WardTrendStatus = 'improving';
    if (delta30d <= -5 || currentRate < 75) {
      status = 'deteriorating';
    } else if (delta30d < 0) {
      status = 'watch';
    }

    return {
      id: ward.id,
      code: ward.code,
      name: ward.name,
      fullTitle: ward.fullTitle,
      color: profile.color,
      startRate,
      currentRate,
      delta30d,
      delta7d,
      status,
      signalNote: profile.signalNote,
    };
  });

  // Sort deteriorating / worst delta first so officers spot regression immediately
  const sortedSummaries = [...wardSummaries].sort((a, b) => {
    if (a.delta30d !== b.delta30d) return a.delta30d - b.delta30d;
    return a.currentRate - b.currentRate;
  });

  const deterioratingWards = sortedSummaries.filter(
    (w) => w.status === 'deteriorating' || w.status === 'watch'
  );

  const municipalStartRate = Number(firstPoint?.municipalAvg ?? 0);
  const municipalCurrentRate = Number(lastPoint?.municipalAvg ?? 0);

  return {
    points,
    wardSummaries: sortedSummaries,
    deterioratingWards,
    municipalStartRate,
    municipalCurrentRate,
    municipalDelta30d: round1(municipalCurrentRate - municipalStartRate),
    benchmarkRate: BENCHMARK_TARGET_RATE,
  };
}

export function selectVisibleWardSeries(
  summaries: WardSeriesMeta[],
  filter: AuditTrendFilter,
  spotlightWardCode?: string
): WardSeriesMeta[] {
  let base: WardSeriesMeta[];
  if (filter === 'deteriorating') {
    base = summaries.filter((w) => w.delta30d < 0);
  } else if (filter === 'focus') {
    base = summaries.filter((w) => w.status === 'deteriorating');
  } else {
    base = summaries;
  }

  if (spotlightWardCode && !base.some((w) => w.code === spotlightWardCode)) {
    const spotlight = summaries.find((w) => w.code === spotlightWardCode);
    if (spotlight) {
      return [...base, spotlight];
    }
  }

  return base;
}
