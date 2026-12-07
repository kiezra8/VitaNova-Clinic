import React, { useMemo, useState } from 'react';
import { X, CalendarCheck, Building2, Home as HomeIcon, Video } from 'lucide-react';
import { HealthcareWorker } from '../../types';
import { AppointmentMode, createAppointment } from '../../lib/appointments';
import { useLang, weekdayName } from '../../lib/i18n';
import { canCall } from '../../lib/staff';

interface Props {
  worker: HealthcareWorker;
  patient: { id: string; fullName: string; phone?: string; location?: string };
  onClose: () => void;
  onBooked: (message: string) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Half-hour slots from 08:00 to 17:30
const SLOTS = Array.from({ length: 20 }, (_, i) => `${pad(8 + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

export const BookingSheet: React.FC<Props> = ({ worker, patient, onClose, onBooked }) => {
  const { t } = useLang();
  const isDoctor = canCall(worker);
  const modes: AppointmentMode[] = isDoctor ? ['clinic', 'video', 'home'] : ['home', 'clinic'];

  const days = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + i);
        return d;
      }),
    []
  );

  const [day, setDay] = useState(isoDay(days[0]));
  const [time, setTime] = useState('');
  const [mode, setMode] = useState<AppointmentMode>(modes[0]);
  const [address, setAddress] = useState(patient.location || '');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const isToday = day === isoDay(now);
  const slotOpen = (s: string) => {
    if (!isToday) return true;
    const [h, m] = s.split(':').map(Number);
    return h * 60 + m > now.getHours() * 60 + now.getMinutes() + 30;
  };

  const dayLabel = (d: Date, i: number) => {
    if (i === 0) return t('ap.today');
    if (i === 1) return t('ap.tomorrow');
    return weekdayName(t, d);
  };

  const modeIcon = { clinic: Building2, home: HomeIcon, video: Video };

  const submit = async () => {
    setError(null);
    if (!time) return setError(t('ap.pickTime'));
    if (mode === 'home' && !address.trim()) return setError(t('ap.addressNeeded'));
    setSaving(true);
    const { error: err } = await createAppointment({
      patientId: patient.id,
      patientName: patient.fullName,
      patientPhone: patient.phone || '',
      workerId: worker.id,
      workerName: worker.name,
      profession: worker.profession || 'Doctor',
      date: day,
      time,
      mode,
      address: mode === 'home' ? address.trim() : '',
      reason: reason.trim()
    });
    setSaving(false);
    if (err) return setError(err);
    onBooked(t('ap.requested'));
  };

  return (
    <div className="fixed inset-0 z-[260] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={() => !saving && onClose()}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-5 space-y-4 text-slate-900"
      >
        <div className="flex items-center gap-3">
          <img src={worker.avatar} alt="" className="w-12 h-12 rounded-full object-cover border border-slate-200 bg-slate-100" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-teal-700">{t('ap.bookTitle')}</p>
            <p className="font-bold truncate">{worker.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-100" aria-label={t('common.cancel')}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Day */}
        <div className="space-y-2">
          <p className="text-sm font-semibold">{t('ap.day')}</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
            {days.map((d, i) => {
              const v = isoDay(d);
              const on = v === day;
              return (
                <button
                  key={v}
                  onClick={() => {
                    setDay(v);
                    setTime('');
                  }}
                  className={`shrink-0 min-w-[4rem] px-2 py-2 rounded-xl border text-center ${
                    on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <span className="block text-[11px] font-semibold whitespace-nowrap">{dayLabel(d, i)}</span>
                  <span className="block text-lg font-bold leading-tight">{d.getDate()}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Time */}
        <div className="space-y-2">
          <p className="text-sm font-semibold">{t('ap.time')}</p>
          <div className="grid grid-cols-4 gap-2">
            {SLOTS.map((s) => {
              const open = slotOpen(s);
              const on = s === time;
              return (
                <button
                  key={s}
                  disabled={!open}
                  onClick={() => setTime(s)}
                  className={`py-2 rounded-xl border text-sm font-semibold ${
                    on
                      ? 'bg-teal-600 border-teal-600 text-white'
                      : open
                      ? 'bg-white border-slate-200 text-slate-800'
                      : 'bg-slate-50 border-slate-100 text-slate-300'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        {/* Where */}
        <div className="space-y-2">
          <p className="text-sm font-semibold">{t('ap.where')}</p>
          <div className={`grid gap-2 ${modes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {modes.map((m) => {
              const Icon = modeIcon[m];
              const on = m === mode;
              return (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`py-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 ${
                    on ? 'bg-teal-50 border-teal-500 text-teal-800' : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t(`ap.mode.${m}` as const)}
                </button>
              );
            })}
          </div>
          {mode === 'home' && (
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t('ap.address')}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          )}
        </div>

        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          placeholder={t('ap.reason')}
          className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white resize-none focus:outline-none focus:ring-2 focus:ring-teal-500/40"
        />

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <button
          onClick={submit}
          disabled={saving}
          className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2"
        >
          <CalendarCheck className="w-5 h-5" />
          {saving ? t('ap.sending') : t('ap.confirm')}
        </button>
      </div>
    </div>
  );
};
