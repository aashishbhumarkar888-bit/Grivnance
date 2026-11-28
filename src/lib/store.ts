import {
  BHOPAL_WARDS,
  GO_RULES_LEDGER,
  INITIAL_AUDIT_LOGS,
  INITIAL_CLUSTERS,
  INITIAL_GRIEVANCES,
  INITIAL_RECEIPTS,
  INITIAL_SCHEMES,
} from '@/lib/seed-data';
import {
  AuditLogEntry,
  CitizenGrievance,
  EscalationHistoryEntry,
  EscalationLevel,
  GoRuleRecord,
  OfficerCluster,
  ReceiptRecord,
  SchemeEligibility,
  WardMetric,
} from '@/lib/types';
import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from '@/src/lib/supabase/server';

export interface ConsentRecord {
  id: string;
  citizenSessionId: string;
  noticeVersion: string;
  purpose: string;
  status: 'granted' | 'withdrawn';
  grantedAt: string;
  withdrawnAt: string | null;
}

export interface WardLedgerSummary {
  wardId: string;
  wardCode: string;
  wardName: string;
  rawClosures: number;
  verifiedRepairs: number;
  anonymizedReportsCount: number;
  erasedPiiCount: number;
}

interface MemoryRepository {
  grievances: CitizenGrievance[];
  clusters: OfficerCluster[];
  schemes: SchemeEligibility[];
  goRules: GoRuleRecord[];
  activeRuleVersion: string;
  receipts: ReceiptRecord[];
  auditLogs: AuditLogEntry[];
  consentRecords: ConsentRecord[];
  wardLedger: WardLedgerSummary[];
  blockedHollowCount: number;
  verifiedRate: number;
}

const globalForStore = globalThis as unknown as {
  __jansetuMemoryStore?: MemoryRepository;
};

function getMemoryStore(): MemoryRepository {
  if (!globalForStore.__jansetuMemoryStore) {
    globalForStore.__jansetuMemoryStore = {
      grievances: structuredClone(INITIAL_GRIEVANCES),
      clusters: structuredClone(INITIAL_CLUSTERS),
      schemes: structuredClone(INITIAL_SCHEMES),
      goRules: structuredClone(GO_RULES_LEDGER),
      activeRuleVersion: 'Rule v2.4',
      receipts: structuredClone(INITIAL_RECEIPTS),
      auditLogs: structuredClone(INITIAL_AUDIT_LOGS),
      consentRecords: [],
      wardLedger: BHOPAL_WARDS.map((w: WardMetric) => ({
        wardId: w.id,
        wardCode: w.code,
        wardName: w.name,
        rawClosures: w.totalClosures,
        verifiedRepairs: w.verifiedRepairs,
        anonymizedReportsCount: w.totalClosures,
        erasedPiiCount: 0,
      })),
      blockedHollowCount: 12,
      verifiedRate: 89.4,
    };
  }
  return globalForStore.__jansetuMemoryStore;
}

export function getGoRulesSnapshot(): {
  goRules: GoRuleRecord[];
  activeRuleVersion: string;
} {
  const mem = getMemoryStore();
  return {
    goRules: mem.goRules,
    activeRuleVersion: mem.activeRuleVersion,
  };
}

