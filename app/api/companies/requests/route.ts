import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import {
  clean,
  cleanCost,
  findRole,
  limitBreach,
  logDecision,
  logEvent,
  mutateCompanies,
  newId,
  raiseInbox,
  readCompanies,
  summarize,
  type InterRequest,
  type Job,
} from '@/lib/companies';

export const dynamic = 'force-dynamic';

/**
 * طلبات بين الشركات.
 *
 * شركة (بدور) بتطلب شغلة من شركة تانية (بدور). الطلب ما بيتنفّذش لوحده:
 * بيسيب سطر في صندوق القرارات، وصاحب اللوحة هو اللي بيقول أأذن. لو وافق،
 * الشغلانة بتتعمل على الدور اللي هيستلمها — وحدوده هو اللي بتتنفّذ عليها،
 * مش حدود اللي طلب. لو عدّت السقف، الطلب بيفضل مفتوح والسقف بيقول سببه.
 *
 * GET  — كل الطلبات.
 * POST — request.create / request.accept / request.reject
 */

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

async function authed(req: Request) {
  const jar = await cookies();
  if (await sessionValid(jar.get(SESSION_COOKIE)?.value)) return true;
  return checkApiKey(req.headers.get('x-api-key'));
}

export async function GET(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const doc = await readCompanies();
  return NextResponse.json({ requests: doc.requests || [], summary: summarize(doc) }, NO_STORE);
}

