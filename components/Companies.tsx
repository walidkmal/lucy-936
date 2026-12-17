'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * تاب الشركات — المرحلة الأولى.
 *
 * الشركة وعاء فيه أدوار. الدور له تعليماته وذاكرته وطابوره وسجل أدائه.
 * إنستنكت هو الـCOO: بيوزّع وياخد تقارير ويراجع. كل شغلانة بتحمل مسار
 * شركة ← دور ← مهمة ← تقرير، وكل قرار بيتسجل في سجل القرارات.
 *
 * مفيش أي بيانات جاهزة هنا: كل شركة وكل دور وكل حاجة فيهم بيد المستخدم.
 */

type Role = {
  id: string;
  name: string;
  instructions: string;
  memory: { id: string; text: string; at: string }[];
  limits: { spend: number | null; canMessage: string[]; accounts: string[] };
  perf: { jobs: number; accepted: number; rejected: number };
  /** تقييمات صاحب اللوحة المكتوبة — مش حساب اللوحة. */
  evals?: { id: string; text: string; at: string }[];
  archived?: boolean;
  createdAt: string;
};

type Company = { id: string; name: string; note: string; roles: Role[]; archived?: boolean; createdAt: string };

type Job = {
  id: string;
  companyId: string;
  roleId: string;
  title: string;
  brief: string;
  cost: number | null;
  status: 'queued' | 'delivered' | 'accepted' | 'rejected';
  createdAt: string;
  deliveredAt?: string;
  report?: string;
  review?: { verdict: 'accepted' | 'rejected'; why: string; at: string };
  simulated?: boolean;
  promotedTo?: string;
};

type Decision = {
  id: string;
  at: string;
  actor: 'instinct' | 'user';
  companyId?: string;
  roleId?: string;
  jobId?: string;
  action: string;
  why: string;
  touched: string;
  undoable: boolean;
  undoneAt?: string;
};

type InboxItem = {
  id: string;
  at: string;
  kind: 'approval' | 'limit' | 'question';
  companyId?: string;
  roleId?: string;
  question: string;
  status: 'open' | 'answered';
  answer?: { text: string; at: string };
};

type InterRequest = {
  id: string;
  fromCompanyId: string;
  fromRoleId?: string;
  toCompanyId: string;
  toRoleId: string;
  title: string;
  brief: string;
  cost: number | null;
  status: 'open' | 'accepted' | 'rejected';
  createdAt: string;
  decidedAt?: string;
  why?: string;
  jobId?: string;
};

type Doc = { companies: Company[]; jobs: Job[]; decisions: Decision[]; inbox: InboxItem[]; requests?: InterRequest[]; updatedAt: string };

type LiveEvent = {
  id: string;
  at: string;
  actor: 'instinct' | 'user';
  companyId?: string;
  roleId?: string;
  jobId?: string;
  kind: string;
  text: string;
  why?: string;
};

type RoleLive = {
  companyId: string;
  companyName: string;
  roleId: string;
  roleName: string;
  archived: boolean;
  state: 'paused' | 'waiting' | 'working' | 'reviewing' | 'idle';
  jobTitle: string | null;
  lastAt: string | null;
  perf: { jobs: number; accepted: number; rejected: number };
  openQuestion: string | null;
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
  request: 'طلب',
};

/** الوقت النسبي — بيتحسب على الساعة اللي جوه الصفحة، وبيتحدث مع كل سحب. */
const ago = (iso?: string | null) => {
  if (!iso) return '';
  const secs = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (secs < 45) return 'دلوقتي';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `قبل ${hrs} ساعة`;
  return `قبل ${Math.round(hrs / 24)} يوم`;
};

const STATUS_LABEL: Record<string, string> = {
  queued: 'في الطابور',
  delivered: 'اتسلّمت',
  accepted: 'اتقبلت',
  rejected: 'اترفضت',
};

