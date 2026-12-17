import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, apiKeyRole, sessionValid } from '@/lib/auth';
import { loadState, updateBoard } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * السبورة — رسمة Excalidraw محفوظة كـJSON في نفس مكان اللوحة.
 *
 * المفتاح `key` هو «main» للسبورة العامة أو رقم مشروع، فالرسمة بتتحفظ جنب
 * المشروع نفسه. اللي بيتحفظ هو JSON الـExcalidraw زي ما هو (عناصره ونسخته)،
 * مفيش تحويل ولا ضغط.
 */

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

async function authed(req: Request): Promise<boolean> {
  if (apiKeyRole(req.headers.get('x-api-key'))) return true;
  const jar = await cookies();
  return sessionValid(jar.get(SESSION_COOKIE)?.value);
}

export async function GET(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const key = new URL(req.url).searchParams.get('key') || 'main';
  const stored = await loadState();
  const all = (stored as any)?.whiteboards || {};
  const entry = all[key] || null;
  return NextResponse.json({ key, drawing: entry?.drawing ?? null, savedAt: entry?.savedAt ?? null }, NO_STORE);
}

export async function POST(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  const key = String(body?.key || 'main').slice(0, 60);
  const drawing = body?.drawing;
  if (!drawing || typeof drawing !== 'object' || !Array.isArray(drawing?.elements)) {
    return NextResponse.json({ error: 'الرسمة لازم تكون JSON فيه عناصر' }, { status: 400, ...NO_STORE });
  }

  const savedAt = new Date().toISOString();
  const written = await updateBoard((b: any) => {
    const all = b.whiteboards && typeof b.whiteboards === 'object' ? b.whiteboards : {};
    all[key] = { drawing, savedAt };
    b.whiteboards = all;
  });

  return NextResponse.json({ ok: true, key, savedAt, count: ((written as any)?.whiteboards?.[key]?.drawing?.elements || []).length }, NO_STORE);
}
