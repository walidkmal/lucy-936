'use client';

import { useMemo, useState } from 'react';
import { PROMPTS, PROMPT_CATS, type PromptCat, type PromptItem } from '@/lib/prompts';

/**
 * تاب «البرومبتات»: مكتبة برومبتات جاهزة تنسخها في إنستنكت بتاعك.
 *
 * كل برومبت هنا بينفّذ الشغل على اللوحة نفسها مش بيكتب كلام في الشات، وكل واحد
 * مكتوب تحته بيلمس أي جزء من اللوحة. المحتوى ثابت جوه التمبلت، والبحث والفلاتر
 * client-side على نفس الملف — مفيش سيرفر ولا API.
 */
export default function PromptsPlanet() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<PromptCat | 'all'>('all');
  const [copied, setCopied] = useState<string>('');
  const [failed, setFailed] = useState<string>('');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return PROMPTS.filter((p) => {
      if (cat !== 'all' && p.cat !== cat) return false;
      if (!needle) return true;
      return [p.title, p.what, p.prompt, p.returns, p.touches].join(' ').toLowerCase().includes(needle);
    });
  }, [q, cat]);

  const activeCat = PROMPT_CATS.find((c) => c.id === cat);

  async function copy(p: PromptItem) {
    setFailed('');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(p.prompt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = p.prompt;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('copy');
      }
      setCopied(p.id);
      window.setTimeout(() => setCopied((c) => (c === p.id ? '' : c)), 2000);
    } catch {
      setFailed(p.id);
    }
  }

  return (
    <div className="prompt-wrap">
      <div className="glass prompt-tools">
        <input
          className="g-input prompt-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="دوّر على برومبت: مكالمة، إطلاق، سكريبت، SEO…"
          aria-label="بحث في البرومبتات"
        />
        <div className="prompt-cats" role="group" aria-label="فئات البرومبتات">
          <button className={`prompt-cat${cat === 'all' ? ' on' : ''}`} onClick={() => setCat('all')}>
            الكل <span className="mono">{PROMPTS.length}</span>
          </button>
          {PROMPT_CATS.map((c) => {
            const n = PROMPTS.filter((p) => p.cat === c.id).length;
            return (
              <button key={c.id} className={`prompt-cat${cat === c.id ? ' on' : ''}`} onClick={() => setCat(c.id)}>
                {c.name} <span className="mono">{n}</span>
              </button>
            );
          })}
        </div>
        <p className="hint">
          كل برومبت هنا بينفّذ الشغل على اللوحة نفسها — مش كلام في الشات. انسخه زي ما هو والصقه في إنستنكت، وبدّل اللي بين
          الأقواس المربعة بحاجتك. البرومبتات اللي مش بتقدر تستخدم أدوات اللوحة (توليد صور وفيديو) مكتوب ده صريح في قسمها.
        </p>
        {activeCat?.note ? <p className="prompt-note">{activeCat.note}</p> : null}
      </div>

      <div className="prompt-count mono">
        {list.length} برومبت{q.trim() || cat !== 'all' ? ` من ${PROMPTS.length}` : ''}
      </div>

      {list.length === 0 ? (
        <div className="glass prompt-card">
          <p className="hint">مفيش برومبت بالكلمة دي. جرّب كلمة تانية أو ارجع لـ«الكل».</p>
        </div>
      ) : null}

      {list.map((p) => (
        <div key={p.id} className="glass prompt-card">
          <div className="prompt-head">
            <b>{p.title}</b>
            <button className={`btn-sm${copied === p.id ? ' primary' : ''}`} onClick={() => void copy(p)}>
              {copied === p.id ? 'اتنسخ' : 'انسخ البرومبت'}
            </button>
          </div>
          <p className="prompt-what">{p.what}</p>
          <pre className="prompt-body" dir="rtl">
            {p.prompt}
          </pre>
          {failed === p.id ? <p className="prompt-fail">المتصفح منع النسخ — علّم على النص وانسخه بإيدك.</p> : null}
          <div className="prompt-meta">
            <span>
              <em>اللي بيرجعلك:</em> {p.returns}
            </span>
            <span>
              <em>بيلمس في اللوحة:</em> {p.touches}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
