'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Rule, RulesDoc } from '@/lib/rules';

/**
 * تاب «القواعد»: البنود اللي الإنستنكت بيمشي عليها، معروضة عليه بند بند.
 * صاحب اللوحة بيوقف بند، بيعدّل نصه، بيضيف بنده، ولما يخلص بيقول «راجعتها»
 * — والتاريخ بيتسجل. البنود اللي جاية مع اللوحة بتتوقف مش بتتمسح.
 */
export default function RulesPlanet({ demo = false }: { demo?: boolean }) {
  const [doc, setDoc] = useState<RulesDoc | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newText, setNewText] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/rules', { cache: 'no-store' });
      if (!r.ok) throw new Error('مش قادر أقرا القواعد');
      const j = await r.json();
      setDoc(j.rules);
      setErr('');
    } catch (e: any) {
      setErr(e?.message || 'حصلت مشكلة');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = useCallback(
    async (body: any) => {
      if (demo) {
        setErr('ده ديمو — التعديلات مش هتتحفظ.');
        return null;
      }
      setBusy(true);
      try {
        const r = await fetch('/api/rules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error || 'مش قادر أحفظ');
        if (j?.rules) setDoc(j.rules);
        setErr('');
        return j;
      } catch (e: any) {
        setErr(e?.message || 'حصلت مشكلة');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [demo],
  );

  if (!doc) {
    return <p className="hint">{err || 'بقرا القواعد…'}</p>;
  }

  const active = doc.items.filter((r) => r.active).length;

  return (
    <div className="rules-wrap">
      <div className="glass rules-head">
        <div>
          <span className="today-kicker">قواعد الإنستنكت</span>
          <h2 className="today-title">{active} بند شغال من {doc.items.length}</h2>
          <p className="hint">
            دي القواعد اللي الإنستنكت بيمشي عليها في الشغل على اللوحة. راجعها بند بند: وقّف اللي مش عايزه، عدّل النص،
            أو ضيف بند من عندك. اللي يتوقف بيفضل مكتوب — مش بيتمسح.
          </p>
        </div>
        <div className="rules-ack">
          <button className="btn-sm primary" disabled={busy} onClick={() => void send({ action: 'rules.ack' })}>
            راجعتها بند بند
          </button>
          <span className="co-dim mono">
            {doc.ackAt ? 'آخر مراجعة: ' + new Date(doc.ackAt).toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'لسه ما اتراجعتش'}
          </span>
        </div>
      </div>

      {err ? <div className="banner">{err}</div> : null}

      {doc.items.map((r: Rule) => (
        <div key={r.id} className={`glass rule-card${r.active ? '' : ' rule-off'}`}>
          <div className="rule-head">
            <label className="rule-toggle">
              <input
                type="checkbox"
                checked={r.active}
                disabled={busy}
                onChange={(e) => void send({ action: 'rule.toggle', id: r.id, active: e.target.checked })}
              />
              <b>{r.title || 'بند'}</b>
            </label>
            <span className="co-dim mono">{r.source === 'user' ? 'من عندك' : 'مع اللوحة'}{r.editedAt ? ' · اتعدّل' : ''}</span>
          </div>
          {editing === r.id ? (
            <>
              <textarea className="co-textarea" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <div className="co-row-actions">
                <button
                  className="btn-sm primary"
                  disabled={busy || !draft.trim()}
                  onClick={async () => {
                    const ok = await send({ action: 'rule.edit', id: r.id, text: draft });
                    if (ok) setEditing(null);
                  }}
                >
                  احفظ
                </button>
                <button className="btn-sm" onClick={() => setEditing(null)}>إلغاء</button>
              </div>
            </>
          ) : (
            <p className="rule-text">{r.text}</p>
          )}
          <div className="co-row-actions">
            {editing === r.id ? null : (
              <button
                className="btn-sm"
                disabled={busy}
                onClick={() => {
                  setEditing(r.id);
                  setDraft(r.text);
                }}
              >
                عدّل النص
              </button>
            )}
            {r.source === 'user' ? (
              <button className="btn-sm" disabled={busy} onClick={() => void send({ action: 'rule.remove', id: r.id })}>
                امسح البند
              </button>
            ) : null}
          </div>
        </div>
      ))}

      <div className="glass rule-card">
        <div className="rule-head">
          <b>ضيف بند من عندك</b>
        </div>
        <div className="co-form">
          <input className="g-input" placeholder="عنوان البند (اختياري)" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
        </div>
        <textarea className="co-textarea" placeholder="نص القاعدة اللي عايز الإنستنكت يمشي عليها" value={newText} onChange={(e) => setNewText(e.target.value)} />
        <button
          className="btn-sm primary"
          disabled={busy || !newText.trim()}
          onClick={async () => {
            const ok = await send({ action: 'rule.add', title: newTitle, text: newText });
            if (ok) {
              setNewTitle('');
              setNewText('');
            }
          }}
        >
          ضيف القاعدة
        </button>
      </div>
    </div>
  );
}
