import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, apiKeyRole, sessionValid } from '@/lib/auth';
import { loadState, updateBoard } from '@/lib/store';
import { isPlanState, normalizePlan, type Plan, type PlanState } from '@/lib/plans';
import { seedPlans } from '@/lib/plans-seed';

export const dynamic = 'force-dynamic';

/**
 * جدول حالة الخطط.
 *
 * GET  — كل الخطط ببنودها. أول قراءة على لوحة مفيهاش جدول بتزرع الجدول من
 *        lib/plans-seed.ts مرة واحدة، وبتعلّم عليه، فلو صاحب اللوحة مسح خطة
 *        مش بترجع لوحدها.
 * POST — الكتابة. صاحب اللوحة بجلسته، أو إنستنكت بمفتاح الـAPI. شكلين:
 *        { plan }                        خطة كاملة (upsert بالـ id)
 *        { planId, itemId, state, ... }  تعديل سطر واحد — ده اللي بيستخدمه
 *                                        إنستنكت مع كل إصدار
 *
 * مفيش كتابة من غير واحد من الاتنين، ومفيش حالة غير التلاتة المعروفة.
 */

async function authed(req: Request): Promise<boolean> {
  if (apiKeyRole(req.headers.get('x-api-key'))) return true;
  const jar = await cookies();
  return sessionValid(jar.get(SESSION_COOKIE)?.value);
}

async function readPlans(): Promise<Plan[]> {
  const stored = await loadState();
  if (stored && stored.plans === undefined && !stored.plansSeeded) {
    const seeded = seedPlans();
    const written = await updateBoard((b) => {
      b.plans = seeded;
      b.plansSeeded = true;
    });
    return Array.isArray(written?.plans) ? written.plans : seeded;
  }
  return Array.isArray(stored?.plans) ? stored.plans : [];
}

export async function GET(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const plans = await readPlans();
  return NextResponse.json({ plans });
}

export async function POST(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }

  // خطة كاملة
  if (body?.plan) {
    const plan = normalizePlan(body.plan);
    if (!plan) return NextResponse.json({ error: 'bad plan' }, { status: 400 });
    plan.updatedAt = new Date().toISOString();
    const next = await updateBoard((b) => {
      const list: Plan[] = Array.isArray(b.plans) ? b.plans : [];
      const at = list.findIndex((p) => p.id === plan.id);
      if (at >= 0) list[at] = plan;
      else list.push(plan);
      b.plans = list;
      b.plansSeeded = true;
    });
    return NextResponse.json({ ok: true, plans: next?.plans ?? [] });
  }

  // سطر واحد — الشكل اللي بيتستخدم مع كل إصدار
  const planId = String(body?.planId || '').trim();
  const itemId = String(body?.itemId || '').trim();
  if (!planId || !itemId) return NextResponse.json({ error: 'need planId and itemId' }, { status: 400 });

  if (body.state !== undefined && !isPlanState(body.state)) {
    return NextResponse.json({ error: 'bad state' }, { status: 400 });
  }

  let patched = false;
  const next = await updateBoard((b) => {
    const list: Plan[] = Array.isArray(b.plans) ? b.plans : [];
    const plan = list.find((p) => p.id === planId);
    if (!plan) return;
    const item = (plan.items || []).find((i) => i.id === itemId);
    if (!item) return;
    if (body.state !== undefined) item.state = body.state as PlanState;
    if (body.title !== undefined) item.title = String(body.title).replace(/\s+/g, ' ').trim().slice(0, 240) || item.title;
    if (body.note !== undefined) item.note = String(body.note).replace(/\s+/g, ' ').trim().slice(0, 400) || undefined;
    if (body.version !== undefined) item.version = String(body.version).trim().slice(0, 20) || undefined;
    if (body.date !== undefined) {
      const d = String(body.date).trim().slice(0, 10);
      item.date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined;
    }
    if (body.group !== undefined) item.group = String(body.group).replace(/\s+/g, ' ').trim().slice(0, 80) || undefined;
    if (body.decision !== undefined) item.decision = String(body.decision).replace(/\s+/g, ' ').trim().slice(0, 300) || undefined;
    // اتبني من غير إصدار مكتوب مش حالة كاملة: بنسيب الإصدار فاضي وبنقول كده في الواجهة
    plan.updatedAt = new Date().toISOString();
    b.plans = list;
    b.plansSeeded = true;
    patched = true;
  });
  if (!patched) return NextResponse.json({ error: 'no such plan or item' }, { status: 404 });
  return NextResponse.json({ ok: true, plans: next?.plans ?? [] });
}
