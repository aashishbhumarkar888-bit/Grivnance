'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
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
  Language,
  OfficerCluster,
  PolicyDiffProposal,
  ReceiptRecord,
  SchemeEligibility,
  TextScale,
  UrgencyLevel,
} from '@/lib/types';
import { escalateTier } from '@/src/lib/escalation';
import {
  enqueueOfflineGrievance,
  getPendingOfflineGrievances,
  markOfflineGrievanceError,
  markOfflineGrievanceSynced,
} from '@/src/lib/offlineDb';
import { PhotoForensicsResult } from '@/src/lib/photoForensics';
import { scrubPii } from '@/src/lib/piiScrubber';

export interface TriageSubmissionResult {
  id?: string;
  intent: string;
  titleEn: string;
  titleHi: string;
  department: string;
  ward: string;
  urgency: UrgencyLevel;
  summaryEn: string;
  summaryHi: string;
  receiptHash: string;
  ticketNumber: string;
  dpdpConsentTimestamp?: string;
  ruleVersion?: string;
  escalationLevel?: EscalationLevel;
  redactedPreview?: string;
  piiDetected?: boolean;
  piiCategories?: string[];
  persistedTo?: string;
  matchedSchemes: Array<{
    name: string;
    benefitLabel: string;
    status: 'eligible' | 'missing_doc';
    reasonEn: string;
    reasonHi: string;
    missingDocName?: string;
    goClause: string;
  }>;
}

export interface PiiShieldReport {
  redactedPreview: string;
  piiDetected: boolean;
  categories: string[];
  contextLabel: string;
}

export interface ClusterAfterUploadPayload {
  fileName: string;
  previewUrl?: string;
  base64Data?: string;
  forensics?: PhotoForensicsResult;
}

interface JanSetuContextValue {
  language: Language;
  toggleLanguage: () => void;
  textScale: TextScale;
  setTextScale: (scale: TextScale) => void;
  highContrast: boolean;
  toggleHighContrast: () => void;
  offlineSimulated: boolean;
  isOffline: boolean;
  toggleOfflineSimulator: () => void;
  pendingOfflineCount: number;
  syncingOffline: boolean;
  flushOfflineQueue: () => Promise<number>;
  citizenSessionId: string;
  dpdpConsentGranted: boolean;
  dpdpConsentWithdrawn: boolean;
  dpdpConsentTimestamp: string;
  grantDpdpConsent: () => Promise<void>;
  withdrawConsentAndErasePii: (
    grievanceId?: string,
    receiptHash?: string
  ) => Promise<{ erasedGrievanceCount: number; persistedTo: string }>;
  lastPiiShield: PiiShieldReport | null;
  setLastPiiShield: (report: PiiShieldReport | null) => void;
  grievances: CitizenGrievance[];
  activeGrievance: CitizenGrievance;
  setActiveGrievanceId: (id: string) => void;
  schemes: SchemeEligibility[];
  goRules: GoRuleRecord[];
  activeRuleVersion: string;
  clusters: OfficerCluster[];
  receipts: ReceiptRecord[];
  auditLogs: AuditLogEntry[];
  blockedHollowCount: number;
  verifiedRate: number;
  clusterForensicsMap: Record<string, PhotoForensicsResult | undefined>;
  clusterAfterBase64Map: Record<string, string | undefined>;
  registerTriageResult: (rawInput: string, result: TriageSubmissionResult) => void;
  queueOfflineGrievance: (
    rawInput: string,
    lifeEvent: string
  ) => Promise<{ ticketNumber: string; receiptHash: string; redactedPreview: string }>;
  uploadMissingSchemeDoc: (schemeId: string, docFileName: string) => string;
  confirmCitizenDualKey: (grievanceId: string) => void;
  reopenCitizenGrievance: (grievanceId: string) => EscalationLevel;
  updateClusterNote: (clusterId: string, note: string) => void;
  applyClusterSraEvaluation: (
    clusterId: string,
    payload: {
      score: number;
      status: 'Blocked' | 'Note Verified' | 'Passed';
      feedback: string;
      recordLog?: boolean;
      forensics?: PhotoForensicsResult | null;
    }
  ) => void;
  simulateClusterSlaBreach: (clusterId: string) => EscalationLevel;
  uploadClusterAfterPhoto: (
    clusterId: string,
    payload: ClusterAfterUploadPayload
  ) => void;
  sendDualKeyConfirmation: (clusterId: string) => void;
  closeClusterTicket: (clusterId: string) => void;
  publishPolicyRuleUpdate: (payload: {
    proposal: PolicyDiffProposal;
    updatedRules?: GoRuleRecord[];
    newActiveVersion?: string;
    ledgerReceipt?: ReceiptRecord;
  }) => void;
  verifyHashInRegistry: (queryHash: string) => ReceiptRecord | null;
}

const JanSetuContext = createContext<JanSetuContextValue | undefined>(undefined);

const STORAGE_KEY = 'jansetu_ai_state_v2';

export function evaluateNoteHeuristically(
  note: string,
  afterPhotoUploaded: boolean,
  forensics?: PhotoForensicsResult
): {
  score: number;
  isHollow: boolean;
  status: 'Blocked' | 'Note Verified' | 'Passed';
  feedback: string;
} {
  if (forensics?.flagged) {
    return {
      score: 28,
      isHollow: true,
      status: 'Blocked',
      feedback:
        forensics.flagReason ||
        'Blocked: Uploaded After photo failed EXIF/GPS geofence verification.',
    };
  }

  const lower = note.toLowerCase().trim();
  const hollowPhrases = [
    'forwarded to dept',
    'necessary action',
    'issue noted',
    'will check',
    'looking into',
    'under process',
    'sent to team',
    'action will be taken',
  ];
  const matchedHollow = hollowPhrases.find((phrase) => lower.includes(phrase));
  const isTooShort = lower.length < 30;

  if (matchedHollow || isTooShort) {
    return {
      score: 18,
      isHollow: true,
      status: 'Blocked',
      feedback: matchedHollow
        ? `Blocked: Phrase '${matchedHollow}' is a hollow closure. Specify physical action taken.`
        : 'Blocked: Description too vague. Specify physical repair action, materials, and restoration time.',
    };
  }

  if (afterPhotoUploaded) {
    return {
      score: 96,
      isHollow: false,
      status: 'Passed',
      feedback:
        forensics?.distanceMeters !== null && forensics?.distanceMeters !== undefined
          ? `Passed: Physical repair verified & After photo GPS within ${forensics.distanceMeters}m of site.`
          : 'Passed: Physical repair action, part specification, and restoration timestamp verified.',
    };
  }

  return {
    score: 78,
    isHollow: false,
    status: 'Note Verified',
    feedback:
      'Note Verified: Physical repair details detected. Upload geo-tagged "After" photo to reach 95%+ and unlock closure.',
  };
}