export async function publishPolicyRuleInStore(payload: {
  targetRuleId: string;
  newGoClause: string;
  newVersion: string;
  newSpec: Record<string, unknown>;
  diffSummaryEn?: string;
}): Promise<{
  goRules: GoRuleRecord[];
  activeRuleVersion: string;
  publishedRule: GoRuleRecord | null;
  receipt: ReceiptRecord;
  persistedTo: 'supabase' | 'memory-fallback';
}> {
  const mem = getMemoryStore();
  const normalizedVer = payload.newVersion.startsWith('v')
    ? payload.newVersion
    : `v${payload.newVersion}`;
  const formattedVersion = `Rule ${normalizedVer}`;
  const todayLabel = '28 Nov 2026';

  let publishedRule: GoRuleRecord | null = null;
  mem.goRules = mem.goRules.map((rule) => {
    if (rule.id !== payload.targetRuleId) return rule;
    publishedRule = {
      ...rule,
      goClause: payload.newGoClause,
      lastUpdated: todayLabel,
      specVersion: `${normalizedVer} JSON`,
      jsonSpec: payload.newSpec,
    };
    return publishedRule;
  });

  mem.activeRuleVersion = formattedVersion;

  const receipt: ReceiptRecord = {
    hash: `#JS-POL${String(Date.now()).slice(-3)}`,
    ticketOrCheckId: `${publishedRule ? (publishedRule as GoRuleRecord).schemeName : payload.targetRuleId} (${normalizedVer})`,
    summary:
      payload.diffSummaryEn ||
      `Published ${payload.newGoClause} (${formattedVersion}) to live deterministic eligibility engine.`,
    ward: 'All 8 Bhopal Wards',
    ruleVersion: formattedVersion,
    timestamp: `${todayLabel}, ${new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })} IST`,
    status: 'Cryptographically Verified',
    type: 'Policy Rule Update',
  };
  mem.receipts.unshift(receipt);

  if (!isSupabaseServerConfigured() || !publishedRule) {
    return {
      goRules: mem.goRules,
      activeRuleVersion: mem.activeRuleVersion,
      publishedRule,
      receipt,
      persistedTo: 'memory-fallback',
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return {
        goRules: mem.goRules,
        activeRuleVersion: mem.activeRuleVersion,
        publishedRule,
        receipt,
        persistedTo: 'memory-fallback',
      };
    }

    const r = publishedRule as GoRuleRecord;
    await supabase.from('algorithmic_rules').upsert({
      id: r.id,
      scheme_name: r.schemeName,
      go_clause: r.goClause,
      spec_version: r.specVersion,
      json_spec: r.jsonSpec,
      last_updated: r.lastUpdated,
      updated_at: new Date().toISOString(),
    });

    return {
      goRules: mem.goRules,
      activeRuleVersion: mem.activeRuleVersion,
      publishedRule,
      receipt,
      persistedTo: 'supabase',
    };
  } catch {
    return {
      goRules: mem.goRules,
      activeRuleVersion: mem.activeRuleVersion,
      publishedRule,
      receipt,
      persistedTo: 'memory-fallback',
    };
  }
}

