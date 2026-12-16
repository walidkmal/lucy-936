'use client';

import { useState } from 'react';

/**
 * شاشة البداية — أول حاجة يشوفها صاحب اللوحة الجديد.
 *
 * الفكرة: اللوحة دي مش بتتكتب بإيد صاحبها، بتتملي من إنستنكت بتاعه. الشاشة
 * بتقول ده في سطرين، وبتدي برومبت جاهز يتلزق في إنستنكت، وبتدي كمان طريق
 * تاني للي مستعجل: ٣ أسئلة، واللوحة تعمل منهم أول مشروع وأول هدف وأول سطر
 * مصاريف. كل اللي بيتكتب هنا بيد صاحب اللوحة نفسه.
 */

const PROMPT = `اقرا شغلي الحقيقي — من ملفاتي ومحادثاتي ومشاريعي اللي بشتغل عليها فعلاً — واملا لوحة Lucy936 بيه:
1) أول ٣ مشاريع شغال عليها: اسم المشروع، هدفه، وحالته، وتحت كل واحد خطواته والتاسكات اللي جواها.
2) الأهداف اللي قلت عليها بأرقامها الحقيقية (مش تقديرات).
3) آخر سطور المصاريف اللي دفعتها الشهر ده.
استخدم /api/sync للمشاريع والخطوات والتاسكات، و/api/goals للأهداف، و/api/expenses للمصاريف، بالمفتاح اللي في اللوحة.
قاعدة: متخترعش رقم ولا اسم ولا تاريخ. اللي مش موجود في شغلي سيبه فاضي، وقوللي إيه الناقص عشان أبعتهولك.`;

export default function Start({ owner, onDone }: { owner: string; onDone?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ business: '', goal: '', target: '', expenses: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setMsg('المتصفح منع النسخ التلقائي — حدد النص وانسخه بإيدك.');
    }
  }

  async function create() {
    const business = form.business.trim();
    const goalName = form.goal.trim();
    const target = form.target.trim() === '' ? null : Number(form.target);
    const expenses = form.expenses.trim() === '' ? null : Number(form.expenses);
    if (!business) {
      setMsg('اكتب اسم شغلك الأول.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      // ١) أول مشروع على اللوحة — بنفس مسار حفظ اللوحة اللي كل تعديل بيمر عليه
      const st = await fetch('/api/state', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
      if (!st?.state) throw new Error('مش عارفة أقرا اللوحة.');
      const board = st.state;
      const now = new Date().toISOString();
      const f = (v: string) => ({ v, src: 'manual' as const, at: now });
      const project = {
        id: `p-${Math.random().toString(36).slice(2, 10)}`,
        createdAt: now,
        name: f(business),
        goal: f(goalName),
        owner: f(owner || ''),
        status: f('in_progress'),
        note: f(''),
        kind: 'active' as const,
        files: [],
        steps: [],
      };
      board.projects = [project, ...(board.projects || [])];
      const saved = await fetch('/api/state', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state: board }),
      });
      if (!saved.ok) throw new Error('المشروع ماحصلش حفظه.');

      // ٢) أول هدف برقم
      if (goalName && target !== null && Number.isFinite(target)) {
        await fetch('/api/goals/manage', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'goal', op: 'add', kind: 'number', name: goalName, target }),
        });
      }

      // ٣) أول سطر مصاريف
      if (expenses !== null && Number.isFinite(expenses) && expenses > 0) {
        await fetch('/api/expenses', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'add', amount: expenses, source: 'manual', note: 'مصاريف شهرية' }),
        });
      }

      setMsg('تم. اللوحة بدأت — كمّل من إنستنكت، أو افتح أي تاب وابدأ بنفسك.');
      onDone?.();
    } catch (e: any) {
      setMsg(String(e?.message || 'حصلت مشكلة، جرّب تاني.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="start-wrap">
      <header className="start-head">
        <h1>اللوحة دي بتتملي من إنستنكت</h1>
        <p>
          مش إنت اللي بتكتب فيها. إنستنكت بتاعك هو اللي بيسحب شغلك الحقيقي — مشاريعك، أهدافك،
          مصاريفك — وبيحطها هنا. إنت بتقرر، وبتشوف كل حاجة وهي بتحصل.
        </p>
      </header>

      <section className="start-step glass settings">
        <h2>١ · ابعت لإنستنكت البرومبت ده</h2>
        <p className="hint">انسخه، الزقه في محادثتك مع إنستنكت، وهو اللي يملأ اللوحة من شغلك.</p>
        <pre className="start-prompt">{PROMPT}</pre>
        <button className="btn-sm primary" onClick={copyPrompt}>
          {copied ? 'اتنسخ ✓' : 'انسخ البرومبت'}
        </button>
      </section>

      <section className="start-step glass settings">
        <h2>٢ · أو ابدأ بإيدك — ٣ أسئلة وبس</h2>
        <p className="hint">اللوحة تعمل منهم أول مشروع، وأول هدف برقم، وأول سطر مصاريف. مفيش أي حاجة بتتخترع من عندنا.</p>
        <div className="start-form">
          <label>
            <span>اسم شغلك</span>
            <input className="g-input" value={form.business} onChange={(e) => setForm({ ...form, business: e.target.value })} placeholder="مثال: Many Paws" />
          </label>
          <label>
            <span>هدفك برقم</span>
            <input className="g-input" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} placeholder="مثال: ٥٠ عميل جديد" />
          </label>
          <label>
            <span>الرقم</span>
            <input className="g-input" dir="ltr" inputMode="decimal" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} placeholder="50" />
          </label>
          <label>
            <span>مصاريفك الشهرية (ج.م)</span>
            <input className="g-input" dir="ltr" inputMode="decimal" value={form.expenses} onChange={(e) => setForm({ ...form, expenses: e.target.value })} placeholder="15000" />
          </label>
        </div>
        <button className="btn-sm primary" disabled={busy || !form.business.trim()} onClick={create}>
          {busy ? 'بيتعمل…' : 'ابدأ اللوحة'}
        </button>
        {msg && <p className="hint">{msg}</p>}
      </section>

      <section className="start-step glass settings">
        <h2>٣ · شوف اللوحة وهي بتشتغل — ٤٥ ثانية</h2>
        <p className="hint">جولة حقيقية على اللوحة: الكوزموس، الشركات وسجلها الحي، والمكتب 3D. مصوّرة من اللوحة نفسها، مش رسم.</p>
        <video className="start-video" src="/onboarding.mp4" controls preload="metadata" playsInline />
      </section>

      <p className="start-foot">
        بعد كده كل تاب فاضي فيه سطر بيقول هو ليه موجود وإزاي يتملي، ومعاه برومبت جاهز. مفيش خانة فاضية من غير شرح.
      </p>
    </div>
  );
}