export async function POST(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const action = String(body?.action || '');

  if (action === 'request.create') {
    const fromCompanyId = String(body?.fromCompanyId || '');
    const fromRoleId = body?.fromRoleId ? String(body.fromRoleId) : undefined;
    const toCompanyId = String(body?.toCompanyId || '');
    const toRoleId = String(body?.toRoleId || '');
    const title = clean(body?.title, 160);
    const brief = clean(body?.brief, 4000);
    const cost = cleanCost(body?.cost);

    if (!title) return NextResponse.json({ error: 'عنوان الطلب مطلوب' }, { status: 400, ...NO_STORE });
    if (!fromCompanyId || !toCompanyId) return NextResponse.json({ error: 'الشركتين مطلوبين' }, { status: 400, ...NO_STORE });
    if (fromCompanyId === toCompanyId) return NextResponse.json({ error: 'الطلب لازم يكون بين شركتين مختلفتين' }, { status: 400, ...NO_STORE });

    const out = await mutateCompanies((doc) => {
      const from = doc.companies.find((c) => c.id === fromCompanyId);
      const to = doc.companies.find((c) => c.id === toCompanyId);
      if (!from) throw new Error('الشركة اللي بتطلب مش موجودة');
      if (!to) throw new Error('الشركة اللي هتستلم مش موجودة');
      const toRole = to.roles.find((r) => r.id === toRoleId);
      if (!toRole) throw new Error('الدور اللي هيستلم الطلب مش موجود');
      const fromRole = fromRoleId ? from.roles.find((r) => r.id === fromRoleId) : undefined;

      const request: InterRequest = {
        id: newId('req'),
        fromCompanyId,
        fromRoleId,
        toCompanyId,
        toRoleId,
        title,
        brief,
        cost,
        status: 'open',
        createdAt: new Date().toISOString(),
      };
      doc.requests.unshift(request);

      const inbox = raiseInbox(doc, {
        kind: 'question',
        companyId: toCompanyId,
        roleId: toRoleId,
        question:
          `«${from.name}»${fromRole ? ' / ' + fromRole.name : ''} بتطلب من «${to.name}» / «${toRole.name}»: «${title}»` +
          (cost !== null ? ` — تكلفة مقدّرة ${cost} ج.م` : '') +
          '. أأذن؟',
      });
      request.inboxId = inbox.id;

      logEvent(doc, {
        actor: 'instinct',
        companyId: toCompanyId,
        roleId: toRoleId,
        kind: 'request',
        text: `طلب من «${from.name}» لـ«${to.name}»: «${title}»`,
        why: 'الطلب مستني قرار صاحب اللوحة قبل أي تنفيذ.',
      });
      logDecision(doc, {
        actor: 'instinct',
        companyId: toCompanyId,
        roleId: toRoleId,
        action: `سجّل طلب «${from.name}» من «${to.name}»: «${title}»`,
        why: 'طلب بين شركتين — بيتنفّذ بعد قرار صاحب اللوحة بس.',
        touched: 'صندوق القرارات (سطر جديد) + سجل الطلبات',
        undoable: false,
      });

      return { request };
    });

    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, summary: summarize(doc) }, NO_STORE);
  }

  const id = String(body?.id || '');
  if (!id) return NextResponse.json({ error: 'id مطلوب' }, { status: 400, ...NO_STORE });

  if (action === 'request.reject') {
    const why = clean(body?.why, 600);
    if (!why) return NextResponse.json({ error: 'اكتب سبب الرفض' }, { status: 400, ...NO_STORE });
    const out = await mutateCompanies((doc) => {
      const r = doc.requests.find((x) => x.id === id);
      if (!r) throw new Error('الطلب مش موجود');
      if (r.status !== 'open') throw new Error('الطلب ده اتقرر خلاص');
      r.status = 'rejected';
      r.decidedAt = new Date().toISOString();
      r.decidedBy = 'user';
      r.why = why;
      const inbox = doc.inbox.find((i) => i.id === r.inboxId);
      if (inbox && inbox.status === 'open') {
        inbox.status = 'answered';
        inbox.answer = { text: 'مرفوض: ' + why, at: new Date().toISOString() };
      }
      const to = doc.companies.find((c) => c.id === r.toCompanyId);
      logDecision(doc, {
        actor: 'user',
        companyId: r.toCompanyId,
        roleId: r.toRoleId,
        action: `رفض طلب «${r.title}» على «${to?.name || 'شركة'}»`,
        why,
        touched: 'سجل الطلبات',
        undoable: false,
      });
      return { request: r };
    });
    return NextResponse.json({ ok: true, ...out }, NO_STORE);
  }

  if (action === 'request.accept') {
    const out = await mutateCompanies((doc) => {
      const r = doc.requests.find((x) => x.id === id);
      if (!r) throw new Error('الطلب مش موجود');
      if (r.status !== 'open') throw new Error('الطلب ده اتقرر خلاص');
      const { company: to, role } = findRole(doc, r.toCompanyId, r.toRoleId);
      if (!to || !role) throw new Error('الشركة أو الدور اللي هيستلم مش موجود');
      const from = doc.companies.find((c) => c.id === r.fromCompanyId);

      const breach = limitBreach(role, r.cost);
      if (breach) {
        r.why = breach;
        logDecision(doc, {
          actor: 'instinct',
          companyId: r.toCompanyId,
          roleId: r.toRoleId,
          action: `وقف تنفيذ طلب «${r.title}» عند حدود الدور`,
          why: breach,
          touched: 'سجل الطلبات (لسه مفتوح)',
          undoable: false,
        });
        return { blocked: breach, request: r };
      }

      const job: Job = {
        id: newId('job'),
        companyId: r.toCompanyId,
        roleId: r.toRoleId,
        title: r.title,
        brief: r.brief + (from ? `\n\n(طلب من «${from.name}».)` : ''),
        cost: r.cost,
        status: 'queued',
        createdAt: new Date().toISOString(),
      };
      doc.jobs.unshift(job);
      role.perf.jobs += 1;

      r.status = 'accepted';
      r.decidedAt = job.createdAt;
      r.decidedBy = 'user';
      r.jobId = job.id;
      const inbox = doc.inbox.find((i) => i.id === r.inboxId);
      if (inbox && inbox.status === 'open') {
        inbox.status = 'answered';
        inbox.answer = { text: 'أذنت — اتعملت شغلانة على ' + role.name, at: job.createdAt };
      }

      logEvent(doc, {
        actor: 'instinct',
        companyId: r.toCompanyId,
        roleId: r.toRoleId,
        jobId: job.id,
        kind: 'assign',
        text: `نفّذ طلب «${from?.name || 'شركة'}» على «${role.name}» في «${to.name}»: «${r.title}»`,
        why: 'صاحب اللوحة أذن على الطلب.',
      });
      logDecision(doc, {
        actor: 'user',
        companyId: r.toCompanyId,
        roleId: r.toRoleId,
        jobId: job.id,
        action: `أذن على طلب «${r.title}» من «${from?.name || 'شركة'}» ونفّذه على «${role.name}»`,
        why: 'قرار صاحب اللوحة من سجل الطلبات.',
        touched: 'طابور الدور + سجل الأداء + سجل الطلبات',
        undoable: false,
      });
      return { request: r, job };
    });
    if (out && (out as any).blocked) {
      return NextResponse.json({ blocked: true, reason: (out as any).blocked, request: (out as any).request }, { status: 409, ...NO_STORE });
    }
    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, summary: summarize(doc) }, NO_STORE);
  }

  return NextResponse.json({ error: 'إجراء مش معروف' }, { status: 400, ...NO_STORE });
}
