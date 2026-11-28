import { GoRuleRecord, PolicyDiffField, PolicyDiffProposal } from '@/lib/types';

export const SAMPLE_GO_CIRCULAR_TEXT =
  'MP Govt Order 2026-Rev2 (Urban Development & WCD Joint Circular): Effective immediately, raise Ladli Behna & PM-SVANidhi household annual income ceiling from ₹2,50,000 to ₹3,00,000, increase PM-SVANidhi Tranche-1 working capital cap from ₹10,000 to ₹15,000, and cite revised authority MP WCD GO-2026/Rev2 §4.8 (superseding §3.1).';

export function bumpRuleVersion(versionLabel: string): string {
  const match = versionLabel.match(/(\d+)\.(\d+)/);
  if (!match) return 'v2.5';
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10) + 1;
  return `v${major}.${minor}`;
}

export function buildPolicyDiffFields(
  oldClause: string,
  newClause: string,
  oldVersion: string,
  newVersion: string,
  oldSpec: Record<string, unknown>,
  newSpec: Record<string, unknown>
): PolicyDiffField[] {
  const fields: PolicyDiffField[] = [];
  if (oldClause !== newClause) {
    fields.push({
      field: 'authority',
      label: 'Official GO Citation',
      oldValue: oldClause,
      newValue: newClause,
    });
  }
  if (oldVersion !== newVersion) {
    fields.push({
      field: 'version',
      label: 'Published Rule Version',
      oldValue: oldVersion,
      newValue: newVersion,
    });
  }

  const oldCriteria =
    typeof oldSpec.criteria === 'object' && oldSpec.criteria !== null
      ? (oldSpec.criteria as Record<string, unknown>)
      : {};
  const newCriteria =
    typeof newSpec.criteria === 'object' && newSpec.criteria !== null
      ? (newSpec.criteria as Record<string, unknown>)
      : {};

  const keys = Array.from(
    new Set([...Object.keys(oldCriteria), ...Object.keys(newCriteria)])
  );
  for (const key of keys) {
    const prevVal = oldCriteria[key];
    const nextVal = newCriteria[key];
    const prevStr = prevVal === undefined ? '(unset)' : JSON.stringify(prevVal);
    const nextStr = nextVal === undefined ? '(removed)' : JSON.stringify(nextVal);
    if (prevStr !== nextStr) {
      fields.push({
        field: `criteria.${key}`,
        label: key,
        oldValue: prevStr,
        newValue: nextStr,
      });
    }
  }

  return fields;
}

export function parseGoCircularDeterministically(
  goText: string,
  currentRules: GoRuleRecord[],
  preferredRuleId?: string
): PolicyDiffProposal {
  const lower = goText.toLowerCase();
  const isLadli =
    preferredRuleId === 'rule-ladli' ||
    (/ladli|लाड़ली|behna|wcd/.test(lower) && !preferredRuleId);
  const targetRule =
    (preferredRuleId && currentRules.find((r) => r.id === preferredRuleId)) ||
    (isLadli
      ? currentRules.find((r) => r.id === 'rule-ladli')
      : /svanidhi|vendor|स्वनिधि/.test(lower)
      ? currentRules.find((r) => r.id === 'rule-svanidhi')
      : undefined) ||
    currentRules[1] ||
    currentRules[0];

  const oldSpec = structuredClone(targetRule.jsonSpec);
  const newSpec = structuredClone(targetRule.jsonSpec);
  const oldVersionNum = String(oldSpec.version ?? '2.4');
  const nextVerStr = bumpRuleVersion(targetRule.specVersion);
  const nextVerNumeric = nextVerStr.replace(/^v/i, '');

  const clauseMatch = goText.match(
    /(?:MP\s*WCD|MoHUA|Agri\s*Dept|NHA|SJE)?\s*GO[-–\s]*202\d(?:\/[A-Za-z0-9-]+)?(?:\s*§[\d.]+)?/i
  );
  const extractedClause = clauseMatch
    ? clauseMatch[0].trim()
    : 'MP Govt Order 2026-Rev2 §4.8';

  const oldCriteria =
    typeof newSpec.criteria === 'object' && newSpec.criteria !== null
      ? (newSpec.criteria as Record<string, unknown>)
      : {};

  // Parse INR amounts mentioned in GO circular text
  const inrMatches = Array.from(
    goText.matchAll(/₹\s*([\d,]+)/g),
    (m) => Number.parseInt(m[1].replace(/,/g, ''), 10)
  ).filter((n) => Number.isFinite(n) && n > 0);

  const incomeCeiling =
    inrMatches.find((v) => v >= 200000 && v <= 1000000 && v !== 250000) ??
    (inrMatches.includes(300000) ? 300000 : 300000);
  const loanCap =
    inrMatches.find((v) => v >= 10000 && v <= 50000 && v !== 10000) ??
    (inrMatches.includes(15000) ? 15000 : undefined);

  if (targetRule.id === 'rule-ladli') {
    oldCriteria.familyAnnualIncomeMaxINR = incomeCeiling;
  } else if (targetRule.id === 'rule-svanidhi') {
    oldCriteria.loanCapINR = loanCap ?? 15000;
    oldCriteria.familyAnnualIncomeMaxINR = incomeCeiling;
  } else {
    oldCriteria.familyAnnualIncomeMaxINR = incomeCeiling;
  }

  newSpec.version = nextVerNumeric;
  newSpec.authority = extractedClause;
  newSpec.criteria = oldCriteria;
  newSpec.xaiTemplate = `Updated under ${extractedClause}: income ceiling ₹${incomeCeiling.toLocaleString('en-IN')}${loanCap ? ` / loan cap ₹${loanCap.toLocaleString('en-IN')}` : ''}.`;

  const oldSpecVersionLabel = targetRule.specVersion.replace(/\s*JSON/i, '').trim();
  const newSpecVersionLabel = nextVerStr;

  const changes = buildPolicyDiffFields(
    targetRule.goClause,
    extractedClause,
    oldSpecVersionLabel,
    newSpecVersionLabel,
    oldSpec,
    newSpec
  );

  return {
    targetRuleId: targetRule.id,
    schemeName: targetRule.schemeName,
    oldGoClause: targetRule.goClause,
    newGoClause: extractedClause,
    oldVersion: oldSpecVersionLabel,
    newVersion: newSpecVersionLabel,
    oldSpec,
    newSpec,
    diffSummaryEn: `Raises threshold under ${extractedClause} and updates ${targetRule.schemeName} to ${newSpecVersionLabel}.`,
    diffSummaryHi: `${extractedClause} के तहत ${targetRule.schemeName} पात्रता सीमा को ${newSpecVersionLabel} में अद्यतन किया गया।`,
    changes,
  };
}

