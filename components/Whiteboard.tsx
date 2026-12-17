'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import '@excalidraw/excalidraw/index.css';

/**
 * السبورة — Excalidraw جوه اللوحة (MIT).
 *
 * الرسمة بتتحفظ JSON في نفس مكان اللوحة، جنب المشروع لو اخترت مشروع.
 * مفيش سيرفر خارجي ولا حساب: كل حاجة على اللوحة.
 */

const Excalidraw = dynamic(async () => (await import('@excalidraw/excalidraw')).Excalidraw, {
  ssr: false,
  loading: () => <p className="hint">بحمّل السبورة…</p>,
});

type Option = { key: string; label: string };

export default function WhiteboardPlanet({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const options: Option[] = [{ key: 'main', label: 'سبورة عامة' }, ...projects.map((p) => ({ key: p.id, label: p.name }))];
  const [key, setKey] = useState('main');
  const [initial, setInitial] = useState<any>(null);
  const [status, setStatus] = useState('');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const timer = useRef<any>(null);
  const latest = useRef<any>(null);
  const api = useRef<any>(null);

  const load = useCallback(async (k: string) => {
    setErr('');
    setStatus('بفتح الرسمة…');
    try {
      const r = await fetch('/api/whiteboard?key=' + encodeURIComponent(k), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || 'مش قادر أقرا الرسمة');
      const d = j.drawing;
      setInitial(
        d && Array.isArray(d.elements)
          ? { elements: d.elements, appState: { ...(d.appState || {}), viewBackgroundColor: '#0d0812' }, files: d.files || {} }
          : null,
      );
      setSavedAt(j.savedAt || null);
      setStatus('');
    } catch (e: any) {
      setErr(e?.message || 'حصلت مشكلة');
      setStatus('');
    }
  }, []);

  useEffect(() => {
    setInitial(null);
    void load(key);
  }, [key, load]);

  const save = useCallback(
    async (els: readonly any[], state: any, files: any) => {
      const drawing = { type: 'excalidraw', version: 2, elements: els, appState: { viewBackgroundColor: '#0d0812' }, files: files || {} };
      try {
        const r = await fetch('/api/whiteboard', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ key, drawing }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j?.error || 'مش قادر أحفظ');
        setSavedAt(j.savedAt);
        setStatus('اتحفظت');
        setTimeout(() => setStatus(''), 1500);
      } catch (e: any) {
        setErr(e?.message || 'الحفظ فشل');
      }
    },
    [key],
  );

  return (
    <div className="wb-wrap">
      <div className="co-form wb-bar">
        <select className="g-input" value={key} onChange={(e) => setKey(e.target.value)}>
          {options.map((o) => (
            <option key={o.key} value={o.key}>{o.label}</option>
          ))}
        </select>
        <button
          className="btn-sm primary"
          onClick={() => {
            const els = api.current?.getSceneElements?.() || latest.current?.elements || [];
            const st = api.current?.getAppState?.() || latest.current?.appState || {};
            const files = api.current?.getFiles?.() || {};
            void save(els, st, files);
          }}
        >
          احفظ الرسمة
        </button>
        <span className="co-dim mono">
          {status || (savedAt ? 'آخر حفظ: ' + new Date(savedAt).toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'لسه ما اتحفظتش')}
        </span>
      </div>
      {err ? <div className="banner">{err}</div> : null}
      <div className="wb-canvas">
        <Excalidraw
          key={key + (initial ? '-loaded' : '-empty')}
          initialData={initial || undefined}
          excalidrawAPI={(a: any) => {
            api.current = a;
          }}
          onChange={(els: readonly any[], st: any, files: any) => {
            latest.current = { elements: els, appState: st, files };
          }}
          theme="dark"
          langCode="ar-SA"
        />
      </div>
      <p className="today-foot">
        السبورة من Excalidraw (MIT). الرسمة بتتحفظ JSON على اللوحة نفسها — مفيش سيرفر برّه ومفيش حساب. لو اخترت مشروع،
        الرسمة بتتحفظ جنبه.
      </p>
    </div>
  );
}
