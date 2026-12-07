import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Building2, Home as HomeIcon, Video, Phone, MessageSquare, RefreshCw } from 'lucide-react';
import { HealthcareWorker } from '../../types';
import {
  Appointment,
  AppointmentStatus,
  byWhen,
  fetchAllAppointments,
  fetchPatientAppointments,
  fetchWorkerAppointments,
  isUpcoming,
  setAppointmentStatus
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
  confirmed: 'bg-emerald-50 text-emerald-700',
  declined: 'bg-rose-50 text-rose-700',
  cancelled: 'bg-slate-100 text-slate-500',
  completed: 'bg-slate-100 text-slate-600'
};

const MODE_ICON = { clinic: Building2, home: HomeIcon, video: Video };

export const AppointmentsView: React.FC<Props> = ({ viewer, userId, clinicians, onMessageWorker }) => {
  const { t } = useLang();
  const [items, setItems] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [busy, setBusy] = useState<string | null>(null);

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

  const change = async (a: Appointment, status: AppointmentStatus) => {
    setBusy(a.id);
    const err = await setAppointmentStatus(a.id, status);
    setBusy(null);
    if (!err) setItems((prev) => prev.map((x) => (x.id === a.id ? { ...x, status } : x)));
  };

  const fmtDay = (iso: string) => {
    const d = new Date(`${iso}T00:00`);
    return isNaN(d.getTime()) ? iso : shortDay(t, d);
  };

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

      {shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-500">{loading ? '…' : t('ap.none')}</p>
      ) : (
        <div className="space-y-3">
          {shown.map((a) => {
            const worker = clinicians.find((c) => c.id === a.workerId);
            const ModeIcon = MODE_ICON[a.mode] || Building2;
            const otherName = viewer === 'patient' ? worker?.name || a.workerName : a.patientName;
            const otherPhoto = viewer === 'patient' ? worker?.avatar : undefined;
            const open = a.status === 'requested' || a.status === 'confirmed';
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
                        {t('ap.with')} {worker?.name || a.workerName}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                      <span className="flex items-center gap-1">
                        <CalendarDays className="w-4 h-4 text-teal-600" />
                        {fmtDay(a.date)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-4 h-4 text-teal-600" />
                        {a.time}
                      </span>
                      <span className="flex items-center gap-1">
                        <ModeIcon className="w-4 h-4 text-teal-600" />
                        {t(`ap.mode.${a.mode}` as const)}
                      </span>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${STATUS_STYLE[a.status]}`}>
                    {t(`ap.status.${a.status}` as const)}
                  </span>
                </div>

                {(a.reason || a.address) && (
                  <div className="text-sm text-slate-600 bg-slate-50 rounded-xl px-3 py-2 space-y-0.5">
                    {a.reason && <p>{a.reason}</p>}
                    {a.address && <p className="text-slate-500">{a.address}</p>}
                  </div>
                )}

                {open && (
                  <div className="flex flex-wrap gap-2">
                    {viewer !== 'patient' && a.status === 'requested' && (
                      <>
                        <button
                          disabled={busy === a.id}
                          onClick={() => change(a, 'confirmed')}
                          className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
                        >
                          {t('ap.accept')}
                        </button>
                        <button
                          disabled={busy === a.id}
                          onClick={() => change(a, 'declined')}
                          className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold"
                        >
                          {t('ap.decline')}
                        </button>
                      </>
                    )}
                    {viewer !== 'patient' && a.status === 'confirmed' && (
                      <button
                        disabled={busy === a.id}
                        onClick={() => change(a, 'completed')}
                        className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
                      >
                        {t('ap.done')}
                      </button>
                    )}
                    {viewer !== 'patient' && a.patientPhone && (
                      <a
                        href={`tel:${a.patientPhone.replace(/\s+/g, '')}`}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold flex items-center gap-1.5"
                      >
                        <Phone className="w-4 h-4" />
                        {a.patientPhone}
                      </a>
                    )}
                    {viewer === 'patient' && worker && onMessageWorker && (
                      <button
                        onClick={() => onMessageWorker(worker)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-4 h-4" />
                        {t('act.text')}
                      </button>
                    )}
                    {viewer === 'patient' && (
                      <button
                        disabled={busy === a.id}
                        onClick={() => change(a, 'cancelled')}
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
