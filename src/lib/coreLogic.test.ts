import test from 'node:test';
import assert from 'node:assert/strict';
import { scrubPii } from './piiScrubber';
import {
  evaluateExifPayload,
  haversineDistanceMeters,
  parseGpsString,
} from './photoForensics';
import {
  escalateTier,
  evaluateAutoEscalationTrigger,
} from './escalation';
import { buildGraiBreakdown, computeGraiComposite, getGraiTier } from './grai';
import { MAX_RAW_UPLOAD_BYTES, validateRawImageFile } from './mediaUpload';
import {
  SAMPLE_GO_CIRCULAR_TEXT,
  bumpRuleVersion,
  evaluateLiveSchemeMatches,
  parseGoCircularDeterministically,
} from './policyEngine';
import { GO_RULES_LEDGER, BHOPAL_WARDS } from '../../lib/seed-data';
import {
  BHOPAL_CITY_CENTER,
  resolveClusterCoordinates,
  resolveWardCoordinates,
} from './wardCoords';
import { isAuthorizedOfficerAdmin } from './firebaseAuth';
import { isAdminUnlockShortcut } from './adminShortcut';
import {
  buildWard30DayTrend,
  selectVisibleWardSeries,
} from './systemAudit';

test('scrubPii masks Aadhaar, Indian mobile, PAN, IFSC, and bank account numbers', () => {
  const sample =
    'My Aadhaar is 2345 6789 0123, phone +91 9876543210, PAN ABCDE1234F, IFSC SBIN0001234, account 12345678901234.';
  const res = scrubPii(sample);

  assert.equal(res.piiDetected, true);
  assert.equal(res.counts.aadhaar, 1);
  assert.equal(res.counts.mobile, 1);
  assert.equal(res.counts.pan, 1);
  assert.equal(res.counts.ifsc, 1);
  assert.equal(res.counts.bankAccount, 1);
  assert.ok(res.redactedText.includes('[REDACTED_AADHAAR]'));
  assert.ok(res.redactedText.includes('[REDACTED_MOBILE]'));
  assert.ok(res.redactedText.includes('[REDACTED_PAN]'));
  assert.ok(res.redactedText.includes('[REDACTED_IFSC]'));
  assert.ok(res.redactedText.includes('[REDACTED_BANK_ACCOUNT]'));
  assert.ok(!res.redactedText.includes('2345 6789 0123'));
  assert.ok(!res.redactedText.includes('9876543210'));
  assert.ok(!res.redactedText.includes('ABCDE1234F'));
});

test('scrubPii leaves clean civic complaint text untouched', () => {
  const clean = 'Broken water main near Arera Colony Ward 12, pressure lost since 6 AM.';
  const res = scrubPii(clean);
  assert.equal(res.piiDetected, false);
  assert.equal(res.totalRedactions, 0);
  assert.equal(res.redactedText, clean);
});

test('parseGpsString parses formatted degree strings accurately', () => {
  const parsed = parseGpsString('23.2156° N, 77.4305° E');
  assert.deepEqual(parsed, { lat: 23.2156, lng: 77.4305 });
});

test('haversineDistanceMeters detects nearby vs >100m geofence violations', () => {
  const near = haversineDistanceMeters(23.2156, 77.4305, 23.21568, 77.43056);
  assert.ok(near <= 20, `Expected <=20m, got ${near}m`);

  const far = haversineDistanceMeters(23.2156, 77.4305, 23.2200, 77.4350);
  assert.ok(far > 100, `Expected >100m, got ${far}m`);
});

test('evaluateExifPayload flags missing EXIF and >100m distance, and passes nearby EXIF', () => {
  const site = { lat: 23.2156, lng: 77.4305 };

  const missingExif = evaluateExifPayload({ hasExif: false }, site);
  assert.equal(missingExif.flagged, true);

  const farExif = evaluateExifPayload(
    { hasExif: true, latitude: 23.2200, longitude: 77.4350 },
    site
  );
  assert.equal(farExif.flagged, true);
  assert.ok((farExif.distanceMeters ?? 0) > 100);

  const validExif = evaluateExifPayload(
    { hasExif: true, latitude: 23.21568, longitude: 77.43056 },
    site
  );
  assert.equal(validExif.flagged, false);
  assert.ok((validExif.distanceMeters ?? 999) <= 100);
});

