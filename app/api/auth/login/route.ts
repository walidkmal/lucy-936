import { NextResponse } from 'next/server';
import { checkPassword, getAuth, sessionValue, setPassword, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';
import { demoMode } from '@/lib/demo';
import { callerIp, rateClear, rateHit } from '@/lib/ratelimit';

export const dynamic = 'force-dynamic';

const WINDOW = 10 * 60 * 1000;
const MAX = 10;

export async function POST(req: Request) {
  const ip = callerIp(req);
  const limit = await rateHit('login', ip, MAX, WINDOW);
  if (limit.over) {
    return NextResponse.json({ error: 'too many attempts' }, { status: 429 });
  }
  if (!(await getAuth())) {
    return NextResponse.json({ error: 'not set up' }, { status: 409 });
  }
  let password = '';
  try {
    password = String((await req.json())?.password ?? '');
  } catch {
    password = '';
  }
  // الديمو: كلمة السر اللي الديمو بيعلنها هي اللي بتشتغل، مهما حصل قبل كده.
  // أي نشر أو إعادة تصفير فشل في تثبيتها كان بيخلي الزائر ياخد «كلمة سر غلط»
  // وهو ماسك الكلمة اللي الصفحة بتنشرها. هنا بنثبّتها قبل الفحص — عملية
  // متكررة وآمنة، وفي وضع الديمو بس.
  const given = password.trim();
  if (demoMode() && given) {
    // القيمة في متغيرات البيئة ممكن يكون معاها مسافة أو سطر جديد من النسخ واللزق،
    // فالمقارنة والتثبيت بيتم على القيمة من غير فراغات على الطرفين.
    const announced = (process.env.DEMO_PASSWORD || '').trim();
    if (announced && given === announced && !(await checkPassword(announced).catch(() => false))) {
      await setPassword(announced, String(process.env.DEMO_OWNER || '').trim() || undefined).catch(() => {});
    }
  }
  // الديمو: الكلمة المعلنة هي كلمة الدخول، من غير ما نعتمد على سجل الدخول جوه
  // الديمو. سجل الدخول كان بيحمل قيمة أقدم من اللي الديمو بيعلنها، والكتابة عليه
  // مش بتاخد، فالزائر كان بياخد «كلمة سر غلط» وهو ماسك الكلمة الصح.
  const announcedDemo = demoMode() ? (process.env.DEMO_PASSWORD || '').trim() : '';
  const ok =
    password.length > 0 &&
    ((announcedDemo && given === announcedDemo) ||
      (await checkPassword(password)) ||
      (given !== password && (await checkPassword(given))));
  if (!ok) {
    return NextResponse.json({ error: 'wrong password' }, { status: 401 });
  }
  await rateClear('login', ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await sessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}

