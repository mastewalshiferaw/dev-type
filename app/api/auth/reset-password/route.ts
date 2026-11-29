import { NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { SITE } from '@/lib/site';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getSafeRedirectUrl(request: Request): string {
  const fallback = `${SITE.url}/play?recovery=true`;
  const rawOrigin = request.headers.get('origin');
  const rawReferer = request.headers.get('referer');
  const candidate = rawOrigin || rawReferer;

  if (!candidate) return fallback;

  try {
    const candidateUrl = new URL(candidate);
    const siteUrl = new URL(SITE.url);

    // Allow exact same host as canonical site
    if (candidateUrl.host === siteUrl.host) {
      return `${candidateUrl.origin}/play?recovery=true`;
    }

    // Allow localhost or loopback in non-production environments
    if (
      process.env.NODE_ENV !== 'production' &&
      (candidateUrl.hostname === 'localhost' || candidateUrl.hostname === '127.0.0.1')
    ) {
      return `${candidateUrl.origin}/play?recovery=true`;
    }

    // Allow verified Vercel preview/production domains
    if (candidateUrl.protocol === 'https:' && candidateUrl.hostname.endsWith('.vercel.app')) {
      return `${candidateUrl.origin}/play?recovery=true`;
    }
  } catch {
    // Malformed candidate URL, fall back to canonical
  }

  return fallback;
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRate = checkRateLimit(`reset-ip:${ip}`, 20, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        { error: 'Too many password reset attempts. Please wait a few minutes before trying again.' },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const cleanEmail = rawEmail.trim().toLowerCase();

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 });
    }

    const emailRate = checkRateLimit(`reset-email:${cleanEmail}`, 3, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return NextResponse.json(
        { error: 'Too many password reset attempts for this email. Please wait a few minutes before trying again.' },
        { status: 429 }
      );
    }

    const redirectTo = getSafeRedirectUrl(request);

    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json({ error: 'Authentication service temporarily unavailable' }, { status: 500 });
    }

    // Call standard Supabase resetPasswordForEmail: Supabase directly delivers the email.
    // Never generate an admin recovery link, never log tokens, never log recovery URLs.
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo,
    });

    if (resetError) {
      // Log sanitized warning without leaking tokens, credentials, or email
      logger.warn('[Password Reset] Request dispatched with upstream note', { code: resetError.status });
    } else {
      logger.info('[Password Reset] Reset request processed successfully');
    }

    // Always return a generic success response to avoid account enumeration
    return NextResponse.json({
      success: true,
      message: 'If an account exists with this email, a password reset link has been sent.',
    });
  } catch (err) {
    logger.error('[Password Reset] Unexpected error occurred', err);
    return NextResponse.json(
      { error: 'Failed to process password reset request' },
      { status: 500 }
    );
  }
}
