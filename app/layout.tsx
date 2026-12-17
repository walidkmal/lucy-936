import './globals.css';
import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans_Arabic } from 'next/font/google';
import EdgeFade from '../components/EdgeFade';
import PwaRegister from '../components/PwaRegister';
import { BOARD_TZ, boardTitle } from '@/lib/board-config';
import { getOwnerName } from '@/lib/owner';
import { DEMO_BANNER, demoMode } from '@/lib/demo';

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-ar',
});

export async function generateMetadata(): Promise<Metadata> {
  const owner = await getOwnerName();
  return {
    title: boardTitle(owner),
    description: 'لوحة شغل خاصة',
    robots: { index: false, follow: false, nocache: true },
    manifest: '/manifest.webmanifest',
    openGraph: {
      type: 'website',
      title: boardTitle(owner),
      description: 'لوحة شغل واحدة: مشاريع وخطط وشركات وأدوار ومصاريف.',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Lucy 936 — لوحة شغل' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: boardTitle(owner),
      description: 'لوحة شغل واحدة: مشاريع وخطط وشركات وأدوار ومصاريف.',
      images: ['/og.png'],
    },
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
        { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#070409',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const themeBoot =
    "(function(){try{var m=localStorage.getItem('lucy.theme.mode')||'dark';" +
    `var h=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'${BOARD_TZ}',hour:'2-digit',hour12:false}).format(new Date()))%24;` +
    "var t=(m==='light'||m==='dark')?m:((h>=6&&h<12)?'light':'dark');document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();";
  return (
    <html lang="ar" dir="rtl" className={arabic.variable}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
        {demoMode() && (
          <div className="demo-banner" role="status">
            {DEMO_BANNER}
          </div>
        )}
        {children}
        <EdgeFade />
        <PwaRegister />
      </body>
    </html>
  );
}