const stamp = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ar-EG-u-nu-latn', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export default function Companies({ onSummary, demo = false, focus = null }: { onSummary?: (s: any) => void; demo?: boolean; focus?: { companyId?: string; roleId?: string } | null }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [live, setLive] = useState<{ events: LiveEvent[]; roles: RoleLive[]; head: string | null; serverTime: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [openCompany, setOpenCompany] = useState<string | null>(null);
  const [openRole, setOpenRole] = useState<string | null>(null);
  const [evalText, setEvalText] = useState('');
  // الكوزموس: الدوسة على شركة أو دور بتفتح التاب على الشركة/الدور ده بالظبط
  useEffect(() => {
    if (!focus?.companyId) return;
    setOpenCompany(focus.companyId);
    setOpenRole(focus.roleId || null);
    if (focus.roleId) {
      // الشركات بتتحمّل بعد أول رسم، فبنلف ندور على الدور لحد ما يظهر
      let tries = 0;
      const iv = setInterval(() => {
        const el = document.getElementById(`co-role-${focus.roleId}`);
        if (el) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          clearInterval(iv);
        } else if (++tries > 30) {
          clearInterval(iv);
        }
      }, 100);
      return () => clearInterval(iv);
    }
  }, [focus]);

  // forms — كلها فاضية، المستخدم هو اللي بيكتب
  const [co, setCo] = useState({ name: '', note: '' });
  const [role, setRole] = useState({ name: '', instructions: '', spend: '' });
  const [job, setJob] = useState({ title: '', brief: '', cost: '', simulate: false });
  const [req, setReq] = useState({ to: '', title: '', brief: '', cost: '' });
  const [reqWhy, setReqWhy] = useState<Record<string, string>>({});
  const [report, setReport] = useState('');
  const [reviewWhy, setReviewWhy] = useState('');
  const [answer, setAnswer] = useState<Record<string, string>>({});
  const [memText, setMemText] = useState('');
  const [limits, setLimits] = useState({ spend: '', canMessage: '', accounts: '' });

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/companies', { cache: 'no-store' });
      if (!res.ok) return;
      const j = await res.json();
      setDoc(j.doc);
      onSummary?.(j.summary);
    } catch {
      /* الشاشة بتفضل زي ما هي */
    }
  }, [onSummary]);

  useEffect(() => {
    void load();
  }, [load]);

  // العرض الحي: سحب كل ٤ ثواني طول ما التاب مفتوح. مفيش مفاتيح ولا خدمات برّه —
  // نفس اللوحة، وقراءة بس.
  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const res = await fetch('/api/live', { cache: 'no-store' });
        if (!res.ok) return;
        const j = await res.json();
        if (alive) {
          setLive({ events: j.events || [], roles: j.roles || [], head: j.head || null, serverTime: j.serverTime || '' });
        }
      } catch {
        /* الشبكة قطعت — بنسيب آخر حالة زي ما هي */
      }
    };
    void pull();
    const t = setInterval(pull, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  async function send(url: string, body: any, okMsg?: string) {
    // الديمو للعرض بس: مفيش كتابة، والرسالة واضحة بدل ما السيرفر يرد 403
    if (demo) {
      setErr('ده ديمو — البيانات للعرض بس، مش هتتحفظ.');
      return null;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) {
        setErr(String(j?.error || j?.reason || `فشل (${res.status})`));
        return null;
      }
      if (j?.doc) setDoc(j.doc);
      if (j?.summary) onSummary?.(j.summary);
      if (okMsg) setErr('');
      return j;
    } catch {
      setErr('مش عارفة أوصل للسيرفر.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  const companies = doc?.companies || [];
  const jobs = doc?.jobs || [];
  const decisions = doc?.decisions || [];
  const openInbox = (doc?.inbox || []).filter((i) => i.status === 'open');

  const activeCompany = companies.find((c) => c.id === openCompany) || null;
  const activeRole = activeCompany?.roles.find((r) => r.id === openRole) || null;

  const roleJobs = useMemo(
    () => (activeCompany && activeRole ? jobs.filter((j) => j.companyId === activeCompany.id && j.roleId === activeRole.id) : []),
    [jobs, activeCompany, activeRole],
  );

  useEffect(() => {
    if (!activeRole) return;
    setLimits({
      spend: activeRole.limits.spend === null ? '' : String(activeRole.limits.spend),
      canMessage: activeRole.limits.canMessage.join('، '),
      accounts: activeRole.limits.accounts.join('، '),
    });
    setMemText('');
    setReport('');
    setReviewWhy('');
    setJob({ title: '', brief: '', cost: '', simulate: false });
  }, [activeRole?.id]);

  return (
    <div className="co-wrap">
      {demo && (
        <p className="co-demo-note">
          دي <b>بيانات عرض</b> في الديمو — ٣ شركات بموظفينهم كاملة، والكتابة مقفولة. على لوحتك،
          الشركات والأدوار بتبقى بتاعتك إنت وإنستنكتك هو اللي بيملاها.
        </p>
      )}
      {err && <p className="hint bad">{err}</p>}

      {/* صندوق القرارات — فوق كل حاجة */}
      <div className="glass settings" style={{ marginBottom: 12 }}>
        <h2>صندوق القرارات {openInbox.length > 0 ? `(${openInbox.length})` : ''}</h2>
        <p>كل حاجة الـCOO أو الدور مش قادرين يقرروها بتيجي هنا، سطر لكل واحدة. مفيش حاجة بتتنفّذ وهي مستنية ردك.</p>
        {openInbox.length === 0 ? (
          <p className="hint">مفيش حاجة مستنية قرارك دلوقتي.</p>
        ) : (
          openInbox.map((item) => {
            const c = companies.find((x) => x.id === item.companyId);
            const r = c?.roles.find((x) => x.id === item.roleId);
            return (
              <div key={item.id} className="co-inbox-row">
                <span className="co-inbox-q">
                  {item.kind === 'limit' ? '⚠ ' : ''}
                  {item.question}
                  <span className="co-dim"> {c ? `— ${c.name}` : ''}{r ? ` / ${r.name}` : ''} · {stamp(item.at)}</span>
                </span>
                <span className="co-inbox-a">
                  <input
                    className="g-input"
                    placeholder="ردك…"
                    value={answer[item.id] || ''}
                    onChange={(e) => setAnswer({ ...answer, [item.id]: e.target.value })}
                  />
                  <button
                    className="btn-sm primary"
                    disabled={busy || !(answer[item.id] || '').trim()}
                    onClick={async () => {
                      const ok = await send('/api/inbox', { action: 'answer', id: item.id, answer: (answer[item.id] || '').trim() });
                      if (ok) setAnswer({ ...answer, [item.id]: '' });
                    }}
                  >
                    رد
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* العرض الحي — المرحلة ٢ */}
      <div className="glass settings" style={{ marginBottom: 12 }}>
        <h2>
          العرض الحي <span className="live-dot" aria-hidden="true" />
          <span className="co-dim">{live ? `آخر سحب ${ago(live.serverTime)}` : 'بيوصل…'}</span>
        </h2>
        <p>
          كل دور وحالته دلوقتي، وكل اللي بيحصل على اللوحة بيتسجل لحظة حدوثه — مش ملخص بعدين. الحالة والحركة
          بيتسحبوا من اللوحة كل ٤ ثواني.
        </p>

        {!live || live.roles.length === 0 ? (
          <p className="hint">مفيش أدوار لسه — أول ما تضيف دور، حالته تظهر هنا.</p>
        ) : (
          <div className="live-roles">
            {live.roles.map((r) => (
              <div key={r.roleId} className={`live-chip st-${r.state}`}>
                <b>{r.roleName}</b>
                <span className="co-dim">{r.companyName}</span>
                <span className="live-state">{STATE_LABEL[r.state]}</span>
                {r.jobTitle && <span className="co-dim">{r.jobTitle}</span>}
                <span className="co-dim mono">{ago(r.lastAt)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="co-sec">آخر اللي حصل</div>
        {!live || live.events.length === 0 ? (
          <p className="hint">مفيش حركة لسه.</p>
        ) : (
          live.events.slice(0, 14).map((e) => (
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

      {/* الشركات */}
      <div className="glass settings" style={{ marginBottom: 12 }}>
        <h2>الشركات</h2>
        <p>
          الشركة وعاء فيه أدوار. كل دور له تعليماته وذاكرته وطابوره وسجل أدائه، وإنستنكت هو الـCOO اللي بيوزّع
          ويراجع. الموظف هنا دور بيشغّله إنستنكت بتاعك — مش وكيل بحساب لوحده.
        </p>

        <div className="co-form">
          <input className="g-input" placeholder="اسم الشركة" value={co.name} onChange={(e) => setCo({ ...co, name: e.target.value })} />
          <input className="g-input" placeholder="ملاحظة (اختياري)" value={co.note} onChange={(e) => setCo({ ...co, note: e.target.value })} />
          <button
            className="btn-sm primary"
            disabled={busy || !co.name.trim()}
            onClick={async () => {
              const ok = await send('/api/companies', { action: 'company.create', name: co.name, note: co.note });
              if (ok) setCo({ name: '', note: '' });
            }}
          >
            + شركة
          </button>
        </div>

        {companies.length === 0 && <p className="hint">لسه مفيش شركات. اكتب اسم أول شركة فوق وابدأ.</p>}

        {companies.map((c) => {
          const activeRoles = c.roles.filter((r) => !r.archived);
          const open = c.roles.length > 0 ? c : null;
          return (
            <div key={c.id} className={`co-company${c.archived ? ' co-archived' : ''}`}>
              <button
                type="button"
                className="co-company-head"
                onClick={() => {
                  setOpenCompany(openCompany === c.id ? null : c.id);
                  setOpenRole(null);
                }}
                aria-expanded={openCompany === c.id}
              >
                <span className="co-company-name">{c.name}{c.archived ? ' (مؤرشفة)' : ''}</span>
                <span className="co-dim mono">{activeRoles.length} دور · {jobs.filter((j) => j.companyId === c.id).length} شغلانة</span>
              </button>
              {c.note && openCompany === c.id && <p className="co-note">{c.note}</p>}

              {openCompany === c.id && (
                <div className="co-company-body">
                  {activeRoles.length === 0 && c.roles.length === 0 && <p className="hint">مفيش أدوار. ضيف أول دور تحت.</p>}

                  {c.roles.map((r) => (
                    <button
                      key={r.id}
                      id={`co-role-${r.id}`}
                      type="button"
                      className={`co-role${openRole === r.id ? ' on' : ''}${r.archived ? ' co-archived' : ''}`}
                      onClick={() => setOpenRole(openRole === r.id ? null : r.id)}
                    >
                      <span className="co-role-name">{r.name}{r.archived ? ' (مقفول)' : ''}</span>
                      <span className="co-dim mono">
                        {r.perf.jobs} شغلانة · {r.perf.accepted} مقبولة · {r.perf.rejected} مرفوضة
                        {r.limits.spend !== null ? ` · سقف ${r.limits.spend}` : ''}
                      </span>
                    </button>
                  ))}

                  {/* دور جديد */}
                  <div className="co-form" style={{ marginTop: 8 }}>
                    <input className="g-input" placeholder="اسم الدور (مثلاً مونتير)" value={role.name} onChange={(e) => setRole({ ...role, name: e.target.value })} />
                    <input className="g-input" placeholder="سقف صرف للشغلانة (اختياري)" inputMode="decimal" dir="ltr" value={role.spend} onChange={(e) => setRole({ ...role, spend: e.target.value })} />
                    <button
                      className="btn-sm"
                      disabled={busy || !role.name.trim()}
                      onClick={async () => {
                        const ok = await send('/api/companies', {
                          action: 'role.add',
                          companyId: c.id,
                          name: role.name,
                          instructions: role.instructions,
                          limits: { spend: role.spend === '' ? null : Number(role.spend) },
                        });
                        if (ok) setRole({ name: '', instructions: '', spend: '' });
                      }}
                    >
                      + دور
                    </button>
                  </div>
                  <textarea
                    className="co-textarea"
                    placeholder="تعليمات الدور: بيعمل إيه، بأي أسلوب، وإيه اللي مش من شغله"
                    value={role.instructions}
                    onChange={(e) => setRole({ ...role, instructions: e.target.value })}
                  />

                  <div className="co-row-actions">
                    <button
                      className="btn-sm"
                      disabled={busy}
                      onClick={() => void send('/api/companies', { action: 'company.archive', companyId: c.id, archived: !c.archived })}
                    >
                      {c.archived ? 'رجّع الشركة' : 'أرشف الشركة'}
                    </button>
                    <button
                      className="btn-sm danger"
                      disabled={busy}
                      onClick={async () => {
                        const sure = window.confirm(`مسح «${c.name}» نهائي: أدوارها وشغلانياتها وصندوق قراراتها وسجل قراراتها هيمسحوا. التاريخ ده مش هيرجع.`);
                        if (sure) await send('/api/companies', { action: 'company.purge', companyId: c.id });
                      }}
                    >
                      امسح الشركة
                    </button>
                  </div>
                </div>
              )}

              {/* تفاصيل الدور */}
              {openCompany === c.id && activeRole && activeRole.id === openRole && (
                <div className="co-role-body">
                  <div className="co-sec">تعليمات الدور</div>
                  <textarea
                    className="co-textarea"
                    value={activeRole.instructions}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDoc((d) =>
                        d
                          ? { ...d, companies: d.companies.map((x) => (x.id === c.id ? { ...x, roles: x.roles.map((rr) => (rr.id === activeRole.id ? { ...rr, instructions: v } : rr)) } : x)) }
                          : d,
                      );
                    }}
                  />
                  <button
                    className="btn-sm"
                    disabled={busy}
                    onClick={() => void send('/api/companies', { action: 'role.update', companyId: c.id, roleId: activeRole.id, instructions: activeRole.instructions })}
                  >
                    احفظ التعليمات
                  </button>

                  <div className="co-sec">الحدود</div>
                  <div className="co-form">
                    <input className="g-input" dir="ltr" inputMode="decimal" placeholder="سقف الصرف" value={limits.spend} onChange={(e) => setLimits({ ...limits, spend: e.target.value })} />
                    <input className="g-input" placeholder="مين يقدر يبعت له (مفصولة بفاصلة)" value={limits.canMessage} onChange={(e) => setLimits({ ...limits, canMessage: e.target.value })} />
                    <input className="g-input" placeholder="أنهي حسابات يلمسها" value={limits.accounts} onChange={(e) => setLimits({ ...limits, accounts: e.target.value })} />
                    <button
                      className="btn-sm"
                      disabled={busy}
                      onClick={() =>
                        void send('/api/companies', {
                          action: 'role.update',
                          companyId: c.id,
                          roleId: activeRole.id,
                          limits: {
                            spend: limits.spend === '' ? null : Number(limits.spend),
                            canMessage: limits.canMessage.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
                            accounts: limits.accounts.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
                          },
                        })
                      }
                    >
                      احفظ الحدود
                    </button>
                  </div>
                  <p className="hint">السقف بيتنفّذ على السيرفر: أي شغلانة تعدّيه ما بتشتغلش، وبتروح لصندوق القرارات.</p>

                  <div className="co-sec">ذاكرة الدور ({activeRole.memory.length})</div>
                  <div className="co-form">
                    <input className="g-input" placeholder="حاجة الدور يفتكرها" value={memText} onChange={(e) => setMemText(e.target.value)} />
                    <button
                      className="btn-sm"
                      disabled={busy || !memText.trim()}
                      onClick={async () => {
                        const ok = await send('/api/companies', { action: 'role.memory.add', companyId: c.id, roleId: activeRole.id, text: memText });
                        if (ok) setMemText('');
                      }}
                    >
                      + ذكرى
                    </button>
                  </div>
                  {activeRole.memory.map((m) => (
                    <div key={m.id} className="co-mem">
                      <span>{m.text}</span>
                      <button
                        className="iconbtn"
                        title="امسح"
                        disabled={busy}
                        onClick={() => void send('/api/companies', { action: 'role.memory.remove', companyId: c.id, roleId: activeRole.id, memoryId: m.id })}
                      >
                        ×
                      </button>
                    </div>
                  ))}

                  <div className="co-sec">ملف الأداء</div>
                  {(() => {
                    // كل رقم هنا محسوب من الشغل المسجل نفسه (طابور الدور وقراراته) —
                    // اللوحة مش بتدّي درجة ولا تقييم من عندها، والتقييم المكتوب بيد صاحب اللوحة.
                    const reviewed = roleJobs.filter((j) => j.review);
                    const accepted = reviewed.filter((j) => j.review!.verdict === 'accepted').length;
                    const rejected = reviewed.filter((j) => j.review!.verdict === 'rejected').length;
                    const waiting = roleJobs.filter((j) => j.status === 'delivered').length;
                    const queued = roleJobs.filter((j) => j.status === 'queued').length;
                    const rate = accepted + rejected > 0 ? Math.round((accepted / (accepted + rejected)) * 100) : null;
                    const since30 = Date.now() - 30 * 86400000;
                    const last30 = roleJobs.filter((j) => new Date(j.deliveredAt || j.createdAt).getTime() >= since30).length;
                    const costs = roleJobs.map((j) => j.cost).filter((c): c is number => typeof c === 'number');
                    const avgCost = costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) / costs.length) : null;
                    const lastAt = roleJobs.map((j) => j.review?.at || j.deliveredAt || j.createdAt).sort().slice(-1)[0] || null;
                    const reviews = [...reviewed].sort((a, b) => String(b.review!.at).localeCompare(String(a.review!.at))).slice(0, 6);
                    const roleDecisions = decisions.filter((d) => d.roleId === activeRole.id).slice(0, 5);
                    const evals = activeRole.evals || [];
                    return (
                      <>
                        <div className="perf-grid">
                          <div><b className="mono">{roleJobs.length}</b><span>شغلانة</span></div>
                          <div><b className="mono">{accepted}</b><span>مقبولة</span></div>
                          <div><b className="mono">{rejected}</b><span>مرفوضة</span></div>
                          <div><b className="mono">{waiting}</b><span>مستنية مراجعة</span></div>
                          <div><b className="mono">{queued}</b><span>في الطابور</span></div>
                          <div><b className="mono">{rate === null ? '—' : `${rate}%`}</b><span>نسبة القبول</span></div>
                          <div><b className="mono">{last30}</b><span>آخر ٣٠ يوم</span></div>
                          <div><b className="mono">{avgCost === null ? '—' : `${avgCost} ج.م`}</b><span>متوسط التكلفة</span></div>
                        </div>
                        <p className="hint" style={{ marginTop: 4 }}>
                          آخر نشاط: <span className="mono">{lastAt ? stamp(lastAt) : '—'}</span>. الأرقام دي من الشغل المسجل نفسه — مفيش درجة ولا تقييم من عند اللوحة.
                        </p>

                        {reviews.length > 0 && (
                          <>
                            <div className="co-sec">سجل المراجعات</div>
                            {reviews.map((j) => (
                              <div key={j.id} className="perf-row">
                                <b>{j.title}</b>
                                <span className={`co-badge s-${j.status}`}>{j.review!.verdict === 'accepted' ? 'اتقبلت' : 'اترفضت'}</span>
                                <span className="co-dim">{j.review!.why}</span>
                                <span className="co-dim mono">{stamp(j.review!.at)}</span>
                              </div>
                            ))}
                          </>
                        )}

                        {roleDecisions.length > 0 && (
                          <>
                            <div className="co-sec">قرارات لمست الدور</div>
                            {roleDecisions.map((d) => (
                              <div key={d.id} className="perf-row">
                                <b>{d.action}</b>
                                <span className="co-dim">{d.why}</span>
                                <span className="co-dim mono">{stamp(d.at)}{d.undoneAt ? ' · اترجع' : ''}</span>
                              </div>
                            ))}
                          </>
                        )}

                        <div className="co-sec">تقييمك للدور ({evals.length})</div>
                        <div className="co-form">
                          <input
                            className="g-input"
                            placeholder="إيه اللي ماشي وإيه اللي محتاج يتظبط — بكلامك"
                            value={evalText}
                            onChange={(e) => setEvalText(e.target.value)}
                          />
                          <button
                            className="btn-sm"
                            disabled={busy || !evalText.trim()}
                            onClick={async () => {
                              const r = await send('/api/companies', { action: 'role.eval', companyId: c.id, roleId: activeRole.id, text: evalText });
                              if (r) setEvalText('');
                            }}
                          >
                            أضف تقييم
                          </button>
                        </div>
                        {evals.length === 0 && <p className="hint">مفيش تقييم مكتوب لسه.</p>}
                        {[...evals].reverse().map((ev) => (
                          <div key={ev.id} className="perf-row">
                            <span className="co-dim mono">{stamp(ev.at)}</span>
                            <span>{ev.text}</span>
                          </div>
                        ))}
                      </>
                    );
                  })()}

                  <div className="co-sec">طابور الدور</div>
                  {roleJobs.length === 0 && <p className="hint">مفيش شغل على الدور ده.</p>}
                  {roleJobs.map((j) => (
                    <div key={j.id} className="co-job">
                      <div className="co-job-head">
                        <b>{j.title}</b>
                        <span className={`co-badge s-${j.status}`}>{STATUS_LABEL[j.status]}</span>
                        {j.simulated ? <span className="co-badge s-sim">محاكاة</span> : null}
                        <span className="co-dim mono">{stamp(j.createdAt)}{j.cost !== null ? ` · ${j.cost} ج.م` : ''}</span>
                      </div>
                      {j.brief && <p className="co-dim">{j.brief}</p>}
                      {j.report && <pre className="co-report">{j.report}</pre>}
                      {j.review && <p className="co-dim">مراجعة: {j.review.verdict === 'accepted' ? 'اتقبلت' : 'اترفضت'} — {j.review.why}</p>}
                      {j.status === 'queued' && (
                        <div className="co-form">
                          <input className="g-input" placeholder="تقرير اللي رجع من الدور" value={report} onChange={(e) => setReport(e.target.value)} />
                          <button
                            className="btn-sm"
                            disabled={busy || !report.trim()}
                            onClick={async () => {
                              const ok = await send('/api/companies/jobs', { action: 'job.deliver', jobId: j.id, report });
                              if (ok) setReport('');
                            }}
                          >
                            سجّل التقرير
                          </button>
                        </div>
                      )}
                      {j.simulated && !j.promotedTo && (
                        <div className="co-row-actions" style={{ marginTop: 8 }}>
                          <button
                            className="btn-sm primary"
                            disabled={busy}
                            onClick={() => void send('/api/companies/jobs', { action: 'job.promote', jobId: j.id })}
                          >
                            نفّذها بجد
                          </button>
                          <span className="co-dim">المحاكاة نفسها مابتتحسبش في الطابور ولا في الأداء.</span>
                        </div>
                      )}
                      {j.promotedTo && <p className="co-dim">اتحوّلت لشغلانة حقيقية.</p>}
                      {j.status === 'delivered' && (
                        <div className="co-form">
                          <input className="g-input" placeholder="سبب المراجعة" value={reviewWhy} onChange={(e) => setReviewWhy(e.target.value)} />
                          <button
                            className="btn-sm primary"
                            disabled={busy || !reviewWhy.trim()}
                            onClick={async () => {
                              const ok = await send('/api/companies/jobs', { action: 'job.review', jobId: j.id, verdict: 'accepted', why: reviewWhy });
                              if (ok) setReviewWhy('');
                            }}
                          >
                            اتقبل
                          </button>
                          <button
                            className="btn-sm"
                            disabled={busy || !reviewWhy.trim()}
                            onClick={async () => {
                              const ok = await send('/api/companies/jobs', { action: 'job.review', jobId: j.id, verdict: 'rejected', why: reviewWhy });
                              if (ok) setReviewWhy('');
                            }}
                          >
                            اترفض
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  <div className="co-sec">سجل الدور — لحظة بلحظة</div>
                  {(() => {
                    const mine = (live?.events || []).filter((e) => e.roleId === activeRole.id);
                    if (mine.length === 0) return <p className="hint">مفيش حركة على الدور ده لسه.</p>;
                    return mine.slice(0, 30).map((e) => (
                      <div key={e.id} className="live-row">
                        <span className={`live-kind k-${e.kind}`}>{KIND_LABEL[e.kind] || e.kind}</span>
                        <span className="live-text">
                          {e.text}
                          {e.why ? <span className="co-dim"> — {e.why}</span> : null}
                        </span>
                        <span className="co-dim mono">{stamp(e.at)}</span>
                      </div>
                    ));
                  })()}

                  <div className="co-sec">شغلانة جديدة على الدور</div>
                  <div className="co-form">
                    <input className="g-input" placeholder="عنوان الشغلانة" value={job.title} onChange={(e) => setJob({ ...job, title: e.target.value })} />
                    <input className="g-input" dir="ltr" inputMode="decimal" placeholder="تكلفة مقدّرة (اختياري)" value={job.cost} onChange={(e) => setJob({ ...job, cost: e.target.value })} />
                  </div>
                  <textarea className="co-textarea" placeholder="تفاصيل الشغلانة" value={job.brief} onChange={(e) => setJob({ ...job, brief: e.target.value })} />
                  <label className="co-sim-toggle">
                    <input type="checkbox" checked={job.simulate} onChange={(e) => setJob({ ...job, simulate: e.target.checked })} />
                    <span>
                      <b>محاكاة</b> — تتسجل وتتشاف النتيجة، بس ما بتتحسبش في الطابور ولا في الأداء، وما بتنفّذش أي حاجة بره اللوحة.
                    </span>
                  </label>
                  <button
                    className="btn-sm primary"
                    disabled={busy || !job.title.trim()}
                    onClick={async () => {
                      const ok = await send('/api/companies/jobs', {
                        action: 'job.create',
                        companyId: c.id,
                        roleId: activeRole.id,
                        title: job.title,
                        brief: job.brief,
                        cost: job.cost === '' ? null : Number(job.cost),
                        simulate: job.simulate,
                      });
                      if (ok) setJob({ title: '', brief: '', cost: '', simulate: false });
                    }}
                  >
                    {job.simulate ? 'جرّبها (محاكاة)' : 'وزّع الشغلانة'}
                  </button>

                  <div className="co-row-actions" style={{ marginTop: 10 }}>
                    <button
                      className="btn-sm"
                      disabled={busy}
                      onClick={() => void send('/api/companies', { action: 'role.archive', companyId: c.id, roleId: activeRole.id, archived: !activeRole.archived })}
                    >
                      {activeRole.archived ? 'رجّع الدور' : 'افصل الدور (بيحفظ تاريخه)'}
                    </button>
                  </div>

                  <div className="co-sec">اطلب من شركة تانية</div>
                  <p className="hint">
                    الطلب بيسيب سطر في صندوق القرارات، وما بيتنفّذش غير لما توافق. لما توافق، الشغلانة بتتعمل على الدور
                    اللي هيستلمها بحدوده هو — لو عدّت سقفه، الطلب بيفضل مفتوح والسقف بيقول سببه.
                  </p>
                  <div className="co-form">
                    <select
                      className="g-input"
                      value={req.to}
                      onChange={(e) => setReq({ ...req, to: e.target.value })}
                    >
                      <option value="">اختار الشركة والدور اللي هيستلموا</option>
                      {(doc?.companies || [])
                        .filter((c2) => c2.id !== c.id)
                        .flatMap((c2) =>
                          c2.roles
                            .filter((r2) => !r2.archived)
                            .map((r2) => (
                              <option key={c2.id + ':' + r2.id} value={c2.id + ':' + r2.id}>
                                {c2.name} / {r2.name}
                              </option>
                            )),
                        )}
                    </select>
                    <input className="g-input" placeholder="عنوان الطلب" value={req.title} onChange={(e) => setReq({ ...req, title: e.target.value })} />
                    <input className="g-input" dir="ltr" inputMode="decimal" placeholder="تكلفة مقدّرة (اختياري)" value={req.cost} onChange={(e) => setReq({ ...req, cost: e.target.value })} />
                  </div>
                  <textarea className="co-textarea" placeholder="تفاصيل الطلب" value={req.brief} onChange={(e) => setReq({ ...req, brief: e.target.value })} />
                  <button
                    className="btn-sm"
                    disabled={busy || !req.to || !req.title.trim()}
                    onClick={async () => {
                      const [toCompanyId, toRoleId] = req.to.split(':');
                      const ok = await send('/api/companies/requests', {
                        action: 'request.create',
                        fromCompanyId: c.id,
                        fromRoleId: activeRole.id,
                        toCompanyId,
                        toRoleId,
                        title: req.title,
                        brief: req.brief,
                        cost: req.cost === '' ? null : Number(req.cost),
                      });
                      if (ok) setReq({ to: '', title: '', brief: '', cost: '' });
                    }}
                  >
                    ابعت الطلب
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* طلبات بين الشركات */}
      <div className="glass settings">
        <h2>طلبات بين الشركات</h2>
        <p>شركة بتطلب شغلة من شركة تانية. الطلب ما بيتنفّذش لوحده — بيستنى قرارك، ولما توافق الشغلانة بتتعمل على الدور اللي هيستلمها بحدوده.</p>
        {(doc?.requests || []).length === 0 && <p className="hint">مفيش طلبات بين شركات لسه.</p>}
        {(doc?.requests || []).map((r) => {
          const from = doc?.companies.find((x) => x.id === r.fromCompanyId);
          const to = doc?.companies.find((x) => x.id === r.toCompanyId);
          const toRole = to?.roles.find((x) => x.id === r.toRoleId);
          return (
            <div key={r.id} className="co-job">
              <div className="co-job-head">
                <b>{r.title}</b>
                <span className={`co-badge s-${r.status === 'open' ? 'queued' : r.status === 'accepted' ? 'accepted' : 'rejected'}`}>
                  {r.status === 'open' ? 'مستني قرارك' : r.status === 'accepted' ? 'اتنفّذ' : 'اترفض'}
                </span>
                <span className="co-dim mono">
                  {stamp(r.createdAt)} · من «{from?.name || '—'}» لـ«{to?.name || '—'}» / {toRole?.name || '—'}
                  {r.cost !== null ? ` · ${r.cost} ج.م` : ''}
                </span>
              </div>
              {r.brief && <p className="co-dim">{r.brief}</p>}
              {r.why && <p className="co-dim">السبب: {r.why}</p>}
              {r.status === 'open' && (
                <div className="co-form">
                  <input className="g-input" placeholder="سبب الرفض (لو رفضت)" value={reqWhy[r.id] || ''} onChange={(e) => setReqWhy({ ...reqWhy, [r.id]: e.target.value })} />
                  <button
                    className="btn-sm primary"
                    disabled={busy}
                    onClick={() => void send('/api/companies/requests', { action: 'request.accept', id: r.id })}
                  >
                    أأذن — نفّذها
                  </button>
                  <button
                    className="btn-sm"
                    disabled={busy || !(reqWhy[r.id] || '').trim()}
                    onClick={() => void send('/api/companies/requests', { action: 'request.reject', id: r.id, why: reqWhy[r.id] })}
                  >
                    ارفض
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* سجل القرارات */}
      <div className="glass settings">
        <h2>سجل القرارات</h2>
        <p>كل قرار خده إنستنكت في البورد: عمل إيه، ليه، ولمس إيه. اللي مكتوب جنبه «قابل للتراجع» ينفع يترجع، والباقي لأ.</p>
        {decisions.length === 0 && <p className="hint">لسه مفيش قرارات مسجلة.</p>}
        {decisions.slice(0, 40).map((d) => (
          <div key={d.id} className={`co-dec${d.undoneAt ? ' co-undone' : ''}`}>
            <div className="co-dec-head">
              <span className={`co-badge ${d.actor === 'instinct' ? 's-instinct' : 's-user'}`}>{d.actor === 'instinct' ? 'إنستنكت' : 'أنت'}</span>
              <b>{d.action}</b>
              <span className="co-dim mono">{stamp(d.at)}</span>
            </div>
            <div className="co-dim">ليه: {d.why}</div>
            <div className="co-dim">لمس: {d.touched}</div>
            {d.undoneAt ? (
              <div className="co-dim">اتّرجع في {stamp(d.undoneAt)}</div>
            ) : d.undoable ? (
              <button
                className="btn-sm"
                disabled={busy}
                onClick={async () => {
                  const sure = window.confirm('ترجع القرار ده؟ الحالة هترجع زي ما كانت قبل ما يتاخد.');
                  if (sure) await send('/api/decisions', { action: 'undo', id: d.id });
                }}
              >
                تراجع
              </button>
            ) : (
              <div className="co-dim">مش قابل للتراجع</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
