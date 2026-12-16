import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import { clean, logDecision, mutateCompanies, readCompanies, summarize } from '@/lib/companies';

export const dynamic = 'force-dynamic';

/**
 * سجل القرارات — كل قرار خده إنستنكت في البورد: عمل إيه، ليه، ولمس إيه.
 *
 * GET  — آخر القرارات (الأحدث الأول).
 * POST — تراجع. التراجع شغال بس على القرارات اللي معلّمة «قابل للتراجع»:
 *        قرار بعت رسالة أو صرف فلوس مايترجعش، والسطر بيقول كده من الأول.
 */

async function authed(req: Request) {
  const jar = await cookies();
  if (await sessionValid(jar.get(SESSION_COOKIE)?.value)) return true;
  return checkApiKey(req.headers.get('x-api-key'));
}

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

export async function GET(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const doc = await readCompanies();
  const limit = Math.min(200, Number(new URL(req.url).searchParams.get('limit') || 50) || 50);
  return NextResponse.json({ decisions: doc.decisions.slice(0, limit), summary: summarize(doc) }, NO_STORE);
}

export async function POST(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  if (String(body?.action || '') !== 'undo') {
    return NextResponse.json({ error: 'إجراء مش معروف' }, { status: 400, ...NO_STORE });
  }

  const id = String(body?.id || '');
  const reason = clean(body?.reason, 300);

  try {
    const out = await mutateCompanies((doc) => {
      const dec = doc.decisions.find((d) => d.id === id);
      if (!dec) throw new Error('القرار مش موجود');
      if (dec.undoneAt) throw new Error('القرار ده اترجع خلاص');
      if (!dec.undoable) throw new Error('القرار ده مش قابل للتراجع — بيقول كده من الأول في السطر');

      // التراجع الفعلي حسب نوع القرار
      if (dec.jobId) {
        const job = doc.jobs.find((j) => j.id === dec.jobId);
        if (!job) throw new Error('الشغلانة المرتبطة مش موجودة');
        if (job.status !== 'queued') throw new Error('الشغلانة بدأت خلاص — ماينفعش تترجع');
        doc.jobs = doc.jobs.filter((j) => j.id !== job.id);
        const company = doc.companies.find((c) => c.id === dec.companyId);
        const role = company?.roles.find((r) => r.id === dec.roleId);
        if (role && role.perf.jobs > 0) role.perf.jobs -= 1;
      } else if (dec.action.startsWith('أضاف لذاكرة')) {
        const company = doc.companies.find((c) => c.id === dec.companyId);
        const role = company?.roles.find((r) => r.id === dec.roleId);
        const text = dec.action.replace('أضاف لذاكرة «' + (role?.name || '') + '»: ', '');
        if (role) role.memory = role.memory.filter((m) => m.text.slice(0, 80) !== text.slice(0, 80));
      } else {
        throw new Error('مفيش طريقة تراجع مسجّلة للقرار ده');
      }

      dec.undoneAt = new Date().toISOString();
      logDecision(doc, {
        actor: 'user',
        companyId: dec.companyId,
        roleId: dec.roleId,
        jobId: dec.jobId,
        action: `تراجع عن: ${dec.action}`,
        why: reason || 'قرار صاحب اللوحة.',
        touched: 'رجّع الحالة زي ما كانت قبل القرار',
        undoable: false,
      });
      return { undone: dec.id };
    });

    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, doc, summary: summarize(doc) }, NO_STORE);
  } catch (err: any) {
    return NextResponse.json({ error: String(err?.message || err) }, { status: 400, ...NO_STORE });
  }
}
