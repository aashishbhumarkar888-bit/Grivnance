import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import { getGeminiClient } from '@/lib/gemini';
import {
  evaluateExifPayload,
  extractPhotoForensics,
  parseGpsString,
  PhotoForensicsResult,
} from '@/src/lib/photoForensics';
import { scrubPii } from '@/src/lib/piiScrubber';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';

const SraAuditSchema = z.object({
  clusterTitle: z.string().max(300).optional().default('Municipal Grievance'),
  citizenTranscript: z.string().max(2000).optional().default(''),
  officerNote: z
    .string()
    .trim()
    .min(1, 'Officer action note is required for SRA evaluation.')
    .max(3000),
  afterPhotoUploaded: z.boolean().optional().default(false),
  beforeGpsCoords: z.string().max(80).optional(),
  afterPhotoBase64: z.string().max(8_000_000).optional(),
  afterPhotoExif: z
    .object({
      hasExif: z.boolean().optional(),
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
      capturedAt: z.string().nullable().optional(),
      simulatedSample: z.boolean().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-sra-audit', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const rawBody = await req.json();
    const parsedInput = SraAuditSchema.safeParse(rawBody);
    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error:
            parsedInput.error.issues[0]?.message ||
            'Invalid SRA audit payload.',
        },
        { status: 400 }
      );
    }

    const {
      clusterTitle,
      citizenTranscript,
      officerNote,
      afterPhotoUploaded,
      beforeGpsCoords,
      afterPhotoBase64,
      afterPhotoExif,
    } = parsedInput.data;

    // Enforce DPDPA Zero-PII scrubbing BEFORE calling Gemini
    const scrubbedTitle = scrubPii(clusterTitle);
    const scrubbedTranscript = scrubPii(citizenTranscript);
    const scrubbedNote = scrubPii(officerNote);

    const beforeCoords = beforeGpsCoords
      ? parseGpsString(beforeGpsCoords)
      : { lat: 23.2156, lng: 77.4305 };

    let forensics: PhotoForensicsResult | null = null;

    if (afterPhotoBase64) {
      const cleanedBase64 = afterPhotoBase64.replace(
        /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
        ''
      );
      const buf = Buffer.from(cleanedBase64, 'base64');
      if (buf.byteLength > 4 * 1024 * 1024) {
        return NextResponse.json(
          { error: 'Uploaded After photo exceeds the 4 MB maximum file size limit.' },
          { status: 400 }
        );
      }
      forensics = await extractPhotoForensics(buf, beforeCoords);
    } else if (afterPhotoExif) {
      forensics = evaluateExifPayload(afterPhotoExif, beforeCoords);
    } else if (afterPhotoUploaded) {
      forensics = evaluateExifPayload({ simulatedSample: true }, beforeCoords);
    }

    const forensicsSummary = forensics
      ? forensics.flagged
        ? `PHOTO FORENSICS FLAGGED: ${forensics.flagReason}`
        : `PHOTO FORENSICS VERIFIED: EXIF GPS ${forensics.latitude}, ${forensics.longitude} (${forensics.distanceMeters ?? 0}m from site)`
      : 'No After photo uploaded yet';

    type SraAiShape = {
      score: number;
      isHollow: boolean;
      status: 'Blocked' | 'Note Verified' | 'Passed';
      feedback: string;
      detectedElements: string[];
    };

    const evaluateDeterministicSra = (): SraAiShape => {
      const lower = scrubbedNote.redactedText.toLowerCase();
      const hollowPhrases = [
        'forwarded to dept',
        'issue noted',
        'necessary action',
        'will check',
        'under process',
        'looking into',
      ];
      const matchedHollow = hollowPhrases.find((p) => lower.includes(p));
      if (matchedHollow || scrubbedNote.redactedText.length < 24) {
        return {
          score: 18,
          isHollow: true,
          status: 'Blocked',
          feedback: matchedHollow
            ? `Blocked: Phrase '${matchedHollow}' is a hollow closure. Specify physical parts, location, and restoration test.`
            : 'Blocked: Officer action note lacks concrete physical repair details.',
          detectedElements: [],
        };
      }
      const elements: string[] = [];
      if (/replaced|repaired|installed|dispatched|cleaned|cleared|sealed|restored/.test(lower)) {
        elements.push('Physical repair verb');
      }
      if (/hdpe|valve|led|pipe|bar|lux|tons|pole|meter|compactor/.test(lower)) {
        elements.push('Materials / telemetry check');
      }
      if (forensics && !forensics.flagged) {
        elements.push(`EXIF GPS verified (${forensics.distanceMeters ?? 0}m)`);
        return {
          score: 96,
          isHollow: false,
          status: 'Passed',
          feedback:
            'Substantive physical repair action + EXIF Haversine photo forensics verified. Ready for citizen dual-key sign-off.',
          detectedElements: elements,
        };
      }
      return {
        score: 78,
        isHollow: false,
        status: 'Note Verified',
        feedback:
          'Concrete physical repair action verified. Attach geo-tagged After photo (EXIF within 100m) to complete full verification.',
        detectedElements: elements,
      };
    };

    let parsed: SraAiShape;
    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = getGeminiClient();
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Grievance: ${scrubbedTitle.redactedText}\nCitizen Report: ${scrubbedTranscript.redactedText}\nOfficer Action Note: "${scrubbedNote.redactedText}"\nPhoto Forensics: ${forensicsSummary}`,
          config: {
            systemInstruction:
              'You are the JanSetu AI Substantive Resolution Auditor (SRA). Block hollow/box-ticking closures (e.g., "forwarded to dept", "issue noted", "necessary action taken", "will check soon") and verify that the officer note describes concrete physical repair work, parts/materials or equipment used, location specificity, and restoration verification. If Photo Forensics is FLAGGED (missing EXIF or >100m away), you must mark isHollow: true, status: "Blocked", and score <= 40. If concrete physical repair is described without verified After photo, score 72-82 and status: "Note Verified". If concrete repair + verified Photo Forensics pass, score 92-99 and status: "Passed".',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                score: { type: Type.INTEGER },
                isHollow: { type: Type.BOOLEAN },
                status: {
                  type: Type.STRING,
                  description: 'One of: Blocked, Note Verified, Passed',
                },
                feedback: { type: Type.STRING },
                detectedElements: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['score', 'isHollow', 'status', 'feedback', 'detectedElements'],
            },
          },
        });
        parsed = JSON.parse((response.text ?? '{}').trim()) as SraAiShape;
      } catch {
        parsed = evaluateDeterministicSra();
      }
    } else {
      parsed = evaluateDeterministicSra();
    }

    // Deterministic server enforcement if EXIF forensics flagged >100m or missing metadata
    if (forensics?.flagged) {
      parsed.isHollow = true;
      parsed.status = 'Blocked';
      parsed.score = Math.min(Number(parsed.score ?? 35), 38);
      parsed.feedback = forensics.flagReason || parsed.feedback;
    }

    const combinedCategories = Array.from(
      new Set([
        ...scrubbedNote.categories,
        ...scrubbedTranscript.categories,
        ...scrubbedTitle.categories,
      ])
    );

    return NextResponse.json({
      ...parsed,
      redactedPreview: scrubbedNote.redactedText,
      piiDetected:
        scrubbedNote.piiDetected ||
        scrubbedTranscript.piiDetected ||
        scrubbedTitle.piiDetected,
      piiCategories: combinedCategories,
      forensics,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to complete SRA AI audit.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
