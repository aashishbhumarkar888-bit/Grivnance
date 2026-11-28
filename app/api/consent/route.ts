import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, rateLimitExceededResponse } from '@/src/lib/rateLimit';
import {
  recordConsentInStore,
  withdrawConsentAndErasePiiInStore,
} from '@/src/lib/store';

const GrantConsentSchema = z.object({
  citizenSessionId: z.string().min(3).max(120),
  purpose: z.string().min(5).max(500),
  noticeVersion: z.string().max(40).optional(),
});

const WithdrawConsentSchema = z.object({
  citizenSessionId: z.string().min(3).max(120),
  grievanceId: z.string().max(120).optional(),
  receiptHash: z.string().max(40).optional(),
});

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-consent', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const body = await req.json();
    const parsed = GrantConsentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid consent payload.' },
        { status: 400 }
      );
    }

    const res = await recordConsentInStore(parsed.data);
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Consent error' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const rate = checkRateLimit(req, 'api-consent-withdraw', 20, 60_000);
  if (!rate.allowed) {
    return rateLimitExceededResponse(rate.retryAfterSec);
  }

  try {
    const body = await req.json();
    const parsed = WithdrawConsentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid withdrawal payload.' },
        { status: 400 }
      );
    }

    const res = await withdrawConsentAndErasePiiInStore(parsed.data);
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Withdrawal error' },
      { status: 500 }
    );
  }
}
