import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';
import { runTriagePipeline } from '@/src/lib/triagePipeline';

const TriageRequestSchema = z.object({
  input: z.string().trim().min(3, 'Please provide at least 3 characters.').max(2000),
  language: z.enum(['en', 'hi']).default('en'),
  lifeEvent: z.string().max(120).optional().default(''),
  gpsCoords: z.string().max(80).optional(),
  beforePhotoUrl: z.string().max(500).optional(),
  dpdpConsentTimestamp: z.string().max(60).optional(),
});

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-triage', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const rawBody = await req.json();
    const parsedInput = TriageRequestSchema.safeParse(rawBody);
    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error:
            parsedInput.error.issues[0]?.message ||
            'Invalid triage request payload.',
        },
        { status: 400 }
      );
    }

    const result = await runTriagePipeline(parsedInput.data);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to process triage request.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
