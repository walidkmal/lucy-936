import { NextResponse } from 'next/server';
import { checkApiKey } from '@/lib/auth';
import { readCompanies } from '@/lib/companies';
import { composeStandup } from '@/lib/standup-core';
import { deliverStandup, readStandupConfig, recordRun } from '@/lib/standup-delivery';

export const dynamic = 'force-dynamic';

/**
 * الكرون اليومي للستاند أب — اللوحة هي اللي بتولّد النص وتبعته بنفسها.
 *
 * فيركسل بينده بـ Authorization: Bearer $CRON_SECRET، والتشغيل اليدوي أو من
 * لوسي بـ x-api-key. القناة من إعدادات المستخدم (إشعار جوه اللوحة افتراضيًا،
 * ويبهوك أو إيميل لو ظبطهم). كل محاولة بتتسجل بنتيجتها الحقيقية.
 */
export async function GET(req: Request) {
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  const okCron = Boolean(secret) && bearer === `Bearer ${secret}`;
  const okKey = checkApiKey(req.headers.get('x-api-key'));
  if (!okCron && !okKey) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const at = new Date();
  const doc = await readCompanies();
  const { text, counts } = composeStandup(doc, 24, at);
  const cfg = await readStandupConfig();
  const result = await deliverStandup(cfg, text, at);
  const next = await recordRun(cfg, text, result, at);

  return NextResponse.json(
    {
      ok: result.ok,
      channel: next.channel,
      ranAt: at.toISOString(),
      error: result.error || null,
      counts,
      text,
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