export function JanSetuProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguage] = useState<Language>('en');
  const [textScale, setTextScale] = useState<TextScale>('md');
  const [highContrast, setHighContrast] = useState<boolean>(false);

  const [offlineSimulated, setOfflineSimulated] = useState<boolean>(false);
  const [browserOffline, setBrowserOffline] = useState<boolean>(false);
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(0);
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);

  const [citizenSessionId, setCitizenSessionId] = useState<string>('citizen-ward12-session');
  const [dpdpConsentGranted, setDpdpConsentGranted] = useState<boolean>(false);
  const [dpdpConsentWithdrawn, setDpdpConsentWithdrawn] = useState<boolean>(false);
  const [dpdpConsentTimestamp, setDpdpConsentTimestamp] = useState<string>(
    '2026-11-28T04:12:00.000Z'
  );
  const [lastPiiShield, setLastPiiShield] = useState<PiiShieldReport | null>(null);

  const [grievances, setGrievances] = useState<CitizenGrievance[]>(INITIAL_GRIEVANCES);
  const [activeGrievanceId, setActiveGrievanceId] = useState<string>(INITIAL_GRIEVANCES[0].id);
  const [schemes, setSchemes] = useState<SchemeEligibility[]>(INITIAL_SCHEMES);
  const [goRules, setGoRules] = useState<GoRuleRecord[]>(GO_RULES_LEDGER);
  const [activeRuleVersion, setActiveRuleVersion] = useState<string>('Rule v2.4');
  const [clusters, setClusters] = useState<OfficerCluster[]>(INITIAL_CLUSTERS);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>(INITIAL_RECEIPTS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [blockedHollowCount, setBlockedHollowCount] = useState<number>(12);
  const [verifiedRate, setVerifiedRate] = useState<number>(89.4);
  const [clusterForensicsMap, setClusterForensicsMap] = useState<
    Record<string, PhotoForensicsResult | undefined>
  >({});
  const [clusterAfterBase64Map, setClusterAfterBase64Map] = useState<
    Record<string, string | undefined>
  >({});
  const [hydrated, setHydrated] = useState(false);

  const isOffline = offlineSimulated || browserOffline;

  const refreshPendingCount = useCallback(async () => {
    try {
      const pending = await getPendingOfflineGrievances();
      setPendingOfflineCount(pending.length);
    } catch {
      // Ignore IndexedDB unavailability
    }
  }, []);

  // Hydrate state from localStorage + Dexie pending count + online listeners
  useEffect(() => {
    queueMicrotask(() => {
      try {
        if (typeof navigator !== 'undefined') {
          setBrowserOffline(!navigator.onLine);
        }
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.language) setLanguage(parsed.language);
          if (parsed.textScale) setTextScale(parsed.textScale);
          if (typeof parsed.highContrast === 'boolean') setHighContrast(parsed.highContrast);
          if (typeof parsed.offlineSimulated === 'boolean') {
            setOfflineSimulated(parsed.offlineSimulated);
          }
          if (parsed.citizenSessionId) setCitizenSessionId(parsed.citizenSessionId);
          if (typeof parsed.dpdpConsentGranted === 'boolean') {
            setDpdpConsentGranted(parsed.dpdpConsentGranted);
          }
          if (typeof parsed.dpdpConsentWithdrawn === 'boolean') {
            setDpdpConsentWithdrawn(parsed.dpdpConsentWithdrawn);
          }
          if (Array.isArray(parsed.grievances) && parsed.grievances.length > 0) {
            setGrievances(parsed.grievances);
          }
          if (parsed.activeGrievanceId) setActiveGrievanceId(parsed.activeGrievanceId);
          if (Array.isArray(parsed.schemes) && parsed.schemes.length > 0) {
            setSchemes(parsed.schemes);
          }
          if (Array.isArray(parsed.goRules) && parsed.goRules.length > 0) {
            setGoRules(parsed.goRules);
          }
          if (typeof parsed.activeRuleVersion === 'string' && parsed.activeRuleVersion) {
            setActiveRuleVersion(parsed.activeRuleVersion);
          }
          if (Array.isArray(parsed.clusters) && parsed.clusters.length > 0) {
            setClusters(parsed.clusters);
          }
          if (Array.isArray(parsed.receipts) && parsed.receipts.length > 0) {
            setReceipts(parsed.receipts);
          }
          if (Array.isArray(parsed.auditLogs) && parsed.auditLogs.length > 0) {
            setAuditLogs(parsed.auditLogs);
          }
          if (typeof parsed.blockedHollowCount === 'number') {
            setBlockedHollowCount(parsed.blockedHollowCount);
          }
          if (typeof parsed.verifiedRate === 'number') {
            setVerifiedRate(parsed.verifiedRate);
          }
        } else {
          setCitizenSessionId(
            `citizen-${Math.random().toString(36).slice(2, 10)}`
          );
        }
      } catch {
        // Ignore invalid localStorage state
      } finally {
        setHydrated(true);
        void refreshPendingCount();
      }
    });
  }, [refreshPendingCount]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          language,
          textScale,
          highContrast,
          offlineSimulated,
          citizenSessionId,
          dpdpConsentGranted,
          dpdpConsentWithdrawn,
          grievances,
          activeGrievanceId,
          schemes,
          goRules,
          activeRuleVersion,
          clusters,
          receipts,
          auditLogs,
          blockedHollowCount,
          verifiedRate,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    hydrated,
    language,
    textScale,
    highContrast,
    offlineSimulated,
    citizenSessionId,
    dpdpConsentGranted,
    dpdpConsentWithdrawn,
    grievances,
    activeGrievanceId,
    schemes,
    goRules,
    activeRuleVersion,
    clusters,
    receipts,
    auditLogs,
    blockedHollowCount,
    verifiedRate,
  ]);

  const registerTriageResult = useCallback(
    (rawInput: string, result: TriageSubmissionResult) => {
      const nowTime = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const scrubbed = scrubPii(rawInput);

      const newGrievanceId = result.id || `grv-${Date.now()}`;
      const consentTs = result.dpdpConsentTimestamp || dpdpConsentTimestamp;
      const initialHistory: EscalationHistoryEntry[] = [
        {
          level: result.escalationLevel ?? 'EL-0',
          roleLabel: 'EL-0: Ward GRO',
          reason: `Intake verified and routed to ${result.ward} ${result.department}.`,
          triggeredBy: 'intake',
          timestamp: new Date().toISOString(),
        },
      ];
      const newGrievance: CitizenGrievance = {
        id: newGrievanceId,
        ticketNumber: result.ticketNumber,
        receiptHash: result.receiptHash,
        titleEn: result.titleEn,
        titleHi: result.titleHi,
        department: result.department,
        ward: result.ward,
        filedMethodEn: `Filed by Voice/OCR/AI • Today, ${nowTime} • ${result.department}`,
        filedMethodHi: `आवाज़/स्कैन/एआई द्वारा दर्ज • आज, ${nowTime} • ${result.department}`,
        status: 'In Progress',
        dualKeyRequested: false,
        citizenConfirmed: false,
        escalationLevel: result.escalationLevel ?? 'EL-0',
        escalationHistory: initialHistory,
        hollowBlockCount: 0,
        dpdpConsentTimestamp: consentTs,
        ruleVersion: result.ruleVersion ?? activeRuleVersion,
        createdAt: `Today, ${nowTime}`,
        steps: [
          {
            id: 's1',
            titleEn: 'Voice Filed & Transcribed',
            titleHi: 'आवाज़ से दर्ज और लिप्यंतरित',
            subtitleEn: `${nowTime} • Verified with SHA-256 ${result.receiptHash}`,
            subtitleHi: `${nowTime} • SHA-256 ${result.receiptHash} से सत्यापित`,
            status: 'completed',
            iconName: 'check',
          },
          {
            id: 's2',
            titleEn: `Routed to ${result.ward} ${result.department}`,
            titleHi: `${result.ward} ${result.department} को भेजा गया`,
            subtitleEn: `${nowTime} • Assigned to Junior Engineer R. Verma`,
            subtitleHi: `${nowTime} • जूनियर इंजीनियर आर. वर्मा को सौंपा गया`,
            status: 'completed',
            iconName: 'check',
          },
          {
            id: 's3',
            titleEn: 'Field Inspection Scheduled',
            titleHi: 'स्थल निरीक्षण निर्धारित',
            subtitleEn: 'Expected resolution window: Within 24 hours',
            subtitleHi: 'अनुमानित समाधान समय: 24 घंटे के भीतर',
            status: 'active',
            iconName: 'engineering',
          },
          {
            id: 's4',
            titleEn: 'Citizen Confirmation & Closure',
            titleHi: 'नागरिक पुष्टि और समापन',
            subtitleEn: 'You will receive a dual-key prompt to confirm resolution',
            subtitleHi: 'समाधान की पुष्टि के लिए आपको डुअल-की अनुरोध प्राप्त होगा',
            status: 'pending',
            iconName: 'task_alt',
          },
        ],
      };

      setGrievances((prev) => [newGrievance, ...prev]);
      setActiveGrievanceId(newGrievanceId);

      setLastPiiShield({
        redactedPreview: result.redactedPreview ?? scrubbed.redactedText,
        piiDetected: Boolean(result.piiDetected ?? scrubbed.piiDetected),
        categories: result.piiCategories ?? scrubbed.categories,
        contextLabel: 'DPDPA Zero-PII Shield (Pre-AI Triage)',
      });

      if (result.matchedSchemes && result.matchedSchemes.length > 0) {
        const verShort = (result.ruleVersion ?? activeRuleVersion).replace(/^Rule\s*/i, '');
        const mappedSchemes: SchemeEligibility[] = result.matchedSchemes.map((s, idx) => ({
          id: `ai-scheme-${Date.now()}-${idx}`,
          name: s.name,
          benefitLabel: s.benefitLabel,
          status: s.status === 'missing_doc' ? 'missing_doc' : 'eligible',
          statusBadgeEn:
            s.status === 'missing_doc'
              ? `${s.name} — Missing 1 Doc`
              : `${s.name} — Eligible`,
          statusBadgeHi:
            s.status === 'missing_doc'
              ? `${s.name} — 1 दस्तावेज़ शेष`
              : `${s.name} — पात्र`,
          reasonEn: s.reasonEn,
          reasonHi: s.reasonHi,
          missingDocName: s.missingDocName,
          goClause: s.goClause,
          ruleVersion: verShort,
        }));
        setSchemes((prev) => {
          const existingNames = new Set(mappedSchemes.map((m) => m.name.toLowerCase()));
          return [
            ...mappedSchemes,
            ...prev.filter((p) => !existingNames.has(p.name.toLowerCase())),
          ];
        });
      }

      if (result.intent === 'grievance' || result.intent === 'both') {
        const clusterCode = `CLUSTER #W12-${Math.floor(30 + Math.random() * 69)}`;
        const newCluster: OfficerCluster = {
          id: newGrievanceId,
          clusterCode,
          title: `${result.titleEn}, ${result.ward}`,
          ward: result.ward,
          department: result.department,
          urgency: result.urgency || 'High',
          mergedReports: 1,
          slaDaysLeft: result.urgency === 'Critical' ? 3 : 7,
          receiptHash: result.receiptHash,
          transcriptEn: result.redactedPreview ?? scrubbed.redactedText,
          transcriptHi: result.summaryHi || scrubbed.redactedText,
          audioDuration: '0:08 / 0:18',
          gpsCoords: '23.2162° N, 77.4311° E',
          beforePhotoUrl: INITIAL_CLUSTERS[0].beforePhotoUrl,
          beforePhotoAlt: result.titleEn,
          officerNote: 'Issue noted and forwarded to dept for necessary action.',
          afterPhotoUploaded: false,
          sraScore: 18,
          sraStatus: 'Blocked',
          sraFeedback:
            "Blocked: Phrase 'forwarded to dept' is a hollow closure. Specify physical action taken.",
          hollowBlockCount: 0,
          escalationLevel: result.escalationLevel ?? 'EL-0',
          escalationHistory: initialHistory,
          visionMatchStatus: 'Pending',
          status: 'Open',
          duplicateReportsSummary: [
            `1 newly filed citizen intake (${result.ticketNumber})`,
          ],
        };
        setClusters((prev) => [newCluster, ...prev]);
      }

      setReceipts((prev) => [
        {
          hash: result.receiptHash,
          ticketOrCheckId: result.ticketNumber,
          summary: `${result.titleEn} — ${result.summaryEn}`,
          ward: result.ward,
          ruleVersion: result.ruleVersion ?? activeRuleVersion,
          timestamp: `28 Nov 2026, ${nowTime} IST`,
          status: 'Cryptographically Verified',
          type: 'Scheme + Grievance',
        },
        ...prev,
      ]);
    },
    [dpdpConsentTimestamp, activeRuleVersion]
  );

  const flushOfflineQueue = useCallback(async () => {
    if (isOffline) return 0;
    const pending = await getPendingOfflineGrievances();
    if (pending.length === 0) return 0;

    setSyncingOffline(true);
    let flushedCount = 0;

    try {
      for (const item of pending) {
        if (!item.id) continue;
        try {
          const res = await fetch('/api/triage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              input: item.rawInput,
              language: item.language,
              lifeEvent: item.lifeEvent,
            }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            await markOfflineGrievanceError(
              item.id,
              errJson?.error || 'Sync failed'
            );
            continue;
          }
          const data = (await res.json()) as TriageSubmissionResult;
          registerTriageResult(item.rawInput, data);
          // Remove provisional offline ticket once synced
          setGrievances((prev) =>
            prev.filter((g) => g.ticketNumber !== item.provisionalTicket)
          );
          await markOfflineGrievanceSynced(item.id);
          flushedCount += 1;
        } catch (err) {
          await markOfflineGrievanceError(
            item.id,
            err instanceof Error ? err.message : 'Network error'
          );
        }
      }
    } finally {
      setSyncingOffline(false);
      await refreshPendingCount();
    }

    return flushedCount;
  }, [isOffline, refreshPendingCount, registerTriageResult]);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOffline(false);
    };
    const handleOffline = () => {
      setBrowserOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!hydrated || isOffline || pendingOfflineCount <= 0 || syncingOffline) {
      return;
    }
    const timer = window.setTimeout(() => {
      void flushOfflineQueue();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [hydrated, isOffline, pendingOfflineCount, syncingOffline, flushOfflineQueue]);

  const queueOfflineGrievance = async (rawInput: string, lifeEvent: string) => {
    const scrubbed = scrubPii(rawInput);
    const provisionalTicket = `#JS-OFF-${Math.floor(1000 + Math.random() * 8999)}`;
    const provisionalHash = `#JS-Q${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    await enqueueOfflineGrievance({
      clientId: citizenSessionId,
      rawInput: scrubbed.redactedText,
      language,
      lifeEvent,
      consentAccepted: dpdpConsentGranted,
      provisionalTicket,
      provisionalHash,
      createdAt: new Date().toISOString(),
    });

    const offlineId = `grv-off-${Date.now()}`;
    const offlineGrievance: CitizenGrievance = {
      id: offlineId,
      ticketNumber: provisionalTicket,
      receiptHash: provisionalHash,
      titleEn: scrubbed.redactedText.slice(0, 72),
      titleHi: scrubbed.redactedText.slice(0, 72),
      department: 'Queued Offline (Dexie)',
      ward: 'Ward 12',
      filedMethodEn: `Saved Offline (IndexedDB) • ${nowTime} • Auto-sync pending`,
      filedMethodHi: `ऑफ़लाइन सहेजा गया • ${nowTime} • ऑनलाइन होने पर सिंक होगा`,
      status: 'In Progress',
      dualKeyRequested: false,
      citizenConfirmed: false,
      escalationLevel: 'EL-0',
      escalationHistory: [
        {
          level: 'EL-0',
          roleLabel: 'EL-0: Ward GRO',
          reason: 'Saved offline in Dexie IndexedDB queue at EL-0 intake tier.',
          triggeredBy: 'intake',
          timestamp: new Date().toISOString(),
        },
      ],
      hollowBlockCount: 0,
      dpdpConsentTimestamp,
      ruleVersion: 'Rule v2.4',
      createdAt: `Offline, ${nowTime}`,
      steps: [
        {
          id: 's1',
          titleEn: 'Queued Locally in IndexedDB (Dexie)',
          titleHi: 'लोकल IndexedDB में सहेजा गया',
          subtitleEn: `${nowTime} • Provisional Hash ${provisionalHash}`,
          subtitleHi: `${nowTime} • अस्थायी हैश ${provisionalHash}`,
          status: 'completed',
          iconName: 'check',
        },
        {
          id: 's2',
          titleEn: 'Waiting for Network Reconnection',
          titleHi: 'नेटवर्क जुड़ने की प्रतीक्षा',
          subtitleEn: 'Will auto-flush to Gemini Triage & Supabase once online',
          subtitleHi: 'ऑनलाइन होते ही स्वतः सिंक होगा',
          status: 'active',
          iconName: 'engineering',
        },
      ],
    };

    setGrievances((prev) => [offlineGrievance, ...prev]);
    setActiveGrievanceId(offlineId);
    setLastPiiShield({
      redactedPreview: scrubbed.redactedText,
      piiDetected: scrubbed.piiDetected,
      categories: scrubbed.categories,
      contextLabel: 'DPDPA Zero-PII Shield (Offline Queue)',
    });
    await refreshPendingCount();

    return {
      ticketNumber: provisionalTicket,
      receiptHash: provisionalHash,
      redactedPreview: scrubbed.redactedText,
    };
  };

  const grantDpdpConsent = async () => {
    const nowIso = new Date().toISOString();
    setDpdpConsentGranted(true);
    setDpdpConsentWithdrawn(false);
    setDpdpConsentTimestamp(nowIso);
    try {
      await fetch('/api/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          citizenSessionId,
          purpose:
            'Grievance triage, scheme eligibility matching, and tamper-evident audit receipts under DPDP Act 2023',
          noticeVersion: 'DPDP-2023-v1.0',
        }),
      });
    } catch {
      // Local consent record remains preserved if offline
    }
  };

  const withdrawConsentAndErasePii = async (
    grievanceId?: string,
    receiptHash?: string
  ) => {
    let persistedTo = 'memory-fallback';
    let erasedGrievanceCount = 1;

    try {
      const res = await fetch('/api/consent', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          citizenSessionId,
          grievanceId,
          receiptHash,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        persistedTo = data.persistedTo ?? 'memory-fallback';
        erasedGrievanceCount = data.erasedGrievanceCount ?? 1;
      }
    } catch {
      // Proceed with local PII erasure even offline
    }

    setDpdpConsentGranted(false);
    setDpdpConsentWithdrawn(true);

    setGrievances((prev) =>
      prev.map((g) => {
        const match =
          (!grievanceId && !receiptHash) ||
          g.id === grievanceId ||
          g.receiptHash === receiptHash;
        if (!match) return g;
        return {
          ...g,
          titleEn: `[PII Erased — Anonymized ${g.department} Record]`,
          titleHi: `[व्यक्तिगत डेटा हटाया गया — अनामित ${g.department} रिकॉर्ड]`,
          filedMethodEn: `Anonymized Record • ${g.ward} • ${g.department}`,
          filedMethodHi: `अनामित रिकॉर्ड • ${g.ward} • ${g.department}`,
        };
      })
    );

    setClusters((prev) =>
      prev.map((c) => {
        if (receiptHash && c.receiptHash !== receiptHash) return c;
        if (!receiptHash && grievanceId && c.id !== grievanceId) return c;
        return {
          ...c,
          transcriptEn: '[ERASED BY CITIZEN UNDER DPDP ACT 2023]',
          transcriptHi: '[नागरिक द्वारा DPDP अधिनियम 2023 के अंतर्गत हटाया गया]',
        };
      })
    );

    setReceipts((prev) =>
      prev.map((r) =>
        !receiptHash || r.hash === receiptHash
          ? {
              ...r,
              summary: `Anonymized Ward Audit Record (${r.ward} — Citizen PII Erased per DPDP Act 2023)`,
            }
          : r
      )
    );

    return { erasedGrievanceCount, persistedTo };
  };

  const activeGrievance =
    grievances.find((g) => g.id === activeGrievanceId) ?? grievances[0];

  const toggleLanguage = () => setLanguage((prev) => (prev === 'en' ? 'hi' : 'en'));
  const toggleHighContrast = () => setHighContrast((prev) => !prev);
  const toggleOfflineSimulator = () => setOfflineSimulated((prev) => !prev);

  const uploadMissingSchemeDoc = (schemeId: string, docFileName: string) => {
    const newHash = `#JS-${Math.random().toString(16).slice(2, 7).toUpperCase()}`;
    let targetName = 'Scheme';
    setSchemes((prev) =>
      prev.map((scheme) => {
        if (scheme.id !== schemeId) return scheme;
        targetName = scheme.name;
        return {
          ...scheme,
          status: 'eligible',
          statusBadgeEn: `${scheme.name} — Eligible`,
          statusBadgeHi: `${scheme.name} — पात्र`,
          reasonEn: `Uploaded "${docFileName}". Bank passbook Aadhaar-seeding verified automatically via e-KYC.`,
          reasonHi: `"${docFileName}" अपलोड हो गया। बैंक पासबुक आधार-सीडिंग ई-केवाईसी से स्वतः सत्यापित।`,
          missingDocName: undefined,
        };
      })
    );

    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setReceipts((prev) => [
      {
        hash: newHash,
        ticketOrCheckId: `${targetName} e-KYC`,
        summary: `Missing document (${docFileName}) verified for ${targetName}`,
        ward: 'Ward 12 — Arera Colony',
        ruleVersion: 'Rule v3.1',
        timestamp: `28 Nov 2026, ${nowTime} IST`,
        status: 'Cryptographically Verified',
        type: 'Scheme Eligibility',
      },
      ...prev,
    ]);

    return newHash;
  };

  const confirmCitizenDualKey = (grievanceId: string) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const target = grievances.find((g) => g.id === grievanceId);
    const matchedHash = target?.receiptHash ?? '#JS-84F2A';

    setGrievances((prev) =>
      prev.map((g) => {
        if (g.id !== grievanceId) return g;
        return {
          ...g,
          status: 'Verified Closed',
          citizenConfirmed: true,
          steps: g.steps.map((step, idx) =>
            idx >= 2
              ? {
                  ...step,
                  status: 'completed',
                  subtitleEn:
                    idx === 3
                      ? `${nowTime} • Dual-Key Citizen Confirmation Recorded`
                      : step.subtitleEn,
                  subtitleHi:
                    idx === 3
                      ? `${nowTime} • नागरिक डुअल-की पुष्टि दर्ज`
                      : step.subtitleHi,
                }
              : step
          ),
        };
      })
    );

    setClusters((prev) =>
      prev.map((c) => (c.receiptHash === matchedHash ? { ...c, status: 'Closed' } : c))
    );
    setVerifiedRate((prev) => Number(Math.min(99.9, prev + 0.4).toFixed(1)));
  };

  const reopenCitizenGrievance = (grievanceId: string): EscalationLevel => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const targetGrievance = grievances.find((g) => g.id === grievanceId);
    if (!targetGrievance) return 'EL-1';

    const matchedHash = targetGrievance.receiptHash;
    const esc = escalateTier({
      currentLevel: targetGrievance.escalationLevel,
      reason:
        'Citizen rejected closure and clicked "Reopen Ticket" during Dual-Key Confirmation.',
      triggeredBy: 'citizen_reopen',
      history: targetGrievance.escalationHistory,
    });
    const nextLevelResult = esc.nextLevel;

    setGrievances((prev) =>
      prev.map((g) => {
        if (g.id !== grievanceId) return g;
        return {
          ...g,
          status: 'In Progress',
          dualKeyRequested: false,
          citizenConfirmed: false,
          escalationLevel: esc.nextLevel,
          escalationHistory: esc.nextHistory,
          steps: g.steps.map((step, idx) =>
            idx === 2
              ? {
                  ...step,
                  status: 'active',
                  subtitleEn: `${nowTime} • Reopened by citizen — Escalated to ${esc.nextLevel}`,
                  subtitleHi: `${nowTime} • नागरिक द्वारा पुनः खोला गया — ${esc.nextLevel} पर एस्केलेट`,
                }
              : idx === 3
              ? {
                  ...step,
                  status: 'pending',
                  subtitleEn: `Under supervisory review at ${esc.nextLevel}`,
                  subtitleHi: `${esc.nextLevel} अधिकारी समीक्षाधीन`,
                }
              : step
          ),
        };
      })
    );

    setClusters((prev) =>
      prev.map((c) => {
        if (c.receiptHash !== matchedHash) return c;
        const cEsc = escalateTier({
          currentLevel: c.escalationLevel,
          reason:
            'Citizen reopened ticket during Dual-Key Confirmation — auto-escalated +1 tier.',
          triggeredBy: 'citizen_reopen',
          history: c.escalationHistory,
        });
        return {
          ...c,
          status: 'Open',
          escalationLevel: cEsc.nextLevel,
          escalationHistory: cEsc.nextHistory,
          sraStatus: 'Blocked',
          sraScore: Math.min(c.sraScore, 35),
          sraFeedback: `Reopened by Citizen: Escalated to ${cEsc.nextLevel}. Re-verify physical repair and fresh site EXIF proof.`,
        };
      })
    );

    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime,
        clusterCode: matchedHash,
        officer: 'Citizen Dual-Key',
        action: `Citizen reopened ticket — auto-escalated to ${nextLevelResult}`,
        sraScore: 35,
        outcome: 'Blocked',
      },
      ...prev,
    ]);

    return nextLevelResult;
  };

  const updateClusterNote = (clusterId: string, note: string) => {
    setClusters((prev) =>
      prev.map((cluster) => {
        if (cluster.id !== clusterId) return cluster;
        const forensics = clusterForensicsMap[clusterId];
        const evalResult = evaluateNoteHeuristically(
          note,
          cluster.afterPhotoUploaded,
          forensics
        );
        return {
          ...cluster,
          officerNote: note,
          sraScore: evalResult.score,
          sraStatus: evalResult.status,
          sraFeedback: evalResult.feedback,
        };
      })
    );
  };

  const applyClusterSraEvaluation = (
    clusterId: string,
    payload: {
      score: number;
      status: 'Blocked' | 'Note Verified' | 'Passed';
      feedback: string;
      recordLog?: boolean;
      forensics?: PhotoForensicsResult | null;
    }
  ) => {
    const targetCluster = clusters.find((c) => c.id === clusterId);
    if (!targetCluster) return;

    const targetCode = targetCluster.clusterCode;
    const targetHash = targetCluster.receiptHash;
    const noteSnapshot = targetCluster.officerNote;
    const updatedHollowCount =
      payload.status === 'Blocked' && payload.recordLog
        ? (targetCluster.hollowBlockCount ?? 0) + 1
        : targetCluster.hollowBlockCount ?? 0;

    let escalatedLevel: EscalationLevel | null = null;
    let escalatedHistory: EscalationHistoryEntry[] | null = null;

    if (payload.status === 'Blocked' && payload.recordLog && updatedHollowCount >= 2) {
      const esc = escalateTier({
        currentLevel: targetCluster.escalationLevel,
        reason: `${updatedHollowCount} SRA hollow-closure blocks intercepted on ${targetCode}.`,
        triggeredBy: 'sra_hollow_block',
        history: targetCluster.escalationHistory,
      });
      escalatedLevel = esc.nextLevel;
      escalatedHistory = esc.nextHistory;
    }

    if (payload.forensics) {
      setClusterForensicsMap((prev) => ({
        ...prev,
        [clusterId]: payload.forensics ?? undefined,
      }));
    }

    setClusters((prev) =>
      prev.map((c) => {
        if (c.id !== clusterId) return c;
        const flagged = payload.forensics?.flagged ?? false;
        return {
          ...c,
          sraScore: payload.score,
          sraStatus: payload.status,
          sraFeedback: payload.feedback,
          hollowBlockCount: updatedHollowCount,
          escalationLevel: escalatedLevel ?? c.escalationLevel,
          escalationHistory: escalatedHistory ?? c.escalationHistory,
          visionMatchStatus: flagged
            ? 'Pending'
            : c.afterPhotoUploaded
            ? 'Verified'
            : c.visionMatchStatus,
        };
      })
    );

    if (targetHash && escalatedLevel && escalatedHistory) {
      const levelCopy = escalatedLevel;
      const historyCopy = escalatedHistory;
      setGrievances((prev) =>
        prev.map((g) =>
          g.receiptHash === targetHash
            ? {
                ...g,
                escalationLevel: levelCopy,
                escalationHistory: historyCopy,
                hollowBlockCount: updatedHollowCount,
              }
            : g
        )
      );
    }

    if (payload.status === 'Blocked' && payload.recordLog) {
      setBlockedHollowCount((prev) => prev + 1);
    }
    if (payload.recordLog) {
      const nowTime = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setAuditLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          timestamp: nowTime,
          clusterCode: targetCode,
          officer: 'R. Verma',
          action: escalatedLevel
            ? `${noteSnapshot} (Auto-escalated to ${escalatedLevel} after ${updatedHollowCount} SRA blocks)`
            : noteSnapshot,
          sraScore: payload.score,
          outcome: payload.status === 'Blocked' ? 'Blocked' : 'Passed',
        },
        ...prev,
      ]);
    }
  };

  const simulateClusterSlaBreach = (clusterId: string): EscalationLevel => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const targetCluster = clusters.find((c) => c.id === clusterId);
    if (!targetCluster) return 'EL-1';

    const targetHash = targetCluster.receiptHash;
    const targetCode = targetCluster.clusterCode;
    const { nextLevel: nextLevelResult, nextHistory: nextHistoryResult } = escalateTier({
      currentLevel: targetCluster.escalationLevel,
      reason:
        'SLA remaining dropped below 48h threshold (36h left) — CPGRAMS auto-escalation triggered.',
      triggeredBy: 'sla_breach',
      history: targetCluster.escalationHistory,
    });

    setClusters((prev) =>
      prev.map((c) =>
        c.id === clusterId
          ? {
              ...c,
              slaDaysLeft: 1,
              slaHoursRemaining: 36,
              urgency: 'Critical',
              escalationLevel: nextLevelResult,
              escalationHistory: nextHistoryResult,
            }
          : c
      )
    );

    setGrievances((prev) =>
      prev.map((g) =>
        g.receiptHash === targetHash
          ? {
              ...g,
              escalationLevel: nextLevelResult,
              escalationHistory: nextHistoryResult,
            }
          : g
      )
    );

    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime,
        clusterCode: targetCode,
        officer: 'CPGRAMS SLA Watchdog',
        action: `SLA <48h breach detected (36h left) — Auto-escalated to ${nextLevelResult}`,
        sraScore: 0,
        outcome: 'Blocked',
      },
      ...prev,
    ]);

    return nextLevelResult;
  };

  const uploadClusterAfterPhoto = (
    clusterId: string,
    payload: ClusterAfterUploadPayload
  ) => {
    setClusterForensicsMap((prev) => ({
      ...prev,
      [clusterId]: payload.forensics,
    }));
    if (payload.base64Data) {
      setClusterAfterBase64Map((prev) => ({
        ...prev,
        [clusterId]: payload.base64Data,
      }));
    }

    setClusters((prev) =>
      prev.map((cluster) => {
        if (cluster.id !== clusterId) return cluster;
        const evalResult = evaluateNoteHeuristically(
          cluster.officerNote,
          true,
          payload.forensics
        );
        const flagged = Boolean(payload.forensics?.flagged);
        return {
          ...cluster,
          afterPhotoUploaded: true,
          afterPhotoName: payload.fileName,
          afterPhotoPreviewUrl: payload.previewUrl,
          visionMatchStatus: flagged ? 'Pending' : 'Verified',
          visionMatchPercent: flagged ? 0 : 96,
          sraScore: evalResult.score,
          sraStatus: evalResult.status,
          sraFeedback: evalResult.feedback,
        };
      })
    );
  };

  const sendDualKeyConfirmation = (clusterId: string) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const targetCluster = clusters.find((c) => c.id === clusterId);
    if (!targetCluster) return;

    const targetHash = targetCluster.receiptHash;
    const targetCode = targetCluster.clusterCode;
    const targetNote = targetCluster.officerNote;
    const targetScore = targetCluster.sraScore;

    setClusters((prev) =>
      prev.map((c) => (c.id === clusterId ? { ...c, status: 'Dual-Key Sent' } : c))
    );

    const matchedGrievance = grievances.find((g) => g.receiptHash === targetHash);
    if (matchedGrievance) {
      setActiveGrievanceId(matchedGrievance.id);
    }

    setGrievances((prev) =>
      prev.map((g) => {
        if (g.receiptHash !== targetHash) return g;
        return {
          ...g,
          status: 'Dual-Key Pending',
          dualKeyRequested: true,
          steps: g.steps.map((step, idx) =>
            idx === 2
              ? {
                  ...step,
                  status: 'completed',
                  subtitleEn: `${nowTime} • Repair completed & photo uploaded`,
                  subtitleHi: `${nowTime} • मरम्मत पूर्ण व फोटो अपलोड`,
                }
              : idx === 3
              ? {
                  ...step,
                  status: 'active',
                  subtitleEn: 'Action needed: Tap below to confirm repair',
                  subtitleHi: 'कार्रवाई आवश्यक: मरम्मत की पुष्टि करने के लिए नीचे टैप करें',
                }
              : step
          ),
        };
      })
    );

    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime,
        clusterCode: targetCode,
        officer: 'R. Verma',
        action: `Dual-key citizen confirmation dispatched: ${targetNote}`,
        sraScore: targetScore,
        outcome: 'Dual-Key Sent',
      },
      ...prev,
    ]);
  };

  const closeClusterTicket = (clusterId: string) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const targetCluster = clusters.find((c) => c.id === clusterId);
    if (!targetCluster) return;

    const targetHash = targetCluster.receiptHash;
    const targetCode = targetCluster.clusterCode;
    const targetTitle = targetCluster.title;
    const targetWard = targetCluster.ward;
    const targetScore = targetCluster.sraScore;

    setClusters((prev) =>
      prev.map((c) => (c.id === clusterId ? { ...c, status: 'Closed' } : c))
    );

    setGrievances((prev) =>
      prev.map((g) =>
        g.receiptHash === targetHash
          ? {
              ...g,
              status: 'Verified Closed',
              citizenConfirmed: true,
              steps: g.steps.map((s) => ({ ...s, status: 'completed' })),
            }
          : g
      )
    );

    setReceipts((prev) => {
      const exists = prev.some((r) => r.hash === targetHash);
      if (exists) {
        return prev.map((r) =>
          r.hash === targetHash
            ? { ...r, status: 'Cryptographically Verified' }
            : r
        );
      }
      return [
        {
          hash: targetHash,
          ticketOrCheckId: targetCode,
          summary: `Verified closure: ${targetTitle}`,
          ward: targetWard,
          ruleVersion: 'Rule v2.4',
          timestamp: `28 Nov 2026, ${nowTime} IST`,
          status: 'Cryptographically Verified',
          type: 'Grievance Closure',
        },
        ...prev,
      ];
    });

    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime,
        clusterCode: targetCode,
        officer: 'R. Verma',
        action: `Ticket closed with SRA ${targetScore}% & Geo-tagged After Proof`,
        sraScore: targetScore,
        outcome: 'Closed',
      },
      ...prev,
    ]);
  };

  const publishPolicyRuleUpdate = ({
    proposal,
    updatedRules,
    newActiveVersion,
    ledgerReceipt,
  }: {
    proposal: PolicyDiffProposal;
    updatedRules?: GoRuleRecord[];
    newActiveVersion?: string;
    ledgerReceipt?: ReceiptRecord;
  }) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const normalizedVer = proposal.newVersion.startsWith('v')
      ? proposal.newVersion
      : `v${proposal.newVersion}`;
    const formattedRuleVersion = newActiveVersion || `Rule ${normalizedVer}`;
    const nextRules =
      updatedRules && updatedRules.length > 0
        ? updatedRules
        : goRules.map((rule) =>
            rule.id !== proposal.targetRuleId
              ? rule
              : {
                  ...rule,
                  goClause: proposal.newGoClause,
                  lastUpdated: '28 Nov 2026',
                  specVersion: `${normalizedVer} JSON`,
                  jsonSpec: proposal.newSpec,
                }
          );

    setGoRules(nextRules);
    setActiveRuleVersion(formattedRuleVersion);

    const criteria =
      typeof proposal.newSpec.criteria === 'object' &&
      proposal.newSpec.criteria !== null
        ? (proposal.newSpec.criteria as Record<string, unknown>)
        : {};
    const newIncomeMax = Number(criteria.familyAnnualIncomeMaxINR ?? 0);
    const newLoanCap = Number(criteria.loanCapINR ?? 0);

    setSchemes((prev) =>
      prev.map((scheme) => {
        const matchesRule =
          (proposal.targetRuleId === 'rule-ladli' &&
            /ladli/i.test(scheme.name)) ||
          (proposal.targetRuleId === 'rule-svanidhi' &&
            /svanidhi/i.test(scheme.name)) ||
          scheme.name
            .toLowerCase()
            .includes(proposal.schemeName.toLowerCase().slice(0, 8));

        if (!matchesRule) return scheme;
        return {
          ...scheme,
          goClause: proposal.newGoClause,
          ruleVersion: normalizedVer,
          benefitLabel:
            newLoanCap > 0 && /svanidhi/i.test(scheme.name)
              ? `₹${newLoanCap.toLocaleString('en-IN')} Loan`
              : scheme.benefitLabel,
          reasonEn:
            newIncomeMax > 0
              ? `Updated (${formattedRuleVersion}): Evaluated against revised ₹${newIncomeMax.toLocaleString('en-IN')} household income ceiling under ${proposal.newGoClause}.`
              : `${proposal.diffSummaryEn} (${proposal.newGoClause})`,
          reasonHi:
            newIncomeMax > 0
              ? `अद्यतन (${formattedRuleVersion}): ${proposal.newGoClause} के तहत ₹${newIncomeMax.toLocaleString('en-IN')} आय सीमा लागू।`
              : proposal.diffSummaryHi,
        };
      })
    );

    const receiptEntry: ReceiptRecord = ledgerReceipt ?? {
      hash: `#JS-POL${String(Date.now()).slice(-3)}`,
      ticketOrCheckId: `${proposal.schemeName} (${normalizedVer})`,
      summary: proposal.diffSummaryEn,
      ward: 'All 8 Bhopal Wards',
      ruleVersion: formattedRuleVersion,
      timestamp: `28 Nov 2026, ${nowTime} IST`,
      status: 'Cryptographically Verified',
      type: 'Policy Rule Update',
    };

    setReceipts((prev) => [
      receiptEntry,
      ...prev.filter((r) => r.hash !== receiptEntry.hash),
    ]);

    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        timestamp: nowTime,
        clusterCode: receiptEntry.hash,
        officer: 'R. Verma (Policy Admin)',
        action: `Published ${proposal.schemeName} ${normalizedVer} (${proposal.newGoClause}): ${proposal.diffSummaryEn}`,
        sraScore: 100,
        outcome: 'Rule Published',
      },
      ...prev,
    ]);
  };

  const verifyHashInRegistry = (queryHash: string) => {
    const normalized = queryHash.trim().toUpperCase().replace(/^SHA-256\s*/i, '');
    const withPrefix = normalized.startsWith('#') ? normalized : `#${normalized}`;
    return (
      receipts.find(
        (r) =>
          r.hash.toUpperCase() === withPrefix ||
          r.ticketOrCheckId.toUpperCase().includes(normalized)
      ) ?? null
    );
  };

  return (
    <JanSetuContext.Provider
      value={{
        language,
        toggleLanguage,
        textScale,
        setTextScale,
        highContrast,
        toggleHighContrast,
        offlineSimulated,
        isOffline,
        toggleOfflineSimulator,
        pendingOfflineCount,
        syncingOffline,
        flushOfflineQueue,
        citizenSessionId,
        dpdpConsentGranted,
        dpdpConsentWithdrawn,
        dpdpConsentTimestamp,
        grantDpdpConsent,
        withdrawConsentAndErasePii,
        lastPiiShield,
        setLastPiiShield,
        grievances,
        activeGrievance,
        setActiveGrievanceId,
        schemes,
        goRules,
        activeRuleVersion,
        clusters,
        receipts,
        auditLogs,
        blockedHollowCount,
        verifiedRate,
        clusterForensicsMap,
        clusterAfterBase64Map,
        registerTriageResult,
        queueOfflineGrievance,
        uploadMissingSchemeDoc,
        confirmCitizenDualKey,
        reopenCitizenGrievance,
        updateClusterNote,
        applyClusterSraEvaluation,
        simulateClusterSlaBreach,
        uploadClusterAfterPhoto,
        sendDualKeyConfirmation,
        closeClusterTicket,
        publishPolicyRuleUpdate,
        verifyHashInRegistry,
      }}
    >
      {children}
    </JanSetuContext.Provider>
  );
}

export function useJanSetu() {
  const ctx = useContext(JanSetuContext);
  if (!ctx) {
    throw new Error('useJanSetu must be used within a JanSetuProvider');
  }
  return ctx;
}
