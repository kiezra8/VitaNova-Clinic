import { supabase } from './supabase';

// Appointments are stored in the existing `home_care_requests` table with
// request_type = 'Appointment'. Extra details (names, reason, visit type, the days the
// patient asked for) live in `notes` as JSON.
//
// Flow: the patient asks for one or more days (and a time of day) → the doctor/nurse either
// confirms one of those days at a set time, or suggests another day/time ("proposed") which
// the patient then accepts or cancels.

export type AppointmentMode = 'clinic' | 'home' | 'video';
export type DayPart = 'any' | 'morning' | 'afternoon' | 'evening';
export type AppointmentStatus = 'requested' | 'proposed' | 'confirmed' | 'declined' | 'cancelled' | 'completed';

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  workerId: string;
  workerName: string;
  profession: string;
  /** Days the patient asked for (YYYY-MM-DD) */
  preferredDays: string[];
  dayPart: DayPart;
  /** Set by staff when confirming or suggesting (YYYY-MM-DD / HH:MM); first asked day until then */
  date: string;
  time: string;
  /** True once staff picked an exact day and time */
  timeSet: boolean;
  mode: AppointmentMode;
  address: string;
  reason: string;
  status: AppointmentStatus;
  createdAt: string;
}

const TABLE = 'home_care_requests';
const TYPE = 'Appointment';

/** Start of each part of the day, used until staff set an exact time */
const PART_START: Record<DayPart, string> = { any: '08:00', morning: '08:00', afternoon: '12:00', evening: '16:00' };

const notesOf = (a: Appointment) =>
  JSON.stringify({
    patientName: a.patientName,
    patientPhone: a.patientPhone,
    workerName: a.workerName,
    mode: a.mode,
    reason: a.reason,
    preferredDays: a.preferredDays,
    dayPart: a.dayPart,
    timeSet: a.timeSet
  });

const fromRow = (r: any): Appointment => {
  let extra: any = {};
  try {
    extra = r.notes ? JSON.parse(r.notes) : {};
  } catch {
    extra = { reason: r.notes };
  }
  const date = r.scheduled_date || '';
  const days: string[] = Array.isArray(extra.preferredDays) && extra.preferredDays.length ? extra.preferredDays : date ? [date] : [];
  return {
    id: r.id,
    patientId: r.member_id,
    patientName: extra.patientName || 'Patient',
    patientPhone: extra.patientPhone || '',
    workerId: r.assigned_worker_id || '',
    workerName: extra.workerName || '',
    profession: r.service_type || '',
    preferredDays: days,
    dayPart: (extra.dayPart as DayPart) || 'any',
    date,
    time: (r.scheduled_time || '').slice(0, 5),
    // Bookings made before this flow existed always had an exact time
    timeSet: extra.timeSet ?? !Array.isArray(extra.preferredDays),
    mode: (extra.mode as AppointmentMode) || 'clinic',
    address: r.address || '',
    reason: extra.reason || '',
    status: (r.status as AppointmentStatus) || 'requested',
    createdAt: r.created_at || ''
  };
};

export interface NewAppointment {
  patientId: string;
  patientName: string;
  patientPhone: string;
  workerId: string;
  workerName: string;
  profession: string;
  preferredDays: string[];
  dayPart: DayPart;
  mode: AppointmentMode;
  address: string;
  reason: string;
}

export const createAppointment = async (
  n: NewAppointment
): Promise<{ appointment: Appointment | null; error: string | null }> => {
  const days = [...n.preferredDays].sort();
  const draft: Appointment = {
    ...n,
    id: `appt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    preferredDays: days,
    date: days[0],
    time: PART_START[n.dayPart],
    timeSet: false,
    status: 'requested',
    createdAt: ''
  };
  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      id: draft.id,
      member_id: n.patientId,
      request_type: TYPE,
      service_type: n.profession,
      urgency: 'routine',
      scheduled_date: draft.date,
      scheduled_time: draft.time,
      address: n.address || '',
      status: 'requested',
      assigned_worker_id: n.workerId,
      notes: notesOf(draft)
    })
    .select()
    .single();
  if (error) return { appointment: null, error: error.message };
  return { appointment: fromRow(data), error: null };
};

const list = async (column?: 'member_id' | 'assigned_worker_id', value?: string): Promise<Appointment[]> => {
  let q = supabase.from(TABLE).select('*').eq('request_type', TYPE);
  if (column && value) q = q.eq(column, value);
  const { data, error } = await q.order('scheduled_date', { ascending: true }).limit(300);
  if (error) {
    console.warn('[WonaHealth] appointments load failed:', error.message);
    return [];
  }
  return (data || []).map(fromRow);
};

export const fetchPatientAppointments = (patientId: string) => list('member_id', patientId);
export const fetchWorkerAppointments = (workerId: string) => list('assigned_worker_id', workerId);
export const fetchAllAppointments = () => list();

/** Change status and/or the agreed day & time. Returns the updated appointment or an error. */
export const updateAppointment = async (
  a: Appointment,
  changes: Partial<Pick<Appointment, 'status' | 'date' | 'time' | 'timeSet'>>
): Promise<{ appointment: Appointment; error: string | null }> => {
  const next: Appointment = { ...a, ...changes };
  const { error } = await supabase
    .from(TABLE)
    .update({
      status: next.status,
      scheduled_date: next.date,
      scheduled_time: next.time || PART_START[next.dayPart],
      notes: notesOf(next),
      completed_at: next.status === 'completed' ? new Date().toISOString() : null
    })
    .eq('id', a.id);
  return { appointment: error ? a : next, error: error ? error.message : null };
};

const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Sort: soonest first */
export const byWhen = (a: Appointment, b: Appointment) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

export const isOpen = (a: Appointment) => a.status === 'requested' || a.status === 'proposed' || a.status === 'confirmed';

export const isUpcoming = (a: Appointment) => {
  if (!isOpen(a)) return false;
  if (a.timeSet) return new Date(`${a.date}T${a.time || '00:00'}`).getTime() >= Date.now() - 60 * 60 * 1000;
  const t = today();
  return a.preferredDays.some((d) => d >= t);
};
