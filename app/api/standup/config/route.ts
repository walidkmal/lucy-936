import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import { readCompanies } from '@/lib/companies';
import { composeStandup } from '@/lib/standup-core';
import { deliverStandup, normalizeStandupConfig, readStandupConfig, recordRun, writeStandupConfig, type StandupChannel } from '@/lib/standup-delivery';

export const dynamic = 'force-dynamic';

/**
 * إعدادات توصيل الستاند أب + إرسال تجريبي فوري.
 *
 * POST { channel, webhookUrl?, emailTo? }  → يحفظ القناة
 * POST { action: 'send-now' }              → يبعت النص الحالي على القناة المتظبطة
 *                                            ويسجّل النتيجة (نجحت ولا لأ وليه)
 */

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

async function authed(req: Request) {
  const jar = await cookies();
  if (await sessionValid(jar.get(SESSION_COOKIE)?.value)) return true;
  return checkApiKey(req.headers.get('x-api-key'));
}

export async function GET(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const cfg = await readStandupConfig();
  return NextResponse.json({ delivery: cfg }, NO_STORE);
}

export async function POST(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  const current = await readStandupConfig();

  if (String(body?.action || '') === 'send-now') {
    const doc = await readCompanies();
    const { text } = composeStandup(doc, 24, new Date());
    const result = await deliverStandup(current, text, new Date());
    const next = await recordRun(current, text, result, new Date());
    return NextResponse.json({ ok: result.ok, error: result.error || null, delivery: next, text }, NO_STORE);
  }

  const channel: StandupChannel =
    body?.channel === 'webhook' || body?.channel === 'email' || body?.channel === 'ntfy' ? body.channel : 'inboard';
  const next = normalizeStandupConfig({
    ...current,
    channel,
    webhookUrl: typeof body?.webhookUrl === 'string' ? body.webhookUrl.trim() : current.webhookUrl,
    emailTo: typeof body?.emailTo === 'string' ? body.emailTo.trim() : current.emailTo,
    ntfyTopic: typeof body?.ntfyTopic === 'string' ? body.ntfyTopic.trim() : current.ntfyTopic,
    ntfyServer: typeof body?.ntfyServer === 'string' && body.ntfyServer.trim() ? body.ntfyServer.trim() : current.ntfyServer,
  });
  const saved = await writeStandupConfig(next);
  return NextResponse.json({ ok: true, delivery: saved }, NO_STORE);
}