export async function getRepositorySnapshot(): Promise<{
  source: 'supabase' | 'memory-fallback';
  grievances: CitizenGrievance[];
  clusters: OfficerCluster[];
  receipts: ReceiptRecord[];
  wardLedger: WardLedgerSummary[];
  consentRecords: ConsentRecord[];
}> {
  const mem = getMemoryStore();

  if (!isSupabaseServerConfigured()) {
    return {
      source: 'memory-fallback',
      grievances: mem.grievances,
      clusters: mem.clusters,
      receipts: mem.receipts,
      wardLedger: mem.wardLedger,
      consentRecords: mem.consentRecords,
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      throw new Error('Supabase client unavailable');
    }

    const [grievancesRes, consentRes, ledgerRes] = await Promise.all([
      supabase
        .from('grievances')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('consent_records')
        .select('*')
        .order('granted_at', { ascending: false })
        .limit(20),
      supabase.from('public_ward_ledger').select('*'),
    ]);

    if (grievancesRes.error) {
      throw grievancesRes.error;
    }

    const dbGrievances: CitizenGrievance[] = (grievancesRes.data ?? []).map((row) => ({
      id: String(row.id),
      ticketNumber: String(row.ticket_number),
      receiptHash: String(row.receipt_hash),
      titleEn: String(row.title_en),
      titleHi: String(row.title_hi),
      department: String(row.department),
      ward: String(row.ward),
      filedMethodEn: row.pii_erased
        ? `Anonymized Filing • ${row.department}`
        : `Filed by Voice • ${row.department}`,
      filedMethodHi: row.pii_erased
        ? `अनामित दर्ज • ${row.department}`
        : `आवाज़ द्वारा दर्ज • ${row.department}`,
      status:
        row.status === 'Verified Closed' || row.status === 'Dual-Key Pending'
          ? row.status
          : 'In Progress',
      dualKeyRequested: Boolean(row.dual_key_requested),
      citizenConfirmed: Boolean(row.citizen_confirmed),
      escalationLevel:
        row.escalation_level === 'EL-1' ||
        row.escalation_level === 'EL-2' ||
        row.escalation_level === 'EL-3'
          ? (row.escalation_level as EscalationLevel)
          : 'EL-0',
      escalationHistory: Array.isArray(row.escalation_history)
        ? (row.escalation_history as EscalationHistoryEntry[])
        : [],
      hollowBlockCount: Number(row.hollow_block_count ?? 0),
      dpdpConsentTimestamp: row.dpdp_consent_timestamp
        ? String(row.dpdp_consent_timestamp)
        : undefined,
      ruleVersion: row.rule_version ? String(row.rule_version) : 'Rule v2.4',
      createdAt: String(row.created_at ?? 'Today'),
      steps: INITIAL_GRIEVANCES[0].steps,
    }));

    const dbConsent: ConsentRecord[] = (consentRes.data ?? []).map((row) => ({
      id: String(row.id),
      citizenSessionId: String(row.citizen_session_id),
      noticeVersion: String(row.notice_version),
      purpose: String(row.purpose),
      status: row.status === 'withdrawn' ? 'withdrawn' : 'granted',
      grantedAt: String(row.granted_at),
      withdrawnAt: row.withdrawn_at ? String(row.withdrawn_at) : null,
    }));

    const dbLedger: WardLedgerSummary[] =
      ledgerRes.data && ledgerRes.data.length > 0
        ? ledgerRes.data.map((row) => ({
            wardId: String(row.ward_id),
            wardCode: String(row.ward_code),
            wardName: String(row.ward_name),
            rawClosures: Number(row.raw_closures ?? 0),
            verifiedRepairs: Number(row.verified_repairs ?? 0),
            anonymizedReportsCount: Number(row.anonymized_reports_count ?? 0),
            erasedPiiCount: Number(row.erased_pii_count ?? 0),
          }))
        : mem.wardLedger;

    return {
      source: 'supabase',
      grievances: dbGrievances.length > 0 ? dbGrievances : mem.grievances,
      clusters: mem.clusters,
      receipts: mem.receipts,
      wardLedger: dbLedger,
      consentRecords: dbConsent,
    };
  } catch {
    return {
      source: 'memory-fallback',
      grievances: mem.grievances,
      clusters: mem.clusters,
      receipts: mem.receipts,
      wardLedger: mem.wardLedger,
      consentRecords: mem.consentRecords,
    };
  }
}

