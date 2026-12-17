import { NextResponse } from 'next/server';
import { demoMode } from '@/lib/demo';
import { resetDemo } from '@/lib/demo-reset';

export const dynamic = 'force-dynamic';

/**
 * إعادة تصفير الديمو من الكرون — محمية بالـCRON_SECRET، وشغالة في وضع الديمو
 * بس. نفس التصفير متاح كسول من `/api/demo/session` لو مفيش كرون مظبوط.
 */
async function reset(req: Request) {
  const bearer = req.headers.get('authorization') || '';
  const secret = process.env.CRON_SECRET || '';
  if (!secret || bearer !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!demoMode()) {
    return NextResponse.json({ error: 'not a demo', detail: 'DEMO_MODE مش متظبط على true.' }, { status: 409 });
  }

  try {
    const result = await resetDemo();
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: 'reset failed', detail: String(err?.message || err) }, { status: 500 });
  }
}

export const GET = reset;
export const POST = reset;
