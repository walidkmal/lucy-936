import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getAuth, sessionValue, setPassword, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';
import { DEFAULT_OWNER } from '@/lib/board-config';
import { demoGuestLogin, demoMode, demoResetDue } from '@/lib/demo';
import { resetDemo } from '@/lib/demo-reset';
import { loadState } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * جلسة الديمو — «ديمو يشتغل لوحده من غير ما حد يظبط حاجة».
 *
 * الزائر بيوصل الديمو ومش مطلوب منه كلمة سر ولا صاحب الديمو يظبط متغيرات:
 *   ١. لو مفيش سجل دخول أصلًا، بنعمل واحد بكلمة سر عشوائية داخلية مش بتتطبع
 *      ولا بتظهر لحد — الهدف إن الجلسة تتوقّع، مش إن حد يدخل بكلمة.
 *   ٢. لو البورد أقدم من `DEMO_RESET_HOURS`، بنصفّره هنا (تصفير كسول) — يعني
 *      الديمو بيعيد نفسه من غير ما حد يظبط كرون ولا CRON_SECRET.
 *   ٣. بنحط كوكي الجلسة وبنرجّع ok، فالصفحة تدخل على اللوحة على طول.
 *
 * كله محصور في وضع الديمو: على لوحة حقيقية المسار بيرجع 404 ومفيش أي تغيير.
 */
export async function POST() {
  if (!demoMode()) {
    return NextResponse.json({ error: 'not a demo' }, { status: 404 });
  }
  if (!demoGuestLogin()) {
    return NextResponse.json({ error: 'guest login off', detail: 'الديمو مظبوط على الدخول بكلمة السر.' }, { status: 403 });
  }

  const owner = String(process.env.DEMO_OWNER || DEFAULT_OWNER).trim() || DEFAULT_OWNER;

  // ١. سجل دخول موجود دايمًا، حتى على نشر ديمو فاضي من غير أي إعداد.
  try {
    if (!(await getAuth())) {
      await setPassword(crypto.randomBytes(24).toString('hex'), owner);
    }
  } catch (err: any) {
    return NextResponse.json({ error: 'auth failed', detail: String(err?.message || err) }, { status: 500 });
  }

  // ٢. تصفير كسول: الديمو بيرجع لنسخته الثابتة من غير كرون.
  let reset = false;
  try {
    const stored: any = await loadState();
    if (demoResetDue(stored?.demoResetAt)) {
      await resetDemo();
      reset = true;
    }
  } catch (err: any) {
    return NextResponse.json({ error: 'reset failed', detail: String(err?.message || err) }, { status: 500 });
  }

  // ٣. الجلسة.
  const res = NextResponse.json({ ok: true, reset });
  res.cookies.set(SESSION_COOKIE, await sessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}

export async function GET() {
  if (!demoMode()) return NextResponse.json({ error: 'not a demo' }, { status: 404 });
  return NextResponse.json({ demo: true, guest: demoGuestLogin() });
}
