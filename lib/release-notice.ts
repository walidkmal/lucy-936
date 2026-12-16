import type { Board } from './types';
import { APP_VERSION, UPSTREAM, compareVersions } from './release';

/**
 * فحص التحديث وتنبيه النسخة الجديدة.
 *
 * المصدر الوحيد هو إصدارات GitHub بتاعة الريبو الأصلي — نفس المصدر اللي
 * scripts/update.mjs بينزّل منه، فالتنبيه واللي بيتطبّق ما يختلفوش.
 * الاصطلاح: أول سطر في وصف الإصدار هو سطر التغيير المختصر، والباقي تفاصيل.
 */

export type ReleaseInfo = { tag: string; publishedAt: string | null; body: string };

export type Notice = {
  current: string;
  latest: string;
  publishedAt: string | null;
  oneLine: string;
  updateAvailable: boolean;
  locked: boolean;
  /** الهوك متظبط على السيرفر؟ لو لأ، الواجهة بتشرح إزاي يتظبط بدل زرار ميت. */
  deployHook: boolean;
  /** صفحة الإصدار على GitHub — لينك مباشر لتفاصيل النسخة. */
  releaseUrl: string;
  steps: string[];
};

/** قفل الهوية شغال؟ الافتراضي نعم لو الإعداد مش مكتوب. */
export function brandLocked(board: Board | null | undefined): boolean {
  return board?.settings?.brandLock !== false;
}

export function firstLine(body: string): string {
  const line = String(body || '')
    .split('\n')
    .map((l) => l.trim().replace(/^[-*]\s*/, ''))
    .find((l) => l && !l.startsWith('#'));
  return String(line || '').slice(0, 200);
}

export async function latestRelease(): Promise<ReleaseInfo | null> {
  try {
    const res = await fetch(UPSTREAM.releasesApi, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'lucy936-board' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const rel: any = await res.json();
    const tag = String(rel?.tag_name || '');
    if (!tag) return null;
    return { tag, publishedAt: rel?.published_at || null, body: String(rel?.body || '') };
  } catch {
    return null;
  }
}

/** خطوات التحديث اللي تظهر لصاحب اللوحة، على حسب اللي متظبط عنده. */
export function updateSteps(deployHook: boolean): string[] {
  if (deployHook) {
    return [
      'لوحتك بتتحدّث لوحدها كل يوم ٦ الصبح: نسخة احتياطية للبيانات الأول، وبعدها نشر جديد بالنسخة الجديدة.',
      'لو عايز تحدّث دلوقتي: اضغط Redeploy من Vercel، أو نادي /api/release/apply بالـCRON_SECRET.',
      'بياناتك مش بتتأثر: التحديث بيغيّر الكود بس، وboard.config.json والداتابيز مش بيتلمسوا.',
    ];
  }
  return [
    'في ريبو لوحتك على جهازك: npm run update',
    'بعدها commit وpush، أو Redeploy من Vercel — النشر هو اللي بيطبّق النسخة الجديدة.',
    'بياناتك مش بتتأثر: التحديث بيغيّر الكود بس، وboard.config.json والداتابيز مش بيتلمسوا.',
    'لو مفيش ريبو عندك أصلًا (نسخت الملفات بإيدك)، نزّل الإصدار من GitHub وانسخ الكود الجديد فوق القديم.',
  ];
}

export function releaseUrlFor(tag: string): string {
  if (!tag) return '';
  return `https://github.com/${UPSTREAM.owner}/${UPSTREAM.repo}/releases/tag/${tag}`;
}

export function buildNotice(info: ReleaseInfo | null, opts: { locked: boolean; deployHook: boolean }): Notice {
  const latest = info?.tag || '';
  const updateAvailable = !opts.locked && Boolean(latest) && compareVersions(latest, APP_VERSION) > 0;
  return {
    current: APP_VERSION,
    latest,
    publishedAt: info?.publishedAt || null,
    oneLine: info ? firstLine(info.body) : '',
    updateAvailable,
    locked: opts.locked,
    deployHook: opts.deployHook,
    releaseUrl: releaseUrlFor(latest),
    steps: opts.locked ? [] : updateSteps(opts.deployHook),
  };
}
