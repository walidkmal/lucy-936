import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, apiKeyRole, sessionValid } from '@/lib/auth';
import { loadState, updateBoard } from '@/lib/store';
import { emptyRules, needsSeed, newRuleId, normalizeRules, seedRules, type RulesDoc } from '@/lib/rules';

export const dynamic = 'force-dynamic';

/**
 * قواعد الإنستنكت.
 *
 * GET  — البنود وحالتها وآخر مرة صاحب اللوحة راجعها. أول قراءة على لوحة
 *        مفيهاش قواعد بتزرع البنود اللي بتتشحن مع اللوحة مرة واحدة.
 * POST — تعديل بند، إضافة بند، وقف/تشغيل بند، مسح بند من عند صاحب اللوحة،
 *        أو تسجيل «راجعتها». كل تعديل بيتسجل بتاريخه.
 *
 * الحماية: جلسة صاحب اللوحة أو مفتاح الـAPI (عشان الإنستنكت يقدر يقرا
 * البنود ويحفظ تعديلات صاحب اللوحة من غير ما يفتح متصفح).
 */

const NO_STORE = { headers: { 'cache-control': 'no-store' } };

async function authed(req: Request): Promise<boolean> {
  if (apiKeyRole(req.headers.get('x-api-key'))) return true;
  const jar = await cookies();
  return sessionValid(jar.get(SESSION_COOKIE)?.value);
}

async function readRules(): Promise<RulesDoc> {
  const stored = await loadState();
  const current = normalizeRules((stored as any)?.rules);
  if (needsSeed((stored as any)?.rules)) {
    const seeded = emptyRules();
    const written = await updateBoard((b: any) => {
      b.rules = seeded;
      b.rulesSeeded = true;
    });
    return normalizeRules((written as any)?.rules);
  }
  return current;
}

export async function GET(req: Request) {
  if (!(await authed(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const rules = await readRules();
  return NextResponse.json({ rules }, NO_STORE);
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
  const now = new Date().toISOString();

  if (action === 'rules.ack') {
    const written = await updateBoard((b: any) => {
      const doc = normalizeRules(b.rules);
      doc.ackAt = now;
      doc.updatedAt = now;
      b.rules = doc;
      b.rulesSeeded = true;
    });
    return NextResponse.json({ ok: true, rules: normalizeRules((written as any)?.rules) }, NO_STORE);
  }

  if (action === 'rule.add') {
    const text = String(body?.text || '').trim();
    const title = String(body?.title || '').trim() || 'قاعدة من عندك';
    if (!text) return NextResponse.json({ error: 'نص القاعدة مطلوب' }, { status: 400, ...NO_STORE });
    const written = await updateBoard((b: any) => {
      const doc = normalizeRules(b.rules);
      doc.items.push({ id: newRuleId(), title, text, active: true, source: 'user', addedAt: now });
      doc.updatedAt = now;
      b.rules = doc;
      b.rulesSeeded = true;
    });
    return NextResponse.json({ ok: true, rules: normalizeRules((written as any)?.rules) }, NO_STORE);
  }

  const id = String(body?.id || '');
  if (!id) return NextResponse.json({ error: 'id مطلوب' }, { status: 400, ...NO_STORE });

  if (action === 'rule.edit' || action === 'rule.toggle' || action === 'rule.remove') {
    let missing = false;
    const written = await updateBoard((b: any) => {
      const doc = normalizeRules(b.rules);
      const at = doc.items.findIndex((r) => r.id === id);
      if (at < 0) {
        missing = true;
        return;
      }
      if (action === 'rule.remove') {
        if (doc.items[at].source !== 'user') return; // بنود اللوحة بتتوقف مش بتتمسح
        doc.items.splice(at, 1);
      } else if (action === 'rule.toggle') {
        doc.items[at].active = Boolean(body?.active);
      } else {
        if (typeof body?.text === 'string') doc.items[at].text = String(body.text).trim();
        if (typeof body?.title === 'string') doc.items[at].title = String(body.title).trim();
        doc.items[at].editedAt = now;
      }
      doc.updatedAt = now;
      b.rules = doc;
      b.rulesSeeded = true;
    });
    if (missing) return NextResponse.json({ error: 'القاعدة مش موجودة' }, { status: 404, ...NO_STORE });
    return NextResponse.json({ ok: true, rules: normalizeRules((written as any)?.rules) }, NO_STORE);
  }

  if (action === 'rules.reseed') {
    const written = await updateBoard((b: any) => {
      const doc = normalizeRules(b.rules);
      const have = new Set(doc.items.map((r) => r.id));
      for (const r of seedRules()) if (!have.has(r.id)) doc.items.push(r);
      doc.updatedAt = now;
      b.rules = doc;
      b.rulesSeeded = true;
    });
    return NextResponse.json({ ok: true, rules: normalizeRules((written as any)?.rules) }, NO_STORE);
  }

  return NextResponse.json({ error: 'إجراء مش معروف' }, { status: 400, ...NO_STORE });
}
