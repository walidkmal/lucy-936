/**
 * الخدمات الاختيارية اللي بتشتغل برّه اللوحة.
 *
 * قاعدة الورقة: اللوحة بتتثبت على Vercel مجاني، فأي حاجة محتاجة سيرفر تبقى
 * إضافة اختيارية للمستخدم المتقدم — مش جزء من التمبلت. عشان كده اللوحة هنا
 * بتخزّن **رابط** كل خدمة بس، وبتقول متظبط ولا لأ. مفيش محاولة اتصال، مفيش
 * طلب شبكة، ومفيش بيانات بتتخزن عندنا: اللي بيتحفظ هو النص اللي المستخدم كتبه.
 */

export type OptionalService = {
  id: string;
  name: string;
  what: string;
  /** شكل الرابط المتوقع، بيتحط كـplaceholder */
  hint: string;
};

export const OPTIONAL_SERVICES: OptionalService[] = [
  {
    id: 'changedetection',
    name: 'changedetection.io',
    what: 'يراقب صفحة ويبلّغك لما تتغير',
    hint: 'https://changedetection.example.com',
  },
  {
    id: 'uptime',
    name: 'Uptime Kuma',
    what: 'يعرف الحاجات واقعة ولا لأ',
    hint: 'https://uptime.example.com',
  },
  {
    id: 'memos',
    name: 'Memos',
    what: 'تسجيل فكرة في سطر من الموبايل',
    hint: 'https://memos.example.com',
  },
  {
    id: 'grocy',
    name: 'Grocy',
    what: 'مخزن البيت وقائمة المشتريات',
    hint: 'https://grocy.example.com',
  },
  {
    id: 'linkding',
    name: 'Linkding',
    what: 'حفظ اللينكات و«اقرا بعدين»',
    hint: 'https://linkding.example.com',
  },
  {
    id: 'umami',
    name: 'Umami',
    what: 'أرقام زوار موقعك',
    hint: 'https://umami.example.com',
  },
];

/** رابط http(s) سليم؟ (بنفحص النص بس — مفيش أي طلب بيتعمل) */
export function isServiceUrl(value: string): boolean {
  const s = String(value || '').trim();
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** كام خدمة متظبطة فعلًا من القايمة */
export function configuredCount(map: Record<string, string> | undefined): number {
  return OPTIONAL_SERVICES.filter((s) => isServiceUrl(map?.[s.id] || '')).length;
}
