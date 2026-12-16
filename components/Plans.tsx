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
export default function PlansPlanet({ initial }: { initial?: Plan[] }) {
  const [plans, setPlans] = useState<Plan[]>(initial || []);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(initial ? 'ready' : 'loading');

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
              {plan.source ? (
                <a className="plan-src" href={plan.source} target="_blank" rel="noopener noreferrer">
                  الخطة الأصلية
                </a>
              ) : null}
            </header>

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
