import { NextResponse } from 'next/server';
import { APP_VERSION, UPSTREAM, compareVersions } from '@/lib/release';
import { loadState } from '@/lib/store';
import { writeBlob } from '@/lib/store';
import { mongoMode, forceDocMongo } from '@/lib/store-mongo';
import { brandLocked } from '@/lib/release-notice';
import { SESSION_COOKIE, sessionValid } from '@/lib/auth';
import { cookies } from 'next/headers';
import { releaseUrlFor } from '@/lib/release-notice';

export const dynamic = 'force-dynamic';

/**
 * تجهيز التحديث: نسخة احتياطية من بيانات اللوحة، وبعدها تنبيه النشر.
 *
 * الترتيب مقصود: مفيش أي نشر بيحصل قبل ما البيانات تتنسخ. لو النسخ فشل،
 * الطلب بيفشل ومفيش تحديث.
 *
 * اللي بيحصل بعد كده: DEPLOY_HOOK_URL (Vercel Deploy Hook) بيعمل نشر جديد
 * من ريبو صاحب اللوحة. لو النشر الجديد وقع، Vercel بيسيب النسخة القديمة
 * شغالة — ده الرجوع التلقائي. الرجوع اليدوي: أعد نشر النسخة السابقة من
 * لوحة Vercel، أو شغّل scripts/update.mjs --rollback.
 */
async function run(req: Request) {
  // الكرون بيمشي بالسر، وصاحب اللوحة من جوّه اللوحة بجلسته — عشان زرار «حدّث الآن».
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  const okCron = Boolean(secret) && bearer === `Bearer ${secret}`;
  // الجلسة الحقيقية بتتأكد من الكوكي الموقّع، مش من مجرد إن اللوحة ليها كلمة سر:
  // غير كده أي حد يعرف الرابط يقدر يشغّل نشر من بره.
  const jar = await cookies();
  const okSession = await sessionValid(jar.get(SESSION_COOKIE)?.value);
  if (!okCron && !okSession) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // 0) قفل الهوية: لو مقفول، مفيش فحص ومفيش تحديث بيتطبق على اللوحة دي.
  const state = await loadState().catch(() => null);
  if (!brandLocked(state)) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        reason: 'brand_lock_off',
        message: 'قفل الهوية مقفول على اللوحة دي: مفيش تحديث بيتطبق.',
      },
      { status: 409 },
    );
  }

  // 1) هل فيه إصدار أحدث؟
  let latest = '';
  try {
    const res = await fetch(UPSTREAM.releasesApi, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'lucy936-board' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`github ${res.status}`);
    const rel: any = await res.json();
    latest = String(rel?.tag_name || '');
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `مش عارفة أقرا الإصدارات: ${String(err?.message || err)}` }, { status: 502 });
  }
  if (!latest || compareVersions(latest, APP_VERSION) <= 0) {
    return NextResponse.json({ ok: true, updated: false, current: APP_VERSION, latest });
  }

  // 2) نسخة احتياطية قبل أي حاجة
  const at = new Date().toISOString();
  const stamp = at.replace(/[:.]/g, '-');
  let backup = '';
  try {
    if (state) {
      if (mongoMode()) {
        await forceDocMongo(`backup:${APP_VERSION}:${stamp}`, { state, version: APP_VERSION, at, reason: `before ${latest}` });
        backup = `mongo:backup:${APP_VERSION}:${stamp}`;
      } else {
        const key = `board/backups/${stamp}.json`;
        await writeBlob(key, { state, version: APP_VERSION, at, reason: `before ${latest}` });
        backup = key;
      }
    }
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: `النسخة الاحتياطية فشلت، مفيش تحديث: ${String(err?.message || err)}` }, { status: 500 });
  }

  // 3) تنبيه النشر
  const hook = process.env.DEPLOY_HOOK_URL || '';
  if (!hook) {
    // مش خطأ: النسخة الاحتياطية اتعملت، والناقص خطوة إعداد واحدة عند صاحب اللوحة.
    return NextResponse.json({
      ok: false,
      needsSetup: true,
      backup,
      current: APP_VERSION,
      latest,
      releaseUrl: releaseUrlFor(latest),
      message: 'النسخة الاحتياطية اتعملت. عشان الزرار ينشر لوحده، ضيف DEPLOY_HOOK_URL في إعدادات مشروعك على Vercel — أو حدّث بإيدك بالخطوات اللي تحت.',
    });
  }
  try {
    const res = await fetch(hook, { method: 'POST' });
    if (!res.ok) throw new Error(`hook ${res.status}`);
  } catch (err: any) {
    return NextResponse.json({ ok: false, backup, error: `تنبيه النشر فشل: ${String(err?.message || err)}` }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    backup,
    from: APP_VERSION,
    to: latest,
    deploy: 'triggered',
    after: 'اتأكد من /api/health إن النسخة بقت الجديدة. لو اللوحة ما رجعتش، Vercel سايب النسخة القديمة شغالة.',
  });
}

/**
 * الكرون اليومي بينادي المسار ده بـGET (ده اللي Vercel بيبعته)، والـDeploy
 * Hook أو أي منادي تاني ممكن يناديه بـPOST. نفس الحماية ونفس الشغل.
 */
export const GET = run;
export const POST = run;
