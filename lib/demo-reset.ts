import { checkPassword, setPassword } from '@/lib/auth';
import { DEFAULT_OWNER } from '@/lib/board-config';
import { updateBoard } from '@/lib/store';
import { writeDemoDocs } from '@/lib/demo-seed';
import seed from '@/demo/seed.json';

/**
 * إعادة تصفير الديمو — النسخة الوحيدة اللي بتتصفّر بيها اللوحة.
 *
 * بتستخدم من مكانين: الكرون (`/api/cron/demo-reset` بالـCRON_SECRET)، وجلسة
 * الديمو (`/api/demo/session`) لما البورد يبقى قديم — فالديمو بيعيد نفسه من
 * غير ما حد يظبط كرون أصلًا.
 *
 * بترجّع اللوحة والأهداف والمصاريف والشركات لنسخة ثابتة، وبتختم `demoResetAt`
 * على البورد عشان نعرف إمتى كانت آخر مرة (التصفير الكسول بيقراها).
 */
export type DemoResetResult = {
  ok: true;
  projects: number;
  owner: string;
  passwordSet: boolean;
  docs: { goals: boolean; ledger: boolean };
  resetAt: string;
};

export async function resetDemo(): Promise<DemoResetResult> {
  const owner = String(process.env.DEMO_OWNER || DEFAULT_OWNER).trim() || DEFAULT_OWNER;
  const snapshot: any = JSON.parse(JSON.stringify(seed));
  const resetAt = new Date().toISOString();
  snapshot.updatedAt = resetAt;
  snapshot.demoResetAt = resetAt;

  await updateBoard(
    (working: any) => {
      for (const key of Object.keys(working)) delete working[key];
      Object.assign(working, snapshot);
    },
    () => snapshot,
  );

  // الأهداف والمصاريف مستندات لوحدها، والتصفير القديم كان بيسيبها زي ما هي —
  // يعني بيانات صاحب اللوحة الحقيقية كانت بتفضل ظاهرة في الديمو.
  const docs = await writeDemoDocs(snapshot);

  // كلمة السر المنشورة بتتثبّت لو DEMO_PASSWORD متظبط. لو مش متظبط، جلسة
  // الديمو بتشتغل بكلمة عشوائية داخلية ومش محتاجة حد يدخل بكلمة.
  const password = process.env.DEMO_PASSWORD || '';
  let passwordSet = false;
  if (password) {
    if (!(await checkPassword(password).catch(() => false))) {
      await setPassword(password, owner);
      passwordSet = true;
    }
  }

  return { ok: true, projects: (snapshot.projects || []).length, owner, passwordSet, docs, resetAt };
}
