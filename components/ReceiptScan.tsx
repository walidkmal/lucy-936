'use client';

import { useCallback, useRef, useState } from 'react';

/**
 * اقرا فاتورة — Tesseract.js في المتصفح.
 *
 * الصورة ما بتخرجش من جهاز المستخدم: المعالجة كلها هنا، والصورة نفسها مش
 * بتترفع على أي سيرفر. اللي بيطلع نص خام بس.
 *
 * قاعدة اللوحة: صفر تخمين. عشان كده الأداة ما بتكتبش مبلغ ولا تاجر لوحدها —
 * بتوري النص والأرقام اللي لقيتها، والمستخدم هو اللي يختار. دقة العربي لسه
 * محتاجة تجربة على فاتورة عربية حقيقية قبل ما نعتبرها شغالة.
 */

function moneyCandidates(text: string): string[] {
  const out: string[] = [];
  const re = /(\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const raw = m[1].replace(/\s/g, '');
    const norm = raw.includes(',') && raw.includes('.') ? raw.replace(/,/g, '') : raw.replace(',', '.');
    const n = Number(norm);
    if (Number.isFinite(n) && n > 0 && n < 1_000_000) {
      const s = String(n);
      if (!out.includes(s)) out.push(s);
    }
  }
  return out.slice(0, 12);
}

export default function ReceiptScan({ onAmount }: { onAmount: (amount: string, text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [lang, setLang] = useState<'ara+eng' | 'eng'>('ara+eng');
  const [ms, setMs] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const run = useCallback(
    async (file: File) => {
      setBusy(true);
      setErr('');
      setText('');
      setProgress(0);
      setMs(null);
      const started = Date.now();
      try {
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker(lang, 1, {
          logger: (m: any) => {
            if (m?.status === 'recognizing text' && typeof m.progress === 'number') setProgress(Math.round(m.progress * 100));
          },
        });
        const { data } = await worker.recognize(file);
        await worker.terminate();
        setText(String(data?.text || '').trim());
        setMs(Date.now() - started);
      } catch (e: any) {
        setErr('القراءة فشلت: ' + String(e?.message || e).slice(0, 140));
      } finally {
        setBusy(false);
      }
    },
    [lang],
  );

  const amounts = text ? moneyCandidates(text) : [];

  return (
    <div className="glass xp-add rs-wrap">
      <div className="xp-add-title">اقرا فاتورة (OCR في المتصفح)</div>
      <p className="hint">
        اختار صورة الفاتورة، والنص بيتقرا على جهازك — الصورة ما بتترفعش على أي سيرفر. الأداة ما بتكتبش المبلغ لوحدها:
        بتوريك النص والأرقام، وإنت اللي تختار.
      </p>
      <div className="co-form">
        <select className="xp-input" value={lang} onChange={(e) => setLang(e.target.value as any)} disabled={busy}>
          <option value="ara+eng">عربي + إنجليزي</option>
          <option value="eng">إنجليزي بس</option>
        </select>
        <input
          ref={inputRef}
          className="xp-input"
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void run(f);
          }}
        />
        {busy ? <span className="co-dim mono">بقرا… {progress}%</span> : null}
        {ms !== null && !busy ? <span className="co-dim mono">خلصت في {(ms / 1000).toFixed(1)} ثانية</span> : null}
      </div>
      {err ? <div className="banner">{err}</div> : null}
      {text ? (
        <>
          <div className="co-sec">الأرقام اللي لقيتها — دوس على واحد يحطه في المبلغ</div>
          <div className="rs-amounts">
            {amounts.length === 0 ? <span className="hint">مفيش أرقام واضحة في الصورة.</span> : null}
            {amounts.map((a) => (
              <button key={a} className="btn-sm" onClick={() => onAmount(a, text)}>
                {a}
              </button>
            ))}
          </div>
          <div className="co-sec">النص اللي اتقرا (زي ما هو)</div>
          <pre className="rs-text">{text}</pre>
          <button
            className="btn-sm"
            onClick={() => {
              setText('');
              if (inputRef.current) inputRef.current.value = '';
            }}
          >
            امسح القراءة
          </button>
        </>
      ) : null}
    </div>
  );
}
