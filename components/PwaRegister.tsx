'use client';

import { useEffect } from 'react';

/**
 * تسجيل الـservice worker — على HTTPS بس، وفي الإنتاج بس.
 * الشل بيتخزن، وبيانات المستخدم لأ (public/sw.js).
 */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    const t = setTimeout(() => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }, 1200);
    return () => clearTimeout(t);
  }, []);
  return null;
}
