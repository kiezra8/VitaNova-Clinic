import React, { useMemo, useState } from 'react';
import { X, CalendarCheck, Check } from 'lucide-react';
import { HealthcareWorker } from '../../types';
import { DayPart, createAppointment } from '../../lib/appointments';
import { hasContactInfo } from '../../lib/contactFilter';
import { useLang, weekdayName } from '../../lib/i18n';

interface Props {
  worker: HealthcareWorker;
  patient: { id: string; fullName: string };
  onClose: () => void;
  onBooked: (message: string) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const PARTS: DayPart[] = ['any', 'morning', 'afternoon', 'evening'];

export const BookingSheet: React.FC<Props> = ({ worker, patient, onClose, onBooked }) => {
  const { t } = useLang();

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

  // The patient can ask for several days; the doctor/nurse confirms one or suggests another
  const [picked, setPicked] = useState<string[]>([]);
  const [part, setPart] = useState<DayPart>('any');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleDay = (v: string) =>
    setPicked((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

  const dayLabel = (d: Date, i: number) => (i === 0 ? t('ap.today') : i === 1 ? t('ap.tomorrow') : weekdayName(t, d));

  const submit = async () => {
    setError(null);
    if (picked.length === 0) return setError(t('ap.pickDay'));
    if (hasContactInfo(reason)) return setError(t('cd.noContacts'));
    setSaving(true);
    const { error: err } = await createAppointment({
      patientId: patient.id,
      patientName: patient.fullName,
      patientPhone: '',
      workerId: worker.id,
      workerName: worker.name,
      profession: worker.profession || 'Doctor',
      preferredDays: picked,
      dayPart: part,
      mode: 'video',
      address: '',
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

        {/* Days (one or more) */}
        <div className="space-y-2">
          <div>
            <p className="text-sm font-semibold">{t('ap.day')}</p>
            <p className="text-xs text-slate-500">{t('ap.days')}</p>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1">
            {days.map((d, i) => {
              const v = isoDay(d);
              const on = picked.includes(v);
              return (
                <button
                  key={v}
                  onClick={() => toggleDay(v)}
                  aria-pressed={on}
                  className={`relative shrink-0 min-w-[4rem] px-2 py-2 rounded-xl border text-center ${
                    on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  {on && <Check className="absolute top-1 right-1 w-3 h-3" />}
                  <span className="block text-[11px] font-semibold whitespace-nowrap">{dayLabel(d, i)}</span>
                  <span className="block text-lg font-bold leading-tight">{d.getDate()}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Time of day */}
        <div className="space-y-2">
          <p className="text-sm font-semibold">{t('ap.time')}</p>
          <div className="grid grid-cols-4 gap-2">
            {PARTS.map((p) => (
              <button
                key={p}
                onClick={() => setPart(p)}
                className={`py-2 px-1 rounded-xl border text-xs font-semibold ${
                  p === part ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                {t(`ap.part.${p}` as const)}
              </button>
            ))}
          </div>
        </div>

        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          placeholder={t('ap.reason')}
          className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white resize-none focus:outline-none focus:ring-2 focus:ring-teal-500/40"
        />

        <p className="text-xs text-slate-500">{t('ap.howItWorks')}</p>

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
