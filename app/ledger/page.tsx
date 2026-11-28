'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  BadgeCheck,
  BarChart3,
  Code2,
  Flag,
  Landmark,
  MapPin,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AdminGateGuard } from '@/components/AdminGateGuard';
import { AuthAccountBadge } from '@/components/AuthAccountBadge';
import { BhopalGoogleMap } from '@/components/BhopalGoogleMap';
import { PortalSwitcher } from '@/components/PortalSwitcher';
import { useJanSetu } from '@/context/JanSetuContext';
import { BHOPAL_WARDS } from '@/lib/seed-data';
import { GoRuleRecord, WardMetric } from '@/lib/types';
import {
  buildGraiBreakdown,
  computeGraiComposite,
  getGraiTier,
} from '@/src/lib/grai';

function getWardColors(rate: number, isSelected: boolean) {
  if (rate >= 90) {
    return {
      fill: '#BEFFDC',
      stroke: isSelected ? '#1E3A8A' : '#005137',
      text: '#002114',
    };
  }
  if (rate >= 65) {
    return {
      fill: '#FFDCC3',
      stroke: isSelected ? '#1E3A8A' : '#904D00',
      text: '#2F1500',
    };
  }
  return {
    fill: '#FFDAD6',
    stroke: isSelected ? '#1E3A8A' : '#BA1A1A',
    text: '#93000A',
  };
}