test('escalateTier advances EL-0 -> EL-1 -> EL-2 -> EL-3 and caps at EL-3', () => {
  const step1 = escalateTier({
    currentLevel: 'EL-0',
    reason: 'SLA below 48h',
    triggeredBy: 'sla_breach',
    history: [],
    timestamp: '2026-11-28T05:00:00.000Z',
  });
  assert.equal(step1.nextLevel, 'EL-1');
  assert.equal(step1.escalated, true);
  assert.equal(step1.nextHistory.length, 1);
  assert.equal(step1.nextHistory[0].roleLabel, 'EL-1: Zonal Officer');

  const step2 = escalateTier({
    currentLevel: step1.nextLevel,
    reason: 'Citizen reopened',
    triggeredBy: 'citizen_reopen',
    history: step1.nextHistory,
  });
  assert.equal(step2.nextLevel, 'EL-2');

  const step3 = escalateTier({
    currentLevel: step2.nextLevel,
    reason: 'Repeated SRA blocks',
    triggeredBy: 'sra_hollow_block',
    history: step2.nextHistory,
  });
  assert.equal(step3.nextLevel, 'EL-3');

  const step4 = escalateTier({
    currentLevel: step3.nextLevel,
    reason: 'Another alert',
    triggeredBy: 'sla_breach',
    history: step3.nextHistory,
  });
  assert.equal(step4.nextLevel, 'EL-3');
  assert.equal(step4.escalated, false);
});

test('evaluateAutoEscalationTrigger detects 2+ SRA blocks, citizen reopen, and <48h SLA', () => {
  const singleBlock = evaluateAutoEscalationTrigger({
    currentLevel: 'EL-0',
    hollowBlockCount: 1,
    slaHoursRemaining: 72,
  });
  assert.equal(singleBlock.shouldEscalate, false);

  const twoBlocks = evaluateAutoEscalationTrigger({
    currentLevel: 'EL-0',
    hollowBlockCount: 2,
    slaHoursRemaining: 72,
  });
  assert.equal(twoBlocks.shouldEscalate, true);
  assert.equal(twoBlocks.triggeredBy, 'sra_hollow_block');

  const slaBreach = evaluateAutoEscalationTrigger({
    currentLevel: 'EL-1',
    hollowBlockCount: 0,
    slaHoursRemaining: 36,
  });
  assert.equal(slaBreach.shouldEscalate, true);
  assert.equal(slaBreach.triggeredBy, 'sla_breach');

  const citizenReopen = evaluateAutoEscalationTrigger({
    currentLevel: 'EL-1',
    hollowBlockCount: 0,
    reopenRequested: true,
  });
  assert.equal(citizenReopen.shouldEscalate, true);
  assert.equal(citizenReopen.triggeredBy, 'citizen_reopen');

  const apexNoop = evaluateAutoEscalationTrigger({
    currentLevel: 'EL-3',
    hollowBlockCount: 4,
    slaHoursRemaining: 12,
    reopenRequested: true,
  });
  assert.equal(apexNoop.shouldEscalate, false);
});

test('GRAI scoring helpers normalize, average, and assign tiers accurately', () => {
  const high = computeGraiComposite({
    efficiency: 92,
    feedback: 91,
    domain: 94,
    organizationalCommitment: 89,
  });
  assert.equal(high, 92);
  assert.equal(getGraiTier(high), 'Exemplary');

  const low = buildGraiBreakdown({
    efficiency: 60,
    feedback: 48,
    domain: 52,
    organizationalCommitment: 44,
  });
  assert.equal(low.composite, 51);
  assert.equal(low.tier, 'Needs Oversight');
  assert.equal(low.dimensions.length, 4);
});

test('Policy Engine parses GO circulars, bumps rule versions, and updates live eligibility matching', () => {
  assert.equal(bumpRuleVersion('v2.4 JSON'), 'v2.5');

  const proposal = parseGoCircularDeterministically(
    SAMPLE_GO_CIRCULAR_TEXT,
    GO_RULES_LEDGER
  );
  assert.equal(proposal.targetRuleId, 'rule-ladli');
  assert.equal(proposal.oldVersion, 'v3.1');
  assert.equal(proposal.newVersion, 'v3.2');
  assert.ok(proposal.changes.length >= 2);
  assert.equal(
    (proposal.newSpec.criteria as Record<string, unknown>).familyAnnualIncomeMaxINR,
    300000
  );

  const svanidhiProposal = parseGoCircularDeterministically(
    SAMPLE_GO_CIRCULAR_TEXT,
    GO_RULES_LEDGER,
    'rule-svanidhi'
  );
  assert.equal(svanidhiProposal.oldVersion, 'v2.4');
  assert.equal(svanidhiProposal.newVersion, 'v2.5');
  assert.equal(
    (svanidhiProposal.newSpec.criteria as Record<string, unknown>).loanCapINR,
    15000
  );

  const updatedRules = GO_RULES_LEDGER.map((r) =>
    r.id === proposal.targetRuleId
      ? {
          ...r,
          goClause: proposal.newGoClause,
          specVersion: `${proposal.newVersion} JSON`,
          jsonSpec: proposal.newSpec,
        }
      : r
  );

  const matches = evaluateLiveSchemeMatches(
    'Need Ladli Behna scheme check for mother with ₹2,80,000 household income',
    updatedRules
  );
  const ladliMatch = matches.find((m) => m.name === 'Ladli Behna');
  assert.ok(ladliMatch);
  assert.ok(ladliMatch.reasonEn.includes('3,00,000'));
});

