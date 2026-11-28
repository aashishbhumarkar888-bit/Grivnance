'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Camera,
  Clock,
  FileDiff,
  FileText,
  Inbox,
  Landmark,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  Scale,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AdminGateGuard } from '@/components/AdminGateGuard';
import { AuthAccountBadge } from '@/components/AuthAccountBadge';
import { BhopalGoogleMap } from '@/components/BhopalGoogleMap';
import { EscalationLadder } from '@/components/EscalationLadder';
import { PortalSwitcher } from '@/components/PortalSwitcher';
import { SystemAuditSummary } from '@/components/SystemAuditSummary';
import { SystemicBriefModal } from '@/components/SystemicBriefModal';
import { evaluateNoteHeuristically, useJanSetu } from '@/context/JanSetuContext';
import { speakText, stopSpeaking } from '@/lib/speech';
import {
  OfficerCluster,
  PolicyDiffProposal,
  SystemicBriefReport,
} from '@/lib/types';
import {
  readRawFileAsDataUrl,
  uploadRawEvidenceFile,
  validateRawImageFile,
} from '@/src/lib/mediaUpload';
import { SAMPLE_GO_CIRCULAR_TEXT } from '@/src/lib/policyEngine';
import { extractPhotoForensics, parseGpsString } from '@/src/lib/photoForensics';

type OfficerTab = 'triage' | 'clusters' | 'sla' | 'policy' | 'audit';

