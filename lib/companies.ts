import { randomBytes } from 'node:crypto';
import { readBlob, writeBlob } from './store';
import { forceDocMongo, loadDocMongo, mongoMode } from './store-mongo';

/**
 * الشركات والأدوار — المرحلة الأولى من v2.
 *
 * الفكرة: الشركة وعاء فيه أدوار. الدور له تعليماته، وشريحة ذاكرة خاصة بيه،
 * وطابور مهام، وسجل أداء. إنستنكت صاحب اللوحة هو الـCOO: بيوزّع الشغل،
 * بيراجع اللي رجع، ويسجّل قراره. وكل شغلانة بتحمل مسار كامل:
 * شركة ← دور ← مهمة ← تقرير.
 *
 * اللي مش موجود هنا (مهم): الدور مش وكيل بحساب خاص. ده وصف شغل بيشغّله
 * إنستنكت صاحب اللوحة نفسه.
 *
 * قواعد ثابتة:
 * - مفيش بيانات جاهزة ولا أمثلة: الشركات والأدوار كلها بيد المستخدم.
 * - الحدود (سقف الصرف، مين يبعت لمين، الحسابات) بتتنفّذ على السيرفر:
 *   أي شغلانة تعدّي السقف ما بتشتغلش، وبتروح لصندوق القرارات.
 * - الفصل بيقفل الدور ولا يمسح تاريخه.
 * - سجل القرارات ما بيتمسحش إلا لو المستخدم بنفسه مسح الشركة كلها.
 */

const KEY = 'board/companies.json';
const DOC = 'companies';

export type RoleLimits = {
  /** سقف صرف بالجنيه للشغلانة الواحدة. null = مفيش سقف محدد. */
  spend: number | null;
  /** جهات مسموح للدور يبعت لها. فاضية = مفيش قيود مسجّلة. */
  canMessage: string[];
  /** حسابات مسموح للدور يلمسها. فاضية = مفيش قيود مسجّلة. */
  accounts: string[];
};

export type RoleMemory = { id: string; text: string; at: string };

export type Role = {
  id: string;
  name: string;
  /** تعليمات الدور: بيعمل إيه، وبأي أسلوب، وإيه اللي مش من شغله. */
  instructions: string;
  memory: RoleMemory[];
  limits: RoleLimits;
  perf: { jobs: number; accepted: number; rejected: number };
  /** تقييمات صاحب اللوحة المكتوبة على الدور — مش حساب اللوحة. */
  evals?: { id: string; text: string; at: string }[];
  archived?: boolean;
  createdAt: string;
};

export type Company = {
  id: string;
  name: string;
  note: string;
  roles: Role[];
  archived?: boolean;
  createdAt: string;
};

export type JobStatus = 'queued' | 'delivered' | 'accepted' | 'rejected';

export type Job = {
  id: string;
  companyId: string;
  roleId: string;
  title: string;
  brief: string;
  /** تكلفة مقدّرة للشغلانة — بتتقارن بسقف الدور قبل ما تشتغل. */
  cost: number | null;
  status: JobStatus;
  createdAt: string;
  deliveredAt?: string;
  report?: string;
  review?: { verdict: 'accepted' | 'rejected'; why: string; at: string };
  /**
   * محاكاة: الشغلانة دي اتجرّبت وما اتنفّذتش. مابتتحسبش في الطابور ولا في
   * سجل الأداء ولا في أي عدّاد على اللوحة، ومالهاش أي أثر بره اللوحة.
   */
  simulated?: boolean;
  /** لو المحاكاة اتحوّلت لشغلانة حقيقية: رقم الشغلانة الحقيقية. */
  promotedTo?: string;
};

export type Decision = {
  id: string;
  at: string;
  actor: 'instinct' | 'user';
  companyId?: string;
  roleId?: string;
  jobId?: string;
  /** عمل إيه */
  action: string;
  /** ليه */
  why: string;
  /** لمس إيه */
  touched: string;
  /** قابل للتراجع؟ القرار اللي بعت أو صرف مايتعملهوش تراجع. */
  undoable: boolean;
  undoneAt?: string;
};

export type InboxItem = {
  id: string;
  at: string;
  kind: 'approval' | 'limit' | 'question';
  companyId?: string;
  roleId?: string;
  jobId?: string;
  question: string;
  status: 'open' | 'answered';
  answer?: { text: string; at: string };
};

/**
 * العرض الحي (المرحلة ٢): كل حاجة بتحصل على اللوحة بتتسجل لحظة حدوثها،
 * بسطر واحد لكل حدث — توزيع، تسليم، مراجعة، قرار، حدود، ذكرى، توظيف، فصل، صندوق.
 * نفس السجل اللي بيتعرض في feed كل دور.
 */
