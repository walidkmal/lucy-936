/**
 * وضع الديمو — نفس اللوحة، بس للعرض.
 *
 * DEMO_MODE=true بيحوّل اللوحة لنسخة مقروءة بس:
 *   - كل كتابة على الـAPI بترجع 403 برسالة واضحة (ما عدا الدخول والخروج).
 *   - الويزارد مقفول: /setup بيحوّل على /login.
 *   - بانر ثابت فوق كل صفحة بيقول إن البيانات للعرض بس.
 *   - إعدادات اللوحة مخفية؛ اللي فاضل هو الخروج.
 *
 * البيانات بترجع لنسخة ثابتة بسكربت الإعادة (scripts/seed-demo.mjs أو
 * POST /api/cron/demo-reset بالـCRON_SECRET).
 */
export function demoMode(): boolean {
  return String(process.env.DEMO_MODE || '').trim().toLowerCase() === 'true';
}

/** الرسالة اللي بترجع مع أي محاولة كتابة في الديمو. */
export const DEMO_WRITE_MESSAGE = 'ده ديمو — البيانات للعرض بس، مش هتتحفظ.';

/** نص البانر الثابت. */
export const DEMO_BANNER = 'ده ديمو — البيانات للعرض بس، مش هتتحفظ';

/**
 * جلسة الزائر في الديمو: افتراضيًا شغالة، فالديمو بيفتح على اللوحة من غير كلمة
 * سر. `DEMO_GUEST_LOGIN=false` بيرجّع الديمو للدخول بكلمة السر المنشورة.
 */
export function demoGuestLogin(): boolean {
  if (!demoMode()) return false;
  return String(process.env.DEMO_GUEST_LOGIN || '').trim().toLowerCase() !== 'false';
}

/** كل قد إيه الديمو بيعيد نفسه لوحده (بالساعات) لو مفيش كرون مظبوط. */
export const DEMO_RESET_HOURS = Number(process.env.DEMO_RESET_HOURS || 33) || 33;

/** الديمو محتاج تصفير؟ (مفيش ختم، أو الختم أقدم من المدة) */
export function demoResetDue(at?: string | null): boolean {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return true;
  return Date.now() - t > DEMO_RESET_HOURS * 3600 * 1000;
}
