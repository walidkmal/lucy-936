'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * كود QR بيتولّد في المتصفح بمكتبة محلية (qrcode، MIT).
 *
 * مفيش مفتاح، مفيش تكلفة، ومفيش طرف تالت: اللينك مش بيتخرج من جهازك. اللوحة
 * بتقرا اللينك اللي الكود بيشاور عليه وبتفتح المشروع على طول.
 */
export default function QrCode({
  value,
  size = 190,
  caption,
}: {
  value: string;
  size?: number;
  caption?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const QR = await import('qrcode');
        if (!canvasRef.current || !alive) return;
        await QR.toCanvas(canvasRef.current, value, {
          width: size,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0b0710', light: '#ffffff' },
        });
        setErr('');
      } catch (e: any) {
        if (alive) setErr('مش قادر أرسم الكود.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [value, size]);

  return (
    <div className="qr-box">
      {err ? <p className="hint">{err}</p> : <canvas ref={canvasRef} width={size} height={size} aria-label={caption || 'QR'} />}
      <span className="qr-link mono" dir="ltr">
        {value}
      </span>
      {caption ? <span className="qr-cap">{caption}</span> : null}
    </div>
  );
}