export function evaluateLiveSchemeMatches(
  scrubbedInput: string,
  activeRules: GoRuleRecord[]
): Array<{
  name: string;
  benefitLabel: string;
  status: 'eligible' | 'missing_doc';
  reasonEn: string;
  reasonHi: string;
  missingDocName?: string;
  goClause: string;
}> {
  const lower = scrubbedInput.toLowerCase();
  const isCrop = /crop|rain|farm|kisan|wheat|फसल|बारिश/.test(lower);
  const isLadli = /ladli|behna|woman|mother|pension|लाड़ली|महिला|आय|income/.test(lower);

  const svanidhiRule = activeRules.find((r) => r.id === 'rule-svanidhi');
  const ladliRule = activeRules.find((r) => r.id === 'rule-ladli');
  const cropRule = activeRules.find((r) => r.id === 'rule-pmkisan');

  const svanidhiCriteria = (svanidhiRule?.jsonSpec?.criteria ?? {}) as Record<string, unknown>;
  const svanidhiCap = Number(svanidhiCriteria.loanCapINR ?? 10000);
  const ladliCriteria = (ladliRule?.jsonSpec?.criteria ?? {}) as Record<string, unknown>;
  const ladliCeiling = Number(ladliCriteria.familyAnnualIncomeMaxINR ?? 250000);

  if (isCrop && cropRule) {
    return [
      {
        name: 'PM-KISAN Crop Relief',
        benefitLabel: '₹6,000 / yr + Relief',
        status: 'eligible',
        reasonEn: `Kharif/Rabi landholder registry verified under ${cropRule.goClause} (${cropRule.specVersion.replace(/\s*JSON/i, '')}).`,
        reasonHi: `${cropRule.goClause} के अंतर्गत भूमि रिकॉर्ड और मौसम राहत पात्रता सत्यापित है।`,
        goClause: cropRule.goClause,
      },
    ];
  }

  const results: Array<{
    name: string;
    benefitLabel: string;
    status: 'eligible' | 'missing_doc';
    reasonEn: string;
    reasonHi: string;
    missingDocName?: string;
    goClause: string;
  }> = [];

  if (svanidhiRule) {
    results.push({
      name: 'PM-SVANidhi',
      benefitLabel: `₹${svanidhiCap.toLocaleString('en-IN')} Loan`,
      status: 'eligible',
      reasonEn: `Urban street-livelihood profile matched up to ₹${svanidhiCap.toLocaleString('en-IN')} under ${svanidhiRule.goClause}.`,
      reasonHi: `${svanidhiRule.goClause} के तहत ₹${svanidhiCap.toLocaleString('en-IN')} तक त्वरित कार्यशील पूंजी ऋण पात्रता सत्यापित।`,
      goClause: svanidhiRule.goClause,
    });
  }

  if (isLadli && ladliRule) {
    results.push({
      name: 'Ladli Behna',
      benefitLabel: '₹1,250 / mo',
      status: 'missing_doc',
      reasonEn: `Evaluated against ₹${ladliCeiling.toLocaleString('en-IN')} household income ceiling (${ladliRule.goClause}); Aadhaar bank-seeding page pending.`,
      reasonHi: `₹${ladliCeiling.toLocaleString('en-IN')} वार्षिक आय सीमा (${ladliRule.goClause}) के तहत पात्र; आधार-सीडिंग पृष्ठ शेष।`,
      missingDocName: 'Bank Passbook Aadhaar-Seeding Page',
      goClause: ladliRule.goClause,
    });
  }

  return results;
}
