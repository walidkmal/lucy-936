'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { PLAN_STATE_LABEL, allCounts, planCounts, sortedItems, type Plan } from '@/lib/plans';

const shortDate = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * جدول حالة الخطط — الكوكب اللي بيجاوب على سؤال واحد: الخطة دي اتنفذ منها إيه
 * فعلًا؟ البند وحالته والإصدار اللي نزل فيه والتاريخ، ومن غير أي نسبة تقديرية.
 *
 * القراءة من /api/plans (اللي بيزرع الجدول أول مرة)، والكتابة من إنستنكت مع
 * كل إصدار. الشاشة دي للقراءة — عشان الحالة تفضل من مصدر واحد.
 */
/**
 * صورة تقدّم الخطة — بتترسم في المتصفح على canvas، والأرقام جاية من نفس
 * بيانات الجدول (مفيش رقم مكتوب بالإيد). العربي بيتشكّل صح لأن الرسم في
 * المتصفح نفسه، وبيستخدم نفس خط اللوحة.
 */
function drawShareCard(plan: Plan): string | null {
  try {
    const c = planCounts(plan);
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const fam = getComputedStyle(document.body).fontFamily || 'sans-serif';

    // خلفية
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0d0812');
    g.addColorStop(0.55, '#17101f');
    g.addColorStop(1, '#0d0812');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';

    // هيدر
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(W - 96, 80, 8, 96);
    ctx.fillStyle = '#f3e6c8';
    ctx.font = `700 46px ${fam}`;
    ctx.fillText('Lucy 936', W - 120, 128);
    ctx.fillStyle = '#8d8074';
    ctx.font = `400 26px ${fam}`;
    ctx.fillText('لوحة واحدة بتشغّل الشغل كله', W - 120, 168);

    // اسم الخطة
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 52px ${fam}`;
    const name = plan.name.length > 34 ? plan.name.slice(0, 33) + '…' : plan.name;
    ctx.fillText(name, W - 96, 300);
    if (plan.version) {
      ctx.fillStyle = '#c9a227';
      ctx.font = `400 30px ${fam}`;
      ctx.fillText(plan.version, W - 96, 344);
    }

    // العدادات
    const stats: Array<[number, string, string]> = [
      [c.built, 'اتبني', '#7ddc9a'],
      [c.inProgress, 'شغال عليه', '#e0b451'],
      [c.paper, 'على الورق', '#8d8074'],
    ];
    let x = W - 96;
    for (const [n, label, color] of stats) {
      ctx.fillStyle = color;
      ctx.font = `700 76px ${fam}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(n), x, 470);
      ctx.fillStyle = '#b9a98f';
      ctx.font = `400 28px ${fam}`;
      ctx.fillText(label, x, 512);
      x -= 300;
    }
    ctx.fillStyle = '#5c5348';
    ctx.font = `400 26px ${fam}`;
    ctx.fillText('من ' + c.total + ' بند', W - 96, 566);

    // آخر البنود اللي اتبنت
    ctx.strokeStyle = '#2a2130';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W - 96, 606);
    ctx.lineTo(96, 606);
    ctx.stroke();

    ctx.fillStyle = '#c9a227';
    ctx.font = `700 30px ${fam}`;
    ctx.fillText('آخر اللي اتبنى', W - 96, 664);

    const built = plan.items.filter((i) => i.state === 'built').slice(-6).reverse();
    let y = 726;
    for (const it of built) {
      ctx.fillStyle = '#7ddc9a';
      ctx.font = `400 24px ${fam}`;
      ctx.fillText('●', W - 96, y);
      ctx.fillStyle = '#ece3d6';
      ctx.font = `400 30px ${fam}`;
      const t = it.title.length > 40 ? it.title.slice(0, 39) + '…' : it.title;
      ctx.fillText(t, W - 136, y);
      if (it.version) {
        ctx.fillStyle = '#8d8074';
        ctx.font = `400 22px ${fam}`;
        ctx.fillText(it.version, 110, y);
      }
      y += 64;
    }
    if (built.length === 0) {
      ctx.fillStyle = '#8d8074';
      ctx.font = `400 28px ${fam}`;
      ctx.fillText('لسه مفيش بند اتبنى في الخطة دي.', W - 96, 726);
    }

    // فوتر
    const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' });
    ctx.fillStyle = '#5c5348';
    ctx.font = `400 24px ${fam}`;
    ctx.fillText(today, W - 96, H - 70);
    ctx.textAlign = 'left';
    ctx.fillText('lucy936', 96, H - 70);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export default function PlansPlanet({ initial }: { initial?: Plan[] }) {
  const [plans, setPlans] = useState<Plan[]>(initial || []);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(initial ? 'ready' : 'loading');
  const [share, setShare] = useState<Record<string, string>>({});
  const [shareErr, setShareErr] = useState('');

  useEffect(() => {
    let alive = true;
    fetch('/api/plans', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('bad'))))
      .then((j) => {
        if (!alive) return;
        setPlans(Array.isArray(j?.plans) ? j.plans : []);
        setState('ready');
      })
      .catch(() => {
        if (alive) setState((s) => (s === 'ready' ? s : 'failed'));
      });
    return () => {
      alive = false;
    };
  }, []);

  const totals = useMemo(() => allCounts(plans), [plans]);

  if (state === 'loading') return <div className="hint">بجيب جدول الخطط…</div>;
  if (state === 'failed') {
    return <div className="banner">مش عارفة أجيب جدول الخطط دلوقتي. جرّب تحديث الصفحة.</div>;
  }

  if (plans.length === 0) {
    return (
      <div className="glass plan-card">
        <p className="hint" style={{ margin: 0 }}>
          مفيش خطة مسجلة لسه. أول خطة بتتسجل هنا بند بند، وكل بند بياخد حالته الحقيقية: اتبني، شغال عليه، أو على الورق.
        </p>
      </div>
    );
  }

  return (
    <div className="plan-wrap">
      <div className="plan-sum glass">
        <div className="plan-sum-kv">
          <b className="mono">{totals.built}</b>
          <span>اتبني</span>
        </div>
        <div className="plan-sum-kv">
          <b className="mono">{totals.inProgress}</b>
          <span>شغال عليه</span>
        </div>
        <div className="plan-sum-kv">
          <b className="mono">{totals.paper}</b>
          <span>على الورق</span>
        </div>
        <div className="plan-sum-kv">
          <b className="mono">{totals.total}</b>
          <span>إجمالي البنود</span>
        </div>
      </div>

      {plans.map((plan) => {
        const c = planCounts(plan);
        return (
          <section className="glass plan-card" key={plan.id}>
            <header className="plan-head">
              <div className="plan-head-main">
                <h3>
                  {plan.name}
                  {plan.version ? <span className="mono plan-ver">{plan.version}</span> : null}
                </h3>
                {plan.note ? <p className="hint plan-note">{plan.note}</p> : null}
                <p className="hint plan-sub">
                  {c.built} من {c.total} اتبني · آخر تحديث <span className="mono">{shortDate(plan.updatedAt)}</span>
                </p>
              </div>
              <div className="plan-head-actions">
                <button
                  className="btn-sm"
                  onClick={() => {
                    const url = drawShareCard(plan);
                    if (!url) {
                      setShareErr('مش قادر أرسم الصورة في المتصفح ده.');
                      return;
                    }
                    setShareErr('');
                    setShare((s) => ({ ...s, [plan.id]: url }));
                  }}
                >
                  صوّر التقدّم
                </button>
                {plan.source ? (
                  <a className="plan-src" href={plan.source} target="_blank" rel="noopener noreferrer">
                    الخطة الأصلية
                  </a>
                ) : null}
              </div>
            </header>

            {share[plan.id] ? (
              <div className="plan-share">
                <img className="plan-share-img" src={share[plan.id]} alt={'صورة تقدّم ' + plan.name} />
                <div className="co-row-actions">
                  <a className="btn-sm primary" href={share[plan.id]} download={'lucy936-' + plan.id + '.png'}>
                    نزّل الصورة
                  </a>
                  <button className="btn-sm" onClick={() => setShare((s) => ({ ...s, [plan.id]: '' }))}>
                    اقفلها
                  </button>
                </div>
              </div>
            ) : null}
            {shareErr ? <div className="banner">{shareErr}</div> : null}

            <div className="plan-table" role="table" aria-label={`حالة بنود ${plan.name}`}>
              <div className="plan-row plan-th" role="row">
                <span role="columnheader">البند</span>
                <span role="columnheader">الحالة</span>
                <span role="columnheader">الإصدار</span>
                <span role="columnheader">التاريخ</span>
              </div>
              {(() => {
                // خطة فيها مجموعات (مراحل) بتتحفظ بترتيبها هي، وبتتعرض بعنوان لكل مرحلة.
                // خطة من غير مجموعات بتترتب بالحالة: اتبني الأول، وبعده شغال عليه، وبعده على الورق.
                const grouped = plan.items.some((i) => i.group);
                const rows = grouped ? plan.items : sortedItems(plan);
                let lastGroup = '';
                return rows.map((it) => {
                  const showHead = grouped && Boolean(it.group) && it.group !== lastGroup;
                  if (showHead) lastGroup = it.group as string;
                  const groupItems = showHead ? rows.filter((r) => r.group === it.group) : [];
                  return (
                    <Fragment key={it.id}>
                      {showHead ? (
                        <div className="plan-group" role="row">
                          <span role="cell">{it.group}</span>
                          <span className="mono plan-group-num" role="cell">
                            {groupItems.filter((r) => r.state === 'built').length} من {groupItems.length}
                          </span>
                        </div>
                      ) : null}
                      <div className={`plan-row st-row-${it.state}`} role="row">
                        <span className="plan-item" role="cell">
                          <b>{it.title}</b>
                          {it.note ? <em>{it.note}</em> : null}
                          {it.decision ? <em className="plan-decision">قرار مفتوح: {it.decision}</em> : null}
                          <span className="plan-meta mono">
                            {it.version || '—'} · {it.date || '—'}
                          </span>
                        </span>
                        <span role="cell">
                          <span className={`plan-state st-${it.state}`}>{PLAN_STATE_LABEL[it.state]}</span>
                        </span>
                        <span className="mono plan-cell" role="cell">
                          {it.version || '—'}
                        </span>
                        <span className="mono plan-cell" role="cell">
                          {it.date || '—'}
                        </span>
                      </div>
                    </Fragment>
                  );
                });
              })()}
            </div>
          </section>
        );
      })}

      <p className="hint plan-foot">
        الجدول ده هو مصدر الحقيقة الوحيد لتنفيذ الخطة. الحالة واحدة من تلاتة بس، والإصدار هو اللي نزل فيه البند فعلًا —
        مش اللي الخطة قالت إنه جاي.
      </p>
    </div>
  );
}
