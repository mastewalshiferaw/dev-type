import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  CUSTOM_TEXT_LIMIT,
  detectLanguageFromFilename,
  parseGitHubUrl,
} from '@/lib/custom-snippets-utils';

const ALLOWED_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'raw.githubusercontent.com',
  'gist.github.com',
  'gist.githubusercontent.com',
]);

const MAX_BYTES = 1024 * 512; // 512 KB

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`gh-import:${ip}`, 20, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded: Please wait a moment before importing again.' },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawUrl = typeof body?.url === 'string' ? body.url.trim() : '';

    if (!rawUrl) {
      return NextResponse.json({ error: 'GitHub file URL is required' }, { status: 400 });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return NextResponse.json({ error: 'Invalid URL provided' }, { status: 400 });
    }

    if (parsedUrl.protocol !== 'https:') {
      return NextResponse.json({ error: 'Only HTTPS GitHub URLs are supported' }, { status: 400 });
    }

    if (!ALLOWED_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return NextResponse.json(
        { error: 'Only URLs from github.com, raw.githubusercontent.com, or gist.github.com are allowed' },
        { status: 400 }
      );
    }

    const parsedGithub = parseGitHubUrl(rawUrl);
    if (!parsedGithub) {
      return NextResponse.json(
        {
          error:
            'Could not resolve GitHub file. Please provide a direct file link (e.g. https://github.com/owner/repo/blob/branch/file.ts)',
        },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let res: Response;
    try {
      res = await fetch(parsedGithub.rawUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'DEV_TYPE-Snippet-Importer/1.0',
          Accept: 'text/plain, text/markdown, application/json, */*',
        },
      });
    } catch {
      clearTimeout(timeout);
      return NextResponse.json(
        { error: 'Failed to connect to GitHub. Request timed out or network unavailable.' },
        { status: 504 }
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!res.ok) {
      if (res.status === 404) {
        return NextResponse.json(
          { error: 'File not found. Verify the URL is public and the branch/path exists.' },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { error: `GitHub returned status ${res.status}: ${res.statusText}` },
        { status: 502 }
      );
    }

    const contentLength = Number(res.headers.get('content-length'));
    if (!isNaN(contentLength) && contentLength > MAX_BYTES) {
      return NextResponse.json(
        { error: 'File is too large to import (maximum size is 512 KB).' },
        { status: 413 }
      );
    }

    const rawText = await res.text();
    if (rawText.length > MAX_BYTES) {
      return NextResponse.json(
        { error: 'File content exceeded maximum allowed limit.' },
        { status: 413 }
      );
    }

    // Process lines and optional line slicing
    const lines = rawText.replace(/\r\n/g, '\n').split('\n');
    const totalLines = lines.length;

    let startLine = Number(body?.startLine);
    let endLine = Number(body?.endLine);

    if (isNaN(startLine) || startLine < 1) startLine = 1;
    if (isNaN(endLine) || endLine > totalLines || endLine < startLine) endLine = Math.min(totalLines, 80);

    const selectedLines = lines.slice(startLine - 1, endLine);
    let code = selectedLines.join('\n').trim();

    if (code.length > CUSTOM_TEXT_LIMIT) {
      code = code.slice(0, CUSTOM_TEXT_LIMIT).trim();
    }

    const detectedLanguage = detectLanguageFromFilename(parsedGithub.filename);

    return NextResponse.json({
      success: true,
      code,
      filename: parsedGithub.filename,
      language: detectedLanguage,
      totalLines,
      startLine,
      endLine: Math.min(endLine, startLine + selectedLines.length - 1),
      slicedCount: selectedLines.length,
      sourceUrl: rawUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error during GitHub import';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
