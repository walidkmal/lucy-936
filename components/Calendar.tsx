'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import FullCalendar, { type CalendarRef } from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import listPlugin from '@fullcalendar/react/list';
import interactionPlugin from '@fullcalendar/react/interaction';
import classicThemePlugin from '@fullcalendar/react/themes/classic';
import arLocale from '@fullcalendar/react/locales/ar';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import '@fullcalendar/react/themes/classic/palette.css';
import type { Board } from '@/lib/types';
import { val } from '@/lib/types';

/**
 * تاب «التقويم»: ديدلاينز التاسكات ومواعيد المراجعة على تقويم حقيقي
 * (FullCalendar Standard، MIT — من غير نسخة الـscheduler المدفوعة).
 *
 * التقويم بيقرا من نفس اللوحة: كل تاسك عنده تاريخ في `due` بيبان في يومه، وكل
 * خطوة عندها `nextCheck` بتبان كموعد مراجعة. مفيش تواريخ مخترعة: أي نص مش
 * تاريخ حقيقي بيتخطّى، ومفيش حدث بيتولد من غير تاريخ.
 *
 * السحب والإفلات بيكتب على اللوحة بنفس مسار الحفظ اللي اللوحة بتستخدمه
 * (`POST /api/state` بجلسته) — ولو الحفظ فشل، الحدث بيرجع مكانه وبيظهر سبب.
 */

type CalEvent = {
  id: string;
  title: string;
  start: string;
  allDay: boolean;
  backgroundColor: string;
  borderColor: string;
  extendedProps: { kind: 'task' | 'step'; projectId: string; stepId: string; taskId?: string; owner: string; status: string };
};

const STATUS_COLOR: Record<string, string> = {
  done: 'rgba(126, 226, 168, 0.85)',
  in_progress: 'rgba(207, 170, 120, 0.9)',
  waiting: 'rgba(180, 142, 201, 0.9)',
  not_started: 'rgba(120, 150, 200, 0.9)',
};

function isoDate(v: string): string | null {
  const s = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(s + 'T00:00:00Z');
  if (!Number.isFinite(t)) return null;
  return s;
}

export default function CalendarPlanet({ board, demo = false }: { board: Board; demo?: boolean }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const calRef = useRef<CalendarRef | null>(null);

  const events = useMemo<CalEvent[]>(() => {
    const out: CalEvent[] = [];
    for (const p of board.projects || []) {
      for (const s of p.steps || []) {
        const check = isoDate(val(s.nextCheck));
        if (check) {
          out.push({
            id: `step:${p.id}:${s.id}`,
            title: `مراجعة: ${val(s.name) || 'خطوة'}`,
            start: check,
            allDay: true,
            backgroundColor: 'rgba(214, 178, 214, 0.55)',
            borderColor: 'rgba(214, 178, 214, 0.8)',
            extendedProps: { kind: 'step', projectId: p.id, stepId: s.id, owner: val(s.owner), status: val(s.status) },
          });
        }
        for (const t of s.tasks || []) {
          const due = isoDate(val(t.due));
          if (!due) continue;
          const status = val(t.status) || 'not_started';
          out.push({
            id: `task:${p.id}:${s.id}:${t.id}`,
            title: val(t.title) || 'تاسك',
            start: due,
            allDay: true,
            backgroundColor: STATUS_COLOR[status] || STATUS_COLOR.not_started,
            borderColor: 'transparent',
            extendedProps: { kind: 'task', projectId: p.id, stepId: s.id, taskId: t.id, owner: val(t.owner), status },
          });
        }
      }
    }
    return out;
  }, [board]);

  /** حفظ تاريخ جديد: بنجيب اللوحة من السيرفر، بنغيّر الحقل الواحد، وبنحفظ. */
  const reschedule = useCallback(
    async (projectId: string, stepId: string, taskId: string, date: string) => {
      if (demo) {
        setErr('ده ديمو — التواريخ للعرض بس، مش هتتحفظ.');
        return false;
      }
      setBusy(true);
      setErr('');
      try {
        const r = await fetch('/api/state', { cache: 'no-store' });
        if (!r.ok) throw new Error('مش قادر أقرا اللوحة');
        const j = await r.json();
        const state: any = j?.state;
        const project = (state?.projects || []).find((p: any) => p.id === projectId);
        const step = (project?.steps || []).find((s: any) => s.id === stepId);
        const task = (step?.tasks || []).find((t: any) => t.id === taskId);
        if (!task) throw new Error('التاسك مش موجود على اللوحة');
        task.due = { v: date, src: 'manual', at: new Date().toISOString() };
        const saved = await fetch('/api/state', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ state }),
        });
        if (!saved.ok) {
          const body = await saved.json().catch(() => null);
          throw new Error(body?.error === 'demo read-only' ? 'ده ديمو — مش هيتحفظ.' : 'الحفظ مشي مع السيرفر');
        }
        return true;
      } catch (e: any) {
        setErr(e?.message || 'الحفظ فشل');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [demo],
  );

  const dated = events.length;
  const undated = (board.projects || []).reduce(
    (n, p) => n + (p.steps || []).reduce((m, s) => m + (s.tasks || []).filter((t) => !isoDate(val(t.due))).length, 0),
    0,
  );

  return (
    <div className="cal-wrap">
      <div className="glass cal-head">
        <div>
          <span className="today-kicker">تقويم اللوحة</span>
          <h2 className="today-title">{dated} موعد على التقويم</h2>
          <p className="hint">
            كل تاسك عليه تاريخ بيدخل في يومه، وكل خطوة عندها «المراجعة الجاية» بتدخل كموعد مراجعة. اسحب أي تاسك على يوم
            تاني واتحفظ على طول. {undated ? `${undated} تاسك من غير تاريخ مش ظاهرين هنا — التاريخ بيتحط من تاب المشاريع.` : ''}
          </p>
        </div>
        {busy ? <span className="co-dim mono">بحفظ…</span> : null}
      </div>

      {err ? <div className="banner">{err}</div> : null}

      <div className="glass cal-body">
        <FullCalendar
          ref={calRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, classicThemePlugin]}
          initialView="dayGridMonth"
          locale={arLocale}
          direction="rtl"
          height="auto"
          firstDay={6}
          weekends
          events={events}
          editable={!demo}
          eventStartEditable={!demo}
          headerToolbar={{ right: 'prev,next today', center: 'title', left: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek' }}
          noEventsText="مفيش مواعيد في الفترة دي"
          eventDisplay="block"
          dayMaxEventRows={3}
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          eventDrop={async (info) => {
            const p = info.event.extendedProps as CalEvent['extendedProps'];
            if (p.kind !== 'task' || !p.taskId) {
              info.revert();
              return;
            }
            const date = info.event.startStr.slice(0, 10);
            const ok = await reschedule(p.projectId, p.stepId, p.taskId, date);
            if (!ok) info.revert();
          }}
        />
      </div>
    </div>
  );
}
