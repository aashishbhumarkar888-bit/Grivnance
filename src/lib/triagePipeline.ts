import crypto from 'node:crypto';
import { Type } from '@google/genai';
import { getGeminiClient } from '@/lib/gemini';
import { scrubPii } from '@/src/lib/piiScrubber';
import { evaluateLiveSchemeMatches } from '@/src/lib/policyEngine';
import { getGoRulesSnapshot, saveGrievanceToStore } from '@/src/lib/store';

export interface TriageAiShape {
  intent: 'grievance' | 'scheme_check' | 'both';
  titleEn: string;
  titleHi: string;
  department: string;
  ward: string;
  urgency: 'Critical' | 'High' | 'Medium' | 'Standard';
  summaryEn: string;
  summaryHi: string;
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

export async function runTriagePipeline(params: {
  input: string;
  language: 'en' | 'hi';
  lifeEvent?: string;
  gpsCoords?: string;
  beforePhotoUrl?: string;
  dpdpConsentTimestamp?: string;
  titleEnOverride?: string;
  titleHiOverride?: string;
  priorRedactions?: number;
}) {
  const {
    input,
    language,
    lifeEvent = '',
    gpsCoords,
    beforePhotoUrl,
    dpdpConsentTimestamp,
    titleEnOverride,
    titleHiOverride,
    priorRedactions = 0,
  } = params;

  // Enforce DPDPA Zero-PII scrubbing BEFORE calling Gemini
  const scrubbed = scrubPii(input);
  const effectiveRedactions = scrubbed.totalRedactions + priorRedactions;
  const { goRules, activeRuleVersion } = getGoRulesSnapshot();

  const buildDeterministicTriage = (): TriageAiShape => {
    const lower = scrubbed.redactedText.toLowerCase();
    const isWater =
      /water|pipe|tap|jal|drain|sewer|overflow|पानी|पाइप|नाली|जल/.test(lower);
    const isLight = /light|pole|street|dark|bijli|बिजली|स्ट्रीट/.test(lower);
    const isCrop = /crop|rain|farm|kisan|wheat|फसल|बारिश/.test(lower);
    const isLoan = /loan|svanidhi|vendor|business|लोन|स्वनिधि/.test(lower);
    const wardMatch = scrubbed.redactedText.match(/ward\s*(\d+)/i);
    const ward = wardMatch ? `Ward ${wardMatch[1]}` : 'Ward 12';
    const department = isWater
      ? 'Jal Board'
      : isLight
      ? 'Electrical Wing'
      : isCrop
      ? 'Agriculture & Revenue'
      : isLoan
      ? 'MoHUA Urban Livelihood'
      : 'Municipal General Desk';
    const hasDevanagari = /[\u0900-\u097F]/.test(scrubbed.redactedText);
    const defaultTitleEn = isWater
      ? `${ward} Water Pipeline & Drainage Repair`
      : isLight
      ? `${ward} Streetlight Restoration Request`
      : isCrop
      ? `${ward} Crop Loss Relief & Survey`
      : isLoan
      ? `${ward} Urban Livelihood Credit Check`
      : `${ward} Municipal Service Request`;
    const defaultTitleHi = isWater
      ? `${ward} मुख्य जल पाइपलाइन एवं नाली मरम्मत`
      : isLight
      ? `${ward} स्ट्रीट लाइट मरम्मत अनुरोध`
      : isCrop
      ? `${ward} फसल क्षति राहत एवं सर्वेक्षण`
      : isLoan
      ? `${ward} शहरी आजीविका ऋण जांच`
      : `${ward} नागरिक सेवा अनुरोध`;

    return {
      intent: isLoan || isCrop ? 'both' : 'grievance',
      titleEn:
        titleEnOverride ||
        (hasDevanagari ? defaultTitleEn : scrubbed.redactedText.slice(0, 68)) ||
        defaultTitleEn,
      titleHi:
        titleHiOverride ||
        (hasDevanagari ? scrubbed.redactedText.slice(0, 68) : defaultTitleHi),
      department,
      ward,
      urgency: isWater ? 'Critical' : isLight ? 'High' : 'Medium',
      summaryEn: `Routed to ${ward} ${department}. DPDPA Zero-PII scrubber sanitized ${effectiveRedactions} sensitive token(s) prior to intake (${activeRuleVersion}).`,
      summaryHi: `${ward} ${department} को भेजा गया। DPDPA शील्ड द्वारा ${effectiveRedactions} संवेदनशील जानकारी सुरक्षित रूप से मास्क की गई (${activeRuleVersion})।`,
      matchedSchemes: evaluateLiveSchemeMatches(scrubbed.redactedText, goRules),
    };
  };

  let parsed: TriageAiShape;
  if (process.env.GEMINI_API_KEY) {
    try {
      const ai = getGeminiClient();
      const rulesSummary = goRules
        .map((r) => `${r.schemeName} (${r.goClause}, ${r.specVersion})`)
        .join('; ');
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Citizen query (preferred language: ${language}, life-event context: ${lifeEvent || 'general'}, active rules: ${rulesSummary}):\n"${scrubbed.redactedText}"`,
        config: {
          systemInstruction:
            'You are JanSetu AI, an Indian digital public service triage and XAI eligibility engine for Bhopal Municipal Corporation and MP/Central welfare schemes (PM-SVANidhi, Ladli Behna Yojana, PM-KISAN Crop Relief, Ayushman Bharat PM-JAY, Old Age Social Pension, Post-Matric Scholarship). Analyze the scrubbed citizen query against the provided active rule versions. Classify whether it involves a civic grievance, a scheme eligibility check, or both. Return concise bilingual (English + Hindi) titles, department routing, ward (default Ward 12 if unspecified), urgency (Critical, High, Medium, or Standard), and 1-2 plain-language XAI scheme matches with GO clauses. Never echo back raw personal identifiers.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intent: {
                type: Type.STRING,
                description: 'One of: grievance, scheme_check, both',
              },
              titleEn: { type: Type.STRING },
              titleHi: { type: Type.STRING },
              department: { type: Type.STRING },
              ward: { type: Type.STRING },
              urgency: {
                type: Type.STRING,
                description: 'One of: Critical, High, Medium, Standard',
              },
              summaryEn: { type: Type.STRING },
              summaryHi: { type: Type.STRING },
              matchedSchemes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    benefitLabel: { type: Type.STRING },
                    status: {
                      type: Type.STRING,
                      description: 'One of: eligible, missing_doc',
                    },
                    reasonEn: { type: Type.STRING },
                    reasonHi: { type: Type.STRING },
                    missingDocName: { type: Type.STRING },
                    goClause: { type: Type.STRING },
                  },
                  required: [
                    'name',
                    'benefitLabel',
                    'status',
                    'reasonEn',
                    'reasonHi',
                    'goClause',
                  ],
                },
              },
            },
            required: [
              'intent',
              'titleEn',
              'titleHi',
              'department',
              'ward',
              'urgency',
              'summaryEn',
              'summaryHi',
              'matchedSchemes',
            ],
          },
        },
      });
      parsed = JSON.parse((response.text ?? '{}').trim()) as TriageAiShape;
    } catch {
      parsed = buildDeterministicTriage();
    }
  } else {
    parsed = buildDeterministicTriage();
  }

  const timestamp = new Date().toISOString();
  const digest = crypto
    .createHash('sha256')
    .update(`${scrubbed.redactedText}|${timestamp}|${parsed.titleEn || ''}`)
    .digest('hex')
    .slice(0, 5)
    .toUpperCase();
  const receiptHash = `#JS-${digest}`;
  const ticketSuffix = crypto.randomInt(1000, 9999);
  const ticketNumber = `#JS-2026-${ticketSuffix}`;
  const recordId = `grv-${Date.now()}`;
  const consentTs = dpdpConsentTimestamp ?? timestamp;

  const storageResult = await saveGrievanceToStore({
    id: recordId,
    ticketNumber,
    receiptHash,
    titleEn: parsed.titleEn,
    titleHi: parsed.titleHi,
    department: parsed.department,
    ward: parsed.ward,
    urgency: parsed.urgency,
    rawInputRedacted: scrubbed.redactedText,
    transcriptEn: parsed.summaryEn,
    transcriptHi: parsed.summaryHi,
    gpsCoords,
    beforePhotoUrl,
    escalationLevel: 'EL-0',
    hollowBlockCount: 0,
    dpdpConsentTimestamp: consentTs,
    ruleVersion: activeRuleVersion,
  });

  return {
    ...parsed,
    id: recordId,
    receiptHash,
    ticketNumber,
    timestamp,
    dpdpConsentTimestamp: consentTs,
    ruleVersion: activeRuleVersion,
    escalationLevel: 'EL-0' as const,
    redactedPreview: scrubbed.redactedText,
    piiDetected: scrubbed.piiDetected || priorRedactions > 0,
    totalRedactions: effectiveRedactions,
    piiCategories: scrubbed.categories,
    persistedTo: storageResult.persistedTo,
  };
}
