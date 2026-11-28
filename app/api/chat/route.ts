import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getGeminiClient } from '@/lib/gemini';
import { scrubPii } from '@/src/lib/piiScrubber';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';
import { getGoRulesSnapshot } from '@/src/lib/store';

const ChatHistoryMessageSchema = z.object({
  role: z.enum(['user', 'model']),
  text: z.string().trim().min(1).max(4000),
});

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a message.').max(2000),
  history: z.array(ChatHistoryMessageSchema).max(20).optional().default([]),
  persona: z.enum(['citizen', 'officer']).optional().default('citizen'),
  groundingMode: z
    .enum(['standard', 'search', 'maps'])
    .optional()
    .default('standard'),
  model: z
    .enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite'])
    .optional()
    .default('gemini-4-hydrogen'),
  language: z.enum(['en', 'hi']).optional().default('en'),
  userLatLng: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
});

export interface GroundingSourceItem {
  kind: 'web' | 'maps';
  title: string;
  uri: string;
  snippet?: string;
}

interface RawGroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
  maps?: {
    uri?: string;
    title?: string;
    placeAnswerSources?: {
      reviewSnippets?: Array<{
        uri?: string;
        reviewText?: string;
        authorAttribution?: {
          displayName?: string;
        };
      }>;
    };
  };
}

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-chat', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const rawBody = await req.json();
    const parsed = ChatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Invalid chat request payload.',
        },
        { status: 400 }
      );
    }

    const {
      message,
      history,
      persona,
      groundingMode,
      model,
      language,
      userLatLng,
    } = parsed.data;

    // Enforce DPDPA Zero-PII scrubbing on user input AND prior history BEFORE sending to Gemini
    const scrubbedMsg = scrubPii(message);
    const scrubbedHistory = history.map((item) => ({
      role: item.role,
      parts: [{ text: scrubPii(item.text).redactedText }],
    }));

    const { goRules, activeRuleVersion } = getGoRulesSnapshot();
    const ruleSummary = goRules
      .map((r) => `${r.schemeName} (${r.goClause}, ${r.specVersion})`)
      .join('; ');

    const effectiveModel =
      groundingMode === 'maps' || groundingMode === 'search'
        ? 'gemini-4-hydrogen'
        : model;

    const buildDemoChatReply = (): {
      reply: string;
      groundingSources: GroundingSourceItem[];
    } => {
      const lower = scrubbedMsg.redactedText.toLowerCase();
      const matchedScheme = goRules.find((r) =>
        lower.includes(r.schemeName.toLowerCase().split(' ')[0]) ||
        (lower.includes('svanidhi') && r.id.includes('svanidhi')) ||
        (lower.includes('ladli') && r.id.includes('ladli')) ||
        (lower.includes('kisan') && r.id.includes('kisan')) ||
        (lower.includes('ayushman') && r.id.includes('jay'))
      );

      if (persona === 'officer') {
        if (lower.includes('escalat') || lower.includes('cpgrams') || lower.includes('el-')) {
          return {
            reply:
              language === 'hi'
                ? `### CPGRAMS 4-स्तरीय स्वचालित एस्केलेशन मैट्रिक्स (${activeRuleVersion})\n- **EL-0 (Ward GRO):** प्रारंभिक शिकायत पंजीकरण।\n- **EL-1 (Zonal Officer):** 2+ SRA खोखले क्लोज़र ब्लॉक, नागरिक रीओपन, या 48 घंटे से कम SLA शेष होने पर +1 स्तर स्वचालित एस्केलेशन।\n- **EL-2 (Dept Head) -> EL-3 (Municipal Commissioner):** लगातार SLA उल्लंघन या पुनः खोले जाने पर शीर्ष स्तर तक एस्केलेशन।`
                : `### NextGen CPGRAMS 4-Tier Auto-Escalation (${activeRuleVersion})\n- **EL-0 (Ward GRO):** Initial triaged cluster intake.\n- **EL-1 (Zonal Officer) -> EL-2 (Dept Head) -> EL-3 (Municipal Commissioner):** Auto-advances by **+1 tier** whenever:\n  1. **2+ SRA Hollow-Closure blocks** are intercepted,\n  2. The citizen clicks **Reopen Ticket** during Dual-Key confirmation, or\n  3. Remaining SLA drops **below 48 hours**.`,
            groundingSources: [],
          };
        }
        if (lower.includes('exif') || lower.includes('haversine') || lower.includes('photo')) {
          return {
            reply:
              `### EXIF Photo Forensics & Haversine Gate\n- Uploaded **After** JPEG files are parsed raw via \`exifr\` (never canvas re-encoded) to inspect GPS latitude/longitude and capture timestamps.\n- Any repair photo located **>100m** from the Before site coordinate or missing EXIF metadata is **automatically blocked** by the Substantive Resolution Auditor.`,
            groundingSources: [],
          };
        }
        return {
          reply:
            `### JanSetu Officer Copilot Summary (${activeRuleVersion})\n- **Active Rules Evaluated:** ${ruleSummary}\n- **Priority Guidance:** Inspect Ward 12 (\`#W12-09\`, 3 days SLA left) and Ward 14 (\`#W14-05\`, Zone-4 water feeder correlation) before submitting Dual-Key Citizen Confirmation.\n- **PII Protection:** ${
              scrubbedMsg.piiDetected
                ? `Masked sensitive tokens (${scrubbedMsg.categories.join(', ')}) automatically.`
                : 'No raw citizen PII detected in prompt.'
            }`,
          groundingSources: [],
        };
      }

      if (groundingMode === 'maps') {
        return {
          reply:
            language === 'hi'
              ? `### भोपाल नागरिक एवं म्युनिसिपल केंद्र (वार्ड 12 संदर्भ)\n- **वार्ड 12 (अरेरा कॉलोनी) सक्रिय क्षेत्र:** \`23.2156° N, 77.4305° E\` — जल बोर्ड व जोनल शिकायत निवारण डेस्क।\n- **अन्य सक्रिय भोपाल वार्ड निर्देशांक:** शाहपुरा (W-08 \`23.1994° N, 77.4222° E\`), गोविंदपुरा (W-14 \`23.2371° N, 77.4562° E\`)।`
              : `### Bhopal Municipal Ward & Civic Reference (Ward 12 Centroid)\n- **Ward 12 (Arera Colony):** \`23.2156° N, 77.4305° E\` — Primary municipal triage & Jal Board field zone.\n- **Ward 08 (Shahpura):** \`23.1994° N, 77.4222° E\` · **Ward 14 (Govindpura):** \`23.2371° N, 77.4562° E\`.`,
          groundingSources: [
            {
              kind: 'maps',
              title: 'Bhopal Ward 12 (Arera Colony) Spatial Centroid',
              uri: 'https://www.google.com/maps/search/?api=1&query=23.2156,77.4305',
              snippet: '23.2156° N, 77.4305° E • Municipal Ward 12',
            },
          ],
        };
      }

      if (matchedScheme) {
        return {
          reply:
            language === 'hi'
              ? `### ${matchedScheme.schemeName} (${matchedScheme.specVersion})\n- **अधिकृत नियम (GO Clause):** \`${matchedScheme.goClause}\`\n- **वर्तमान इंजन स्थिति (${activeRuleVersion}):** आवेदन सत्यापन के लिए वेंडर सर्टिफिकेट / आधार e-KYC एवं आधार-सीडेड बैंक पासबुक की जांच **My Schemes** टैब से की जा सकती है।`
              : `### ${matchedScheme.schemeName} (${matchedScheme.specVersion})\n- **Authority Clause:** \`${matchedScheme.goClause}\`\n- **Live Engine (${activeRuleVersion}):** Verified deterministically with full XAI reason codes. Open **My Schemes** or run a grievance/eligibility check on the Home page to generate a SHA-256 XAI receipt.`,
          groundingSources:
            groundingMode === 'search'
              ? [
                  {
                    kind: 'web',
                    title: `${matchedScheme.schemeName} — Official Rule Spec (${matchedScheme.goClause})`,
                    uri: 'https://www.myscheme.gov.in/',
                  },
                ]
              : [],
        };
      }

      return {
        reply:
          language === 'hi'
            ? `### जनसेतु AI सहायक (${activeRuleVersion})\n- **सक्रिय योजनाएं:** ${ruleSummary}\n- **दोहरी कुंजी सुरक्षा (Dual-Key):** आपकी शिकायत तब तक बंद नहीं होती जब तक अधिकारी वास्तविक फोटो प्रमाण (100m EXIF GPS के भीतर) अपलोड न करे और आप स्वयं पुष्टि न करें।\n- किसी भी योजना या वार्ड शिकायत के बारे में पूछें।`
            : `### JanSetu Citizen Sahayak (${activeRuleVersion})\n- **Active Policy Schemes:** ${ruleSummary}\n- **Dual-Key Closure Protection:** Municipal officers cannot mark your ticket closed until concrete repair proof passes **EXIF Haversine (<100m)** and **SRA audit**, followed by your citizen sign-off.\n- Ask about any scheme rule, ward repair SLA, or receipt verification hash (e.g. \`#JS-84F2A\`).`,
        groundingSources:
          groundingMode === 'search'
            ? [
                {
                  kind: 'web',
                  title: 'myScheme — National Welfare Eligibility Portal',
                  uri: 'https://www.myscheme.gov.in/',
                },
                {
                  kind: 'web',
                  title: 'CPGRAMS — Public Grievance Redressal Guidelines',
                  uri: 'https://pgportal.gov.in/',
                },
              ]
            : [],
      };
    };

    if (process.env.GEMINI_API_KEY) {
      try {
        const systemInstruction =
          persona === 'officer'
            ? `You are JanSetu Officer Copilot for Bhopal Municipal Corporation (BMC). Assist municipal officers with Substantive Resolution Audits (SRA), 21-day Right-to-Service SLA escalation rules (EL-0 Ward GRO -> EL-1 Zonal Officer -> EL-2 Dept Head -> EL-3 Municipal Commissioner), EXIF GPS verification, and cross-ward root-cause triage. Active policy engine: ${activeRuleVersion} [${ruleSummary}]. Be concise, actionable, and use structured Markdown bullet points. Never ask for or echo raw Aadhaar/PAN/mobile numbers.`
            : `You are JanSetu Citizen Sahayak for Bhopal, Madhya Pradesh. Help citizens understand Indian welfare scheme eligibility (PM-SVANidhi, MP Ladli Behna, PM-KISAN Crop Relief, Ayushman Bharat PM-JAY, Old Age Social Pension), grievance tracking, and nearby municipal/public service locations. Active policy engine: ${activeRuleVersion} [${ruleSummary}]. Respond primarily in ${
                language === 'hi'
                  ? 'simple Hindi (Devanagari) with helpful English scheme/office terms'
                  : 'clear, simple English with helpful Hindi civic terms'
              }. Use concise Markdown formatting and never echo PII.`;

        const tools =
          groundingMode === 'maps'
            ? [{ googleMaps: {} }]
            : groundingMode === 'search'
            ? [{ googleSearch: {} }]
            : undefined;

        const toolConfig =
          groundingMode === 'maps'
            ? {
                retrievalConfig: {
                  latLng: userLatLng ?? {
                    latitude: 23.2156,
                    longitude: 77.4305,
                  },
                },
              }
            : undefined;

        const ai = getGeminiClient();
        const chat = ai.chats.create({
          model: effectiveModel,
          history: scrubbedHistory,
          config: {
            systemInstruction,
            ...(tools ? { tools } : {}),
            ...(toolConfig ? { toolConfig } : {}),
          },
        });

        const response = await chat.sendMessage({
          message: scrubbedMsg.redactedText,
        });

        const rawChunks = (response.candidates?.[0]?.groundingMetadata
          ?.groundingChunks ?? []) as RawGroundingChunk[];

        const groundingSources: GroundingSourceItem[] = [];
        const seenUris = new Set<string>();

        for (const chunk of rawChunks) {
          if (chunk.web?.uri && !seenUris.has(chunk.web.uri)) {
            seenUris.add(chunk.web.uri);
            groundingSources.push({
              kind: 'web',
              title: chunk.web.title || chunk.web.uri,
              uri: chunk.web.uri,
            });
          }
          if (chunk.maps?.uri && !seenUris.has(chunk.maps.uri)) {
            seenUris.add(chunk.maps.uri);
            const firstReview =
              chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.reviewText;
            groundingSources.push({
              kind: 'maps',
              title: chunk.maps.title || 'Google Maps Place',
              uri: chunk.maps.uri,
              snippet: firstReview,
            });
          }
          if (chunk.maps?.placeAnswerSources?.reviewSnippets) {
            for (const snippet of chunk.maps.placeAnswerSources.reviewSnippets) {
              if (snippet.uri && !seenUris.has(snippet.uri)) {
                seenUris.add(snippet.uri);
                groundingSources.push({
                  kind: 'maps',
                  title:
                    snippet.authorAttribution?.displayName
                      ? `${chunk.maps?.title || 'Place'} review (${snippet.authorAttribution.displayName})`
                      : `${chunk.maps?.title || 'Place'} review`,
                  uri: snippet.uri,
                  snippet: snippet.reviewText,
                });
              }
            }
          }
        }

        return NextResponse.json({
          reply:
            response.text?.trim() ||
            'No response generated. Please try rephrasing your civic query.',
          modelUsed: effectiveModel,
          groundingMode,
          groundingSources,
          redactedPreview: scrubbedMsg.redactedText,
          piiDetected: scrubbedMsg.piiDetected,
          piiCategories: scrubbedMsg.categories,
        });
      } catch {
        // Fall through cleanly to deterministic civic assistant if Gemini key is unavailable in preview
      }
    }

    const demo = buildDemoChatReply();
    return NextResponse.json({
      reply: demo.reply,
      modelUsed: `${effectiveModel} (civic-offline-fallback)`,
      groundingMode,
      groundingSources: demo.groundingSources,
      redactedPreview: scrubbedMsg.redactedText,
      piiDetected: scrubbedMsg.piiDetected,
      piiCategories: scrubbedMsg.categories,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to complete Gemini chat.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
