'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Orbits } from './Cosmos';

/**
 * المكتب 3D — المرحلة ٣.
 *
 * واجهة فوق نفس البيانات، مش نظام تاني: نفس الشركات ونفس الأدوار ونفس
 * السجلات، بس معروضة كمكان. كل شركة أوضة، وكل دور مكتب جواها، وحالة المكتب
 * بتتحرك مع حالة الدور الحقيقية (بيشتغل / مستني قرارك / مستني مراجعة / فاضي /
 * مقفول)، وورقة المكتب بتفتح سجل الدور نفسه اللي في تاب الشركات.
 *
 * الشاشة دي قراءة بس: مفيش أي كتابة ولا أي تغيير من هنا. كل اللي بيتعمل
 * على اللوحة بيتعمل من تاب الشركات بإيد صاحب اللوحة.
 */

type Role = {
  id: string;
  name: string;
  instructions: string;
  memory: { id: string; text: string; at: string }[];
  limits: { spend: number | null; canMessage: string[]; accounts: string[] };
  perf: { jobs: number; accepted: number; rejected: number };
  archived?: boolean;
};

type Company = { id: string; name: string; note: string; roles: Role[]; archived?: boolean };

type LiveEvent = { id: string; at: string; kind: string; text: string; why?: string; roleId?: string };
type RoleLive = {
  roleId: string;
  state: 'paused' | 'waiting' | 'working' | 'reviewing' | 'idle';
  jobTitle: string | null;
  lastAt: string | null;
};

const STATE_LABEL: Record<string, string> = {
  paused: 'مقفول',
  waiting: 'مستني قرارك',
  working: 'بيشتغل',
  reviewing: 'مستني مراجعة',
  idle: 'فاضي',
};

const KIND_LABEL: Record<string, string> = {
  assign: 'توزيع',
  deliver: 'تسليم',
  review: 'مراجعة',
  decision: 'قرار',
  limits: 'حدود',
  memory: 'ذاكرة',
  hire: 'توظيف',
  fire: 'فصل',
  inbox: 'صندوق',
  'inbox-answer': 'رد',
  company: 'شركة',
};

const stamp = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** مواضع المكاتب في الأوضة — شبكة بسيطة، والمكتب الأول في النص. */
function deskSpot(i: number, total: number) {
  const cols = total <= 1 ? 1 : total <= 4 ? 2 : 3;
  const rows = Math.ceil(total / cols);
  const col = i % cols;
  const row = Math.floor(i / cols);
  const x = cols === 1 ? 50 : 20 + (col * 60) / (cols - 1);
  const y = rows === 1 ? 52 : 30 + (row * 46) / Math.max(1, rows - 1);
  return { x, y };
}

/** الكوزموس جنب المكتب: نفس الكواكب ونفس الأرقام اللي في الشريط، بتتحدث مع المكتب. */
export type CosmosRow = { id: string; name: string; glyph: string; stat: string; wired: boolean };

