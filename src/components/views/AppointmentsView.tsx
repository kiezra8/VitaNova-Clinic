import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Building2, Home as HomeIcon, Video, Phone, MessageSquare, RefreshCw, CalendarClock } from 'lucide-react';
import { HealthcareWorker } from '../../types';
import {
  Appointment,
  AppointmentStatus,
  byWhen,
  fetchAllAppointments,
  fetchPatientAppointments,
  fetchWorkerAppointments,
  isOpen,
  isUpcoming,
  updateAppointment
} from '../../lib/appointments';
import { useLang, shortDay } from '../../lib/i18n';

interface Props {
  viewer: 'patient' | 'staff' | 'admin';
  userId: string;
  clinicians: HealthcareWorker[];
  onMessageWorker?: (worker: HealthcareWorker) => void;
}

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  requested: 'bg-amber-50 text-amber-700',
  proposed: 'bg-sky-50 text-sky-700',
  confirmed: 'bg-emerald-50 text-emerald-700',
  declined: 'bg-rose-50 text-rose-700',
  cancelled: 'bg-slate-100 text-slate-500',
  completed: 'bg-slate-100 text-slate-600'
};

const MODE_ICON = { clinic: Building2, home: HomeIcon, video: Video };

const pad = (n: number) => String(n).padStart(2, '0');
const SLOTS = Array.from({ length: 24 }, (_, i) => `${pad(7 + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`); // 07:00 – 18:30
const PART_DEFAULT = { any: '09:00', morning: '09:00', afternoon: '14:00', evening: '17:00' } as const;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** What staff are filling in on one card */
interface Draft {
  kind: 'confirm' | 'suggest';
  date: string;
  time: string;
}

const btnMain = 'px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-bold';
const btnSoft = 'px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold flex items-center gap-1.5';
const field = 'border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40';

