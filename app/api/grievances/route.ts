import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { scrubPii } from '@/src/lib/piiScrubber';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';
import { getRepositorySnapshot, saveGrievanceToStore } from '@/src/lib/store';

const CreateGrievanceSchema = z.object({
  id: z.string().min(2).max(80),
  ticketNumber: z.string().min(3).max(40),
  receiptHash: z.string().min(3).max(40),
  titleEn: z.string().min(2).max(240),
  titleHi: z.string().min(2).max(240),
  department: z.string().min(2).max(120),
  ward: z.string().min(2).max(120),
  urgency: z.string().default('High'),
  rawInput: z.string().min(2).max(2000),
  transcriptEn: z.string().max(2000).optional(),
  transcriptHi: z.string().max(2000).optional(),
  gpsCoords: z.string().max(80).optional(),
});

export async function GET() {
  const snapshot = await getRepositorySnapshot();
  return NextResponse.json(snapshot);
}

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-grievances', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const body = await req.json();
    const parsed = CreateGrievanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid grievance payload.' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const scrubbedRaw = scrubPii(data.rawInput);
    const result = await saveGrievanceToStore({
      id: data.id,
      ticketNumber: data.ticketNumber,
      receiptHash: data.receiptHash,
      titleEn: data.titleEn,
      titleHi: data.titleHi,
      department: data.department,
      ward: data.ward,
      urgency: data.urgency,
      rawInputRedacted: scrubbedRaw.redactedText,
      transcriptEn: data.transcriptEn ?? scrubbedRaw.redactedText,
      transcriptHi: data.transcriptHi ?? scrubbedRaw.redactedText,
      gpsCoords: data.gpsCoords,
    });

    return NextResponse.json({
      ok: true,
      persistedTo: result.persistedTo,
      redactedPreview: scrubbedRaw.redactedText,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to save grievance.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
