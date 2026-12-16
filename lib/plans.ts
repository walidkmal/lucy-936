/**
 * الخطط — جدول حالة حي لكل خطة بنعملها.
 *
 * القاعدة اللي اللوحة دي بتخدمها: أي خطة بنعملها يبقى ليها جدول جوه اللوحة،
 * سطر لكل بند، وحالته الحقيقية واحدة من تلاتة: اتبني / شغال عليه / على الورق،
 * ومعاها الإصدار اللي البند نزل فيه والتاريخ. الجدول ده هو مصدر الحقيقة الوحيد
 * لتنفيذ الخطة — مش الدوك ومش الشات، لأنهم بيفضلوا يقولوا حاجة والكود بيقول
 * حاجة تانية.
 *
 * مفيش حالة رابعة ومفيش نسبة مئوية: البند إما اتبني ونزل في إصدار، أو لسه
 * بيتعمل، أو لسه على الورق. «شبه خلص» مش حالة.
 */

export const PLAN_STATES = ['built', 'in_progress', 'paper'] as const;
export type PlanState = (typeof PLAN_STATES)[number];

export const PLAN_STATE_LABEL: Record<PlanState, string> = {
  built: 'اتبني',
  in_progress: 'شغال عليه',
  paper: 'على الورق',
};

/** ترتيب القراءة: اللي اتبني الأول، وبعده اللي شغال عليه، وبعده اللي على الورق. */
export const PLAN_STATE_ORDER: Record<PlanState, number> = { built: 0, in_progress: 1, paper: 2 };

export type PlanItem = {
  id: string;
  /** اسم البند زي ما هو مكتوب في الخطة */
  title: string;
  /** تفصيل قصير: شرط، أو اللي اتبني فعلًا، أو اللي ناقص */
  note?: string;
  /** مجموعة البند جوه الخطة (مرحلة، أو موجة) — البنود اللي بنفس المجموعة بتظهر تحت عنوان واحد */
  group?: string;
  state: PlanState;
  /** الإصدار اللي البند نزل فيه فعلًا (2.0.0) — فاضي لو لسه على الورق */
  version?: string;
  /** تاريخ النزول YYYY-MM-DD */
  date?: string;
  /** قرار مفتوح لسه محتاج كلمة من صاحب اللوحة قبل ما البند يتنفذ */
  decision?: string;
};

export type Plan = {
  id: string;
  name: string;
  /** سطر تحت اسم الخطة بيقول هي إيه — خصوصًا لو كانت وصف للوضع مش بنود شغل */
  note?: string;
  /** نسخة الخطة نفسها، مش نسخة اللوحة */
  version?: string;
  /** لينك الخطة الأصلية لو فيه (دوك/ملف) — للرجوع، مش مصدر حالة */
  source?: string;
  updatedAt: string;
  items: PlanItem[];
};

const clean = (v: unknown, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function isPlanState(v: unknown): v is PlanState {
  return typeof v === 'string' && (PLAN_STATES as readonly string[]).includes(v);
}

export function normalizeItem(raw: any): PlanItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = clean(raw.title, 240);
  if (!title) return null;
  const state: PlanState = isPlanState(raw.state) ? raw.state : 'paper';
  const item: PlanItem = {
    id: clean(raw.id, 60) || `it-${Math.random().toString(36).slice(2, 9)}`,
    title,
    state,
  };
  const note = clean(raw.note, 400);
  if (note) item.note = note;
  const group = clean(raw.group, 80);
  if (group) item.group = group;
  const version = clean(raw.version, 20);
  if (version) item.version = version;
  const date = clean(raw.date, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) item.date = date;
  const decision = clean(raw.decision, 300);
  if (decision) item.decision = decision;
  return item;
}

export function normalizePlan(raw: any): Plan | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = clean(raw.name, 120);
  if (!name) return null;
  const items = Array.isArray(raw.items) ? raw.items.map(normalizeItem).filter(Boolean) as PlanItem[] : [];
  const plan: Plan = {
    id: clean(raw.id, 60) || `plan-${Math.random().toString(36).slice(2, 9)}`,
    name,
    updatedAt: clean(raw.updatedAt, 40) || new Date().toISOString(),
    items,
  };
  const version = clean(raw.version, 20);
  if (version) plan.version = version;
  const note = clean(raw.note, 400);
  if (note) plan.note = note;
  const source = clean(raw.source, 500);
  if (/^https?:\/\//i.test(source)) plan.source = source;
  return plan;
}

export type PlanCounts = { total: number; built: number; inProgress: number; paper: number };

export function planCounts(plan: Plan | null | undefined): PlanCounts {
  const items = plan?.items || [];
  return {
    total: items.length,
    built: items.filter((i) => i.state === 'built').length,
    inProgress: items.filter((i) => i.state === 'in_progress').length,
    paper: items.filter((i) => i.state === 'paper').length,
  };
}

export function allCounts(plans: Plan[]): PlanCounts {
  const out: PlanCounts = { total: 0, built: 0, inProgress: 0, paper: 0 };
  for (const p of plans) {
    const c = planCounts(p);
    out.total += c.total;
    out.built += c.built;
    out.inProgress += c.inProgress;
    out.paper += c.paper;
  }
  return out;
}

/** البنود بترتيب القراءة: اتبني، شغال عليه، على الورق — والترتيب الأصلي جوه كل حالة. */
export function sortedItems(plan: Plan): PlanItem[] {
  return [...(plan.items || [])].sort((a, b) => PLAN_STATE_ORDER[a.state] - PLAN_STATE_ORDER[b.state]);
}
