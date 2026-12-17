'use client';

import { useEffect, useState } from 'react';

/**
 * مدخل الديمو: بيطلب جلسة زائر من السيرفر ويدخل على اللوحة على طول.
 *
 * مفيش كلمة سر ومفيش إعداد: السيرفر بيعمل سجل دخول داخلي لو مش موجود، بيصفّر
 * الديمو لو بقى قديم، وبيدّي كوكي جلسة. لو الجلسة اترفضت (ديمو مقفول على
 * كلمة السر)، بنرجّع لصفحة الدخول العادية بنفس الشكل.
 */
export default function DemoEntry() {
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/demo/session', { method: 'POST' });
        if (r.ok) {
          window.location.replace('/');
          return;
        }
        const j = await r.json().catch(() => null);
        if (alive) setErr(j?.detail || 'الديمو مش مفتوح دلوقتي.');
      } catch {
        if (alive) setErr('مش عارفة أوصل للسيرفر.');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="login-wrap login-stage">
      <div className="login-card login-bar">
        <div className="lockup login-lockup">
          <img className="brand-mark login-mark" src="/brand/trident.png" alt="" width={26} height={51} />
          <div className="login-lockup-text">
            <div className="lockup-name">Lucy 936</div>
            <div className="lockup-sub">ديمو</div>
          </div>
        </div>
        {err ? (
          <>
            <p className="hint">{err}</p>
            <p className="hint">
              <a href="/login">صفحة الدخول</a>
            </p>
          </>
        ) : (
          <p className="hint">بندخل الديمو…</p>
        )}
      </div>
    </div>
  );
}
