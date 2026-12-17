import type { CompaniesDoc, Company, Decision, InboxItem, Job, LiveEvent, Role } from './companies';
import { forceDocMongo, mongoMode } from './store-mongo';
import { writeBlob } from './store';

/**
 * بيانات ديمو الشركات: تلات شركات بموظفينهم، وكل حاجة فيها من عندنا ومش بتاعة حد.
 *
 * نفس قاعدة بقية الديمو: مفيش اسم ولا رقم حقيقي، والتواريخ بتتحسب من لحظة
 * التصفير، فالديمو دايمًا بيبان إنه شغال النهاردة.
 */

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function role(
  id: string,
  name: string,
  instructions: string,
  memory: string[],
  spend: number | null,
  canMessage: string[],
  accounts: string[],
  jobs: number,
  accepted: number,
  rejected: number,
): Role {
  return {
    id,
    name,
    instructions,
    memory: memory.map((text, i) => ({ id: id + '-m' + (i + 1), text, at: ago(3 * DAY - i * HOUR) })),
    limits: { spend, canMessage, accounts },
    perf: { jobs, accepted, rejected },
    createdAt: ago(21 * DAY),
  };
}

const companies: Company[] = [
  {
    id: 'co-studio',
    name: 'استوديو نور',
    note: 'فيديوهات قصيرة لأصحاب المشاريع الصغيرة.',
    createdAt: ago(21 * DAY),
    roles: [
      role(
        'r-script',
        'كاتب سكريبت',
        'اكتب سكريبت فيديو ٣ دقايق: مقدمة بسؤال، نصيحة واحدة، وخطوة يعملها المشاهد. عامية بسيطة، من غير مبالغة ولا وعود بأرقام، وسلّم السكريبت كملف نصي.',
        ['الجمهور: أصحاب مشاريع صغيرة في مصر', 'ممنوع وعود بأرقام مضمونة', 'مدة الفيديو ٣ دقايق'],
        300,
        ['المونتير', 'مسؤول النشر'],
        [],
        14,
        12,
        2,
      ),
      role(
        'r-edit',
        'المونتير',
        'اقطع الفيديو على السكريبت، والموسيقى من مكتبة مرخّصة بس، وسلّم نسخة 1080p ونسخة رأسية للريلز.',
        ['المدة النهائية ٣ دقايق', 'الموسيقى من مكتبة مرخّصة بس'],
        500,
        ['كاتب سكريبت'],
        [],
        11,
        10,
        1,
      ),
      role(
        'r-publish',
        'مسؤول النشر',
        'جهّز العنوان والوصف والهاشتاجات، وانشر أيام الأحد والثلاثاء الساعة ٧ مساءً، وسجّل الرابط في ملف المشروع.',
        ['النشر: الأحد والثلاثاء ٧ مساءً', 'الهاشتاجات ثابتة ومش بتتغير'],
        150,
        [],
        ['قناة يوتيوب', 'حساب إنستجرام'],
        18,
        17,
        1,
      ),
    ],
  },
  {
    id: 'co-bahri',
    name: 'متجر بحري',
    note: 'منتجات بحرية بسيطة، والطلبات أونلاين.',
    createdAt: ago(17 * DAY),
    roles: [
      role(
        'r-support',
        'خدمة العملاء',
        'رد على كل رسالة في أقل من ساعة. لو الشكوى استرجاع، اتبع سياسة ١٤ يوم. ولو الطلب اتأخر أكتر من ٥ أيام، حوّلها لصاحب اللوحة قبل أي وعد للعميل.',
        ['الاسترجاع خلال ١٤ يوم', 'الرد في أقل من ساعة'],
        200,
        ['مسؤول المخزون'],
        [],
        26,
        24,
        2,
      ),
      role(
        'r-stock',
        'مسؤول المخزون',
        'راجع المخزون كل يوم، ولو أي صنف قلّ عن حد إعادة الطلب جهّز طلب شراء وابعته للمراجعة.',
        ['حد إعادة الطلب ١٠ قطع', 'المورد بيرد في يومين'],
        1500,
        [],
        ['حساب المورد'],
        9,
        8,
        1,
      ),
    ],
  },
  {
    id: 'co-aqar',
    name: 'مكتب النور العقاري',
    note: 'شقق للبيع والإيجار في المعادي ومدينة نصر.',
    createdAt: ago(12 * DAY),
    roles: [
      role(
        'r-agent',
        'وسيط عقاري',
        'راجع الشقق الجديدة، وحدّد سعر عادل بالسوق، وكلّم المالك بأدب وحدد معاد معاينة.',
        ['الشغل في المعادي ومدينة نصر', 'العمولة ٢٫٥٪'],
        1000,
        ['مسؤول المتابعة'],
        [],
        7,
        6,
        1,
      ),
      role(
        'r-follow',
        'مسؤول المتابعة',
        'اتابع كل معاينة بعد ٢٤ ساعة، وسجّل رأي العميل، وفكّره تاني بعد ٣ أيام.',
        ['متابعة بعد ٢٤ ساعة', 'تذكير بعد ٣ أيام'],
        100,
        [],
        ['واتساب المكتب'],
        21,
        19,
        2,
      ),
    ],
  },
];

