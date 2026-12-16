import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import { clean, logDecision, mutateCompanies, readCompanies, summarize } from '@/lib/companies';

export const dynamic = 'force-dynamic';

/**
 * صندوق القرارات — كل حاجة الدور أو الـCOO مش قادر يقررها، في مكان واحد،
 * سطر لكل واحدة. المستخدم بيرد، والرد بيتسجل في سجل القرارات.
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
  const all = new URL(req.url).searchParams.get('all') === '1';
  const items = all ? doc.inbox : doc.inbox.filter((i) => i.status === 'open');
  return NextResponse.json({ inbox: items, summary: summarize(doc) }, NO_STORE);
}

export async function POST(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  if (String(body?.action || '') !== 'answer') {
    return NextResponse.json({ error: 'إجراء مش معروف' }, { status: 400, ...NO_STORE });
  }

  const id = String(body?.id || '');
  const text = clean(body?.answer, 600);
  if (!text) return NextResponse.json({ error: 'اكتب ردك الأول' }, { status: 400, ...NO_STORE });

  try {
    const out = await mutateCompanies((doc) => {
      const item = doc.inbox.find((i) => i.id === id);
      if (!item) throw new Error('السطر مش موجود');
      if (item.status === 'answered') throw new Error('السطر ده اتجاوب خلاص');
      item.status = 'answered';
      item.answer = { text, at: new Date().toISOString() };
      logDecision(doc, {
        actor: 'user',
        companyId: item.companyId,
        roleId: item.roleId,
        jobId: item.jobId,
        action: `رد على: ${item.question.slice(0, 100)}`,
        why: text,
        touched: 'صندوق القرارات',
        undoable: false,
      });
      return { answered: item.id };
    });

    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, doc, summary: summarize(doc) }, NO_STORE);
  } catch (err: any) {
    return NextResponse.json({ error: String(err?.message || err) }, { status: 400, ...NO_STORE });
  }
}