export type LiveKind =
  | 'assign'
  | 'deliver'
  | 'review'
  | 'decision'
  | 'limits'
  | 'memory'
  | 'hire'
  | 'fire'
  | 'inbox'
  | 'inbox-answer'
  | 'company'
  | 'request';

export type LiveEvent = {
  id: string;
  at: string;
  actor: 'instinct' | 'user';
  companyId?: string;
  roleId?: string;
  jobId?: string;
  kind: LiveKind;
  text: string;
  why?: string;
};

export type RoleLiveState = 'paused' | 'waiting' | 'working' | 'reviewing' | 'idle';

/**
 * طلب بين شركتين: شركة (بدور) بتطلب شغلة من شركة تانية (بدور)، والطلب ما
 * بيتنفّذش لوحده — بيقف في صندوق القرارات لحد ما صاحب اللوحة يقول أأذن،
 * وبعدها بس الشغلانة بتتعمل على الدور اللي هيستلمها بحدوده هو.
 */
export type RequestStatus = 'open' | 'accepted' | 'rejected';

export type InterRequest = {
  id: string;
  fromCompanyId: string;
  fromRoleId?: string;
  toCompanyId: string;
  toRoleId: string;
  title: string;
  brief: string;
  cost: number | null;
  status: RequestStatus;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: 'user' | 'instinct';
  why?: string;
  jobId?: string;
  inboxId?: string;
};

export type CompaniesDoc = {
  companies: Company[];
  jobs: Job[];
  decisions: Decision[];
  inbox: InboxItem[];
  events: LiveEvent[];
  requests: InterRequest[];
  updatedAt: string;
};

const EMPTY: CompaniesDoc = { companies: [], jobs: [], decisions: [], inbox: [], events: [], requests: [], updatedAt: '' };

export function newId(prefix: string): string {
  return `${prefix}-${randomBytes(6).toString('hex')}`;
}

export async function readCompanies(): Promise<CompaniesDoc> {
  try {
    if (mongoMode()) {
      const doc = await loadDocMongo(DOC);
      const state = (doc?.state as CompaniesDoc) || null;
      return state ? normalize(state) : { ...EMPTY };
    }
    const blob = await readBlob<CompaniesDoc>(KEY);
    return blob ? normalize(blob) : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export async function writeCompanies(next: CompaniesDoc): Promise<void> {
  next.updatedAt = new Date().toISOString();
  if (mongoMode()) {
    await forceDocMongo(DOC, next);
    return;
  }
  await writeBlob(KEY, next);
}

function normalize(d: any): CompaniesDoc {
  return {
    companies: Array.isArray(d?.companies) ? d.companies : [],
    jobs: Array.isArray(d?.jobs) ? d.jobs : [],
    decisions: Array.isArray(d?.decisions) ? d.decisions : [],
    inbox: Array.isArray(d?.inbox) ? d.inbox : [],
    events: Array.isArray(d?.events) ? d.events : [],
    requests: Array.isArray(d?.requests) ? d.requests : [],
    updatedAt: String(d?.updatedAt || ''),
  };
}

/** قراءة + تعديل + كتابة، بأمان من التزامن البسيط. */
export async function mutateCompanies<T>(fn: (doc: CompaniesDoc) => T): Promise<T> {
  const doc = await readCompanies();
  const out = fn(doc);
  await writeCompanies(doc);
  return out;
}

export function findRole(doc: CompaniesDoc, companyId: string, roleId: string) {
  const company = doc.companies.find((c) => c.id === companyId);
  const role = company?.roles.find((r) => r.id === roleId);
  return { company, role };
}

/** كل الحقول اللي المستخدم بيدخلها بترجع نص نضيف — مفيش قيم افتراضية. */
export function clean(value: unknown, max = 4000): string {
  return String(value ?? '').trim().slice(0, max);
}

export function cleanList(value: unknown, max = 20): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => clean(v, 120))
    .filter(Boolean)
    .slice(0, max);
}