test('validateRawImageFile enforces strict 4 MB limit and raw image/PDF MIME types', () => {
  const validJpg = validateRawImageFile({
    name: 'repair_after.jpg',
    type: 'image/jpeg',
    size: 1_500_000,
  });
  assert.equal(validJpg.valid, true);

  const oversize = validateRawImageFile({
    name: 'huge_photo.jpg',
    type: 'image/jpeg',
    size: MAX_RAW_UPLOAD_BYTES + 1024,
  });
  assert.equal(oversize.valid, false);
  assert.ok(oversize.error?.includes('4 MB'));

  const disallowedPdf = validateRawImageFile({
    name: 'doc.pdf',
    type: 'application/pdf',
    size: 500_000,
  });
  assert.equal(disallowedPdf.valid, false);

  const allowedPdf = validateRawImageFile(
    {
      name: 'passbook.pdf',
      type: 'application/pdf',
      size: 500_000,
    },
    { allowPdf: true }
  );
  assert.equal(allowedPdf.valid, true);
});

test('resolveWardCoordinates and resolveClusterCoordinates map Bhopal wards and cluster GPS cleanly', () => {
  const w12 = resolveWardCoordinates('Ward 12 — Arera Colony');
  assert.deepEqual(w12, { lat: 23.2156, lng: 77.4305 });

  const w14 = resolveWardCoordinates('W-14');
  assert.deepEqual(w14, { lat: 23.2298, lng: 77.4561 });

  const fallback = resolveWardCoordinates('Unknown Zone');
  assert.deepEqual(fallback, BHOPAL_CITY_CENTER);

  const fromGps = resolveClusterCoordinates(
    '23.2189° N, 77.4342° E',
    'Ward 12 — Arera Colony'
  );
  assert.deepEqual(fromGps, { lat: 23.2189, lng: 77.4342 });
});

test('isAuthorizedOfficerAdmin identifies designated admin email case-insensitively', () => {
  assert.equal(isAuthorizedOfficerAdmin('aashishbhumarkar888@gmail.com'), true);
  assert.equal(isAuthorizedOfficerAdmin('AASHISHBHUMARKAR888@GMAIL.COM'), true);
  assert.equal(isAuthorizedOfficerAdmin('citizen@example.com'), false);
  assert.equal(isAuthorizedOfficerAdmin(null), false);
});

test('isAdminUnlockShortcut matches Ctrl+Shift+A and ignores unrelated keys', () => {
  assert.equal(
    isAdminUnlockShortcut({ ctrlKey: true, metaKey: false, shiftKey: true, key: 'A', code: 'KeyA' }),
    true
  );
  assert.equal(
    isAdminUnlockShortcut({ ctrlKey: false, metaKey: true, shiftKey: true, key: 'a', code: 'KeyA' }),
    true
  );
  assert.equal(
    isAdminUnlockShortcut({ ctrlKey: true, metaKey: false, shiftKey: false, key: 'a', code: 'KeyA' }),
    false
  );
  assert.equal(
    isAdminUnlockShortcut({ ctrlKey: true, metaKey: false, shiftKey: true, altKey: true, key: 'A', code: 'KeyA' }),
    false
  );
  assert.equal(
    isAdminUnlockShortcut({ ctrlKey: true, metaKey: false, shiftKey: true, key: 'K', code: 'KeyK' }),
    false
  );
});

test('buildWard30DayTrend produces 30 daily points and ranks deteriorating wards worst-first', () => {
  const dataset = buildWard30DayTrend(BHOPAL_WARDS, 89.4);

  assert.equal(dataset.points.length, 30);
  assert.equal(dataset.points[29].municipalAvg, 89.4);
  assert.equal(dataset.points[29]['W-12'], 61);
  assert.equal(dataset.points[29]['W-16'], 58);

  // Steepest decline should be ranked first (W-12 dropped from 76 -> 61 = -15.0 pts)
  assert.equal(dataset.deterioratingWards[0].code, 'W-12');
  assert.equal(dataset.deterioratingWards[0].delta30d, -15);
  assert.equal(dataset.deterioratingWards[0].status, 'deteriorating');
  assert.ok(dataset.deterioratingWards.some((w) => w.code === 'W-16'));
  assert.ok(dataset.deterioratingWards.some((w) => w.code === 'W-14'));

  const focusSeries = selectVisibleWardSeries(dataset.wardSummaries, 'focus');
  assert.ok(focusSeries.every((w) => w.status === 'deteriorating'));

  const allWithSpotlight = selectVisibleWardSeries(
    dataset.wardSummaries,
    'focus',
    'W-09'
  );
  assert.ok(allWithSpotlight.some((w) => w.code === 'W-09'));

  const allSeries = selectVisibleWardSeries(dataset.wardSummaries, 'all');
  assert.equal(allSeries.length, BHOPAL_WARDS.length);
});


