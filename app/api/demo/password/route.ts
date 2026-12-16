import { NextResponse } from 'next/server';
import { demoMode } from '@/lib/demo';

export const dynamic = 'force-dynamic';

/**
 * كلمة سر الديمو الحالية — المصدر الوحيد للحقيقة.
 *
 * الديمو للعرض بس، وكلمة سره منشورة على موقع المنتج أصلًا عشان أي حد يدخل.
 * قبل كده الموقع كان بيولّد كلمة سر ويحفظها لوحده وينشرها، ولو الديمو ما اخدهاش
 * (فشل نشر أو إعادة تصفير) الصفحة كانت بتنشر كلمة سر مش شغالة. دلوقتي الموقع
 * بيقرا من هنا، فاللي بيتنشر هو اللي الديمو شايفه فعلًا.
 *
 * بيشتغل في وضع الديمو بس؛ على أي لوحة حقيقية بيرجع 404.
 */
export async function GET() {
  if (!demoMode()) {
    return NextResponse.json({ error: 'not a demo' }, { status: 404 });
  }
  const password = (process.env.DEMO_PASSWORD || '').trim();
  if (!password) {
    return NextResponse.json({ error: 'demo password not set' }, { status: 503 });
  }
  return NextResponse.json(
    { password, at: new Date().toISOString() },
    { headers: { 'cache-control': 'no-store' } },
  );
}