export default function Office3D({ cosmos, onOpen }: { cosmos?: CosmosRow[]; onOpen?: (id: string) => void } = {}) {
  const [doc, setDoc] = useState<{ companies: Company[] } | null>(null);
  const [live, setLive] = useState<{ roles: RoleLive[]; events: LiveEvent[] } | null>(null);
  const [companyId, setCompanyId] = useState<string>('');
  const [roleId, setRoleId] = useState<string>('');
  const [tilt, setTilt] = useState(56);
  const [spin, setSpin] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [err, setErr] = useState('');
  const drag = useRef<{ x: number; y: number; tilt: number; spin: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([
        fetch('/api/companies', { cache: 'no-store' }),
        fetch('/api/live', { cache: 'no-store' }),
      ]);
      if (!a.ok || !b.ok) return;
      const ja = await a.json();
      const jb = await b.json();
      setDoc({ companies: ja.doc?.companies || [] });
      setLive({ roles: jb.roles || [], events: jb.events || [] });
      setErr('');
    } catch {
      setErr('مش عارفة أوصل للوحة.');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  const companies = doc?.companies || [];
  const active = companies.find((c) => c.id === companyId) || companies[0] || null;

  useEffect(() => {
    if (!companyId && companies[0]) setCompanyId(companies[0].id);
  }, [companies, companyId]);

  const stateOf = useMemo(() => {
    const m = new Map<string, RoleLive>();
    for (const r of live?.roles || []) m.set(r.roleId, r);
    return m;
  }, [live]);

  const activeRole = active?.roles.find((r) => r.id === roleId) || null;
  const feed = useMemo(() => {
    if (!activeRole) return [];
    return (live?.events || []).filter((e) => e.roleId === activeRole.id).slice(0, 20);
  }, [live, activeRole]);

  // اللف بيبدأ بعد حركة بسيطة، ومفيش قفل للمؤشر قبل كده — عشان الضغط على
  // مكتب يفضل ضغطة على المكتب مش سحبة على الأوضة.
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, tilt, spin };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
    if (!(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    setSpin(Math.max(-34, Math.min(34, d.spin + dx * 0.18)));
    setTilt(Math.max(34, Math.min(74, d.tilt - dy * 0.16)));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  // عجلة الماوس بتقرّب وتبعّد، والضغط على مكتب بيقرّب عليه
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((z) => Math.max(0.75, Math.min(1.6, z - e.deltaY * 0.0012)));
  };
  const focusRole = (id: string) => {
    setRoleId((cur) => (cur === id ? '' : id));
    setZoom((z) => (roleId === id ? 1 : Math.min(1.45, Math.max(1.05, z))));
  };

  const cosmosCol = cosmos && cosmos.length > 0 && (
    <aside className="of-cosmos glass settings" aria-label="الكوزموس جنب المكتب">
      <h2>الكوزموس</h2>
      <p className="co-dim">نفس اللوحة، من فوق: الكواكب وأرقامها بتتحدث مع المكتب في نفس اللحظة.</p>
      <div className="of-orbits">
        <Orbits wired={cosmos.map((c) => c.wired)} />
      </div>
      {cosmos.map((c) => (
        <button
          key={c.id}
          type="button"
          className={`of-crow${c.wired ? '' : ' closed'}`}
          onClick={() => onOpen?.(c.id)}
          title={`${c.name} — ${c.stat}`}
        >
          <span className="of-cglyph">{c.glyph}</span>
          <span className="of-cname">{c.name}</span>
          <span className="co-dim mono">{c.stat}</span>
        </button>
      ))}
    </aside>
  );

  return (
    <div className="of-wrap">
      {err && <p className="hint bad">{err}</p>}
      <div className={cosmosCol ? 'of-split' : ''}>

      <div className="glass settings" style={{ marginBottom: 12 }}>
        <h2>مكتب الشركات — 3D</h2>
        <p>
          نفس الشركات ونفس الأدوار ونفس السجلات، بس معروضة كمكان: كل شركة أوضة، وكل دور مكتب جواها. لون المكتب
          بيقول حالته الحقيقية دلوقتي، والضغط على المكتب بيفتح سجل الدور. الشاشة دي للعرض بس — مفيش أي تغيير بيتعمل منها.
        </p>

        <div className="of-tabs">
          {companies.length === 0 && <span className="hint">مفيش شركات لسه — اعمل أول شركة من تاب «الشركات».</span>}
          {companies.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`of-tab${active?.id === c.id ? ' on' : ''}`}
              onClick={() => {
                setCompanyId(c.id);
                setRoleId('');
              }}
            >
              {c.name}
              {c.archived ? ' (مؤرشفة)' : ''}
              <span className="co-dim"> {c.roles.filter((r) => !r.archived).length} مكتب</span>
            </button>
          ))}
        </div>

        {active && (
          <>
            <div
              className="of-stage"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
              role="presentation"
            >
              <div className="of-stars" aria-hidden="true" />
              <div className="of-room" style={{ transform: `rotateX(${tilt}deg) rotateZ(${spin}deg) scale(${zoom})` }}>
                <div className="of-floor" aria-hidden="true" />
                <div className="of-wall" aria-hidden="true" />
                {active.roles.length === 0 && <p className="of-empty">الأوضة فاضية — مفيش أدوار في الشركة دي لسه.</p>}
                {active.roles.map((r, i) => {
                  const spot = deskSpot(i, active.roles.length);
                  const st = stateOf.get(r.id);
                  const state = r.archived ? 'paused' : st?.state || 'idle';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className={`of-desk st-${state}${roleId === r.id ? ' on' : ''}`}
                      style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                      onClick={() => focusRole(r.id)}
                      onPointerDown={(e) => e.stopPropagation()}
                      title={`${r.name} — ${STATE_LABEL[state]}`}
                    >
                      <span className="of-desk-top" aria-hidden="true">
                        <span className="of-screen" />
                      </span>
                      <span className="of-plate">
                        <b>{r.name}</b>
                        <span className="of-state">{STATE_LABEL[state]}</span>
                      </span>
                      {st?.jobTitle && <span className="of-job">{st.jobTitle}</span>}
                    </button>
                  );
                })}
              </div>
              <div className="of-hint">اسحب تلف الأوضة · عجلة الماوس تقرّب · اضغط على مكتب تقرّب عليه</div>
            </div>

            <div className="of-legend">
              <span className="of-key st-working">بيشتغل</span>
              <span className="of-key st-waiting">مستني قرارك</span>
              <span className="of-key st-reviewing">مستني مراجعة</span>
              <span className="of-key st-idle">فاضي</span>
              <span className="of-key st-paused">مقفول</span>
            </div>

            {activeRole ? (
              <div className="of-role">
                <div className="co-sec">
                  مكتب «{activeRole.name}» — {STATE_LABEL[stateOf.get(activeRole.id)?.state || (activeRole.archived ? 'paused' : 'idle')]}
                </div>
                <p className="co-dim">
                  سقف الصرف: {activeRole.limits.spend === null ? 'مفيش' : `${activeRole.limits.spend} ج.م`} · جهات مسموحة:{' '}
                  {activeRole.limits.canMessage.length} · حسابات: {activeRole.limits.accounts.length} · سجل الأداء:{' '}
                  {activeRole.perf.jobs} شغلانة / {activeRole.perf.accepted} مقبولة / {activeRole.perf.rejected} مرفوضة
                </p>
                {activeRole.instructions && <p className="co-note">تعليمات الدور: {activeRole.instructions}</p>}
                {activeRole.memory.length > 0 && (
                  <>
                    <div className="co-sec">ذاكرة الدور ({activeRole.memory.length})</div>
                    {activeRole.memory.slice(0, 6).map((m) => (
                      <div key={m.id} className="co-mem">
                        <span>{m.text}</span>
                      </div>
                    ))}
                  </>
                )}
                <div className="co-sec">سجل المكتب — لحظة بلحظة</div>
                {feed.length === 0 ? (
                  <p className="hint">مفيش حركة على الدور ده لسه.</p>
                ) : (
                  feed.map((e) => (
                    <div key={e.id} className="live-row">
                      <span className={`live-kind k-${e.kind}`}>{KIND_LABEL[e.kind] || e.kind}</span>
                      <span className="live-text">
                        {e.text}
                        {e.why ? <span className="co-dim"> — {e.why}</span> : null}
                      </span>
                      <span className="co-dim mono">{stamp(e.at)}</span>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <p className="hint">اضغط على أي مكتب تشوف اللي عليه.</p>
            )}
          </>
        )}
      </div>
      {cosmosCol}
      </div>
    </div>
  );
}