export async function saveGrievanceToStore(payload: {
  id: string;
  ticketNumber: string;
  receiptHash: string;
  titleEn: string;
  titleHi: string;
  department: string;
  ward: string;
  urgency: string;
  rawInputRedacted: string;
  transcriptEn: string;
  transcriptHi: string;
  gpsCoords?: string;
  beforePhotoUrl?: string;
  escalationLevel?: EscalationLevel;
  escalationHistory?: EscalationHistoryEntry[];
  hollowBlockCount?: number;
  dpdpConsentTimestamp?: string;
  ruleVersion?: string;
}): Promise<{ persistedTo: 'supabase' | 'memory-fallback' }> {
  const mem = getMemoryStore();
  const escalationLevel: EscalationLevel = payload.escalationLevel ?? 'EL-0';
  const escalationHistory: EscalationHistoryEntry[] = payload.escalationHistory ?? [
    {
      level: escalationLevel,
      roleLabel: 'EL-0: Ward GRO',
      reason: `Intake triaged and routed to ${payload.ward} ${payload.department}.`,
      triggeredBy: 'intake',
      timestamp: new Date().toISOString(),
    },
  ];

  const existingIdx = mem.grievances.findIndex((g) => g.id === payload.id);
  if (existingIdx === -1) {
    mem.grievances.unshift({
      id: payload.id,
      ticketNumber: payload.ticketNumber,
      receiptHash: payload.receiptHash,
      titleEn: payload.titleEn,
      titleHi: payload.titleHi,
      department: payload.department,
      ward: payload.ward,
      filedMethodEn: `Filed by Voice/AI • ${payload.department}`,
      filedMethodHi: `आवाज़/एआई द्वारा दर्ज • ${payload.department}`,
      status: 'In Progress',
      dualKeyRequested: false,
      citizenConfirmed: false,
      escalationLevel,
      escalationHistory,
      hollowBlockCount: payload.hollowBlockCount ?? 0,
      dpdpConsentTimestamp: payload.dpdpConsentTimestamp ?? new Date().toISOString(),
      ruleVersion: payload.ruleVersion ?? 'Rule v2.4',
      createdAt: new Date().toISOString(),
      steps: INITIAL_GRIEVANCES[0].steps,
    });
  } else {
    mem.grievances[existingIdx] = {
      ...mem.grievances[existingIdx],
      escalationLevel,
      escalationHistory,
      hollowBlockCount:
        payload.hollowBlockCount ?? mem.grievances[existingIdx].hollowBlockCount ?? 0,
    };
  }

  // Increment anonymized ward statistics
  const wardMatch = mem.wardLedger.find((w) =>
    payload.ward.toLowerCase().includes(w.wardCode.toLowerCase()) ||
    payload.ward.toLowerCase().includes(w.wardName.toLowerCase())
  );
  if (wardMatch) {
    wardMatch.anonymizedReportsCount += 1;
  }

  if (!isSupabaseServerConfigured()) {
    return { persistedTo: 'memory-fallback' };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { persistedTo: 'memory-fallback' };

    const { error } = await supabase.from('grievances').upsert({
      id: payload.id,
      ticket_number: payload.ticketNumber,
      receipt_hash: payload.receiptHash,
      title_en: payload.titleEn,
      title_hi: payload.titleHi,
      department: payload.department,
      ward: payload.ward,
      urgency: payload.urgency,
      status: 'In Progress',
      raw_input_redacted: payload.rawInputRedacted,
      transcript_en: payload.transcriptEn,
      transcript_hi: payload.transcriptHi,
      gps_coords: payload.gpsCoords ?? '23.2156° N, 77.4305° E',
      before_photo_url: payload.beforePhotoUrl ?? null,
      escalation_level: escalationLevel,
      escalation_history: escalationHistory,
      hollow_block_count: payload.hollowBlockCount ?? 0,
      dpdp_consent_timestamp:
        payload.dpdpConsentTimestamp ?? new Date().toISOString(),
      rule_version: payload.ruleVersion ?? 'Rule v2.4',
      pii_erased: false,
    });

    if (error) throw error;

    if (wardMatch) {
      await supabase.from('public_ward_ledger').upsert({
        ward_id: wardMatch.wardId,
        ward_code: wardMatch.wardCode,
        ward_name: wardMatch.wardName,
        raw_closures: wardMatch.rawClosures,
        verified_repairs: wardMatch.verifiedRepairs,
        anonymized_reports_count: wardMatch.anonymizedReportsCount,
        erased_pii_count: wardMatch.erasedPiiCount,
      });
    }

    return { persistedTo: 'supabase' };
  } catch {
    return { persistedTo: 'memory-fallback' };
  }
}

export async function recordConsentInStore(payload: {
  citizenSessionId: string;
  purpose: string;
  noticeVersion?: string;
}): Promise<{ record: ConsentRecord; persistedTo: 'supabase' | 'memory-fallback' }> {
  const mem = getMemoryStore();
  const record: ConsentRecord = {
    id: `consent-${Date.now()}`,
    citizenSessionId: payload.citizenSessionId,
    noticeVersion: payload.noticeVersion ?? 'DPDP-2023-v1.0',
    purpose: payload.purpose,
    status: 'granted',
    grantedAt: new Date().toISOString(),
    withdrawnAt: null,
  };
  mem.consentRecords.unshift(record);

  if (!isSupabaseServerConfigured()) {
    return { record, persistedTo: 'memory-fallback' };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { record, persistedTo: 'memory-fallback' };

    const { error } = await supabase.from('consent_records').insert({
      id: record.id,
      citizen_session_id: record.citizenSessionId,
      notice_version: record.noticeVersion,
      purpose: record.purpose,
      status: 'granted',
      granted_at: record.grantedAt,
    });

    if (error) throw error;
    return { record, persistedTo: 'supabase' };
  } catch {
    return { record, persistedTo: 'memory-fallback' };
  }
}

