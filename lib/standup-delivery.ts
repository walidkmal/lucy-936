import { loadState, updateBoard } from './store';

/**
 * توصيل الستاند أب — اللوحة هي اللي بتبعت، مش حد برّاها.
 *
 * القنوات:
 *  - inboard (الافتراضي): إشعار جوه اللوحة + آخر نص محفوظ.
 *  - webhook: POST بالـ JSON على لينك المستخدم ظبطه.
 *  - email: عبر Resend لو RESEND_API_KEY متظبط؛ من غيره بيتسجل خطأ واضح
 *    بدل ما نتظاهر بالإرسال.
 *
 * كل محاولة بتتسجل (وقت، قناة، نجحت ولا لأ، وليه) وآخر ٢٠ محاولة بتفضل.
 */

export type StandupChannel = 'inboard' | 'webhook' | 'email' | 'ntfy';

export type StandupConfig = {
  channel: StandupChannel;
  webhookUrl: string;
  emailTo: string;
  /** ntfy: سيرفر (ntfy.sh افتراضيًا) وtopic اللي المستخدم مشترك فيه. */
  ntfyServer: string;
  ntfyTopic: string;
  /** الوقت اللي الكرون بيشتغل فيه معروض للمستخدم (توقيت القاهرة). */
  scheduleNote: string;
  lastRunAt?: string;
  lastOkAt?: string;
  lastError?: string;
  lastText?: string;
  runs?: Array<{ at: string; channel: StandupChannel; ok: boolean; error?: string }>;
};

export function emptyStandupConfig(): StandupConfig {
  return { channel: 'inboard', webhookUrl: '', emailTo: '', ntfyServer: 'https://ntfy.sh', ntfyTopic: '', scheduleNote: 'كل يوم ٠٧:٣٠ الصبح (توقيت القاهرة)', runs: [] };
}

export function normalizeStandupConfig(d: any): StandupConfig {
  const base = emptyStandupConfig();
  if (!d || typeof d !== 'object') return base;
  const channel: StandupChannel = d.channel === 'webhook' || d.channel === 'email' || d.channel === 'ntfy' ? d.channel : 'inboard';
  return {
    channel,
    webhookUrl: String(d.webhookUrl || ''),
    emailTo: String(d.emailTo || ''),
    ntfyServer: String(d.ntfyServer || base.ntfyServer),
    ntfyTopic: String(d.ntfyTopic || ''),
    scheduleNote: String(d.scheduleNote || base.scheduleNote),
    lastRunAt: d.lastRunAt ? String(d.lastRunAt) : undefined,
    lastOkAt: d.lastOkAt ? String(d.lastOkAt) : undefined,
    lastError: d.lastError ? String(d.lastError) : undefined,
    lastText: d.lastText ? String(d.lastText) : undefined,
    runs: Array.isArray(d.runs) ? d.runs.slice(0, 20) : [],
  };
}

export async function readStandupConfig(): Promise<StandupConfig> {
  const stored = await loadState();
  return normalizeStandupConfig((stored as any)?.standup);
}

export async function writeStandupConfig(next: StandupConfig): Promise<StandupConfig> {
  const written = await updateBoard((b: any) => {
    b.standup = next;
  });
  return normalizeStandupConfig((written as any)?.standup);
}

/** بيبعت النص على القناة المتظبطة، وبيرجّع نتيجة حقيقية (مش وعد). */
export async function deliverStandup(cfg: StandupConfig, text: string, at = new Date()): Promise<{ ok: boolean; error?: string }> {
  if (cfg.channel === 'inboard') {
    return { ok: true };
  }

  if (cfg.channel === 'webhook') {
    if (!cfg.webhookUrl) return { ok: false, error: 'مفيش لينك ويبهوك متظبط' };
    try {
      const r = await fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'standup', at: at.toISOString(), text }),
      });
      if (!r.ok) return { ok: false, error: `الويبهوك رد ${r.status}` };
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: 'الويبهوك مش راضي يستقبل: ' + String(e?.message || e).slice(0, 120) };
    }
  }

  if (cfg.channel === 'ntfy') {
    const topic = (cfg.ntfyTopic || '').trim();
    if (!topic) return { ok: false, error: 'مفيش topic متظبط — حط اسم الـtopic اللي مشترك فيه على ntfy' };
    const server = (cfg.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, '');
    try {
      const r = await fetch(server + '/' + encodeURIComponent(topic), {
        method: 'POST',
        headers: { 'content-type': 'text/plain; charset=utf-8', title: 'Standup', tags: 'newspaper' },
        body: text,
      });
      if (!r.ok) return { ok: false, error: `ntfy رد ${r.status}` };
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: 'ntfy مش راضي يستقبل: ' + String(e?.message || e).slice(0, 120) };
    }
  }

  // email
  const key = process.env.RESEND_API_KEY || '';
  if (!key) return { ok: false, error: 'الإيميل محتاج RESEND_API_KEY على اللوحة — مفيش مفتاح متظبط' };
  if (!cfg.emailTo) return { ok: false, error: 'مفيش إيميل متظبط' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from: process.env.STANDUP_FROM || 'Lucy <onboarding@resend.dev>',
        to: [cfg.emailTo],
        subject: 'ستاند أب — ' + at.toISOString().slice(0, 10),
        text,
      }),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      return { ok: false, error: `Resend رد ${r.status}: ${body.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: 'الإرسال فشل: ' + String(e?.message || e).slice(0, 120) };
  }
}

export async function recordRun(cfg: StandupConfig, text: string, result: { ok: boolean; error?: string }, at = new Date()): Promise<StandupConfig> {
  const runs = [{ at: at.toISOString(), channel: cfg.channel, ok: result.ok, error: result.error }, ...(cfg.runs || [])].slice(0, 20);
  const next: StandupConfig = {
    ...cfg,
    lastRunAt: at.toISOString(),
    lastOkAt: result.ok ? at.toISOString() : cfg.lastOkAt,
    lastError: result.ok ? undefined : result.error,
    lastText: text,
    runs,
  };
  return writeStandupConfig(next);
}
