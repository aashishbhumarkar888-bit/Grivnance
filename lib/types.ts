export type Language = 'en' | 'hi';
export type TextScale = 'sm' | 'md' | 'lg';
export type PortalView = 'citizen' | 'officer' | 'ledger';

export interface LifeEventItem {
  id: string;
  titleEn: string;
  titleHi: string;
  iconName:
    | 'school'
    | 'agriculture'
    | 'water_drop'
    | 'health_and_safety'
    | 'elderly'
    | 'storefront';
  toneClass: string;
  samplePromptEn: string;
  samplePromptHi: string;
  relatedScheme: string;
  department: string;
}

export interface TimelineStep {
  id: string;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi: string;
  status: 'completed' | 'active' | 'pending';
  iconName: 'check' | 'engineering' | 'task_alt';
}

export interface SchemeEligibility {
  id: string;
  name: string;
  benefitLabel: string;
  status: 'eligible' | 'missing_doc' | 'not_eligible';
  statusBadgeEn: string;
  statusBadgeHi: string;
  reasonEn: string;
  reasonHi: string;
  missingDocName?: string;
  goClause: string;
  ruleVersion: string;
}

export type EscalationLevel = 'EL-0' | 'EL-1' | 'EL-2' | 'EL-3';

export interface EscalationHistoryEntry {
  level: EscalationLevel;
  roleLabel: string;
  reason: string;
  triggeredBy:
    | 'intake'
    | 'sra_hollow_block'
    | 'citizen_reopen'
    | 'sla_breach';
  timestamp: string;
}

export interface CitizenGrievance {
  id: string;
  ticketNumber: string;
  receiptHash: string;
  titleEn: string;
  titleHi: string;
  department: string;
  ward: string;
  filedMethodEn: string;
  filedMethodHi: string;
  status: 'In Progress' | 'Dual-Key Pending' | 'Verified Closed';
  dualKeyRequested: boolean;
  citizenConfirmed: boolean;
  escalationLevel: EscalationLevel;
  escalationHistory: EscalationHistoryEntry[];
  hollowBlockCount?: number;
  dpdpConsentTimestamp?: string;
  ruleVersion?: string;
  steps: TimelineStep[];
  createdAt: string;
}

export type UrgencyLevel = 'Critical' | 'High' | 'Medium' | 'Standard';

export interface OfficerCluster {
  id: string;
  clusterCode: string;
  title: string;
  ward: string;
  department: string;
  urgency: UrgencyLevel;
  mergedReports: number;
  slaDaysLeft: number;
  slaHoursRemaining?: number;
  receiptHash: string;
  transcriptEn: string;
  transcriptHi: string;
  audioDuration: string;
  gpsCoords: string;
  beforePhotoUrl: string;
  beforePhotoAlt: string;
  officerNote: string;
  afterPhotoUploaded: boolean;
  afterPhotoName?: string;
  afterPhotoPreviewUrl?: string;
  sraScore: number;
  sraStatus: 'Blocked' | 'Note Verified' | 'Passed';
  sraFeedback: string;
  hollowBlockCount: number;
  escalationLevel: EscalationLevel;
  escalationHistory: EscalationHistoryEntry[];
  visionMatchStatus: 'Pending' | 'Verified';
  visionMatchPercent?: number;
  status: 'Open' | 'Dual-Key Sent' | 'Closed';
  duplicateReportsSummary: string[];
}

export interface GraiDimensions {
  efficiency: number; // SLA adherence (0-100)
  feedback: number; // Dual-Key citizen sign-off rate (0-100)
  domain: number; // SRA first-pass quality (0-100)
  organizationalCommitment: number; // Low escalation rate (0-100)
}

export interface WardMetric {
  id: string;
  code: string;
  name: string;
  fullTitle: string;
  rawRate: number;
  verifiedRate: number;
  totalClosures: number;
  verifiedRepairs: number;
  grai: GraiDimensions;
  points: string;
  labelX: number;
  labelY: number;
}

export interface GoRuleRecord {
  id: string;
  schemeName: string;
  goClause: string;
  lastUpdated: string;
  appealOverturnRate: string;
  overturnTone: 'tertiary' | 'warning' | 'neutral';
  specVersion: string;
  jsonSpec: Record<string, unknown>;
}

export interface PolicyDiffField {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface PolicyDiffProposal {
  targetRuleId: string;
  schemeName: string;
  oldGoClause: string;
  newGoClause: string;
  oldVersion: string;
  newVersion: string;
  oldSpec: Record<string, unknown>;
  newSpec: Record<string, unknown>;
  diffSummaryEn: string;
  diffSummaryHi: string;
  changes: PolicyDiffField[];
}

export interface SystemicBriefPattern {
  patternTitle: string;
  affectedWards: string[];
  sharedRootCause: string;
  priorityAction: string;
}

export interface SystemicBriefReport {
  briefId: string;
  generatedAt: string;
  redactedInputsCount: number;
  executiveSummary: string;
  crossWardPatterns: SystemicBriefPattern[];
  recommendedOrders: string[];
}

export interface ReceiptRecord {
  hash: string;
  ticketOrCheckId: string;
  summary: string;
  ward: string;
  ruleVersion: string;
  timestamp: string;
  status: 'Cryptographically Verified' | 'Pending Dual-Key';
  type:
    | 'Scheme + Grievance'
    | 'Scheme Eligibility'
    | 'Grievance Closure'
    | 'Policy Rule Update';
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  clusterCode: string;
  officer: string;
  action: string;
  sraScore: number;
  outcome: 'Blocked' | 'Passed' | 'Dual-Key Sent' | 'Closed' | 'Rule Published';
}