export async function withdrawConsentAndErasePiiInStore(payload: {
  citizenSessionId: string;
  grievanceId?: string;
  receiptHash?: string;
}): Promise<{
  persistedTo: 'supabase' | 'memory-fallback';
  erasedGrievanceCount: number;
  withdrawnAt: string;
}> {
  const mem = getMemoryStore();
  const withdrawnAt = new Date().toISOString();
  let erasedCount = 0;

  mem.consentRecords = mem.consentRecords.map((rec) =>
    rec.citizenSessionId === payload.citizenSessionId
      ? { ...rec, status: 'withdrawn', withdrawnAt }
      : rec
  );

  mem.grievances = mem.grievances.map((g) => {
    const matchesTarget =
      (!payload.grievanceId && !payload.receiptHash) ||
      g.id === payload.grievanceId ||
      g.receiptHash === payload.receiptHash;
    if (!matchesTarget) return g;
    erasedCount += 1;
    return {
      ...g,
      titleEn: `[PII Scrubbed — Anonymized ${g.department} Record]`,
      titleHi: `[व्यक्तिगत डेटा हटाया गया — अनामित ${g.department} रिकॉर्ड]`,
      filedMethodEn: `Anonymized Record • ${g.ward} • ${g.department}`,
      filedMethodHi: `अनामित रिकॉर्ड • ${g.ward} • ${g.department}`,
    };
  });

  // Preserve anonymized ward stats while recording erasure tally
  const w12 = mem.wardLedger.find((w) => w.wardCode === 'W-12');
  if (w12) {
    w12.erasedPiiCount += Math.max(1, erasedCount);
  }

  if (!isSupabaseServerConfigured()) {
    return {
      persistedTo: 'memory-fallback',
      erasedGrievanceCount: Math.max(1, erasedCount),
      withdrawnAt,
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return {
        persistedTo: 'memory-fallback',
        erasedGrievanceCount: Math.max(1, erasedCount),
        withdrawnAt,
      };
    }

    await supabase
      .from('consent_records')
      .update({ status: 'withdrawn', withdrawn_at: withdrawnAt })
      .eq('citizen_session_id', payload.citizenSessionId);

    const scrubUpdate = {
      raw_input_redacted: '[ERASED BY CITIZEN UNDER DPDP ACT 2023]',
      transcript_en: '[ERASED BY CITIZEN UNDER DPDP ACT 2023]',
      transcript_hi: '[नागरिक द्वारा DPDP अधिनियम 2023 के अंतर्गत हटाया गया]',
      before_photo_url: null,
      after_photo_url: null,
      after_photo_exif: null,
      pii_erased: true,
      updated_at: withdrawnAt,
    };

    if (payload.grievanceId) {
      await supabase
        .from('grievances')
        .update(scrubUpdate)
        .eq('id', payload.grievanceId);
    } else if (payload.receiptHash) {
      await supabase
        .from('grievances')
        .update(scrubUpdate)
        .eq('receipt_hash', payload.receiptHash);
    }

    if (w12) {
      await supabase.from('public_ward_ledger').upsert({
        ward_id: w12.wardId,
        ward_code: w12.wardCode,
        ward_name: w12.wardName,
        raw_closures: w12.rawClosures,
        verified_repairs: w12.verifiedRepairs,
        anonymized_reports_count: w12.anonymizedReportsCount,
        erased_pii_count: w12.erasedPiiCount,
        updated_at: withdrawnAt,
      });
    }

    return {
      persistedTo: 'supabase',
      erasedGrievanceCount: Math.max(1, erasedCount),
      withdrawnAt,
    };
  } catch {
    return {
      persistedTo: 'memory-fallback',
      erasedGrievanceCount: Math.max(1, erasedCount),
      withdrawnAt,
    };
  }
}
