import { summarize, type CompaniesDoc, type LiveKind } from './companies';

/**
 * نص الستاند أب — مكان واحد بس بيولّده، عشان الكارت في اللوحة والكرون
 * اليومي يطلعوا نفس النص بالظبط.
 *
 * كل سطر جاي من حاجة على اللوحة فعلًا: حدث في العرض الحي، سؤال في صندوق
 * القرارات، أو شغلة مستنية مراجعة. اللي مفيش عليه حاجة بيقول «مفيش».
 * الشغلانة المعلّمة «محاكاة» مابتظهرش هنا — مش شغل حقيقي.
 */

const KIND_LABEL: Record<LiveKind, string> = {
  assign: 'توزيع',
  deliver: 'تسليم',
  review: 'مراجعة',
  decision: 'قرار',
  limits: 'حدود',
  memory: 'ذاكرة',
  hire: 'توظيف',
  fire: 'فصل',
  inbox: 'صندوق',
  'inbox-answer': 'رد',
  company: 'شركة',
  request: 'طلب',
};

export type StandupCounts = {
  moved: number;
  waitingInbox: number;
  waitingReview: number;
  queued: number;
  decisions: number;
  companies: number;
  roles: number;
  jobs: number;
};

function cairoDay(d: Date) {
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(d);
}

export function composeStandup(doc: CompaniesDoc, hours = 24, now = new Date()): { text: string; counts: StandupCounts } {
  const since = new Date(now.getTime() - hours * 3600 * 1000);
  const summary = summarize(doc);

  const moved = (doc.events || []).filter((e) => new Date(e.at).getTime() >= since.getTime());
  const waitingInbox = (doc.inbox || []).filter((i) => i.status === 'open');
  const waitingReview = (doc.jobs || []).filter((j) => !j.simulated && j.status === 'delivered');
  const queued = (doc.jobs || []).filter((j) => !j.simulated && j.status === 'queued');
  const decisions = (doc.decisions || []).filter((d) => new Date(d.at).getTime() >= since.getTime());

  const lines: string[] = [];
  lines.push('ستاند أب ' + cairoDay(now));
  lines.push('');

  lines.push('اتحرك في آخر ' + hours + ' ساعة (' + moved.length + '):');
  if (moved.length === 0) lines.push('— مفيش حركة مسجلة.');
  else {
    moved.slice(0, 8).forEach((e) => lines.push('— ' + (KIND_LABEL[e.kind] || e.kind) + ': ' + e.text));
    if (moved.length > 8) lines.push('— وفيه ' + (moved.length - 8) + ' حدث كمان في السجل الحي.');
  }
  lines.push('');

  lines.push('مستني منك (' + (waitingInbox.length + waitingReview.length) + '):');
  if (waitingInbox.length + waitingReview.length === 0) lines.push('— مفيش حاجة مستنية قرارك.');
  else {
    waitingInbox.slice(0, 5).forEach((i) => lines.push('— سؤال: ' + i.question));
    if (waitingInbox.length > 5) lines.push('— وفيه ' + (waitingInbox.length - 5) + ' سؤال كمان في صندوق القرارات.');
    waitingReview.slice(0, 5).forEach((j) => lines.push('— شغلة مستنية مراجعة: ' + j.title));
    if (waitingReview.length > 5) lines.push('— وفيه ' + (waitingReview.length - 5) + ' شغلة كمان مستنية مراجعة.');
  }
  lines.push('');

  lines.push('في الطابور (' + queued.length + '):');
  if (queued.length === 0) lines.push('— مفيش شغل في الطابور.');
  else queued.slice(0, 5).forEach((j) => lines.push('— ' + j.title));
  lines.push('');

  lines.push('الصورة الكبيرة: ' + summary.companies + ' شركة · ' + summary.roles + ' دور · ' + summary.jobs + ' شغلة مفتوحة.');
  lines.push('قرارات اتسجلت في نفس المدة: ' + decisions.length + '.');

  return {
    text: lines.join('\n'),
    counts: {
      moved: moved.length,
      waitingInbox: waitingInbox.length,
      waitingReview: waitingReview.length,
      queued: queued.length,
      decisions: decisions.length,
      ...summary,
    },
  };
}
