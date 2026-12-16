import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import { liveRoles, readCompanies, summarize } from '@/lib/companies';

export const dynamic = 'force-dynamic';

/**
 * العرض الحي — المرحلة ٢.
 *
 * كل حدث على اللوحة بيتسجل لحظة حدوثه (توزيع، تسليم، مراجعة، قرار، حدود،
 * ذكرى، توظيف، فصل، صندوق)، والمسار ده بيرجّع آخر الأحداث + حالة كل دور
 * دلوقتي. `since` بترجّع اللي حصل بعد حدث معيّن بس، و`roleId` بتفلتر
 * لسجل دور واحد (feed الموظف).
 *
 * الحماية: جلسة صاحب اللوحة أو مفتاح اللوحة.
 */

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

export async function GET(req: Request) {
  const jar = await cookies();
  const ok = (await sessionValid(jar.get(SESSION_COOKIE)?.value)) || checkApiKey(req.headers.get('x-api-key'));
  if (!ok) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const since = url.searchParams.get('since') || '';
  const companyId = url.searchParams.get('companyId') || '';
  const roleId = url.searchParams.get('roleId') || '';
  const limit = Math.min(200, Number(url.searchParams.get('limit') || 60) || 60);

  const doc = await readCompanies();
  const all = doc.events || [];

  // since: كل اللي اتسجل بعد الحدث ده. لو الحدث نفسه مش موجود (اتشال من الذيل)
  // بنرجع آخر limit حدث بدل ما نرجّع كل حاجة.
  let list = all;
  if (since) {
    const at = all.findIndex((e) => e.id === since);
    list = at > 0 ? all.slice(0, at) : at === 0 ? [] : all.slice(0, limit);
  }
  if (companyId) list = list.filter((e) => e.companyId === companyId);
  if (roleId) list = list.filter((e) => e.roleId === roleId);

  return NextResponse.json(
    {
      events: list.slice(0, limit),
      head: all[0]?.id || null,
      roles: liveRoles(doc, companyId || undefined),
      summary: summarize(doc),
      serverTime: new Date().toISOString(),
    },
    NO_STORE,
  );
}
