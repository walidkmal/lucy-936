import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, checkApiKey, sessionValid } from '@/lib/auth';
import {
  clean,
  cleanCost,
  cleanList,
  logDecision,
  logEvent,
  findRole,
  mutateCompanies,
  newId,
  raiseInbox,
  readCompanies,
  summarize,
  type Company,
  type Role,
} from '@/lib/companies';

export const dynamic = 'force-dynamic';

/**
 * الشركات والأدوار.
 *
 * GET  — الحالة الكاملة للوحة (شركات، أدوار، شغلانيات، قرارات، صندوق قرارات).
 * POST — كل التعديلات. كل حاجة المستخدم بيدخلها بتوصل هنا نص نضيف، ومفيش
 *        أي قيمة افتراضية ولا بيانات جاهزة.
 *
 * الحماية: جلسة صاحب اللوحة، أو مفتاح اللوحة (x-api-key) عشان إنستنكت
 * يقدر يشتغل كـCOO من غير ما يفتح متصفح.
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
  return NextResponse.json({ doc, summary: summarize(doc) }, NO_STORE);
}

function emptyRole(name: string, instructions: string, limits: any): Role {
  return {
    id: newId('role'),
    name,
    instructions,
    memory: [],
    limits: {
      spend: cleanCost(limits?.spend),
      canMessage: cleanList(limits?.canMessage),
      accounts: cleanList(limits?.accounts),
    },
    perf: { jobs: 0, accepted: 0, rejected: 0 },
    createdAt: new Date().toISOString(),
  };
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

  try {
    const result = await mutateCompanies((doc) => {
      if (action === 'company.create') {
        const name = clean(body?.name, 80);
        if (!name) throw new Error('اسم الشركة مطلوب');
        const exists = doc.companies.some((c) => c.name.trim() === name);
        if (exists) throw new Error('فيه شركة بالاسم ده بالفعل');
        const company: Company = {
          id: newId('co'),
          name,
          note: clean(body?.note, 600),
          roles: [],
          createdAt: new Date().toISOString(),
        };
        doc.companies.unshift(company);
        logDecision(doc, {
          actor: 'user',
          companyId: company.id,
          action: `أنشأ شركة «${company.name}»`,
          why: 'المستخدم أنشأ الشركة بنفسه من تاب الشركات.',
          touched: 'الشركات',
          undoable: false,
        });
        return { company };
      }

      if (action === 'company.update') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        if (!c) throw new Error('الشركة مش موجودة');
        if (typeof body?.name === 'string') {
          const name = clean(body.name, 80);
          if (!name) throw new Error('اسم الشركة مايصحّش يكون فاضي');
          c.name = name;
        }
        if (typeof body?.note === 'string') c.note = clean(body.note, 600);
        return { company: c };
      }

      if (action === 'company.archive') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        if (!c) throw new Error('الشركة مش موجودة');
        c.archived = Boolean(body?.archived);
        logDecision(doc, {
          actor: 'user',
          companyId: c.id,
          action: `${c.archived ? 'أرشف' : 'رجّع'} شركة «${c.name}»`,
          why: 'قرار صاحب اللوحة من تاب الشركات.',
          touched: 'الشركات',
          undoable: false,
        });
        return { company: c };
      }

      if (action === 'company.purge') {
        const id = String(body?.companyId || '');
        const c = doc.companies.find((x) => x.id === id);
        if (!c) throw new Error('الشركة مش موجودة');
        // مسح كامل: الشركة وأدوارها وشغلانياتها وصندوق قراراتها وسجل قراراتها.
        // ده الطريق الوحيد اللي بيمسح تاريخ، وبيحصل بإيد صاحب اللوحة بس.
        doc.companies = doc.companies.filter((x) => x.id !== id);
        doc.jobs = doc.jobs.filter((j) => j.companyId !== id);
        doc.inbox = doc.inbox.filter((i) => i.companyId !== id);
        doc.decisions = doc.decisions.filter((d) => d.companyId !== id);
        return { purged: id };
      }

      if (action === 'role.add') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        if (!c) throw new Error('الشركة مش موجودة');
        const name = clean(body?.name, 60);
        if (!name) throw new Error('اسم الدور مطلوب');
        if (c.roles.some((r) => r.name.trim() === name)) throw new Error('فيه دور بالاسم ده في الشركة');
        const role = emptyRole(name, clean(body?.instructions, 4000), body?.limits);
        c.roles.push(role);
        logDecision(doc, {
          actor: 'user',
          companyId: c.id,
          roleId: role.id,
          action: `وظّف دور «${role.name}» في «${c.name}»`,
          why: 'قرار صاحب اللوحة.',
          touched: 'الشركات ← الأدوار',
          undoable: false,
        });
        return { role };
      }

      if (action === 'role.update') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        const r = c?.roles.find((x) => x.id === String(body?.roleId || ''));
        if (!c || !r) throw new Error('الدور مش موجود');
        if (typeof body?.name === 'string') {
          const name = clean(body.name, 60);
          if (!name) throw new Error('اسم الدور مايصحّش يكون فاضي');
          r.name = name;
        }
        if (typeof body?.instructions === 'string') r.instructions = clean(body.instructions, 4000);
        if (body?.limits && typeof body.limits === 'object') {
          if ('spend' in body.limits) r.limits.spend = cleanCost(body.limits.spend);
          if ('canMessage' in body.limits) r.limits.canMessage = cleanList(body.limits.canMessage);
          if ('accounts' in body.limits) r.limits.accounts = cleanList(body.limits.accounts);
          logDecision(doc, {
            actor: 'user',
            companyId: c.id,
            roleId: r.id,
            action: `عدّل حدود الدور «${r.name}»`,
            why: 'قرار صاحب اللوحة.',
            touched: `سقف الصرف: ${r.limits.spend ?? 'مفيش'} · جهات: ${r.limits.canMessage.length} · حسابات: ${r.limits.accounts.length}`,
            undoable: false,
          });
        }
        return { role: r };
      }

      if (action === 'role.archive') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        const r = c?.roles.find((x) => x.id === String(body?.roleId || ''));
        if (!c || !r) throw new Error('الدور مش موجود');
        r.archived = Boolean(body?.archived);
        // الفصل بيقفل الدور — تاريخه وشغلانياته القديمة بتفضل زي ما هي.
        logDecision(doc, {
          actor: 'user',
          companyId: c.id,
          roleId: r.id,
          action: `${r.archived ? 'فصل' : 'رجّع'} الدور «${r.name}»`,
          why: 'قرار صاحب اللوحة. الفصل بيقفل الدور وبيحفظ تاريخه.',
          touched: 'الشركات ← الأدوار',
          undoable: false,
        });
        return { role: r };
      }

      if (action === 'role.eval') {
        const { role } = findRole(doc, String(body?.companyId || ''), String(body?.roleId || ''));
        if (!role) throw new Error('الدور مش موجود');
        const text = clean(body?.text, 800);
        if (!text) throw new Error('اكتب التقييم الأول');
        role.evals = role.evals || [];
        role.evals.push({ id: newId('eval'), text, at: new Date().toISOString() });
        logEvent(doc, {
          actor: 'user',
          companyId: String(body?.companyId || ''),
          roleId: role.id,
          kind: 'memory',
          text: `كتب تقييم على دور «${role.name}»`,
          why: text.slice(0, 200),
        });
        return { role };
      }

      if (action === 'role.memory.add') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        const r = c?.roles.find((x) => x.id === String(body?.roleId || ''));
        if (!c || !r) throw new Error('الدور مش موجود');
        const text = clean(body?.text, 600);
        if (!text) throw new Error('اكتب الحاجة اللي عايز الدور يفتكرها');
        const mem = { id: newId('mem'), text, at: new Date().toISOString() };
        r.memory.unshift(mem);
        if (r.memory.length > 200) r.memory.length = 200;
        const dec = logDecision(doc, {
          actor: 'user',
          companyId: c.id,
          roleId: r.id,
          action: `أضاف لذاكرة «${r.name}»: ${text.slice(0, 80)}`,
          why: 'قرار صاحب اللوحة.',
          touched: 'الشركات ← ذاكرة الدور',
          undoable: true,
        });
        return { memory: mem, decisionId: dec.id };
      }

      if (action === 'role.memory.remove') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        const r = c?.roles.find((x) => x.id === String(body?.roleId || ''));
        if (!c || !r) throw new Error('الدور مش موجود');
        const memId = String(body?.memoryId || '');
        const before = r.memory.length;
        const gone = r.memory.find((m) => m.id === memId);
        r.memory = r.memory.filter((m) => m.id !== memId);
        if (r.memory.length === before) throw new Error('الحاجة مش موجودة في الذاكرة');
        // الشيل بيتسجل في سجل القرارات زي أي لمسة على اللوحة، والنص بيفضل في السطر.
        logDecision(doc, {
          actor: 'user',
          companyId: c.id,
          roleId: r.id,
          action: `شال من ذاكرة «${r.name}»: ${(gone?.text || '').slice(0, 80)}`,
          why: 'قرار صاحب اللوحة.',
          touched: 'الشركات ← ذاكرة الدور',
          undoable: false,
        });
        return { removed: memId };
      }

      if (action === 'inbox.raise') {
        const c = doc.companies.find((x) => x.id === String(body?.companyId || ''));
        const r = c?.roles.find((x) => x.id === String(body?.roleId || ''));
        const question = clean(body?.question, 400);
        if (!question) throw new Error('اكتب السؤال');
        const item = raiseInbox(doc, {
          kind: (['approval', 'limit', 'question'].includes(String(body?.kind)) ? body.kind : 'question') as any,
          companyId: c?.id,
          roleId: r?.id,
          question,
        });
        return { inbox: item };
      }

      throw new Error(`إجراء مش معروف: ${action}`);
    });

    const doc = await readCompanies();
    return NextResponse.json({ ok: true, ...result, doc, summary: summarize(doc) }, NO_STORE);
  } catch (err: any) {
    return NextResponse.json({ error: String(err?.message || err) }, { status: 400, ...NO_STORE });
  }
}
