import { randomBytes } from 'node:crypto';

/**
 * قواعد الإنستنكت — اللي بيتشحن مع اللوحة، واللي الإنستنكت بيراجعه مع صاحب
 * اللوحة بند بند أول استخدام.
 *
 * القواعد دي مش نصوص تعليمية للعرض: كل بند هنا هو شرط على طريقة الشغل نفسها
 * (الجدول مصدر الحقيقة، مفيش «خلصت» من غير سطر، الشركات والأدوار بتظهر على
 * اللوحة، والإضافات بس). الملف المقروء اللي بيتشحن مع الريبو هو INSTINCT.md،
 * ونفس البنود دي هي اللي بتظهر في تاب «القواعد» وتتحفظ عليها تعديلات صاحب
 * اللوحة.
 */

export type Rule = {
  id: string;
  title: string;
  text: string;
  /** false = صاحب اللوحة وقّف البند. البند بيفضل مكتوب، بس مش شغال. */
  active: boolean;
  /** seed = جه مع اللوحة، user = كتبه صاحب اللوحة. */
  source: 'seed' | 'user';
  editedAt?: string;
  addedAt?: string;
};

export type RulesDoc = {
  items: Rule[];
  /** آخر مرة صاحب اللوحة قال «راجعتها». null = لسه ما راجعهاش. */
  ackAt: string | null;
  updatedAt: string;
};

function rid() {
  return `rule-${randomBytes(4).toString('hex')}`;
}

/** البنود اللي بتتشحن مع اللوحة — نفس ترتيب INSTINCT.md. */
export function seedRules(): Rule[] {
  const rows: Array<[string, string, string]> = [
    [
      'plan-first',
      'أي شغلة تتحوّل خطة',
      'أي شغلة بتتدي للإنستنكت بتتحوّل خطة الأول، والخطة بتتحط على البورد كبنود — مش كلام في الشات. كل بند له حالة وإصدار وتاريخ، وبيتحدّثوا أوتوماتيك من غير ما صاحب اللوحة يطلب.',
    ],
    [
      'table-truth',
      'الجدول هو مصدر الحقيقة الوحيد',
      'حالة أي بند بتتقرا من جدول «الخطط» وبس. ممنوع نقول «خلصت» قبل ما البند يتعلّم في الجدول بالإصدار اللي نزل فيه والتاريخ. الدوك والشات مش مصادر حالة.',
    ],
    [
      'no-fake-done',
      'مفيش «خلصت» من غير إصدار',
      'البند مايتعلّمش «اتبني» غير لما ينزل في إصدار حقيقي ويتشاف على المنشور. اللي على الورق بيتكتب «على الورق» حتى لو الدوك قال غير كده.',
    ],
    [
      'company-role-job',
      'الأسس: شركة ← دور ← شغلة ← تقرير',
      'الشغل بيمشي بالترتيب ده: الشركة وعاء، والدور له تعليماته وذاكرته وطابوره، وكل شغلة بترجع بتقرير، والمراجعة بتتسجل بقرار.',
    ],
    [
      'cosmos-visible',
      'الشركات والأدوار تظهر على اللوحة والكوزموس',
      'كل شركة عيّنها الـCOO وكل دور جواها بيظهر على البورد وعلى الكوزموس بحالته — مش في سجل مخفي ولا في تقرير بره اللوحة.',
    ],
    [
      'no-invented-data',
      'مفيش بيانات وهمية',
      'كل حاجة على اللوحة بيكتبها صاحب اللوحة أو بتتسجل من حدث حصل فعلًا. صفر تخمين: اللي مش معروف بيتكتب «مش معروف» بدل ما يتخم.',
    ],
    [
      'additive-only',
      'الإضافات بس',
      'ممنوع كسر أو تغيير أي حاجة شغالة. الجديد يتضاف جانب الموجود، ولو التغيير لازم يبقى بإصدار لوحده واختبار قبل النشر.',
    ],
    [
      'one-release-per-item',
      'كل بند بإصدار',
      'كل بند بيطلع في إصدار لوحده، مع ريليرز نوتس، وسطر في جدول الحالة، ولقطات شاشة من المنشور.',
    ],
    [
      'review-with-owner',
      'المراجعة مع صاحب اللوحة',
      'الإنستنكت بيعرض القواعد دي عليه بند بند أول استخدام، بيسمع تعديلاته، وبيحفظها. البند اللي يتوقف بيتكتب إنه متوقف — مش بيتمسح.',
    ],
  ];
  return rows.map(([id, title, text]) => ({ id, title, text, active: true, source: 'seed' as const }));
}

export function emptyRules(): RulesDoc {
  return { items: seedRules(), ackAt: null, updatedAt: '' };
}

export function normalizeRules(d: any): RulesDoc {
  const items: Rule[] = Array.isArray(d?.items)
    ? d.items
        .filter((r: any) => r && typeof r.text === 'string')
        .map((r: any) => ({
          id: String(r.id || rid()),
          title: String(r.title || ''),
          text: String(r.text || ''),
          active: r.active !== false,
          source: r.source === 'user' ? ('user' as const) : ('seed' as const),
          editedAt: r.editedAt ? String(r.editedAt) : undefined,
          addedAt: r.addedAt ? String(r.addedAt) : undefined,
        }))
    : seedRules();
  return {
    items,
    ackAt: d?.ackAt ? String(d.ackAt) : null,
    updatedAt: String(d?.updatedAt || ''),
  };
}

/** لو البورد قديم ومفيهوش قواعد: بنزرعها مرة واحدة. */
export function needsSeed(d: any): boolean {
  return !d || !Array.isArray(d.items) || d.items.length === 0;
}

export { rid as newRuleId };
