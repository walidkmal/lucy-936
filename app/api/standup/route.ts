import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import { readCompanies } from '@/lib/companies';
import { composeStandup } from '@/lib/standup-core';
import { readStandupConfig } from '@/lib/standup-delivery';

export const dynamic = 'force-dynamic';

/**
 * ستاند أب الصباحي — نص واحد بيتقرا من غير ما حد يفتح اللوحة.
 *
 * GET /api/standup            → آخر ٢٤ ساعة
 * GET /api/standup?hours=48   → نافذة أوسع
 *
 * النص نفسه اللي الكرون اليومي بيبعته (lib/standup-core.ts). وبيترجّع معاه
 * حالة التوصيل: القناة، آخر محاولة، وآخر خطأ لو فيه.
 */

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

export async function GET(req: Request) {
  const jar = await cookies();
  const ok = (await sessionValid(jar.get(SESSION_COOKIE)?.value)) || checkApiKey(req.headers.get('x-api-key'));
  if (!ok) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const hours = Math.min(168, Math.max(1, Number(url.searchParams.get('hours') || 24) || 24));
  const now = new Date();

  const doc = await readCompanies();
  const { text, counts } = composeStandup(doc, hours, now);
  const cfg = await readStandupConfig();

  return NextResponse.json(
    {
      generatedAt: now.toISOString(),
      hours,
      text,
      counts,
      delivery: {
        channel: cfg.channel,
        webhookUrl: cfg.webhookUrl,
        emailTo: cfg.emailTo,
        scheduleNote: cfg.scheduleNote,
        lastRunAt: cfg.lastRunAt || null,
        lastOkAt: cfg.lastOkAt || null,
        lastError: cfg.lastError || null,
        lastText: cfg.lastText || null,
        runs: (cfg.runs || []).slice(0, 5),
      },
    },
    NO_STORE,
  );
}
