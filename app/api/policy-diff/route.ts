import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import { getGeminiClient } from '@/lib/gemini';
import { GoRuleRecord, PolicyDiffProposal } from '@/lib/types';
import { scrubPii } from '@/src/lib/piiScrubber';
import {
  buildPolicyDiffFields,
  bumpRuleVersion,
  parseGoCircularDeterministically,
} from '@/src/lib/policyEngine';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';
import { getGoRulesSnapshot, publishPolicyRuleInStore } from '@/src/lib/store';

const PolicyDiffParseSchema = z.object({
  goText: z
    .string()
    .trim()
    .min(15, 'Please paste an official Government Order circular (min 15 chars).')
    .max(5000, 'GO circular text exceeds 5,000 characters.'),
  targetRuleId: z.string().max(80).optional(),
});

const PolicyPublishSchema = z.object({
  targetRuleId: z.string().min(2).max(80),
  newGoClause: z.string().trim().min(3).max(200),
  newVersion: z.string().trim().min(2).max(40),
  newSpec: z.record(z.string(), z.unknown()),
  diffSummaryEn: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-policy-diff', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const rawBody = await req.json();
    const parsedInput = PolicyDiffParseSchema.safeParse(rawBody);
    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error:
            parsedInput.error.issues[0]?.message ||
            'Invalid GO circular payload.',
        },
        { status: 400 }
      );
    }

    const { goText, targetRuleId } = parsedInput.data;
    const scrubbedGo = scrubPii(goText);
    const { goRules } = getGoRulesSnapshot();

    let proposal: PolicyDiffProposal;

    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getGeminiClient();
        const ruleSummary = goRules.map((r) => ({
          id: r.id,
          schemeName: r.schemeName,
          goClause: r.goClause,
          specVersion: r.specVersion,
          criteria: r.jsonSpec.criteria ?? {},
        }));

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Existing Active Schemes:\n${JSON.stringify(ruleSummary, null, 2)}\n\nPreferred Target Rule ID: ${targetRuleId || 'auto-detect'}\n\nGovernment Order Circular:\n"${scrubbedGo.redactedText}"`,
          config: {
            systemInstruction:
              'You are JanSetu AI Legal-Policy Rule Compiler. Parse Indian Government Order (GO) circular text into a structured update for one existing scheme rule in schemes.json. Return exact numeric thresholds (e.g. familyAnnualIncomeMaxINR, loanCapINR), revised GO clause citation, bilingual summary, and preserve other criteria intact.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                targetRuleId: { type: Type.STRING },
                newGoClause: { type: Type.STRING },
                familyAnnualIncomeMaxINR: { type: Type.INTEGER },
                loanCapINR: { type: Type.INTEGER },
                diffSummaryEn: { type: Type.STRING },
                diffSummaryHi: { type: Type.STRING },
              },
              required: [
                'targetRuleId',
                'newGoClause',
                'diffSummaryEn',
                'diffSummaryHi',
              ],
            },
          },
        });

        const aiData = JSON.parse((response.text ?? '{}').trim()) as {
          targetRuleId?: string;
          newGoClause?: string;
          familyAnnualIncomeMaxINR?: number;
          loanCapINR?: number;
          diffSummaryEn?: string;
          diffSummaryHi?: string;
        };

        const matchedRule: GoRuleRecord =
          goRules.find((r) => r.id === (targetRuleId || aiData.targetRuleId)) ??
          goRules[1] ??
          goRules[0];

        const oldSpec = structuredClone(matchedRule.jsonSpec);
        const newSpec = structuredClone(matchedRule.jsonSpec);
        const nextVerStr = bumpRuleVersion(matchedRule.specVersion);
        const oldVerStr = matchedRule.specVersion.replace(/\s*JSON/i, '').trim();
        const newClause = aiData.newGoClause?.trim() || matchedRule.goClause;

        const criteria =
          typeof newSpec.criteria === 'object' && newSpec.criteria !== null
            ? (newSpec.criteria as Record<string, unknown>)
            : {};

        if (
          typeof aiData.familyAnnualIncomeMaxINR === 'number' &&
          aiData.familyAnnualIncomeMaxINR > 0
        ) {
          criteria.familyAnnualIncomeMaxINR = aiData.familyAnnualIncomeMaxINR;
        }
        if (typeof aiData.loanCapINR === 'number' && aiData.loanCapINR > 0) {
          criteria.loanCapINR = aiData.loanCapINR;
        }

        newSpec.version = nextVerStr.replace(/^v/i, '');
        newSpec.authority = newClause;
        newSpec.criteria = criteria;
        newSpec.xaiTemplate =
          aiData.diffSummaryEn ||
          `Updated under ${newClause} (${nextVerStr}).`;

        proposal = {
          targetRuleId: matchedRule.id,
          schemeName: matchedRule.schemeName,
          oldGoClause: matchedRule.goClause,
          newGoClause: newClause,
          oldVersion: oldVerStr,
          newVersion: nextVerStr,
          oldSpec,
          newSpec,
          diffSummaryEn:
            aiData.diffSummaryEn ||
            `Updated ${matchedRule.schemeName} under ${newClause}.`,
          diffSummaryHi:
            aiData.diffSummaryHi ||
            `${newClause} के अंतर्गत ${matchedRule.schemeName} नियम अद्यतन।`,
          changes: buildPolicyDiffFields(
            matchedRule.goClause,
            newClause,
            oldVerStr,
            nextVerStr,
            oldSpec,
            newSpec
          ),
        };
      } catch {
        proposal = parseGoCircularDeterministically(
          scrubbedGo.redactedText,
          goRules,
          targetRuleId
        );
      }
    } else {
      proposal = parseGoCircularDeterministically(
        scrubbedGo.redactedText,
        goRules,
        targetRuleId
      );
    }

    return NextResponse.json({
      proposal,
      redactedPreview: scrubbedGo.redactedText,
      piiDetected: scrubbedGo.piiDetected,
      piiCategories: scrubbedGo.categories,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to parse GO circular.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-policy-publish', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const rawBody = await req.json();
    const parsed = PolicyPublishSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Invalid rule publish payload.',
        },
        { status: 400 }
      );
    }

    const result = await publishPolicyRuleInStore(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to publish rule version.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
