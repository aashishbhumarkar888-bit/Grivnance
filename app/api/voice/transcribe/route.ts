import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';
import { transcribeWithVoiceAdapter } from '@/src/lib/voiceAdapter';

const TranscribeSchema = z.object({
  audioBase64: z.string().min(10).max(10_000_000),
  mimeType: z.string().max(80).optional(),
  language: z.enum(['en', 'hi']).default('en'),
});

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-voice-transcribe', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const body = await req.json();
    const parsed = TranscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid audio payload.' },
        { status: 400 }
      );
    }

    const result = await transcribeWithVoiceAdapter(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Voice transcription failed.',
      },
      { status: 500 }
    );
  }
}