export default function OfficerCommandCenterPage() {
  const {
    clusters,
    goRules,
    activeRuleVersion,
    auditLogs,
    blockedHollowCount,
    verifiedRate,
    clusterForensicsMap,
    clusterAfterBase64Map,
    lastPiiShield,
    setLastPiiShield,
    updateClusterNote,
    applyClusterSraEvaluation,
    simulateClusterSlaBreach,
    uploadClusterAfterPhoto,
    sendDualKeyConfirmation,
    closeClusterTicket,
    publishPolicyRuleUpdate,
  } = useJanSetu();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<OfficerTab>('triage');
  const [queueView, setQueueView] = useState<'list' | 'map'>('list');
  const [selectedClusterId, setSelectedClusterId] = useState<string>(
    clusters[0]?.id ?? 'w12-09'
  );
  const [playingAudio, setPlayingAudio] = useState(false);
  const [audioProgress, setAudioProgress] = useState(38);
  const [beforeImgError, setBeforeImgError] = useState(false);
  const [aiAuditing, setAiAuditing] = useState(false);
  const [aiAuditError, setAiAuditError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Policy Rule Diff Ingestion State
  const [goCircularText, setGoCircularText] = useState<string>('');
  const [targetRuleId, setTargetRuleId] = useState<string>('');
  const [parsingPolicy, setParsingPolicy] = useState<boolean>(false);
  const [publishingPolicy, setPublishingPolicy] = useState<boolean>(false);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [policyProposal, setPolicyProposal] = useState<PolicyDiffProposal | null>(null);

  // Commissioner Systemic Brief State
  const [generatingBrief, setGeneratingBrief] = useState<boolean>(false);
  const [systemicReport, setSystemicReport] = useState<SystemicBriefReport | null>(null);
  const [briefModalOpen, setBriefModalOpen] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedCluster: OfficerCluster =
    clusters.find((c) => c.id === selectedClusterId) ?? clusters[0];
  const selectedForensics = selectedCluster
    ? clusterForensicsMap[selectedCluster.id]
    : undefined;

  const handleSelectCluster = (clusterId: string) => {
    setSelectedClusterId(clusterId);
    setBeforeImgError(false);
    setAiAuditError(null);
    stopSpeaking();
    setPlayingAudio(false);
  };

  useEffect(() => {
    if (!playingAudio) return;
    const interval = setInterval(() => {
      setAudioProgress((prev) => (prev >= 100 ? 10 : prev + 8));
    }, 500);
    return () => clearInterval(interval);
  }, [playingAudio]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const filteredQueue =
    activeTab === 'sla'
      ? clusters.filter((c) => c.slaDaysLeft <= 7)
      : clusters;

  const extraNewCount = Math.max(0, clusters.length - 5);
  const activeClusterDisplayCount = 18 + extraNewCount;
  const slaEscalationCount = clusters.filter((c) => c.slaDaysLeft <= 7).length + 2;

  const handleToggleAudio = () => {
    if (!selectedCluster) return;
    if (playingAudio) {
      stopSpeaking();
      setPlayingAudio(false);
      return;
    }
    setPlayingAudio(true);
    const ok = speakText(selectedCluster.transcriptHi, 'hi', () => {
      setPlayingAudio(false);
      setAudioProgress(38);
    });
    if (!ok) {
      setPlayingAudio(false);
    }
  };

  const handleInsertPhysicalAction = () => {
    if (!selectedCluster) return;
    const sampleAction =
      selectedCluster.id === 'w12-14'
        ? 'Replaced 4 faulty 90W LED luminaires and timer contactor at poles E4-12 to E4-19; verified 42 lux output at 7:15 PM.'
        : selectedCluster.id === 'w12-21'
        ? 'Dispatched compactor vehicle MP-04-S-4410, cleared 2.1 tons waste from Bittan Market Gate 2 bin, and sanitized bay at 08:40 AM.'
        : 'Replaced 2m damaged 6-inch HDPE water main at E-3/44 Arera Colony, pressure-tested valve at 4.2 bar, and restored supply at 11:30 AM.';

    updateClusterNote(selectedCluster.id, sampleAction);
    setAiAuditError(null);
  };

  const handleRunGeminiSraAudit = async () => {
    if (!selectedCluster) return;
    setAiAuditing(true);
    setAiAuditError(null);
    try {
      const base64Data = clusterAfterBase64Map[selectedCluster.id];
      const res = await fetch('/api/sra-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clusterTitle: selectedCluster.title,
          citizenTranscript: selectedCluster.transcriptEn,
          officerNote: selectedCluster.officerNote,
          afterPhotoUploaded: selectedCluster.afterPhotoUploaded,
          beforeGpsCoords: selectedCluster.gpsCoords,
          afterPhotoBase64: base64Data,
          afterPhotoExif: !base64Data
            ? selectedForensics
              ? {
                  hasExif: selectedForensics.hasExif,
                  latitude: selectedForensics.latitude,
                  longitude: selectedForensics.longitude,
                  capturedAt: selectedForensics.capturedAt,
                }
              : selectedCluster.afterPhotoUploaded
              ? { simulatedSample: true }
              : undefined
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'SRA AI audit failed.');
      }
      if (data.redactedPreview) {
        setLastPiiShield({
          redactedPreview: data.redactedPreview,
          piiDetected: Boolean(data.piiDetected),
          categories: Array.isArray(data.piiCategories) ? data.piiCategories : [],
          contextLabel: 'DPDPA Zero-PII Shield (Pre-SRA Audit)',
        });
      }
      applyClusterSraEvaluation(selectedCluster.id, {
        score: data.score,
        status: data.status,
        feedback: data.feedback,
        recordLog: true,
        forensics: data.forensics ?? null,
      });
    } catch (err) {
      setAiAuditError(
        err instanceof Error ? err.message : 'Could not run Gemini SRA audit.'
      );
    } finally {
      setAiAuditing(false);
    }
  };

  const handleAfterFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCluster) return;

    const validation = validateRawImageFile(file);
    if (!validation.valid) {
      setAiAuditError(validation.error || 'File violates 4 MB raw upload guard.');
      setActionToast(validation.error || 'Upload rejected (exceeds 4 MB guard).');
      e.target.value = '';
      return;
    }

    setAiAuditError(null);
    const previewUrl = URL.createObjectURL(file);
    const beforeCoords = parseGpsString(selectedCluster.gpsCoords);
    // Extract EXIF directly from raw File without any canvas re-encoding
    const [forensics, base64Data, storageUpload] = await Promise.all([
      extractPhotoForensics(file, beforeCoords),
      readRawFileAsDataUrl(file).catch(() => undefined),
      uploadRawEvidenceFile(file, 'officer-after'),
    ]);

    const statusSuffix = forensics.flagged
      ? 'EXIF Flagged'
      : `EXIF Verified (${forensics.distanceMeters ?? 0}m)`;
    const storageNote =
      storageUpload.uploadedTo === 'supabase-storage'
        ? ' • Supabase Storage'
        : '';

    uploadClusterAfterPhoto(selectedCluster.id, {
      fileName: `${file.name} • ${statusSuffix}${storageNote}`,
      previewUrl: storageUpload.publicUrl || previewUrl,
      base64Data,
      forensics,
    });

    setActionToast(
      forensics.flagged
        ? forensics.flagReason || 'Uploaded photo flagged by EXIF forensics.'
        : `EXIF GPS verified (${validation.sizeMb} MB untouched raw JPEG): ${forensics.distanceMeters ?? 0}m from site (${forensics.latitude}, ${forensics.longitude}).`
    );
  };

  const handleGenerateSystemicBrief = async () => {
    setGeneratingBrief(true);
    try {
      const res = await fetch('/api/systemic-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clusters: clusters.map((c) => ({
            clusterCode: c.clusterCode,
            title: c.title,
            ward: c.ward,
            department: c.department,
            urgency: c.urgency,
            mergedReports: c.mergedReports,
            slaDaysLeft: c.slaDaysLeft,
            escalationLevel: c.escalationLevel,
            transcriptEn: c.transcriptEn,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to generate systemic brief.');
      }
      setSystemicReport(data.report as SystemicBriefReport);
      setBriefModalOpen(true);
    } catch (err) {
      setActionToast(
        err instanceof Error
          ? err.message
          : 'Unable to generate Commissioner systemic brief.'
      );
    } finally {
      setGeneratingBrief(false);
    }
  };

  const handleParsePolicyCircular = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!goCircularText.trim()) {
      setPolicyError('Paste Government Order text or load the sample MP Govt Order first.');
      return;
    }
    setParsingPolicy(true);
    setPolicyError(null);
    try {
      const res = await fetch('/api/policy-diff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goText: goCircularText,
          targetRuleId: targetRuleId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to parse GO circular.');
      }
      setPolicyProposal(data.proposal as PolicyDiffProposal);
    } catch (err) {
      setPolicyError(
        err instanceof Error ? err.message : 'Failed to parse GO circular.'
      );
    } finally {
      setParsingPolicy(false);
    }
  };

  const handleApproveAndPublishRule = async () => {
    if (!policyProposal) return;
    setPublishingPolicy(true);
    setPolicyError(null);
    try {
      const res = await fetch('/api/policy-diff', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRuleId: policyProposal.targetRuleId,
          newGoClause: policyProposal.newGoClause,
          newVersion: policyProposal.newVersion,
          newSpec: policyProposal.newSpec,
          diffSummaryEn: policyProposal.diffSummaryEn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to publish rule version.');
      }
      publishPolicyRuleUpdate({
        proposal: policyProposal,
        updatedRules: data.goRules,
        newActiveVersion: data.activeRuleVersion,
        ledgerReceipt: data.receipt,
      });
      setActionToast(
        `Published ${policyProposal.schemeName} ${policyProposal.newVersion} (${policyProposal.newGoClause}) — Live eligibility engine & Public Ledger updated.`
      );
      setPolicyProposal(null);
      setGoCircularText('');
    } catch (err) {
      setPolicyError(
        err instanceof Error ? err.message : 'Unable to publish rule update.'
      );
    } finally {
      setPublishingPolicy(false);
    }
  };

  const handleSimulateAfterUpload = () => {
    if (!selectedCluster) return;
    const beforeCoords = parseGpsString(selectedCluster.gpsCoords);
    uploadClusterAfterPhoto(selectedCluster.id, {
      fileName: 'After_Ward12_Repaired.jpg • EXIF Matched (11m)',
      forensics: {
        hasExif: true,
        hasGps: true,
        latitude: beforeCoords ? Number((beforeCoords.lat + 0.00008).toFixed(6)) : 23.21568,
        longitude: beforeCoords ? Number((beforeCoords.lng + 0.00006).toFixed(6)) : 77.43056,
        capturedAt: new Date().toISOString(),
        distanceMeters: 11,
        flagged: false,
        flagReason: null,
      },
    });
    setActionToast(
      `Geo-tagged proof attached (${selectedCluster.gpsCoords} EXIF Haversine distance: 11m, 96% match).`
    );
  };

  const handleCloseTicket = () => {
    if (!selectedCluster) return;
    const check = evaluateNoteHeuristically(
      selectedCluster.officerNote,
      selectedCluster.afterPhotoUploaded,
      selectedForensics
    );
    if (check.isHollow || !selectedCluster.afterPhotoUploaded) {
      applyClusterSraEvaluation(selectedCluster.id, {
        ...check,
        recordLog: true,
      });
      return;
    }
    closeClusterTicket(selectedCluster.id);
    setActionToast(
      `${selectedCluster.clusterCode} closed with verified proof and logged on Public Ledger.`
    );
  };

  const handleSendDualKey = () => {
    if (!selectedCluster) return;
    if (selectedCluster.sraStatus === 'Blocked') {
      applyClusterSraEvaluation(selectedCluster.id, {
        score: selectedCluster.sraScore,
        status: 'Blocked',
        feedback: selectedCluster.sraFeedback,
        recordLog: true,
      });
      setActionToast(
        'Blocked by SRA: Replace hollow phrase or flagged photo before sending confirmation.'
      );
      return;
    }
    sendDualKeyConfirmation(selectedCluster.id);
    setActionToast(
      `Dual-Key confirmation request sent to citizens for ${selectedCluster.clusterCode} (visible in Citizen Track Ticket).`
    );
  };

  const canCloseTicket =
    selectedCluster &&
    selectedCluster.sraStatus === 'Passed' &&
    selectedCluster.afterPhotoUploaded &&
    !selectedForensics?.flagged &&
    selectedCluster.status !== 'Closed';

  const navItems: Array<{
    id: OfficerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeTone?: string;
  }> = [
    {
      id: 'triage',
      label: 'Triage Queue',
      icon: Inbox,
      badge: String(activeClusterDisplayCount),
      badgeTone: 'bg-light-primary-container text-light-primary',
    },
    { id: 'clusters', label: 'Duplicate Clusters', icon: Network },
    {
      id: 'sla',
      label: 'SLA Escalations',
      icon: Clock,
      badge: String(slaEscalationCount),
      badgeTone: 'bg-light-warning-container text-light-on-warning-container',
    },
    { id: 'policy', label: 'Policy Rule Diff', icon: FileDiff },
    { id: 'audit', label: 'Audit Logs', icon: ShieldCheck },
  ];

  return (
    <AdminGateGuard portalName="Officer Command Center">
    <div className="min-h-screen flex bg-light-surface text-light-on-surface">
      {/* Left Collapsible Sidebar Navigation */}
      <aside
        className={`hidden md:flex shrink-0 min-h-screen bg-light-primary text-light-on-primary flex-col justify-between transition-all duration-150 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div>
          {/* 2px Indian Tricolor Accent Line */}
          <div className="grid grid-cols-3 h-0.5 w-full" aria-hidden="true">
            <div className="bg-tricolor-saffron" />
            <div className="bg-tricolor-white" />
            <div className="bg-tricolor-green" />
          </div>

          {/* Sidebar Brand Header */}
          <div className="px-4 py-4 flex items-center justify-between gap-2 border-b border-light-on-primary/15">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-light-on-primary text-light-primary inline-flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" aria-hidden="true" />
              </span>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-base font-semibold text-light-on-primary leading-tight truncate">
                    JanSetu AI
                  </p>
                  <p className="text-xs font-semibold text-light-inverse-primary truncate">
                    Officer Command
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-9 h-9 rounded-lg text-light-on-primary/80 hover:bg-light-on-primary/10 inline-flex items-center justify-center shrink-0"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-5 h-5" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Navigation Links */}
          <nav
            aria-label="Command center navigation"
            className="p-3 flex flex-col gap-1"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold flex items-center gap-3 text-left transition-colors ${
                    isActive
                      ? 'bg-light-on-primary text-light-primary'
                      : 'text-light-on-primary/90 hover:bg-light-on-primary/10'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  {!sidebarCollapsed && (
                    <>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`font-mono text-xs px-2 py-0.5 rounded-full tabular-nums ${item.badgeTone}`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Officer Identity Footer */}
        <div className="p-4 border-t border-light-on-primary/15 flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-full bg-light-on-primary/15 text-light-on-primary text-sm font-semibold inline-flex items-center justify-center shrink-0">
            RV
          </span>
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="text-sm font-semibold text-light-on-primary truncate">
                R. Verma
              </p>
              <p className="text-xs font-semibold text-light-inverse-primary truncate">
                Ward 12 Municipal Officer
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Main Dashboard Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Tricolor Strip */}
        <div className="md:hidden grid grid-cols-3 h-0.5 w-full" aria-hidden="true">
          <div className="bg-tricolor-saffron" />
          <div className="bg-tricolor-white" />
          <div className="bg-tricolor-green" />
        </div>

        {/* Top Bar with Systemic Brief CTA & Role Switcher */}
        <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl md:text-2xl font-bold text-light-on-surface">
              Officer Command Center
            </h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-primary-container text-light-on-primary-container text-xs font-semibold">
              <Scale className="w-4 h-4" aria-hidden="true" />
              <span>21-Day Right to Service SLA</span>
            </span>
            <button
              type="button"
              disabled={generatingBrief}
              onClick={() => void handleGenerateSystemicBrief()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-light-on-primary-container transition-colors disabled:opacity-60"
            >
              {generatingBrief ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Generate Commissioner Systemic Brief</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <AuthAccountBadge />
            <PortalSwitcher active="officer" />
          </div>
        </header>

        {/* Mobile Tab Bar */}
        <div className="md:hidden flex items-center gap-1.5 px-4 py-2 bg-light-surface-container-low border-b border-light-outline-variant overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Main Workspace */}
        <main className="flex-1 p-4 md:p-6 pb-20 flex flex-col gap-6">
          {/* 1. Top KPI Strip (4 Metric Cards) */}
          <section
            aria-label="Key governance metrics"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-stretch"
          >
            <article className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-light-on-surface-variant">
                  Active Clusters
                </span>
                <Layers className="w-5 h-5 text-light-primary" aria-hidden="true" />
              </div>
              <p className="text-4xl font-bold text-light-on-surface tabular-nums">
                {activeClusterDisplayCount}
              </p>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Across 6 wards • {142 + extraNewCount} citizen reports
              </p>
            </article>

            <article className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-light-on-surface-variant">
                  Approaching 14-Day SLA
                </span>
                <AlertTriangle
                  className="w-5 h-5 text-light-warning"
                  aria-hidden="true"
                />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="text-4xl font-bold text-light-warning tabular-nums">
                  {slaEscalationCount}
                </p>
                <span className="px-2.5 py-0.5 rounded-full bg-light-warning-container text-light-on-warning-container text-xs font-semibold">
                  Needs Action
                </span>
              </div>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Shortest window: 3 days left
              </p>
            </article>

            <article className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-light-on-surface-variant">
                  Verified Real Resolution Rate
                </span>
                <BadgeCheck
                  className="w-5 h-5 text-light-tertiary"
                  aria-hidden="true"
                />
              </div>
              <p className="text-4xl font-bold text-light-tertiary tabular-nums">
                {verifiedRate}%
              </p>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Dual-key confirmed • +4.2% vs last mo
              </p>
            </article>

            <article className="h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-light-on-surface-variant">
                  Blocked Hollow Closures
                </span>
                <ShieldAlert
                  className="w-5 h-5 text-light-error"
                  aria-hidden="true"
                />
              </div>
              <p className="text-4xl font-bold text-light-error tabular-nums">
                {blockedHollowCount}
              </p>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Intercepted by SRA this week
              </p>
            </article>
          </section>

          {actionToast && (
            <div
              role="status"
              className="rounded-xl bg-light-primary-container border border-light-primary/25 px-4 py-3 text-sm font-semibold text-light-on-primary-container flex items-center justify-between gap-3"
            >
              <span>{actionToast}</span>
              <button
                type="button"
                onClick={() => setActionToast(null)}
                className="text-xs underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {(activeTab === 'triage' || activeTab === 'audit') && (
            <SystemAuditSummary
              verifiedRate={verifiedRate}
              clusters={clusters}
              onInspectWardCluster={(clusterId, wardTitle) => {
                setActiveTab('triage');
                handleSelectCluster(clusterId);
                setActionToast(
                  `Focused active cluster in ${wardTitle} from 30-day System Audit.`
                );
              }}
            />
          )}

          {/* Sub-Views for Policy Diff / Audit Logs */}
          {activeTab === 'policy' ? (
            <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-light-on-surface">
                    Human-in-the-Loop GO → JSON Rule Diff Engine
                  </h2>
                  <p className="text-sm text-light-on-surface-variant">
                    Parse official Government Order circulars into live eligibility thresholds &amp; publish immutable versions
                  </p>
                </div>
                <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container">
                  Active Engine: {activeRuleVersion}
                </span>
              </div>

              {/* GO Circular Input Panel */}
              <form
                onSubmit={(e) => void handleParsePolicyCircular(e)}
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-light-primary" aria-hidden="true" />
                    <label
                      htmlFor="go-circular-textarea"
                      className="text-sm font-semibold text-light-on-surface"
                    >
                      Paste Government Order (GO) Circular Text
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Target eligibility rule"
                      value={targetRuleId}
                      onChange={(e) => setTargetRuleId(e.target.value)}
                      className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-semibold text-light-on-surface"
                    >
                      <option value="">Auto-detect Scheme Rule</option>
                      {goRules.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.schemeName} ({r.specVersion})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setGoCircularText(SAMPLE_GO_CIRCULAR_TEXT);
                        setPolicyError(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-light-secondary-container border border-light-secondary/30 text-light-on-secondary-container text-xs font-semibold hover:opacity-90 transition-opacity"
                    >
                      Load Sample Circular
                    </button>
                  </div>
                </div>

                <textarea
                  id="go-circular-textarea"
                  rows={3}
                  value={goCircularText}
                  onChange={(e) => setGoCircularText(e.target.value)}
                  placeholder="Paste MP Govt Order circular text (e.g., raise Ladli Behna / PM-SVANidhi income ceiling from ₹2,50,000 to ₹3,00,000...)"
                  className="w-full rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-3 text-sm text-light-on-surface"
                />

                {policyError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs font-semibold"
                  >
                    {policyError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={parsingPolicy}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-light-primary text-light-on-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-light-on-primary-container disabled:opacity-60"
                  >
                    {parsingPolicy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Compiling GO Diff...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>Parse GO via Gemini AI</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Red / Green Side-by-Side Visual Diff Preview */}
              {policyProposal && (
                <div className="rounded-xl border-2 border-light-primary bg-light-surface-container-lowest p-4 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant">
                    <div>
                      <h3 className="text-base font-bold text-light-on-surface">
                        Proposed Rule Diff: {policyProposal.schemeName} ({policyProposal.oldVersion} →{' '}
                        {policyProposal.newVersion})
                      </h3>
                      <p className="text-xs text-light-on-surface-variant">
                        {policyProposal.diffSummaryEn}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={publishingPolicy}
                      onClick={() => void handleApproveAndPublishRule()}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-verified text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60"
                    >
                      {publishingPolicy ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>Approve &amp; Publish Rule Version ({policyProposal.newVersion})</span>
                    </button>
                  </div>

                  {/* Field-Level Diff Table */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-light-error-container/55 border border-light-error/30 p-3.5 flex flex-col gap-2">
                      <span className="font-mono text-xs font-bold text-light-on-error-container">
                        − OLD CLAUSE &amp; THRESHOLD ({policyProposal.oldVersion})
                      </span>
                      {policyProposal.changes.map((chg) => (
                        <div key={`old-${chg.field}`} className="text-xs">
                          <span className="font-semibold text-light-on-error-container">
                            {chg.label}:{' '}
                          </span>
                          <span className="font-mono line-through text-light-on-error-container">
                            {chg.oldValue}
                          </span>
                        </div>
                      ))}
                      <pre className="mt-1 rounded-lg bg-white/80 border border-light-error/25 p-2.5 font-mono text-[11px] text-light-on-error-container overflow-x-auto">
                        {JSON.stringify(policyProposal.oldSpec, null, 2)}
                      </pre>
                    </div>

                    <div className="rounded-xl bg-light-tertiary-container/55 border border-emerald-verified/40 p-3.5 flex flex-col gap-2">
                      <span className="font-mono text-xs font-bold text-light-on-tertiary-container">
                        + PROPOSED CLAUSE &amp; THRESHOLD ({policyProposal.newVersion})
                      </span>
                      {policyProposal.changes.map((chg) => (
                        <div key={`new-${chg.field}`} className="text-xs">
                          <span className="font-semibold text-light-on-tertiary-container">
                            {chg.label}:{' '}
                          </span>
                          <span className="font-mono font-bold text-light-on-tertiary-container">
                            {chg.newValue}
                          </span>
                        </div>
                      ))}
                      <pre className="mt-1 rounded-lg bg-white/80 border border-emerald-verified/30 p-2.5 font-mono text-[11px] text-light-on-tertiary-container overflow-x-auto">
                        {JSON.stringify(policyProposal.newSpec, null, 2)}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {/* Live Published Rules Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {goRules.map((rule) => (
                  <article
                    key={rule.id}
                    className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold text-light-on-surface">
                        {rule.schemeName}
                      </span>
                      <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-primary">
                        {rule.specVersion}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-light-on-surface-variant">
                      {rule.goClause} · Updated {rule.lastUpdated}
                    </p>
                    <pre className="mt-1 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-3 font-mono text-xs text-light-on-surface overflow-x-auto">
                      {JSON.stringify(rule.jsonSpec, null, 2)}
                    </pre>
                  </article>
                ))}
              </div>
            </section>
          ) : activeTab === 'audit' ? (
            <section className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
              <div className="p-5 border-b border-light-outline-variant flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-light-on-surface">
                    Substantive Resolution Auditor (SRA) Logs
                  </h2>
                  <p className="text-sm text-light-on-surface-variant">
                    Immutable record of intercepted hollow closures and verified dual-key resolutions
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-light-primary tabular-nums">
                  {auditLogs.length} Events
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-xs font-semibold text-light-on-surface">
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Cluster</th>
                      <th className="px-4 py-3">Officer</th>
                      <th className="px-4 py-3">Action / Note Evaluated</th>
                      <th className="px-4 py-3 text-right">SRA Score</th>
                      <th className="px-4 py-3 text-right">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-surface-container-low text-sm">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-light-surface-container-low/50">
                        <td className="px-4 py-3 font-mono text-xs text-light-on-surface-variant tabular-nums whitespace-nowrap">
                          {log.timestamp}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-light-primary whitespace-nowrap">
                          {log.clusterCode}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{log.officer}</td>
                        <td className="px-4 py-3 text-light-on-surface-variant max-w-md">
                          {log.action}
                        </td>
                        <td className="px-4 py-3 font-mono font-semibold text-right tabular-nums">
                          {log.sraScore}%
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              log.outcome === 'Blocked'
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-light-tertiary-container text-light-on-tertiary-container'
                            }`}
                          >
                            {log.outcome}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            /* 2-Column Split Workspace */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* 2. Left Prioritized Queue (5 columns) */}
              <section
                aria-labelledby="queue-heading"
                className="lg:col-span-5 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    id="queue-heading"
                    className="text-xl font-bold text-light-on-surface whitespace-nowrap"
                  >
                    {activeTab === 'clusters'
                      ? 'Deduplicated Clusters'
                      : activeTab === 'sla'
                      ? 'Urgent SLA Escalations'
                      : 'Cluster Queue'}
                  </h2>
                  <div
                    role="group"
                    aria-label="Queue view mode"
                    className="inline-flex items-center rounded-lg bg-light-surface-container-low border border-light-outline-variant p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setQueueView('list')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        queueView === 'list'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      Queue ({filteredQueue.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueView('map')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                        queueView === 'map'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Google Map</span>
                    </button>
                  </div>
                </div>

                {queueView === 'map' && (
                  <div className="flex flex-col gap-2">
                    <BhopalGoogleMap
                      mode="clusters"
                      clusters={filteredQueue}
                      selectedId={selectedCluster?.id}
                      onSelectId={(id) => handleSelectCluster(id)}
                      heightClass="h-[360px]"
                    />
                    <p className="text-xs font-semibold text-light-on-surface-variant">
                      Click any Bhopal AdvancedMarker pin to inspect cluster forensics &amp; escalation status.
                    </p>
                  </div>
                )}

                <div className="flex flex-col gap-3">
                  {filteredQueue.map((cluster) => {
                    const isSelected = cluster.id === selectedCluster?.id;
                    const urgencyTone =
                      cluster.urgency === 'Critical'
                        ? 'bg-light-error-container text-light-on-error-container'
                        : cluster.urgency === 'High'
                        ? 'bg-light-secondary-container text-light-on-secondary-container'
                        : cluster.urgency === 'Medium'
                        ? 'bg-light-primary-container text-light-on-primary-container'
                        : 'bg-light-surface-container text-light-on-surface-variant';

                    return (
                      <button
                        key={cluster.id}
                        type="button"
                        onClick={() => handleSelectCluster(cluster.id)}
                        className={`w-full rounded-xl p-4 flex flex-col gap-2 text-left transition-colors duration-150 ${
                          isSelected
                            ? 'bg-light-primary-container border-2 border-light-primary'
                            : 'bg-light-surface-container-lowest border border-light-outline-variant hover:bg-light-surface-container-low'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span
                            className={`font-mono text-sm font-semibold tabular-nums ${
                              isSelected
                                ? 'text-light-primary'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {cluster.clusterCode}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${urgencyTone}`}
                          >
                            {cluster.status === 'Closed'
                              ? 'Verified Closed'
                              : `Urgency: ${cluster.urgency}`}
                          </span>
                        </div>
                        <h3 className="text-base md:text-lg font-semibold text-light-on-surface text-balance">
                          {cluster.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums ${
                              isSelected
                                ? 'bg-light-surface-container-lowest text-light-on-surface'
                                : 'bg-light-surface-container-low text-light-on-surface-variant'
                            }`}
                          >
                            {cluster.mergedReports} Citizen Reports Merged
                          </span>
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums ${
                              cluster.slaDaysLeft <= 7
                                ? 'bg-light-warning-container text-light-on-warning-container'
                                : 'bg-light-surface-container-low text-light-on-surface-variant'
                            }`}
                          >
                            SLA: {cluster.slaDaysLeft} Days Left
                          </span>
                        </div>
                        {activeTab === 'clusters' && (
                          <ul className="mt-1 pt-2 border-t border-light-outline-variant/50 text-xs text-light-on-surface-variant list-disc pl-4 space-y-0.5">
                            {cluster.duplicateReportsSummary.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 3 & 4. Right Resolution Workspace & Live SRA Panel (7 columns) */}
              {selectedCluster && (
                <section
                  aria-labelledby="workspace-heading"
                  className="lg:col-span-7 flex flex-col gap-4"
                >
                  <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-6 flex flex-col gap-5">
                    {/* Active Cluster Header */}
                    <header className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-light-surface-container-low">
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-light-primary tabular-nums">
                            {selectedCluster.clusterCode}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container text-xs font-semibold">
                            {selectedCluster.urgency} •{' '}
                            {selectedCluster.slaHoursRemaining
                              ? `${selectedCluster.slaHoursRemaining}h Left (<48h)`
                              : `${selectedCluster.slaDaysLeft} Days Left`}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-light-warning-container text-light-on-warning-container font-mono text-xs font-semibold">
                            {selectedCluster.escalationLevel} · SRA Blocks:{' '}
                            {selectedCluster.hollowBlockCount}
                          </span>
                          {selectedCluster.status !== 'Open' && (
                            <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-xs font-semibold">
                              {selectedCluster.status}
                            </span>
                          )}
                        </div>
                        <h2
                          id="workspace-heading"
                          className="text-xl font-bold text-light-on-surface"
                        >
                          {selectedCluster.title.replace(', ', ' — ')}
                        </h2>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <span className="font-mono text-xs font-medium text-light-tertiary tabular-nums whitespace-nowrap">
                          {selectedCluster.mergedReports} Merged • SHA-256{' '}
                          {selectedCluster.receiptHash}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextLvl = simulateClusterSlaBreach(
                              selectedCluster.id
                            );
                            setActionToast(
                              `SLA <48h breach simulated on ${selectedCluster.clusterCode} — Auto-escalated to ${nextLvl}.`
                            );
                          }}
                          className="px-3 py-1 rounded-lg bg-light-warning-container border border-light-warning/30 text-light-on-warning-container text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90 transition-opacity"
                        >
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Auto-Simulate SLA Breach (&lt;48h)</span>
                        </button>
                      </div>
                    </header>

                    {/* CPGRAMS 4-Tier Escalation Ladder */}
                    <EscalationLadder
                      level={selectedCluster.escalationLevel}
                      history={selectedCluster.escalationHistory}
                      compact
                    />

                    {/* Citizen Voice Transcript + GPS-Verified Before Photo */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                      <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col justify-between gap-3">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-light-primary">
                              Citizen Voice Transcript (Translated)
                            </span>
                            <span className="text-xs font-semibold text-light-on-surface-variant">
                              Hindi → EN
                            </span>
                          </div>
                          <p className="text-sm md:text-base text-light-on-surface text-pretty">
                            “{selectedCluster.transcriptEn}”
                          </p>
                        </div>

                        <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={handleToggleAudio}
                            aria-label="Play original Hindi citizen voice recording"
                            className="w-9 h-9 rounded-full bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0"
                          >
                            {playingAudio ? (
                              <Pause className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Play className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <div className="h-1.5 w-full rounded-full bg-light-surface-container overflow-hidden">
                              <div
                                className="h-full rounded-full bg-light-primary transition-all duration-300"
                                style={{ width: `${audioProgress}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between font-mono text-xs text-light-on-surface-variant tabular-nums">
                              <span>{selectedCluster.audioDuration}</span>
                              <span>Original Hindi</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col justify-between gap-2">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-xs font-semibold text-light-on-surface">
                            “Before” Evidence Photo
                          </span>
                          <span
                            role="status"
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-mono text-xs tabular-nums whitespace-nowrap"
                          >
                            <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{selectedCluster.gpsCoords} • Verified</span>
                          </span>
                        </div>
                        {!beforeImgError ? (
                          <Image
                            src={selectedCluster.beforePhotoUrl}
                            alt={selectedCluster.beforePhotoAlt}
                            width={480}
                            height={192}
                            priority
                            referrerPolicy="no-referrer"
                            onError={() => setBeforeImgError(true)}
                            className="w-full h-32 object-cover rounded-lg border border-light-outline-variant"
                          />
                        ) : (
                          <div className="w-full h-32 rounded-lg border border-light-outline-variant bg-light-surface-container flex flex-col items-center justify-center gap-1 text-center p-2">
                            <Camera className="w-6 h-6 text-light-primary" aria-hidden="true" />
                            <span className="text-xs font-semibold text-light-on-surface">
                              GPS EXIF Evidence Verified
                            </span>
                            <span className="font-mono text-[11px] text-light-on-surface-variant">
                              {selectedCluster.gpsCoords}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Officer Action Note Input + "After" Live Proof Upload Box */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="officer-note"
                            className="text-sm font-semibold text-light-on-surface"
                          >
                            Officer Action Note
                          </label>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={handleInsertPhysicalAction}
                              className="text-xs font-semibold text-light-primary hover:underline"
                            >
                              Insert Physical Action
                            </button>
                            <button
                              type="button"
                              onClick={handleRunGeminiSraAudit}
                              disabled={aiAuditing}
                              className="text-xs font-semibold text-light-tertiary hover:underline inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {aiAuditing ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              <span>AI SRA Audit</span>
                            </button>
                          </div>
                        </div>
                        <textarea
                          id="officer-note"
                          rows={4}
                          value={selectedCluster.officerNote}
                          onChange={(e) =>
                            updateClusterNote(selectedCluster.id, e.target.value)
                          }
                          className="w-full rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-3 text-sm md:text-base text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-light-on-surface">
                            “After” Live Proof Upload
                          </span>
                          {!selectedCluster.afterPhotoUploaded && (
                            <button
                              type="button"
                              onClick={handleSimulateAfterUpload}
                              className="text-xs font-semibold text-light-primary hover:underline"
                            >
                              Attach Sample EXIF Photo
                            </button>
                          )}
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/*"
                          className="sr-only"
                          onChange={(e) => void handleAfterFileChange(e)}
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className={`flex-1 min-h-[116px] rounded-xl border-2 border-dashed p-3 flex flex-col items-center justify-center text-center gap-1 transition-colors ${
                            selectedForensics?.flagged
                              ? 'border-light-error bg-light-error-container/40'
                              : selectedCluster.afterPhotoUploaded
                              ? 'border-emerald-verified bg-light-tertiary-container/40'
                              : 'border-light-outline-variant bg-light-surface-container-low hover:bg-light-primary-container/40'
                          }`}
                        >
                          {selectedCluster.afterPhotoUploaded ? (
                            <Upload
                              className={`w-6 h-6 ${
                                selectedForensics?.flagged
                                  ? 'text-light-error'
                                  : 'text-light-tertiary'
                              }`}
                              aria-hidden="true"
                            />
                          ) : (
                            <Camera
                              className="w-7 h-7 text-light-primary"
                              aria-hidden="true"
                            />
                          )}
                          <span className="text-sm font-semibold text-light-on-surface">
                            {selectedCluster.afterPhotoUploaded
                              ? selectedCluster.afterPhotoName
                              : 'Upload Geo-Tagged “After” Photo (EXIF)'}
                          </span>
                          <span className="text-xs text-light-on-surface-variant">
                            EXIF GPS within 100m · Untouched raw JPEG/PNG ≤ 4 MB
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* 4. Live Substantive Resolution Auditor (SRA) Panel */}
                    <section
                      aria-labelledby="sra-heading"
                      className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Shield
                            className="w-5 h-5 text-light-primary"
                            aria-hidden="true"
                          />
                          <h3
                            id="sra-heading"
                            className="text-base font-semibold text-light-on-surface"
                          >
                            Live Substantive Resolution Auditor (SRA)
                          </h3>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums ${
                            selectedCluster.sraStatus === 'Blocked'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : selectedCluster.sraStatus === 'Note Verified'
                              ? 'bg-light-warning-container text-light-on-warning-container'
                              : 'bg-light-tertiary-container text-light-on-tertiary-container'
                          }`}
                        >
                          Audit Score: {selectedCluster.sraScore}% •{' '}
                          {selectedCluster.sraStatus}
                        </span>
                      </div>

                      {/* Quality Meter Bar */}
                      <div className="h-2.5 w-full rounded-full bg-light-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-150 ${
                            selectedCluster.sraStatus === 'Blocked'
                              ? 'bg-light-error'
                              : 'bg-emerald-verified'
                          }`}
                          style={{ width: `${selectedCluster.sraScore}%` }}
                        />
                      </div>

                      {aiAuditError && (
                        <div
                          role="alert"
                          className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs font-semibold"
                        >
                          {aiAuditError}
                        </div>
                      )}

                      {lastPiiShield &&
                        lastPiiShield.contextLabel.includes('SRA') && (
                          <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-light-tertiary">
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{lastPiiShield.contextLabel}</span>
                            </span>
                            <span className="font-mono text-light-on-surface-variant">
                              {lastPiiShield.piiDetected
                                ? `Masked: ${lastPiiShield.categories.join(', ')}`
                                : 'Zero PII sent to Gemini'}
                            </span>
                          </div>
                        )}

                      {/* Blocked/Verified Alert + Vision Proof Match */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
                        <div
                          className={`md:col-span-7 rounded-xl p-3 flex items-start gap-2.5 ${
                            selectedCluster.sraStatus === 'Blocked'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-light-tertiary-container text-light-on-tertiary-container'
                          }`}
                        >
                          {selectedCluster.sraStatus === 'Blocked' ? (
                            <Ban className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <BadgeCheck
                              className="w-5 h-5 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          <p className="text-sm font-semibold text-pretty">
                            {selectedCluster.sraFeedback}
                          </p>
                        </div>

                        <div
                          className={`md:col-span-5 rounded-xl p-3 flex items-start gap-2.5 ${
                            selectedForensics?.flagged
                              ? 'bg-light-error-container text-light-on-error-container'
                              : selectedCluster.visionMatchStatus === 'Verified'
                              ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                              : 'bg-light-warning-container text-light-on-warning-container'
                          }`}
                        >
                          <Camera
                            className="w-5 h-5 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold">
                              EXIF Photo Forensics (Haversine)
                            </span>
                            <span className="text-sm font-semibold">
                              {selectedForensics?.flagged
                                ? selectedForensics.flagReason
                                : selectedCluster.visionMatchStatus === 'Verified'
                                ? `Verified (${selectedForensics?.distanceMeters ?? 11}m from site • ${selectedCluster.visionMatchPercent ?? 96}%)`
                                : 'Before/After GPS & EXIF Check: Pending'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* 5. Primary Actions Footer */}
                    <footer className="flex flex-wrap items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        disabled={!canCloseTicket}
                        onClick={handleCloseTicket}
                        className={`min-h-[48px] px-5 py-3 rounded-xl text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                          canCloseTicket
                            ? 'bg-light-tertiary text-light-on-tertiary hover:opacity-95'
                            : 'bg-light-surface-container border border-light-outline-variant text-light-on-surface-variant cursor-not-allowed'
                        }`}
                      >
                        {canCloseTicket ? (
                          <BadgeCheck className="w-5 h-5" aria-hidden="true" />
                        ) : (
                          <Lock className="w-5 h-5" aria-hidden="true" />
                        )}
                        <span>
                          {selectedCluster.status === 'Closed'
                            ? 'Ticket Closed'
                            : 'Close Ticket'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSendDualKey}
                        disabled={selectedCluster.status === 'Closed'}
                        className="min-h-[48px] px-5 py-3 rounded-xl bg-light-primary text-light-on-primary text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors hover:bg-light-on-primary-container disabled:opacity-50"
                      >
                        <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                        <span>Send for Dual-Key Citizen Confirmation</span>
                      </button>
                    </footer>
                  </article>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      <SystemicBriefModal
        open={briefModalOpen}
        onClose={() => setBriefModalOpen(false)}
        report={systemicReport}
      />
    </div>
    </AdminGateGuard>
  );
}