export function cleanCost(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** الشغلانة تعدّي سقف الدور؟ بيرجّع سبب الرفض أو null. */
export function limitBreach(role: Role, cost: number | null): string | null {
  if (role.archived) return 'الدور مقفول، مفيش شغل جديد عليه.';
  const cap = role.limits?.spend;
  if (cap !== null && cap !== undefined && cost !== null && cost > cap) {
    return `التكلفة المقدّرة ${cost} أعدت سقف الدور (${cap}). لازم موافقة صاحب اللوحة.`;
  }
  return null;
}

/** سطر واحد في العرض الحي. */
export function logEvent(doc: CompaniesDoc, e: Omit<LiveEvent, 'id' | 'at'>): LiveEvent {
  const item: LiveEvent = { id: newId('ev'), at: new Date().toISOString(), ...e };
  doc.events.unshift(item);
  // العرض الحي بيكبر: آخر ٢٠٠٠ حدث، والباقي بيتشال من الذيل
  if (doc.events.length > 2000) doc.events.length = 2000;
  return item;
}

/** نوع الحدث من نص القرار نفسه — عشان مفيش قرار يعدي من غير سطر في العرض الحي. */
function kindFromAction(action: string): LiveKind {
  if (action.startsWith('وزّع شغلانة')) return 'assign';
  if (action.startsWith('قبل شغلانة') || action.startsWith('رفض شغلانة')) return 'review';
  if (action.startsWith('وقف شغلانة')) return 'inbox';
  if (action.startsWith('وظّف دور')) return 'hire';
  if (action.startsWith('فصل') || action.startsWith('رجّع الدور')) return 'fire';
  if (action.startsWith('أضاف لذاكرة') || action.startsWith('شال من ذاكرة')) return 'memory';
  if (action.startsWith('عدّل حدود')) return 'limits';
  if (action.startsWith('رد على')) return 'inbox-answer';
  if (action.startsWith('تراجع')) return 'decision';
  if (action.includes('شركة')) return 'company';
  return 'decision';
}

export function logDecision(
  doc: CompaniesDoc,
  d: Omit<Decision, 'id' | 'at'>,
  kind?: LiveKind,
): Decision {
  const item: Decision = { id: newId('dec'), at: new Date().toISOString(), ...d };
  doc.decisions.unshift(item);
  // السجل بيكبر: نحتفظ بآخر ٥٠٠ قرار، والباقي بيتشال من الذيل
  if (doc.decisions.length > 500) doc.decisions.length = 500;
  // كل قرار بيبقى سطر في العرض الحي كمان — سجل واحد للحقيقة.
  logEvent(doc, {
    actor: item.actor,
    companyId: item.companyId,
    roleId: item.roleId,
    jobId: item.jobId,
    kind: kind || kindFromAction(item.action),
    text: item.action,
    why: item.why,
  });
  return item;
}

/** حالة كل دور دلوقتي: مقفول، مستني صاحب اللوحة، بيشتغل، مستني مراجعة، أو فاضي. */
export function liveRoles(doc: CompaniesDoc, companyId?: string) {
  const out: {
    companyId: string;
    companyName: string;
    companyArchived: boolean;
    roleId: string;
    roleName: string;
    archived: boolean;
    state: RoleLiveState;
    jobId: string | null;
    jobTitle: string | null;
    lastAt: string | null;
    perf: Role['perf'];
    openQuestion: string | null;
  }[] = [];
  for (const c of doc.companies) {
    if (companyId && c.id !== companyId) continue;
    for (const r of c.roles) {
      const open = doc.inbox.find((i) => i.status === 'open' && i.roleId === r.id);
      const queued = doc.jobs.find((j) => j.roleId === r.id && j.status === 'queued');
      const delivered = doc.jobs.find((j) => j.roleId === r.id && j.status === 'delivered');
      const job = queued || delivered || null;
      const state: RoleLiveState = r.archived ? 'paused' : open ? 'waiting' : queued ? 'working' : delivered ? 'reviewing' : 'idle';
      const last = doc.events.find((e) => e.roleId === r.id);
      out.push({
        companyId: c.id,
        companyName: c.name,
        companyArchived: Boolean(c.archived),
        roleId: r.id,
        roleName: r.name,
        archived: Boolean(r.archived),
        state,
        jobId: job?.id || null,
        jobTitle: job?.title || null,
        lastAt: last?.at || null,
        perf: r.perf,
        openQuestion: open?.question || null,
      });
    }
  }
  return out;
}

export function raiseInbox(
  doc: CompaniesDoc,
  item: Omit<InboxItem, 'id' | 'at' | 'status'>,
): InboxItem {
  const next: InboxItem = { id: newId('inb'), at: new Date().toISOString(), status: 'open', ...item };
  doc.inbox.unshift(next);
  return next;
}

/** ملخص بسيط بيتعرض في الرأس. */
export function summarize(doc: CompaniesDoc) {
  const open = doc.inbox.filter((i) => i.status === 'open').length;
  const jobs = doc.jobs.filter((j) => !j.simulated && (j.status === 'queued' || j.status === 'delivered')).length;
  const roles = doc.companies.reduce((n, c) => n + c.roles.filter((r) => !r.archived).length, 0);
  const requests = (doc.requests || []).filter((r) => r.status === 'open').length;
  return { companies: doc.companies.length, roles, open, jobs, requests };
}
