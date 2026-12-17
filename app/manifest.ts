import type { MetadataRoute } from 'next';

/**
 * تثبيت اللوحة على الموبايل (PWA).
 *
 * المانيفست بيقول للمتصفح: دي لوحة تتثبت، تفتح من غير شريط المتصفح، وأيقونتها
 * هي أيقونة اللوحة. الـservice worker (public/sw.js) بيخزّن شكل الصفحة بس
 * (خطوط وأسلوب وسكربتات) — مفيش أي بيانات مستخدم بتتخزن، عشان ما تبقاش فيه
 * نسخة قديمة من أرقامه على الجهاز.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lucy 936 — لوحة الشغل',
    short_name: 'Lucy 936',
    description: 'لوحة شغل خاصة: مشاريع، خطط، شركات وأدوار، ومصاريف.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    dir: 'rtl',
    lang: 'ar',
    background_color: '#070409',
    theme_color: '#c9a227',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