export const AppointmentsView: React.FC<Props> = ({ viewer, userId, clinicians, onMessageWorker }) => {
  const { t } = useLang();
  const [items, setItems] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const list =
      viewer === 'admin'
        ? await fetchAllAppointments()
        : viewer === 'staff'
        ? await fetchWorkerAppointments(userId)
        : await fetchPatientAppointments(userId);
    setItems(list);
    setLoading(false);
  }, [viewer, userId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [load]);

  const upcoming = useMemo(() => items.filter(isUpcoming).sort(byWhen), [items]);
  const past = useMemo(() => items.filter((a) => !isUpcoming(a)).sort((a, b) => byWhen(b, a)), [items]);
  const shown = tab === 'upcoming' ? upcoming : past;

  const save = async (a: Appointment, changes: Parameters<typeof updateAppointment>[1]) => {
    setBusy(a.id);
    setError(null);
    const { appointment, error: err } = await updateAppointment(a, changes);
    setBusy(null);
    if (err) return setError(err);
    setItems((prev) => prev.map((x) => (x.id === a.id ? appointment : x)));
    setDrafts((d) => {
      const { [a.id]: _gone, ...rest } = d;
      return rest;
    });
  };

  const fmtDay = (iso: string) => {
    const d = new Date(`${iso}T00:00`);
    return isNaN(d.getTime()) ? iso : shortDay(t, d);
  };
  const when = (a: Appointment) => `${fmtDay(a.date)} ${t('ap.at')} ${a.time}`;

  const openDraft = (a: Appointment, kind: Draft['kind']) => {
    const futureDays = a.preferredDays.filter((d) => d >= todayIso());
    setDrafts((d) => ({
      ...d,
      [a.id]: {
        kind,
        date: kind === 'confirm' ? futureDays[0] || a.preferredDays[0] || todayIso() : todayIso(),
        time: PART_DEFAULT[a.dayPart] || '09:00'
      }
    }));
  };
  const setDraft = (id: string, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));

  return (
    <div className="max-w-2xl space-y-4 pb-24 text-slate-900">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('ap.title')}</h1>
        <button onClick={load} className="p-2 rounded-full hover:bg-slate-100 text-slate-500" aria-label={t('adm.refresh')}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-sm font-semibold max-w-xs">
        {(['upcoming', 'past'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`py-2 rounded-lg ${tab === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
          >
            {t(k === 'upcoming' ? 'ap.upcoming' : 'ap.past')} ({k === 'upcoming' ? upcoming.length : past.length})
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500">{loading ? '…' : t('ap.none')}</p>
      ) : (
        <div className="space-y-3">
          {shown.map((a) => {
            const worker = clinicians.find((c) => c.id === a.workerId);
            const workerName = worker?.name || a.workerName;
            const ModeIcon = MODE_ICON[a.mode] || Building2;
            const otherName = viewer === 'patient' ? workerName : a.patientName;
            const otherPhoto = viewer === 'patient' ? worker?.avatar : undefined;
            const staff = viewer !== 'patient';
            const draft = drafts[a.id];
            const isBusy = busy === a.id;
            return (
              <div key={a.id} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-start gap-3">
                  {otherPhoto ? (
                    <img src={otherPhoto} alt="" className="w-11 h-11 rounded-full object-cover bg-slate-100 shrink-0" />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center shrink-0">
                      {(otherName || '?').replace(/^(dr|rn)\.?\s+/i, '').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold truncate">{otherName}</p>
                    {viewer === 'admin' && (
                      <p className="text-xs text-slate-500 truncate">
                        {t('ap.with')} {workerName}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      {a.timeSet ? (
                        <>
                          <span className="flex items-center gap-1">
                            <CalendarDays className="w-4 h-4 text-teal-600" />
                            {fmtDay(a.date)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-4 h-4 text-teal-600" />
                            {a.time}
                          </span>
                        </>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Clock className="w-4 h-4 text-teal-600" />
                          {t(`ap.part.${a.dayPart}` as const)}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <ModeIcon className="w-4 h-4 text-teal-600" />
                        {t(`ap.mode.${a.mode}` as const)}
                      </span>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${STATUS_STYLE[a.status] || STATUS_STYLE.requested}`}>
                    {t(`ap.status.${a.status}` as const)}
                  </span>
                </div>

                {/* Days the patient asked for */}
                {a.status === 'requested' && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500">{t('ap.yourDays')}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {a.preferredDays.map((d) => {
                        const on = draft?.kind === 'confirm' && draft.date === d;
                        return staff && draft?.kind === 'confirm' ? (
                          <button
                            key={d}
                            onClick={() => setDraft(a.id, { date: d })}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                              on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            {fmtDay(d)}
                          </button>
                        ) : (
                          <span key={d} className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700">
                            {fmtDay(d)}
                          </span>
                        );
                      })}
                    </div>
                    {!staff && <p className="text-xs text-slate-500">{t('ap.waiting')}</p>}
                  </div>
                )}

                {/* A new time suggested by the doctor / nurse */}
                {a.status === 'proposed' && (
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-sm text-sky-900 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 shrink-0" />
                    <span>
                      {staff ? t('ap.suggestedStaff', { when: when(a) }) : t('ap.suggested', { name: workerName, when: when(a) })}
                    </span>
                  </div>
                )}

                {(a.reason || a.address) && (
                  <div className="text-sm text-slate-600 bg-slate-50 rounded-xl px-3 py-2 space-y-0.5">
                    {a.reason && <p>{a.reason}</p>}
                    {a.address && <p className="text-slate-500">{a.address}</p>}
                  </div>
                )}

                {/* Staff: pick the day & time to confirm, or suggest another */}
                {staff && draft && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
                    <p className="text-xs font-semibold text-teal-800">
                      {draft.kind === 'confirm' ? t('ap.chooseTime') : t('ap.suggest')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {draft.kind === 'suggest' && (
                        <input
                          type="date"
                          min={todayIso()}
                          value={draft.date}
                          onChange={(e) => setDraft(a.id, { date: e.target.value })}
                          className={field}
                        />
                      )}
                      <select value={draft.time} onChange={(e) => setDraft(a.id, { time: e.target.value })} className={field}>
                        {SLOTS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={isBusy || !draft.date}
                        onClick={() =>
                          save(a, {
                            status: draft.kind === 'confirm' ? 'confirmed' : 'proposed',
                            date: draft.date,
                            time: draft.time,
                            timeSet: true
                          })
                        }
                        className={btnMain}
                      >
                        {draft.kind === 'confirm' ? t('ap.accept') : t('ap.sendSuggestion')}
                      </button>
                      <button
                        onClick={() =>
                          setDrafts((d) => {
                            const { [a.id]: _gone, ...rest } = d;
                            return rest;
                          })
                        }
                        className={btnSoft}
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  </div>
                )}

                {isOpen(a) && !draft && (
                  <div className="flex flex-wrap gap-2">
                    {/* Staff actions */}
                    {staff && (a.status === 'requested' || a.status === 'proposed') && (
                      <>
                        {a.status === 'requested' && (
                          <button disabled={isBusy} onClick={() => openDraft(a, 'confirm')} className={btnMain}>
                            {t('ap.accept')}
                          </button>
                        )}
                        <button disabled={isBusy} onClick={() => openDraft(a, 'suggest')} className={btnSoft}>
                          <CalendarClock className="w-4 h-4" />
                          {t('ap.suggest')}
                        </button>
                        <button disabled={isBusy} onClick={() => save(a, { status: 'declined' })} className={btnSoft}>
                          {t('ap.decline')}
                        </button>
                      </>
                    )}
                    {staff && a.status === 'confirmed' && (
                      <>
                        <button disabled={isBusy} onClick={() => save(a, { status: 'completed' })} className={btnMain}>
                          {t('ap.done')}
                        </button>
                        <button disabled={isBusy} onClick={() => openDraft(a, 'suggest')} className={btnSoft}>
                          <CalendarClock className="w-4 h-4" />
                          {t('ap.suggest')}
                        </button>
                      </>
                    )}
                    {staff && a.patientPhone && (
                      <a href={`tel:${a.patientPhone.replace(/\s+/g, '')}`} className={btnSoft}>
                        <Phone className="w-4 h-4" />
                        {a.patientPhone}
                      </a>
                    )}

                    {/* Patient actions */}
                    {!staff && a.status === 'proposed' && (
                      <button disabled={isBusy} onClick={() => save(a, { status: 'confirmed' })} className={btnMain}>
                        {t('ap.acceptTime')}
                      </button>
                    )}
                    {!staff && worker && onMessageWorker && (
                      <button onClick={() => onMessageWorker(worker)} className={btnSoft}>
                        <MessageSquare className="w-4 h-4" />
                        {t('act.text')}
                      </button>
                    )}
                    {!staff && (
                      <button
                        disabled={isBusy}
                        onClick={() => save(a, { status: 'cancelled' })}
                        className="px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-sm font-semibold"
                      >
                        {t('ap.cancel')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