const jobs: Job[] = [
  {
    id: 'j-1',
    companyId: 'co-studio',
    roleId: 'r-script',
    title: 'سكريبت: إزاي تختار مشروع واحد',
    brief: 'فيديو ٣ دقايق عن اختيار مشروع واحد بدل خمسة، بأمثلة من شغل صغير.',
    cost: 250,
    status: 'queued',
    createdAt: ago(3 * HOUR),
  },
  {
    id: 'j-2',
    companyId: 'co-studio',
    roleId: 'r-edit',
    title: 'مونتاج فيديو المصاريف',
    brief: 'مونتاج ٣ دقايق على السكريبت المعتمد، ونسخة رأسية للريلز.',
    cost: 400,
    status: 'queued',
    createdAt: ago(5 * HOUR),
  },
  {
    id: 'j-3',
    companyId: 'co-studio',
    roleId: 'r-script',
    title: 'سكريبت: ٣ أخطاء في الميزانية الشهرية',
    brief: 'فيديو عن الأخطاء التلاتة اللي بتخلي الميزانية تفشل، وخطوة تصحيح لكل واحد.',
    cost: 250,
    status: 'delivered',
    createdAt: ago(DAY),
    deliveredAt: ago(6 * HOUR),
    report: 'السكريبت جاهز: ٤١٠ كلمة، مقدمة ٢٠ ثانية، ونصيحة واحدة بخطوة واضحة. الملف في مجلد الاستوديو.',
  },
  {
    id: 'j-4',
    companyId: 'co-bahri',
    roleId: 'r-stock',
    title: 'طلب شراء ٤٠ قطعة',
    brief: 'الصنف الأكثر مبيعًا قلّ لـ٦ قطع، وطلب الشراء ٤٠ قطعة من المورد.',
    cost: 1400,
    status: 'delivered',
    createdAt: ago(9 * HOUR),
    deliveredAt: ago(2 * HOUR),
    report: 'الطلب اتجهّز: ٤٠ قطعة، السعر ٣٥ للقطعة، التسليم خلال يومين. مستني موافقتك قبل ما يتبعت.',
  },
  {
    id: 'j-5',
    companyId: 'co-studio',
    roleId: 'r-publish',
    title: 'نشر فيديو إطلاق الصفحة',
    brief: 'العنوان والوصف والهاشتاجات، والنشر يوم الأحد ٧ مساءً.',
    cost: 100,
    status: 'accepted',
    createdAt: ago(2 * DAY),
    deliveredAt: ago(2 * DAY - 2 * HOUR),
    report: 'الفيديو اتنشر، والرابط متسجل في ملف المشروع.',
    review: { verdict: 'accepted', why: 'العنوان والوصف كاملين والرابط متسجل.', at: ago(2 * DAY - 3 * HOUR) },
  },
  {
    id: 'j-6',
    companyId: 'co-bahri',
    roleId: 'r-support',
    title: 'الرد على ٦ رسائل شكوى',
    brief: 'ست رسائل عن تأخير الشحن، والرد بأسلوب واحد ومهلة واضحة.',
    cost: 150,
    status: 'accepted',
    createdAt: ago(2 * DAY),
    deliveredAt: ago(2 * DAY - HOUR),
    report: 'الست رسائل اترد عليها، واتنين منهم اتحولوا لصاحب اللوحة لأن التأخير عدّى ٥ أيام.',
    review: { verdict: 'accepted', why: 'الردود واضحة والتحويل كان في مكانه.', at: ago(2 * DAY - 2 * HOUR) },
  },
  {
    id: 'j-7',
    companyId: 'co-aqar',
    roleId: 'r-agent',
    title: 'معاينة شقة المعادي',
    brief: 'شقة ١٢٠ متر، والسعر المطلوب أعلى من السوق.',
    cost: 700,
    status: 'rejected',
    createdAt: ago(3 * DAY),
    deliveredAt: ago(3 * DAY - 3 * HOUR),
    report: 'الشقة مناسبة، لكن المطلوب أعلى من متوسط الشارع بحوالي ١٥٪.',
    review: { verdict: 'rejected', why: 'السعر أعلى من السوق ١٥٪، مش هينفع نعرضها بالسعر ده.', at: ago(3 * DAY - 4 * HOUR) },
  },
  {
    id: 'j-8',
    companyId: 'co-aqar',
    roleId: 'r-follow',
    title: 'متابعة ٤ معاينات الأسبوع',
    brief: 'متابعة بعد ٢٤ ساعة لكل معاينة، وتسجيل رأي العميل.',
    cost: 60,
    status: 'queued',
    createdAt: ago(40 * MIN),
  },
];

