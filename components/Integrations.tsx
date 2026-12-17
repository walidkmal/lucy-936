'use client';

import { useEffect, useState } from 'react';
import { OPTIONAL_SERVICES, configuredCount, isServiceUrl } from '@/lib/integrations';

/**
 * «خدمات اختيارية» في الإعدادات: مكان واحد فيه خانة رابط لكل خدمة، وبطاقة
 * واحدة بتعرض المتظبط واللي لأ.
 *
 * اللوحة مش بتتصل بأي خدمة من دول: مفيش fetch، مفيش فحص حالة من السيرفر،
 * مفيش بيانات بتتبعت. اللي بيتحفظ هو الرابط اللي إنت كتبته، وبس.
 */
export default function IntegrationsCard({
  value,
  onChange,
}: {
  value: Record<string, string> | undefined;
  onChange: (next: Record<string, string>) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(value || {});

  useEffect(() => {
    setDraft(value || {});
  }, [value]);

  const map = value || {};
  const ready = configuredCount(map);

  function commit(id: string, raw: string) {
    const text = raw.trim();
    const next: Record<string, string> = { ...map };
    if (text) next[id] = text;
    else delete next[id];
    onChange(next);
  }

  return (
    <div className="glass settings" style={{ marginBottom: 12 }}>
      <h2>خدمات اختيارية (برّه اللوحة)</h2>
      <p>
        دي أدوات بتشتغل على سيرفرك إنت، مش جوه اللوحة. اللي بتعمله هنا إنك تسجّل رابط نسختك، عشان اللوحة تعرف إنها
        موجودة وإنت تلاقيها في مكان واحد. <b>اللوحة مش بتتصل بأي خدمة من دول</b> ولا بتقرا منها ولا بتبعتلها حاجة —
        الرابط بيتخزن زي ما كتبته، والاتصال بيحصل لما تطلبه إنت.
      </p>

      <div className="integ-sum">
        <span className="mono">{ready} من {OPTIONAL_SERVICES.length} متظبطين</span>
        {OPTIONAL_SERVICES.map((s) => (
          <span key={s.id} className={`chip ${isServiceUrl(map[s.id] || '') ? 'green' : ''}`}>
            {s.name}
          </span>
        ))}
      </div>

      <div className="integ-list">
        {OPTIONAL_SERVICES.map((s) => {
          const v = draft[s.id] ?? map[s.id] ?? '';
          const bad = v.trim().length > 0 && !isServiceUrl(v);
          return (
            <label key={s.id} className="integ-row">
              <span className="integ-name">
                <b>{s.name}</b>
                <em>{s.what}</em>
              </span>
              <input
                className="g-input integ-input"
                dir="ltr"
                type="url"
                inputMode="url"
                placeholder={s.hint}
                value={v}
                onChange={(e) => setDraft((d) => ({ ...d, [s.id]: e.target.value }))}
                onBlur={(e) => commit(s.id, e.target.value)}
              />
              <span className={`integ-state ${isServiceUrl(v) ? 'on' : ''}`}>
                {isServiceUrl(v) ? 'متظبط' : v.trim() ? (bad ? 'الرابط مش سليم' : 'مش متظبط') : 'مش متظبط'}
              </span>
            </label>
          );
        })}
      </div>
      <p className="hint" style={{ marginBottom: 0 }}>
        سيب الخانة فاضية لو الخدمة مش عندك. أي خدمة محتاجة سيرفر بتتسطب على حسابك إنت، واللوحة مالهاش دعوة بيها.
      </p>
    </div>
  );
}
