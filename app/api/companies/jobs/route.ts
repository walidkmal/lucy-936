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
  type Job,
} from '@/lib/companies';

export const dynamic = 'force-dynamic';

/**
 * الشغلانيات — المسار الكامل: شركة ← دور ← مهمة ← تقرير.
 *
 * job.create  — التوزيع. قبل ما الشغلانة تتسجل، سقف الدور بيتنفّذ على السيرفر:
 *               لو التكلفة المقدّرة أعدت السقف، الشغلانة ما بتتعملش، وبتتحوّل
 *               لسطر واحد في صندوق القرارات، والقرار يرجع لصاحب اللوحة.
 * job.deliver — اللي رجع من الدور.
 * job.review  — مراجعة الـCOO: اتقبل ولا اترفض وليه، وبتتحدّث سجلات الأداء.
 *
 * الحماية: جلسة صاحب اللوحة أو مفتاح اللوحة (x-api-key).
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
  const companyId = new URL(req.url).searchParams.get('companyId');
  const jobs = companyId ? doc.jobs.filter((j) => j.companyId === companyId) : doc.jobs;
  return NextResponse.json({ jobs, summary: summarize(doc) }, NO_STORE);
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

  if (action === 'job.create') {
    const companyId = String(body?.companyId || '');
    const roleId = String(body?.roleId || '');
    const title = clean(body?.title, 160);
    const brief = clean(body?.brief, 4000);
    const cost = cleanCost(body?.cost);

    if (!title) return NextResponse.json({ error: 'عنوان الشغلانة مطلوب' }, { status: 400, ...NO_STORE });

    // محاكاة: بتتسجل كشغلانة معلّمة ومابتلمسش حد — مفيش سقف بيتنفّذ لأن
    // مفيش صرف أصلًا، ومفيش عدّاد أداء بيتحرك.
    const simulate = Boolean(body?.simulate);

    // سقف الصرف بيتنفّذ قبل أي كتابة، والنتيجة بتتسجل في صندوق القرارات.
    const blocked = simulate ? null : await mutateCompanies((doc) => {
      const { company, role } = findRole(doc, companyId, roleId);
      if (!company) throw new Error('الشركة مش موجودة');
      if (!role) throw new Error('الدور مش موجود');
      const breach = limitBreach(role, cost);
      if (!breach) return null;
      const inbox = raiseInbox(doc, {
        kind: 'limit',
        companyId,
        roleId,
        question: `شغلانة «${title}» على «${role.name}» في «${company.name}»: ${breach} أأذن؟`,
      });
      logDecision(doc, {
        actor: 'instinct',
        companyId,
        roleId,
        action: `وقف شغلانة «${title}» قبل ما تبدأ`,
        why: breach,
        touched: 'صندوق القرارات (سطر جديد)',
        undoable: false,
      });
      return { reason: breach, inbox };
    });

    if (blocked) {
      return NextResponse.json({ blocked: true, ...blocked }, { status: 409, ...NO_STORE });
    }

    const job = await mutateCompanies((doc) => {
      const { company, role } = findRole(doc, companyId, roleId);
      if (!company || !role) throw new Error('الشركة أو الدور مش موجود');
      const next: Job = {
        id: newId('job'),
        companyId,
        roleId,
        title,
        brief,
        cost,
        status: 'queued',
        createdAt: new Date().toISOString(),
        ...(simulate ? { simulated: true } : {}),
      };
      doc.jobs.unshift(next);
      if (!simulate) role.perf.jobs += 1;
      if (simulate) {
        logEvent(doc, {
          actor: 'instinct',
          companyId,
          roleId,
          jobId: next.id,
          kind: 'assign',
          text: `جرّب شغلانة «${title}» على «${role.name}» في «${company.name}» (محاكاة)`,
          why: 'محاكاة — ما اتنفّذش وملمسش أي حاجة حقيقية.',
        });
      }
      const dec = logDecision(doc, {
        actor: 'instinct',
        companyId,
        roleId,
        jobId: next.id,
        action: simulate
          ? `جرّب شغلانة «${title}» على «${role.name}» في وضع محاكاة`
          : `وزّع شغلانة «${title}» على «${role.name}» في «${company.name}»`,
        why: clean(body?.why, 600) || (simulate ? 'محاكاة من الـCOO: النتيجة تتشاف قبل التنفيذ.' : 'توزيع من الـCOO حسب الدور.'),
        touched: simulate ? 'طابور المحاكاة (مش سجل الأداء)' : 'طابور الدور + سجل الأداء',
        undoable: true,
      });
      return { job: next, decisionId: dec.id };
    });

    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...job, doc, summary: summarize(doc) }, NO_STORE);
  }

  if (action === 'job.deliver') {
    const jobId = String(body?.jobId || '');
    const report = clean(body?.report, 8000);
    if (!report) return NextResponse.json({ error: 'التقرير فاضي' }, { status: 400, ...NO_STORE });

    const out = await mutateCompanies((doc) => {
      const job = doc.jobs.find((j) => j.id === jobId);
      if (!job) throw new Error('الشغلانة مش موجودة');
      if (job.status !== 'queued') throw new Error('الشغلانة دي اتسلّمت أو اتقفلت خلاص');
      job.status = 'delivered';
      job.report = report;
      job.deliveredAt = new Date().toISOString();
      const { role } = findRole(doc, job.companyId, job.roleId);
      logEvent(doc, {
        actor: 'instinct',
        companyId: job.companyId,
        roleId: job.roleId,
        jobId: job.id,
        kind: 'deliver',
        text: `سلّم «${role?.name || 'دور'}» شغلانة «${job.title}»`,
        why: report.slice(0, 200),
      });
      return { job };
    });
    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, doc, summary: summarize(doc) }, NO_STORE);
  }

  if (action === 'job.promote') {
    const jobId = String(body?.jobId || '');
    const out = await mutateCompanies((doc) => {
      const sim = doc.jobs.find((j) => j.id === jobId);
      if (!sim) throw new Error('الشغلانة مش موجودة');
      if (!sim.simulated) throw new Error('الشغلانة دي مش محاكاة');
      if (sim.promotedTo) throw new Error('المحاكاة دي اتحوّلت لشغلانة حقيقية خلاص');
      const { company, role } = findRole(doc, sim.companyId, sim.roleId);
      if (!company || !role) throw new Error('الشركة أو الدور مش موجود');
      const breach = limitBreach(role, sim.cost);
      if (breach) {
        raiseInbox(doc, {
          kind: 'limit',
          companyId: sim.companyId,
          roleId: sim.roleId,
          question: `تنفيذ شغلانة «${sim.title}» بعد المحاكاة على «${role.name}» في «${company.name}»: ${breach} أأذن؟`,
        });
        logDecision(doc, {
          actor: 'instinct',
          companyId: sim.companyId,
          roleId: sim.roleId,
          jobId: sim.id,
          action: `وقف تنفيذ شغلانة «${sim.title}» بعد المحاكاة`,
          why: breach,
          touched: 'صندوق القرارات (سطر جديد)',
          undoable: false,
        });
        return { blocked: breach };
      }
      const real: Job = {
        id: newId('job'),
        companyId: sim.companyId,
        roleId: sim.roleId,
        title: sim.title,
        brief: sim.brief,
        cost: sim.cost,
        status: 'queued',
        createdAt: new Date().toISOString(),
      };
      doc.jobs.unshift(real);
      role.perf.jobs += 1;
      sim.promotedTo = real.id;
      logDecision(doc, {
        actor: 'user',
        companyId: sim.companyId,
        roleId: sim.roleId,
        jobId: real.id,
        action: `نفّذ شغلانة «${sim.title}» بعد ما شاف المحاكاة`,
        why: clean(body?.why, 600) || 'صاحب اللوحة شاف نتيجة المحاكاة وطلب التنفيذ.',
        touched: 'طابور الدور + سجل الأداء',
        undoable: false,
      });
      return { job: real, from: sim.id };
    });
    if (out && (out as any).blocked) {
      return NextResponse.json({ blocked: true, reason: (out as any).blocked }, { status: 409, ...NO_STORE });
    }
    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, doc, summary: summarize(doc) }, NO_STORE);
  }

  if (action === 'job.review') {
    const jobId = String(body?.jobId || '');
    const verdict = body?.verdict === 'accepted' ? 'accepted' : body?.verdict === 'rejected' ? 'rejected' : null;
    const why = clean(body?.why, 600);
    if (!verdict) return NextResponse.json({ error: 'المراجعة لازم تكون اتقبل أو اترفض' }, { status: 400, ...NO_STORE });
    if (!why) return NextResponse.json({ error: 'اكتب سبب المراجعة' }, { status: 400, ...NO_STORE });

    const out = await mutateCompanies((doc) => {
      const job = doc.jobs.find((j) => j.id === jobId);
      if (!job) throw new Error('الشغلانة مش موجودة');
      if (job.status !== 'delivered') throw new Error('ما ينفعش تراجع شغلانة ما اتسلّمتش');
      const { company, role } = findRole(doc, job.companyId, job.roleId);
      job.status = verdict;
      job.review = { verdict, why, at: new Date().toISOString() };
      if (role && !job.simulated) {
        if (verdict === 'accepted') role.perf.accepted += 1;
        else role.perf.rejected += 1;
      }
      logDecision(doc, {
        actor: 'instinct',
        companyId: job.companyId,
        roleId: job.roleId,
        jobId: job.id,
        action: `${verdict === 'accepted' ? 'قبل' : 'رفض'} شغلانة «${job.title}» من «${role?.name || 'دور'}»`,
        why,
        touched: `سجل أداء ${role?.name || 'الدور'}`,
        undoable: false,
      });
      return { job, company: company?.name || '' };
    });
    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...out, doc, summary: summarize(doc) }, NO_STORE);
  }

  return NextResponse.json({ error: `إجراء مش معروف: ${action}` }, { status: 400, ...NO_STORE });
}