const inbox: InboxItem[] = [
  {
    id: 'inb-1',
    at: ago(35 * MIN),
    kind: 'limit',
    companyId: 'co-aqar',
    roleId: 'r-agent',
    question: 'وسيط عقاري طلب شغلانة معاينة شقة مدينة نصر بتكلفة ١٥٠٠ جنيه، وسقفه ١٠٠٠. أوافق على الفرق؟',
    status: 'open',
  },
  {
    id: 'inb-2',
    at: ago(2 * HOUR),
    kind: 'question',
    companyId: 'co-studio',
    roleId: 'r-publish',
    question: 'فيديو المصاريف ينزل الأحد زي الخطة، ولا نأجله أسبوع عشان فيديو إطلاق الصفحة لسه طالع؟',
    status: 'open',
  },
  {
    id: 'inb-3',
    at: ago(2 * DAY),
    kind: 'approval',
    companyId: 'co-bahri',
    roleId: 'r-support',
    question: 'عميل طالب استرجاع بعد ٢٠ يوم. أرد عليه إيه؟',
    status: 'answered',
    answer: { text: 'لأ، اشرحله سياسة ١٤ يوم، واعرضله استبدال بدل الاسترجاع.', at: ago(2 * DAY - 20 * MIN) },
  },
];

const decisions: Decision[] = [
  {
    id: 'dec-1',
    at: ago(3 * HOUR),
    actor: 'instinct',
    companyId: 'co-studio',
    roleId: 'r-script',
    jobId: 'j-1',
    action: 'وزّع شغلانة على كاتب سكريبت',
    why: 'أقرب دور للفيديو الجاي، وطابوره كان فاضي.',
    touched: 'طابور كاتب سكريبت',
    undoable: true,
  },
  {
    id: 'dec-2',
    at: ago(35 * MIN),
    actor: 'instinct',
    companyId: 'co-aqar',
    roleId: 'r-agent',
    action: 'وقف شغلانة عدّت سقف الصرف',
    why: 'التكلفة ١٥٠٠ جنيه والسقف ١٠٠٠، فالشغلانة ما اشتغلتش وطلعتلك في صندوق القرارات.',
    touched: 'صندوق القرارات',
    undoable: false,
  },
  {
    id: 'dec-3',
    at: ago(6 * HOUR),
    actor: 'instinct',
    companyId: 'co-studio',
    roleId: 'r-script',
    jobId: 'j-3',
    action: 'أضاف لذاكرة كاتب سكريبت',
    why: 'المدة اتحددت ٣ دقايق، والقاعدة دي بتتكرر في كل فيديو.',
    touched: 'ذاكرة كاتب سكريبت',
    undoable: true,
  },
  {
    id: 'dec-4',
    at: ago(2 * DAY - 20 * MIN),
    actor: 'user',
    companyId: 'co-bahri',
    roleId: 'r-support',
    action: 'رد على صندوق القرارات: استرجاع بعد ٢٠ يوم',
    why: 'السياسة ١٤ يوم، والعرض البديل استبدال.',
    touched: 'صندوق القرارات',
    undoable: false,
  },
  {
    id: 'dec-5',
    at: ago(9 * HOUR),
    actor: 'instinct',
    companyId: 'co-bahri',
    roleId: 'r-stock',
    action: 'عدّل حدود مسؤول المخزون',
    why: 'طلب الشراء ٤٠ قطعة محتاج سقف أعلى من القديم عشان يتبعت للمراجعة.',
    touched: 'حدود مسؤول المخزون',
    undoable: true,
  },
  {
    id: 'dec-6',
    at: ago(2 * DAY - 3 * HOUR),
    actor: 'instinct',
    companyId: 'co-studio',
    roleId: 'r-publish',
    jobId: 'j-5',
    action: 'قبل شغلانة نشر فيديو إطلاق الصفحة',
    why: 'العنوان والوصف والرابط كاملين.',
    touched: 'طابور مسؤول النشر',
    undoable: true,
  },
  {
    id: 'dec-7',
    at: ago(3 * DAY - 4 * HOUR),
    actor: 'instinct',
    companyId: 'co-aqar',
    roleId: 'r-agent',
    jobId: 'j-7',
    action: 'رفض شغلانة معاينة شقة المعادي',
    why: 'السعر أعلى من السوق ١٥٪، والعرض بالسعر ده بيضيّع وقت العميل.',
    touched: 'سجل وسيط عقاري',
    undoable: true,
  },
];

