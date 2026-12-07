import { supabase } from './supabase';

// Appointments are stored in the existing `home_care_requests` table with
// request_type = 'Appointment'. Extra details (names, reason, visit type) live in `notes` as JSON.

export type AppointmentMode = 'clinic' | 'home' | 'video';
export type AppointmentStatus = 'requested' | 'confirmed' | 'declined' | 'cancelled' | 'completed';

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  workerId: string;
  workerName: string;
  profession: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  mode: AppointmentMode;
  address: string;
  reason: string;
  status: AppointmentStatus;
  createdAt: string;
}

const TABLE = 'home_care_requests';
const TYPE = 'Appointment';

const fromRow = (r: any): Appointment => {
  let extra: any = {};
  try {
    extra = r.notes ? JSON.parse(r.notes) : {};
  } catch {
    extra = { reason: r.notes };
  }
  return {
    id: r.id,
    patientId: r.member_id,
    patientName: extra.patientName || 'Patient',
    patientPhone: extra.patientPhone || '',
    workerId: r.assigned_worker_id || '',
    workerName: extra.workerName || '',
    profession: r.service_type || '',
    date: r.scheduled_date || '',
    time: (r.scheduled_time || '').slice(0, 5),
    mode: (extra.mode as AppointmentMode) || 'clinic',
    address: r.address || '',
    reason: extra.reason || '',
    status: (r.status as AppointmentStatus) || 'requested',
    createdAt: r.created_at || ''
  };
};

export const createAppointment = async (
  a: Omit<Appointment, 'id' | 'status' | 'createdAt'>
): Promise<{ appointment: Appointment | null; error: string | null }> => {
  const id = `appt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      id,
      member_id: a.patientId,
      request_type: TYPE,
      service_type: a.profession,
      urgency: 'routine',
      scheduled_date: a.date,
      scheduled_time: a.time,
      address: a.address || '',
      status: 'requested',
      assigned_worker_id: a.workerId,
      notes: JSON.stringify({
        patientName: a.patientName,
        patientPhone: a.patientPhone,
        workerName: a.workerName,
        mode: a.mode,
        reason: a.reason
      })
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
    console.warn('[VitaNova] appointments load failed:', error.message);
    return [];
  }
  return (data || []).map(fromRow);
};

export const fetchPatientAppointments = (patientId: string) => list('member_id', patientId);
export const fetchWorkerAppointments = (workerId: string) => list('assigned_worker_id', workerId);
export const fetchAllAppointments = () => list();

export const setAppointmentStatus = async (id: string, status: AppointmentStatus): Promise<string | null> => {
  const { error } = await supabase
    .from(TABLE)
    .update({ status, completed_at: status === 'completed' ? new Date().toISOString() : null })
    .eq('id', id);
  return error ? error.message : null;
};

/** Sort: soonest first */
export const byWhen = (a: Appointment, b: Appointment) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

export const isUpcoming = (a: Appointment) => {
  const when = new Date(`${a.date}T${a.time || '00:00'}`);
  return when.getTime() >= Date.now() - 60 * 60 * 1000 && (a.status === 'requested' || a.status === 'confirmed');
};