function PublicLedgerInner() {
  const searchParams = useSearchParams();
  const { goRules, activeRuleVersion, receipts, verifyHashInRegistry } = useJanSetu();

  const qrVerifyParam = searchParams.get('verify');
  const initialQuery = qrVerifyParam ?? searchParams.get('hash') ?? '#JS-84F2A';
  const [hashInput, setHashInput] = useState(initialQuery);
  const [submittedHash, setSubmittedHash] = useState(initialQuery);

  const verifiedRecord = verifyHashInRegistry(submittedHash);

  const [mapLayer, setMapLayer] = useState<'verified' | 'raw'>('verified');
  const [mapViewMode, setMapViewMode] = useState<'svg' | 'google'>('svg');
  const [selectedWard, setSelectedWard] = useState<WardMetric>(
    BHOPAL_WARDS.find((w) => w.code === 'W-12') ?? BHOPAL_WARDS[5]
  );
  const [inspectedRule, setInspectedRule] = useState<GoRuleRecord | null>(null);

  useEffect(() => {
    if (!inspectedRule) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectedRule(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedRule]);

  const handleVerifyHash = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = hashInput.trim() || '#JS-84F2A';
    setSubmittedHash(cleaned);
  };

  const gap = selectedWard.rawRate - selectedWard.verifiedRate;
  const gapIsSevere = gap >= 20;
  const selectedGrai = buildGraiBreakdown(selectedWard.grai);
  const policyUpdateReceipts = receipts.filter(
    (r) => r.type === 'Policy Rule Update'
  );

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      {/* Public Header */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        {/* 2px Indian Tricolor Accent Line */}
        <div className="grid grid-cols-3 h-0.5 w-full" aria-hidden="true">
          <div className="bg-tricolor-saffron" />
          <div className="bg-tricolor-white" />
          <div className="bg-tricolor-green" />
        </div>

        <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-bold text-light-primary leading-tight">
                JanSetu AI — Public Accountability &amp; Ward Transparency Ledger
              </h1>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Open Municipal Audit • Zero Citizen PII • Bhopal Municipal Corporation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <AuthAccountBadge />
            <PortalSwitcher active="ledger" />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 md:px-6 py-6 pb-20 flex flex-col gap-6">
        {/* 1. Instant SHA-256 Receipt Verifier Bar */}
        <section aria-labelledby="verifier-heading">
          <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 md:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5 min-w-[240px]">
                <h2
                  id="verifier-heading"
                  className="text-base font-semibold text-light-on-surface"
                >
                  Tamper-Evident SHA-256 Receipt Verifier
                </h2>
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Inspect any citizen decision or grievance closure hash against published GO rules.
                </p>
              </div>

              <form
                onSubmit={handleVerifyHash}
                className="flex-1 min-w-[260px] flex items-center gap-2"
              >
                <label htmlFor="hash-input" className="sr-only">
                  Verify Tamper-Evident Receipt Hash
                </label>
                <input
                  id="hash-input"
                  type="text"
                  value={hashInput}
                  onChange={(e) => setHashInput(e.target.value)}
                  placeholder="Verify Tamper-Evident Receipt Hash (e.g. #JS-84F2A)"
                  className="flex-1 min-h-[44px] rounded-xl border border-light-outline-variant bg-light-surface px-3.5 font-mono text-sm font-semibold text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold inline-flex items-center gap-2 hover:bg-light-on-primary-container transition-colors whitespace-nowrap shrink-0"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Verify Hash</span>
                </button>
              </form>

              {verifiedRecord ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-sm font-semibold whitespace-nowrap"
                >
                  <BadgeCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {verifiedRecord.status} • {verifiedRecord.ruleVersion}
                  </span>
                </span>
              ) : (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-error-container text-light-on-error-container text-sm font-semibold whitespace-nowrap"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Hash Not Found in Ledger</span>
                </span>
              )}
            </div>

            {verifiedRecord && (
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {qrVerifyParam && (
                    <span className="px-2 py-0.5 rounded-md bg-light-primary-container text-light-primary font-semibold">
                      QR Auto-Verified
                    </span>
                  )}
                  <span className="font-mono font-semibold text-light-primary">
                    {verifiedRecord.hash}
                  </span>
                  <span className="text-light-on-surface-variant">·</span>
                  <span className="font-semibold text-light-on-surface">
                    {verifiedRecord.ticketOrCheckId}
                  </span>
                  <span className="text-light-on-surface-variant">·</span>
                  <span className="text-light-on-surface-variant">
                    {verifiedRecord.summary}
                  </span>
                </div>
                <span className="font-mono text-light-on-surface-variant tabular-nums">
                  {verifiedRecord.timestamp}
                </span>
              </div>
            )}
          </article>
        </section>

        {/* 2 & 3. 60/40 Split Hero: Interactive Ward Map (Left) + Box-Ticking Gap Scorecard (Right) */}
        <section
          aria-label="Ward performance comparison"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
        >
          {/* Left (7 cols): Interactive Bhopal Ward Choropleth Map */}
          <article className="lg:col-span-7 h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-light-on-surface">
                  Bhopal Ward Resolution Map
                </h2>
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Click any ward polygon to inspect its Raw vs. Citizen-Verified Gap
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Map Renderer Toggle: SVG Choropleth vs Google Maps */}
                <div
                  className="inline-flex items-center rounded-xl bg-light-surface-container-low border border-light-outline-variant p-1"
                  role="group"
                  aria-label="Map renderer switcher"
                >
                  <button
                    type="button"
                    onClick={() => setMapViewMode('svg')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      mapViewMode === 'svg'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    Ward Choropleth
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapViewMode('google')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                      mapViewMode === 'google'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Google Map</span>
                  </button>
                </div>

                {/* Layer Toggle */}
                <div
                  className="inline-flex items-center rounded-xl bg-light-surface-container-low border border-light-outline-variant p-1"
                  role="group"
                  aria-label="Compare map layers"
                >
                  <button
                    type="button"
                    onClick={() => setMapLayer('verified')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      mapLayer === 'verified'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    Citizen-Verified Resolutions
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapLayer('raw')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      mapLayer === 'raw'
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    Raw Closures
                  </button>
                </div>
              </div>
            </header>

            {mapViewMode === 'google' ? (
              <div className="flex-1 flex flex-col gap-2">
                <BhopalGoogleMap
                  mode="wards"
                  wards={BHOPAL_WARDS}
                  selectedId={selectedWard.id}
                  onSelectId={(id) => {
                    const found = BHOPAL_WARDS.find((w) => w.id === id);
                    if (found) setSelectedWard(found);
                  }}
                  mapLayer={mapLayer}
                  heightClass="h-[340px]"
                />
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Select any Bhopal ward pin to inspect its Dual-Key Gap &amp; GRAI 4-pillar score.
                </p>
              </div>
            ) : (
              /* Choropleth Map Visualization + Floating Legend */
              <div className="relative flex-1 min-h-[340px] rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 flex items-center justify-center overflow-hidden">
              <svg
                viewBox="0 0 640 340"
                className="w-full h-full max-h-[340px]"
                role="img"
                aria-label="Choropleth map of Bhopal municipal wards"
              >
                {BHOPAL_WARDS.map((ward) => {
                  const activeRate =
                    mapLayer === 'verified' ? ward.verifiedRate : ward.rawRate;
                  const isSelected = ward.id === selectedWard.id;
                  const colors = getWardColors(activeRate, isSelected);
                  const wardGrai = computeGraiComposite(ward.grai);
                  return (
                    <g
                      key={ward.id}
                      tabIndex={0}
                      role="button"
                      aria-pressed={isSelected}
                      aria-label={`${ward.fullTitle}: ${activeRate}% ${
                        mapLayer === 'verified'
                          ? 'citizen-verified'
                          : 'raw closures'
                      }, GRAI index ${wardGrai}/100`}
                      className="ward-poly-group cursor-pointer"
                      onClick={() => setSelectedWard(ward)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedWard(ward);
                        }
                      }}
                    >
                      <polygon
                        points={ward.points}
                        fill={colors.fill}
                        stroke={colors.stroke}
                        strokeWidth={isSelected ? 3 : 1.5}
                        className="ward-poly"
                      />
                      <text
                        x={ward.labelX}
                        y={ward.labelY}
                        textAnchor="middle"
                        fill={colors.text}
                        fontSize={isSelected ? 13 : 12}
                        fontWeight={700}
                        className="pointer-events-none select-none"
                      >
                        {ward.code === 'W-12'
                          ? `W-12 • Arera (${activeRate}%)`
                          : `${ward.code} (${activeRate}%)`}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Floating Legend */}
              <div className="absolute bottom-3 left-3 rounded-xl bg-light-surface-container-lowest/95 border border-light-outline-variant px-3 py-2 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface">
                  <span className="w-3 h-3 rounded-sm bg-light-tertiary-container border border-light-tertiary inline-block" />
                  90%+ Emerald
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface">
                  <span className="w-3 h-3 rounded-sm bg-light-warning-container border border-light-warning inline-block" />
                  65–89% Amber
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-on-surface">
                  <span className="w-3 h-3 rounded-sm bg-light-error-container border border-light-error inline-block" />
                  &lt;65% Crimson
                </span>
              </div>
            </div>
            )}
          </article>

          {/* Right (5 cols): Box-Ticking Gap Scorecard */}
          <article className="lg:col-span-5 h-full rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-light-primary">
                  Box-Ticking Gap Scorecard
                </span>
                <span className="font-mono text-xs text-light-on-surface-variant">
                  Q4 2026 Audit
                </span>
              </div>
              <h2 className="text-xl font-bold text-light-on-surface">
                {selectedWard.fullTitle}
              </h2>
              <p className="text-sm text-light-on-surface-variant">
                Comparison of municipal desk closures against citizen-confirmed physical repairs.
              </p>
            </div>

            {/* Horizontal Progress Bars */}
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-light-on-surface">
                    Official Raw Closure Rate
                  </span>
                  <span className="font-mono text-sm font-semibold text-light-primary tabular-nums">
                    {selectedWard.rawRate}%
                  </span>
                </div>
                <div className="h-4 w-full rounded-full bg-light-surface-container overflow-hidden">
                  <div
                    className="h-full rounded-full bg-light-primary transition-all duration-300"
                    style={{ width: `${selectedWard.rawRate}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-light-on-surface">
                    Dual-Key Verified Resolution Rate
                  </span>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      selectedWard.verifiedRate >= 90
                        ? 'text-light-tertiary'
                        : selectedWard.verifiedRate >= 65
                        ? 'text-light-warning'
                        : 'text-light-error'
                    }`}
                  >
                    {selectedWard.verifiedRate}%
                  </span>
                </div>
                <div className="h-4 w-full rounded-full bg-light-surface-container overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-200 ${
                      selectedWard.verifiedRate >= 90
                        ? 'bg-emerald-verified'
                        : selectedWard.verifiedRate >= 65
                        ? 'bg-saffron'
                        : 'bg-light-error'
                    }`}
                    style={{ width: `${selectedWard.verifiedRate}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Highlighted Gap Callout */}
            <div
              className={`rounded-xl p-4 flex items-center gap-3 ${
                gapIsSevere
                  ? 'bg-light-error-container text-light-on-error-container'
                  : gap >= 10
                  ? 'bg-light-warning-container text-light-on-warning-container'
                  : 'bg-light-tertiary-container text-light-on-tertiary-container'
              }`}
            >
              <Flag className="w-6 h-6 shrink-0" aria-hidden="true" />
              <div className="flex flex-col">
                <span className="text-base font-bold tabular-nums">
                  {gap}% Hollow Closure Gap {gapIsSevere ? 'Flagged' : 'Observed'}
                </span>
                <span className="text-xs font-semibold tabular-nums">
                  {selectedWard.totalClosures} Official Closures vs.{' '}
                  {selectedWard.verifiedRepairs} Citizen-Verified Repairs
                </span>
              </div>
            </div>
          </article>
        </section>

        {/* 3.5 Official GRAI (Grievance Redressal Assessment & Index) Ward Scorecard */}
        <section
          aria-labelledby="grai-heading"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
        >
          {/* Selected Ward 4-Dimension Breakdown */}
          <article className="lg:col-span-5 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-primary">
                    <BarChart3 className="w-4 h-4" aria-hidden="true" />
                    <span>DARPG GRAI 4-Dimension Index</span>
                  </div>
                  <h2
                    id="grai-heading"
                    className="text-xl font-bold text-light-on-surface mt-0.5"
                  >
                    {selectedWard.fullTitle}
                  </h2>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="font-mono text-2xl font-bold text-light-primary tabular-nums">
                    {selectedGrai.composite}/100
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      selectedGrai.tier === 'Exemplary'
                        ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                        : selectedGrai.tier === 'Moderate'
                        ? 'bg-light-warning-container text-light-on-warning-container'
                        : 'bg-light-error-container text-light-on-error-container'
                    }`}
                  >
                    {selectedGrai.tier}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                {selectedGrai.dimensions.map((dim) => (
                  <div key={dim.key} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-light-on-surface">
                        {dim.label}{' '}
                        <span className="font-normal text-light-on-surface-variant">
                          ({dim.subtitle})
                        </span>
                      </span>
                      <span className="font-mono font-bold text-light-primary tabular-nums">
                        {dim.score}/100
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-light-surface-container overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-200 ${
                          dim.score >= 85
                            ? 'bg-emerald-verified'
                            : dim.score >= 65
                            ? 'bg-saffron'
                            : 'bg-light-error'
                        }`}
                        style={{ width: `${dim.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-light-on-surface-variant font-semibold block">
                  Verified Audit Sample
                </span>
                <span className="font-mono font-bold text-light-on-surface tabular-nums">
                  {selectedWard.verifiedRepairs} / {selectedWard.totalClosures} repairs
                </span>
              </div>
              <div>
                <span className="text-light-on-surface-variant font-semibold block">
                  GRAI Weighting
                </span>
                <span className="font-mono font-bold text-light-primary">
                  25% × 4 Pillars (0–100)
                </span>
              </div>
            </div>
          </article>

          {/* 8-Ward Comparative GRAI Matrix */}
          <article className="lg:col-span-7 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-light-on-surface">
                  8-Ward GRAI Scorecard Comparison (0–100 Normalized)
                </h3>
                <p className="text-xs font-semibold text-light-on-surface-variant">
                  Select any ward row or map polygon to inspect Efficiency, Feedback, Domain &amp; Commitment
                </p>
              </div>
              <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-full bg-light-primary-container text-light-primary">
                {BHOPAL_WARDS.length} Wards Audited
              </span>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-light-surface-container-low border-b border-light-outline-variant text-xs font-semibold text-light-on-surface">
                    <th scope="col" className="px-4 py-2.5">Ward</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Efficiency</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Feedback</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Domain</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Commitment</th>
                    <th scope="col" className="px-4 py-2.5 text-right">GRAI Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-surface-container-low text-xs">
                  {BHOPAL_WARDS.map((ward) => {
                    const comp = computeGraiComposite(ward.grai);
                    const tier = getGraiTier(comp);
                    const isRowSelected = ward.id === selectedWard.id;
                    return (
                      <tr
                        key={ward.id}
                        className={
                          isRowSelected
                            ? 'bg-light-primary-container/60'
                            : 'hover:bg-light-surface-container-low/60'
                        }
                      >
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => setSelectedWard(ward)}
                            className="text-left font-semibold text-light-on-surface hover:text-light-primary"
                          >
                            <span className="font-mono text-light-primary mr-1.5">
                              {ward.code}
                            </span>
                            {ward.name}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {ward.grai.efficiency}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {ward.grai.feedback}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {ward.grai.domain}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {ward.grai.organizationalCommitment}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono font-bold tabular-nums ${
                              tier === 'Exemplary'
                                ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                                : tier === 'Moderate'
                                ? 'bg-light-warning-container text-light-on-warning-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {comp}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        </section>

        {/* 4. Public Algorithmic Audit Log Table */}
        <section aria-labelledby="ledger-table-heading" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="ledger-table-heading"
                className="text-xl font-bold text-light-on-surface"
              >
                Algorithmic Rule &amp; Appeal Ledger
              </h2>
              <p className="text-xs font-semibold text-light-on-surface-variant">
                Published JSON eligibility rules &amp; citizen appeal overturn rates • Zero citizen PII exposed
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-mono text-xs font-bold">
                Live Engine: {activeRuleVersion}
              </span>
              <span className="px-3 py-1 rounded-full bg-light-primary-container text-light-on-primary-container text-xs font-semibold">
                {goRules.length} Active Rules Published
              </span>
            </div>
          </div>

          {policyUpdateReceipts.length > 0 && (
            <div className="rounded-xl bg-light-tertiary-container/45 border border-emerald-verified/30 p-3.5 flex flex-col gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-light-on-tertiary-container">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Immutable Policy Rule Version Publications</span>
              </span>
              <div className="flex flex-col gap-1.5">
                {policyUpdateReceipts.map((rec) => (
                  <div
                    key={rec.hash}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white/80 rounded-lg px-3 py-2 border border-emerald-verified/20"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-light-primary">
                        {rec.hash}
                      </span>
                      <span className="font-semibold text-light-on-surface">
                        {rec.ticketOrCheckId}
                      </span>
                      <span className="text-light-on-surface-variant">
                        {rec.summary}
                      </span>
                    </div>
                    <span className="font-mono text-light-tertiary font-semibold">
                      {rec.ruleVersion} · {rec.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <th
                    scope="col"
                    className="px-4 py-3 text-sm font-semibold text-light-on-surface"
                  >
                    Scheme Name
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-sm font-semibold text-light-on-surface"
                  >
                    Official GO Clause
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-sm font-semibold text-light-on-surface"
                  >
                    Last Updated
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-sm font-semibold text-light-on-surface text-right"
                  >
                    Appeal Overturn Rate
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-sm font-semibold text-light-on-surface text-right"
                  >
                    Public Spec
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container-low">
                {goRules.map((rule) => (
                  <tr
                    key={rule.id}
                    className="hover:bg-light-surface-container-low/50 transition-colors"
                  >
                    <td className="px-4 py-3.5 text-base font-semibold text-light-on-surface">
                      {rule.schemeName}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-light-on-surface-variant">
                      {rule.goClause}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-light-on-surface-variant tabular-nums">
                      {rule.lastUpdated}
                    </td>
                    <td
                      className={`px-4 py-3.5 font-mono text-sm font-semibold tabular-nums text-right ${
                        rule.overturnTone === 'tertiary'
                          ? 'text-light-tertiary'
                          : rule.overturnTone === 'warning'
                          ? 'text-light-warning'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {rule.appealOverturnRate}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectedRule(rule)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-primary-container text-light-primary font-mono text-xs font-semibold hover:bg-light-primary hover:text-light-on-primary transition-colors"
                      >
                        <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{rule.specVersion}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* JSON GO Rule Spec Modal */}
      {inspectedRule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="json-spec-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="json-spec-title"
                  className="text-lg font-bold text-light-on-surface"
                >
                  {inspectedRule.schemeName} ({inspectedRule.specVersion})
                </h3>
                <p className="font-mono text-xs text-light-on-surface-variant">
                  {inspectedRule.goClause}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedRule(null)}
                aria-label="Close JSON spec"
                className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 font-mono text-xs text-light-on-surface overflow-x-auto">
              {JSON.stringify(inspectedRule.jsonSpec, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PublicLedgerPage() {
  return (
    <AdminGateGuard portalName="Public Transparency Ledger">
      <Suspense
        fallback={
          <div className="min-h-screen bg-light-surface flex items-center justify-center text-sm font-semibold text-light-on-surface-variant">
            Loading Public Transparency Ledger...
          </div>
        }
      >
        <PublicLedgerInner />
      </Suspense>
    </AdminGateGuard>
  );
}