const events: LiveEvent[] = [
  { id: 'ev-1', at: ago(35 * MIN), actor: 'instinct', companyId: 'co-aqar', roleId: 'r-agent', kind: 'limits', text: 'شغلانة معاينة مدينة نصر وقفت على السقف وراحت لصندوق القرارات', why: 'التكلفة ١٥٠٠ والسقف ١٠٠٠' },
  { id: 'ev-2', at: ago(40 * MIN), actor: 'instinct', companyId: 'co-aqar', roleId: 'r-follow', jobId: 'j-8', kind: 'assign', text: 'متابعة ٤ معاينات الأسبوع اتوزّعت على مسؤول المتابعة' },
  { id: 'ev-3', at: ago(2 * HOUR), actor: 'instinct', companyId: 'co-bahri', roleId: 'r-stock', jobId: 'j-4', kind: 'deliver', text: 'طلب شراء ٤٠ قطعة اتسلّم للمراجعة', why: 'الصنف قلّ عن حد إعادة الطلب' },
  { id: 'ev-4', at: ago(3 * HOUR), actor: 'instinct', companyId: 'co-studio', roleId: 'r-script', jobId: 'j-1', kind: 'assign', text: 'سكريبت فيديو جديد اتوزّع على كاتب سكريبت' },
  { id: 'ev-5', at: ago(5 * HOUR), actor: 'instinct', companyId: 'co-studio', roleId: 'r-edit', jobId: 'j-2', kind: 'assign', text: 'مونتاج فيديو المصاريف اتوزّع على المونتير' },
  { id: 'ev-6', at: ago(6 * HOUR), actor: 'instinct', companyId: 'co-studio', roleId: 'r-script', jobId: 'j-3', kind: 'deliver', text: 'سكريبت ٣ أخطاء في الميزانية اتسلّم للمراجعة' },
  { id: 'ev-7', at: ago(6 * HOUR), actor: 'instinct', companyId: 'co-studio', roleId: 'r-script', kind: 'memory', text: 'ذاكرة كاتب سكريبت اتزادت: مدة الفيديو ٣ دقايق' },
  { id: 'ev-8', at: ago(9 * HOUR), actor: 'instinct', companyId: 'co-bahri', roleId: 'r-stock', kind: 'limits', text: 'سقف مسؤول المخزون اتعدّل عشان طلب الشراء يتبعت للمراجعة' },
  { id: 'ev-9', at: ago(2 * DAY - 20 * MIN), actor: 'user', companyId: 'co-bahri', roleId: 'r-support', kind: 'inbox-answer', text: 'رديت على صندوق القرارات: استرجاع بعد ٢٠ يوم' },
  { id: 'ev-10', at: ago(2 * DAY - 2 * HOUR), actor: 'instinct', companyId: 'co-bahri', roleId: 'r-support', jobId: 'j-6', kind: 'review', text: 'الرد على ٦ رسائل شكوى اتقبل' },
  { id: 'ev-11', at: ago(2 * DAY - 3 * HOUR), actor: 'instinct', companyId: 'co-studio', roleId: 'r-publish', jobId: 'j-5', kind: 'review', text: 'نشر فيديو إطلاق الصفحة اتقبل' },
  { id: 'ev-12', at: ago(2 * DAY), actor: 'instinct', companyId: 'co-bahri', roleId: 'r-support', kind: 'inbox', text: 'سؤال خدمة العملاء عن استرجاع بعد ٢٠ يوم راح لصندوق القرارات' },
  { id: 'ev-13', at: ago(3 * DAY - 4 * HOUR), actor: 'instinct', companyId: 'co-aqar', roleId: 'r-agent', jobId: 'j-7', kind: 'review', text: 'معاينة شقة المعادي اترفضت', why: 'السعر أعلى من السوق ١٥٪' },
  { id: 'ev-14', at: ago(3 * DAY), actor: 'instinct', companyId: 'co-aqar', roleId: 'r-agent', jobId: 'j-7', kind: 'assign', text: 'معاينة شقة المعادي اتوزّعت على وسيط عقاري' },
  { id: 'ev-15', at: ago(12 * DAY), actor: 'user', companyId: 'co-aqar', kind: 'company', text: 'شركة مكتب النور العقاري اتضافت' },
  { id: 'ev-16', at: ago(17 * DAY), actor: 'user', companyId: 'co-bahri', kind: 'company', text: 'شركة متجر بحري اتضافت' },
  { id: 'ev-17', at: ago(21 * DAY), actor: 'user', companyId: 'co-studio', kind: 'company', text: 'شركة استوديو نور اتضافت' },
];

export function demoCompanies(): CompaniesDoc {
  return {
    companies,
    jobs,
    decisions,
    inbox,
    events,
    requests: [],
    updatedAt: now(),
  };
}

/** بيكتب مستند الشركات في الديمو. */
export async function writeDemoCompanies(): Promise<boolean> {
  const doc = demoCompanies();
  if (mongoMode()) {
    await forceDocMongo('companies', doc);
    return true;
  }
  await writeBlob('board/companies.json', doc);
  return true;
}
