'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BHOPAL_WARDS } from '@/lib/seed-data';
import { OfficerCluster } from '@/lib/types';
import {
  AuditTrendFilter,
  WardSeriesMeta,
  buildWard30DayTrend,
  selectVisibleWardSeries,
} from '@/src/lib/systemAudit';

interface SystemAuditSummaryProps {
  verifiedRate: number;
  clusters: OfficerCluster[];
  onInspectWardCluster?: (clusterId: string, wardTitle: string) => void;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
}

function AuditTrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const sorted = [...payload].sort(
    (a, b) => Number(a.value ?? 0) - Number(b.value ?? 0)
  );

  return (
    <div className="rounded-xl bg-white border border-light-outline-variant shadow-lg px-3.5 py-2.5 text-xs min-w-[210px]">
      <p className="font-mono font-bold text-light-on-surface pb-1.5 mb-1.5 border-b border-light-outline-variant/60">
        {label} · 30-Day Audit Snapshot
      </p>
      <div className="flex flex-col gap-1">
        {sorted.map((item) => (
          <div
            key={String(item.dataKey ?? item.name)}
            className="flex items-center justify-between gap-4"
          >
            <span className="flex items-center gap-1.5 text-light-on-surface-variant truncate">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: item.color || '#1E3A8A' }}
                aria-hidden="true"
              />
              <span className="truncate">{item.name}</span>
            </span>
            <span className="font-mono font-bold text-light-on-surface tabular-nums">
              {Number(item.value ?? 0).toFixed(1)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SystemAuditSummary({
  verifiedRate,
  clusters,
  onInspectWardCluster,
}: SystemAuditSummaryProps) {
  const [filterMode, setFilterMode] = useState<AuditTrendFilter>('focus');
  const [spotlightWard, setSpotlightWard] = useState<string>('');

  const dataset = useMemo(
    () => buildWard30DayTrend(BHOPAL_WARDS, verifiedRate),
    [verifiedRate]
  );

  const visibleWards = useMemo(
    () =>
      selectVisibleWardSeries(
        dataset.wardSummaries,
        filterMode,
        spotlightWard || undefined
      ),
    [dataset.wardSummaries, filterMode, spotlightWard]
  );

  const steepestDropWard = dataset.deterioratingWards[0];

  const findClusterForWard = (ward: WardSeriesMeta): OfficerCluster | undefined => {
    const codeSuffix = ward.code.replace('W-', '');
    return clusters.find(
      (c) =>
        c.ward.includes(ward.name) ||
        c.ward.includes(`Ward ${codeSuffix}`) ||
        c.ward.includes(`Ward ${Number(codeSuffix)}`)
    );
  };

  return (
    <section
      aria-labelledby="system-audit-heading"
      className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="system-audit-heading"
              className="text-lg md:text-xl font-bold text-light-on-surface"
            >
              System Audit — Verified Resolution Rate (30 Days)
            </h2>
            <span className="font-mono text-xs font-semibold text-light-on-surface-variant tabular-nums">
              Benchmark {dataset.benchmarkRate}% · {dataset.deterioratingWards.length}{' '}
              Wards Declining
            </span>
          </div>
          <p className="text-xs sm:text-sm text-light-on-surface-variant">
            Daily Dual-Key &amp; SRA-verified closure rate across Bhopal wards.{' '}
            {steepestDropWard && (
              <span className="font-semibold text-light-error">
                Steepest 30d decline: {steepestDropWard.fullTitle} (
                {steepestDropWard.delta30d > 0 ? '+' : ''}
                {steepestDropWard.delta30d.toFixed(1)} pts to{' '}
                {steepestDropWard.currentRate.toFixed(0)}%)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="System Audit chart series filter"
            className="inline-flex items-center rounded-lg bg-light-surface-container-low border border-light-outline-variant p-0.5"
          >
            <button
              type="button"
              onClick={() => setFilterMode('focus')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                filterMode === 'focus'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Deteriorating + Avg
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('deteriorating')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                filterMode === 'deteriorating'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              Declining Only ({dataset.deterioratingWards.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                filterMode === 'all'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              All 8 Wards
            </button>
          </div>

          <select
            aria-label="Spotlight ward on 30-day trend"
            value={spotlightWard}
            onChange={(e) => setSpotlightWard(e.target.value)}
            className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-semibold text-light-on-surface"
          >
            <option value="">All Visible Series</option>
            {dataset.wardSummaries.map((w) => (
              <option key={w.code} value={w.code}>
                {w.code} {w.name} ({w.delta30d > 0 ? '+' : ''}
                {w.delta30d.toFixed(1)} pts)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Split: 30-Day Recharts Trend + Deteriorating Ward Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Recharts 30-Day Line Visualization */}
        <div className="xl:col-span-7 flex flex-col gap-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-light-on-surface-variant">
            <div className="flex flex-wrap items-center gap-3">
              {filterMode !== 'deteriorating' && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-light-primary">
                  <span
                    className="w-3.5 h-0.5 bg-light-primary inline-block"
                    aria-hidden="true"
                  />
                  <span>
                    Municipal Avg ({dataset.municipalCurrentRate.toFixed(1)}%)
                  </span>
                </span>
              )}
              {visibleWards.slice(0, 4).map((w) => (
                <span
                  key={w.code}
                  className="inline-flex items-center gap-1.5 font-medium"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs inline-block"
                    style={{ backgroundColor: w.color }}
                    aria-hidden="true"
                  />
                  <span>
                    {w.code} {w.name}
                  </span>
                </span>
              ))}
            </div>
            <span className="font-mono tabular-nums text-[11px]">
              Oct 30 – Nov 28
            </span>
          </div>

          <div
            data-testid="system-audit-chart"
            className="w-full h-[270px] rounded-xl bg-light-surface-container-low/50 border border-light-outline-variant/80 p-2"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={dataset.points}
                margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
              >
                <CartesianGrid
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickLine={false}
                  axisLine={{ stroke: '#CBD5E1' }}
                  interval={4}
                />
                <YAxis
                  domain={[45, 100]}
                  tickFormatter={(val: number) => `${val}%`}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip content={<AuditTrendTooltip />} />
                <ReferenceLine
                  y={dataset.benchmarkRate}
                  stroke="#059669"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: '85% SLA Target',
                    position: 'insideTopRight',
                    fill: '#005137',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
                {filterMode !== 'deteriorating' && (
                  <Line
                    type="monotone"
                    dataKey="municipalAvg"
                    name="Municipal Avg"
                    stroke="#1E3A8A"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    activeDot={{ r: 4, fill: '#1E3A8A' }}
                    isAnimationActive={false}
                  />
                )}
                {visibleWards.map((ward) => {
                  const isSpotlit = !spotlightWard || spotlightWard === ward.code;
                  return (
                    <Line
                      key={ward.code}
                      type="monotone"
                      dataKey={ward.code}
                      name={`${ward.code} ${ward.name}`}
                      stroke={ward.color}
                      strokeWidth={
                        spotlightWard === ward.code
                          ? 3
                          : ward.status === 'deteriorating'
                          ? 2.2
                          : 1.75
                      }
                      strokeOpacity={isSpotlit ? 1 : 0.22}
                      dot={false}
                      activeDot={{ r: 4, fill: ward.color }}
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Deteriorating Ward Performance Watchlist Table */}
        <div className="xl:col-span-5 flex flex-col justify-between gap-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-light-on-surface">
              Ward Performance Delta (30-Day Window)
            </h3>
            {spotlightWard && (
              <button
                type="button"
                onClick={() => setSpotlightWard('')}
                className="text-xs font-semibold text-light-primary hover:underline"
              >
                Clear Spotlight
              </button>
            )}
          </div>

          <div className="overflow-x-auto border-t border-light-outline-variant">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant text-[11px] font-semibold text-light-on-surface-variant">
                  <th className="py-2 pr-2">Ward</th>
                  <th className="py-2 px-2 text-right">30d Ago</th>
                  <th className="py-2 px-2 text-right">Current</th>
                  <th className="py-2 px-2 text-right">30d Delta</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container-low text-xs">
                {dataset.wardSummaries.slice(0, 6).map((ward) => {
                  const isSelected = spotlightWard === ward.code;
                  const matchingCluster = findClusterForWard(ward);
                  const isDown = ward.delta30d < 0;

                  return (
                    <tr
                      key={ward.code}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-light-primary-container/50'
                          : 'hover:bg-light-surface-container-low/60'
                      }`}
                    >
                      <td className="py-2 pr-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSpotlightWard((prev) =>
                              prev === ward.code ? '' : ward.code
                            )
                          }
                          className="text-left group focus-visible:outline-none"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-xs shrink-0"
                              style={{ backgroundColor: ward.color }}
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-light-on-surface group-hover:text-light-primary">
                              {ward.code} · {ward.name}
                            </span>
                          </div>
                          <p className="text-[11px] text-light-on-surface-variant truncate max-w-[190px]">
                            {ward.signalNote}
                          </p>
                        </button>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-light-on-surface-variant">
                        {ward.startRate.toFixed(0)}%
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold tabular-nums text-light-on-surface">
                        {ward.currentRate.toFixed(0)}%
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-end gap-1 ${
                            ward.status === 'deteriorating'
                              ? 'text-light-error'
                              : ward.status === 'watch'
                              ? 'text-light-warning'
                              : 'text-emerald-verified'
                          }`}
                        >
                          {ward.status === 'deteriorating' ? (
                            <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : ward.status === 'watch' ? (
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {isDown ? '' : '+'}
                            {ward.delta30d.toFixed(1)}
                          </span>
                        </span>
                      </td>
                      <td className="py-2 pl-2 text-right whitespace-nowrap">
                        {matchingCluster && onInspectWardCluster ? (
                          <button
                            type="button"
                            onClick={() =>
                              onInspectWardCluster(
                                matchingCluster.id,
                                ward.fullTitle
                              )
                            }
                            aria-label={`Inspect active cluster in ${ward.fullTitle}`}
                            className="inline-flex items-center gap-0.5 font-semibold text-light-primary hover:underline"
                          >
                            <span>Inspect</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setSpotlightWard((prev) =>
                                prev === ward.code ? '' : ward.code
                              )
                            }
                            className="font-semibold text-light-on-surface-variant hover:text-light-primary"
                          >
                            {isSelected ? 'Focused' : 'Focus'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
