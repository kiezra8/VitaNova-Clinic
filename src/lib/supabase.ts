import { maskContactInfo } from './contactFilter';
// WonaHealth — Supabase Client
// Project: skthogttabcvfvhqujra (https://skthogttabcvfvhqujra.supabase.co)
// Free tier: 500MB DB, 50k MAU, 1GB storage, 2GB bandwidth/month — no subscription needed

import { createClient } from '@supabase/supabase-js';
import { appOrigin } from './native';

// ── Supabase Project Credentials ──────────────────────────────────────────────
const SUPABASE_URL = 'https://skthogttabcvfvhqujra.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNrdGhvZ3R0YWJjdmZ2aHF1anJhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE5NjM1MzIsImV4cCI6MjEwNzUzOTUzMn0.EP3YFzoBVY7bumfTJpDgzwu7RwdWuqJU-0ekDop21pM';

// ── Supabase Client Instance ───────────────────────────────────────────────────
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: 'vitanova_auth'
  },
  realtime: {
    params: {
      eventsPerSecond: 5 // Conservative for Uganda's mobile networks
    }
  },
  global: {
    headers: {
      'X-VitaNova-Client': 'pwa-v1.0'
    }
  }
});

export const isSupabaseReady = (): boolean => true; // Always ready with real project

// ─────────────────────────────────────────────────────────────────────────────
// AUTH — Doctor / Nurse Login via Supabase Auth (Email + Password)
// The admin registers a clinician's email in the `clinicians` table (verified=true).
// The clinician then signs up with that email via Supabase Auth.
// On login, we check if their email matches a verified clinician row.
// ─────────────────────────────────────────────────────────────────────────────

/** Sign up a new doctor account via Supabase Auth */
export const signUpDoctor = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { user: null, error: error.message };
  return { user: data.user, error: null };
};

/**
 * Admin creates a login (email + password) for a doctor.
 * Uses a separate, non-persisting client so the admin's own session is never replaced.
 */
export const createDoctorLogin = async (
  email: string,
  password: string,
  clinicianId?: string
): Promise<{ error: string | null; existed?: boolean }> => {
  const cleanEmail = email.toLowerCase().trim();
  if (!cleanEmail || !password) return { error: 'Email and password are required.' };
  if (password.length < 6) return { error: 'The password must be at least 6 characters.' };
  const isolated = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'vitanova_admin_create_doctor'
    }
  });
  try {
    const { data, error } = await isolated.auth.signUp({ email: cleanEmail, password });
    const already =
      (error && /already/i.test(error.message)) ||
      (!!data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);
    // Give the login staff access (only the admin can do this; see wh_link_staff)
    if (clinicianId && (!error || already)) {
      const link = await supabase.rpc('wh_link_staff', { p_email: cleanEmail, p_clinician_id: clinicianId });
      if (link.error && !/function|schema cache/i.test(link.error.message)) {
        console.warn('[WonaHealth] Could not link staff login:', link.error.message);
      }
    }
    if (already) {
      // The login exists: the admin sets the new password instead (needs the security SQL)
      const reset = await supabase.rpc('wh_set_staff_password', { p_email: cleanEmail, p_password: password });
      if (!reset.error) return { error: null, existed: true };
      return {
        error: 'This email already has a login, so its password could not be changed here.',
        existed: true
      };
    }
    if (error) return { error: error.message };
    return { error: null };
  } catch (err: any) {
    return { error: err?.message || 'Could not reach the login server.' };
  } finally {
    isolated.auth.signOut().catch(() => {});
  }
};

/** Sign in a doctor/nurse/admin via Supabase Auth */
export const signInDoctor = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { user: null, session: null, error: error.message };
  return { user: data.user, session: data.session, error: null };
};

// ─── Patient accounts (Supabase Auth + member_profiles) ───────────────────────

const profileRowFromPatient = (p: Record<string, any>) => ({
  id: p.id,
  full_name: p.fullName,
  date_of_birth: p.dateOfBirth || null,
  sex: p.sex || null,
  phone: p.phone || null,
  email: (p.email || '').toLowerCase() || null,
  address: p.location || null,
  location_district: p.location || null,
  blood_group: p.bloodGroup || null,
  allergies: p.allergies || [],
  chronic_conditions: p.medicalConditions || [],
  next_of_kin: p.emergencyContact?.name || null,
  next_of_kin_phone: p.emergencyContact?.phone || null,
  avatar_url: p.profileImage || null,
  updated_at: new Date().toISOString()
});

export const patientFromProfileRow = (r: Record<string, any>) => ({
  id: r.id as string,
  fullName: r.full_name || 'Patient',
  dateOfBirth: r.date_of_birth || '',
  sex: (r.sex || 'Other') as 'Female' | 'Male' | 'Other',
  phone: r.phone || '',
  email: r.email || '',
  location: r.address || r.location_district || '',
  emergencyContact: { name: r.next_of_kin || '', relationship: '', phone: r.next_of_kin_phone || '' },
  bloodGroup: (r.blood_group || 'O+') as any,
  allergies: Array.isArray(r.allergies) ? r.allergies : [],
  medicalConditions: Array.isArray(r.chronic_conditions) ? r.chronic_conditions : [],
  currentMedications: [] as string[],
  profileImage: r.avatar_url || '',
  consentGiven: true,
  createdAt: r.created_at || new Date().toISOString(),
  updatedAt: r.updated_at || new Date().toISOString(),
  syncStatus: 'synced' as const
});

/** Save a patient's profile to Supabase (member_profiles) */
export const savePatientProfile = async (patient: Record<string, any>) => {
  const { error } = await supabase.from('member_profiles').upsert(profileRowFromPatient(patient), { onConflict: 'id' });
  if (error) console.error('[WonaHealth] savePatientProfile error:', error.message);
  return !error;
};

/** Create a patient login (email + password) and store the profile online */
export const signUpPatient = async (patient: Record<string, any>, password: string): Promise<{ error: string | null }> => {
  const { error } = await supabase.auth.signUp({
    email: patient.email.toLowerCase().trim(),
    password,
    options: { data: { role: 'patient', patient_id: patient.id, full_name: patient.fullName } }
  });
  if (error) {
    if (/already registered|already exists/i.test(error.message)) {
      return { error: 'An account with this email already exists. Please sign in.' };
    }
    return { error: error.message };
  }
  await savePatientProfile(patient);
  return { error: null };
};

/** Sign a patient in and load their profile from Supabase */
export const signInPatient = async (
  email: string,
  password: string
): Promise<{ patient: ReturnType<typeof patientFromProfileRow> | null; error: string | null }> => {
  const cleanEmail = email.toLowerCase().trim();
  const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
  if (error || !data.user) return { patient: null, error: error?.message || 'Sign in failed' };

  const patientId = (data.user.user_metadata as any)?.patient_id as string | undefined;
  let row: any = null;
  if (patientId) {
    const res = await supabase.from('member_profiles').select('*').eq('id', patientId).maybeSingle();
    row = res.data;
  }
  if (!row) {
    const res = await supabase.from('member_profiles').select('*').eq('email', cleanEmail).limit(1).maybeSingle();
    row = res.data;
  }
  if (!row) {
    await supabase.auth.signOut();
    return { patient: null, error: 'No patient profile found for this account.' };
  }
  return { patient: patientFromProfileRow(row), error: null };
};

/**
 * Permanently delete the signed-in patient's account: profile, health records, appointments,
 * messages, call history and the login itself (database function delete_my_account,
 * see supabase/migrations/20261225_delete_my_account.sql).
 * Returns true when the online data was deleted.
 */
export const deletePatientAccount = async (patientId: string): Promise<boolean> => {
  let deleted = false;
  const { error } = await supabase.rpc('delete_my_account');
  if (!error) {
    deleted = true;
  } else {
    console.error('[WonaHealth] delete_my_account failed:', error.message);
    // Older database without the function: remove what the table rules allow
    await Promise.allSettled([
      supabase.from('vital_records').delete().eq('member_id', patientId),
      supabase.from('medical_records').delete().eq('patient_id', patientId),
      supabase.from('home_care_requests').delete().eq('member_id', patientId),
      supabase.from('member_profiles').delete().eq('id', patientId)
    ]);
  }
  await supabase.auth.signOut();
  return deleted;
};

/** Email a password-reset link (the link opens the app, which then asks for a new password) */
export const sendPasswordReset = async (email: string) => {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: appOrigin() + '/' });
  if (error) console.warn('[WonaHealth] password reset:', error.message);
  return !error;
};

/** After opening a reset link: ask for the new password and save it */
export const watchPasswordRecovery = (ask: () => string | null, done: (ok: boolean) => void) => {
  const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event) => {
    if (event !== 'PASSWORD_RECOVERY') return;
    const pw = ask();
    if (!pw) return;
    const { error } = await supabase.auth.updateUser({ password: pw });
    done(!error);
  });
  return () => subscription.unsubscribe();
};

/** Sign out current doctor session */
export const signOutDoctor = async () => {
  await supabase.auth.signOut();
};

/** Get the current authenticated user session */
export const getCurrentSession = async () => {
  const { data } = await supabase.auth.getSession();
  return data.session;
};

/** Subscribe to auth state changes */
export const onAuthChange = (callback: (user: any) => void) => {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user || null);
  });
  return () => subscription.unsubscribe();
};

// ─────────────────────────────────────────────────────────────────────────────
// CLINICIANS API — Admin manages the clinician registry
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Fetch clinicians. By default only active ones (public-facing, for patients);
 * pass includeInactive for the admin console. "verified = false" means deactivated.
 */
export const fetchClinicians = async (includeInactive = false) => {
  // wh_clinicians_full: contact details only for the admin (see supabase/migrations/20261225_security_lockdown.sql)
  let { data, error } = await supabase.rpc('wh_clinicians_full');
  if (error) {
    // Database not updated yet: old direct read
    const res = await supabase.from('clinicians').select('*');
    data = res.data;
    error = res.error;
  }
  if (!error && data) {
    data = (data as any[])
      .filter((c) => includeInactive || c.verified === true)
      .sort((a, b) => parseFloat(b.rating || '0') - parseFloat(a.rating || '0'));
  }

  if (error) {
    console.error('[WonaHealth] fetchClinicians error:', error.message);
    return null;
  }

  return (data as any[]).map((c: any) => ({
    id: c.id,
    name: c.name,
    profession: c.profession,
    specialty: c.specialty,
    experienceYears: c.experience_years,
    verified: c.verified,
    available: c.available,
    feeUGX: c.fee_ugx,
    avatar:
      c.id === 'nurse_florence' || c.name?.toLowerCase().includes('nabatanzi')
        ? (c.avatar_url && !c.avatar_url.includes('unsplash.com/photo-1594824813593') ? c.avatar_url : 'https://i.pinimg.com/736x/aa/3d/91/aa3d912bc1941855c80362753d11ef2d.jpg')
        : (c.avatar_url || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=400&q=80'),
    bio: c.bio,
    languages: c.languages || [],
    rating: parseFloat(c.rating || '5.0'),
    reviewCount: c.review_count || 0,
    email: c.email,
    phone: c.phone,
    whatsapp: c.whatsapp,
    registrationNumber: c.registration_number,
    education: c.education,
    hospitalAffiliation: c.hospital_affiliation,
    inAppCallRoom: `vitanova-${c.id.replace(/_/g, '-')}`
  }));
};

/** Fetch a single clinician by their registered email (used after auth login) */
export const fetchClinicianByEmail = async (email: string) => {
  const clean = email.toLowerCase().trim();
  let data: any = null;
  let error: any = null;
  const rpc = await supabase.rpc('wh_staff_by_email', { p_email: clean });
  if (!rpc.error) {
    data = Array.isArray(rpc.data) ? rpc.data[0] : rpc.data;
  } else {
    const res = await supabase.from('clinicians').select('*').eq('email', clean).eq('verified', true).single();
    data = res.data;
    error = res.error;
  }

  if (error || !data) return null;

  return {
    id: data.id,
    name: data.name,
    profession: data.profession,
    specialty: data.specialty,
    experienceYears: data.experience_years,
    verified: data.verified,
    available: data.available,
    feeUGX: data.fee_ugx,
    avatar: data.avatar_url,
    bio: data.bio,
    languages: data.languages || [],
    rating: parseFloat(data.rating || '5.0'),
    reviewCount: data.review_count || 0,
    email: data.email,
    phone: data.phone,
    whatsapp: data.whatsapp,
    registrationNumber: data.registration_number,
    education: data.education,
    hospitalAffiliation: data.hospital_affiliation,
    inAppCallRoom: `vitanova-${data.id.replace(/_/g, '-')}`
  };
};

/**
 * Create or update a clinician record in Supabase (admin only).
 * Includes photo upload to Supabase Storage if a File is provided.
 */
export const upsertClinician = async (
  clinicianData: {
    id?: string;
    name: string;
    profession: string;
    specialty: string;
    email: string;
    phone?: string;
    whatsapp?: string;
    experienceYears: number;
    feeUGX: number;
    bio: string;
    languages: string[];
    registrationNumber?: string;
    education?: string;
    hospitalAffiliation?: string;
    verified?: boolean;
    available?: boolean;
    avatarUrl?: string;
    avatar?: string;
    rating?: number;
    reviewCount?: number;
    password?: string;
    inAppCallRoom?: string;
  },
  photoFile?: File | null
) => {
  let avatarUrl = '';

  // 1. Upload photo to Supabase Storage if a file was provided
  if (photoFile) {
    try {
      const ext = photoFile.name.split('.').pop() || 'jpg';
      const cleanId = (clinicianData.id || `clinician_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');
      const filePath = `clinicians/${cleanId}_${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('vitanova-assets')
        .upload(filePath, photoFile, { upsert: true, contentType: photoFile.type });

      if (uploadError) {
        console.warn('[WonaHealth] Photo storage upload notice:', uploadError.message);
      } else {
        const { data: urlData } = supabase.storage
          .from('vitanova-assets')
          .getPublicUrl(filePath);
        if (urlData?.publicUrl) {
          avatarUrl = urlData.publicUrl;
        }
      }
    } catch (e) {
      console.warn('[WonaHealth] Storage upload caught exception:', e);
    }
  }

  // 2. Build the DB row
  const row: Record<string, any> = {
    name: clinicianData.name.trim(),
    profession: clinicianData.profession,
    specialty: clinicianData.specialty.trim(),
    experience_years: clinicianData.experienceYears,
    fee_ugx: clinicianData.feeUGX,
    bio: clinicianData.bio.trim(),
    languages: clinicianData.languages || ['English', 'Luganda'],
    registration_number: clinicianData.registrationNumber || '',
    education: clinicianData.education || '',
    hospital_affiliation: clinicianData.hospitalAffiliation || '',
    verified: clinicianData.verified !== false, // Default: true
    available: clinicianData.available !== false,
    rating: clinicianData.rating || 5.0,
    review_count: clinicianData.reviewCount || 1,
    in_app_call_room: clinicianData.inAppCallRoom || `vitanova-${(clinicianData.id || 'clinician').replace(/_/g, '-')}`,
    updated_at: new Date().toISOString()
  };

  // Contact details are only written when known (other people's copies of the list don't have them)
  const cleanEmail = (clinicianData.email || '').toLowerCase().trim();
  if (cleanEmail) row.email = cleanEmail;
  if (clinicianData.phone) row.phone = clinicianData.phone;
  if (clinicianData.whatsapp || clinicianData.phone) row.whatsapp = clinicianData.whatsapp || clinicianData.phone;

  const finalAvatar = avatarUrl || clinicianData.avatarUrl || clinicianData.avatar;
  if (finalAvatar) {
    row.avatar_url = finalAvatar;
  }

  if (clinicianData.id) {
    row.id = clinicianData.id;
  }

  // Update first, insert if the profile is new. (An "upsert" would need read access to the
  // private email/phone columns, which nobody has, so the database would refuse it.)
  let data: any = null;
  let error: { message: string } | null = null;
  if (row.id) {
    const upd = await supabase.from('clinicians').update(row).eq('id', row.id).select('id, avatar_url');
    error = upd.error;
    data = upd.data?.[0] || null;
  }
  if (!error && !data) {
    const ins = await supabase.from('clinicians').insert(row).select('id, avatar_url').single();
    error = ins.error;
    data = ins.data;
  }

  if (error) {
    console.error('[WonaHealth] upsertClinician error:', error.message);
    return { data: row, error: error.message };
  }

  return { data, error: null };
};

/** Activate or deactivate a clinician. Deactivated: hidden from patients and cannot sign in. */
export const setClinicianActive = async (clinicianId: string, active: boolean) => {
  const { error } = await supabase
    .from('clinicians')
    .update({ verified: active, available: active, updated_at: new Date().toISOString() })
    .eq('id', clinicianId);
  return { error: error ? error.message : null };
};

/** Delete a clinician from the registry */
export const deleteClinician = async (clinicianId: string) => {
  const { error } = await supabase
    .from('clinicians')
    .delete()
    .eq('id', clinicianId);

  if (error) return { error: error.message };
  return { error: null };
};

// ─────────────────────────────────────────────────────────────────────────────
// VITAL RECORDS
// ─────────────────────────────────────────────────────────────────────────────

export const pushVitalRecord = async (memberId: string, vital: Record<string, any>) => {
  const { data, error } = await supabase
    .from('vital_records')
    .upsert({
      id: vital.id,
      member_id: memberId,
      recorded_at: vital.recordedAt || vital.timestamp || new Date().toISOString(),
      systolic_bp: vital.systolicBP,
      diastolic_bp: vital.diastolicBP,
      heart_rate: vital.heartRate,
      temperature: vital.temperature,
      spo2: vital.spO2,
      weight_kg: vital.weightKg ?? vital.weight,
      glucose_mg_dl: vital.glucoseMgDl ?? vital.bloodGlucose,
      notes: vital.notes,
      recorded_by: vital.recordedBy,
      recorded_by_role: vital.recordedByRole
    }, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    console.error('[WonaHealth] pushVitalRecord error:', error.message);
    return null;
  }
  return data;
};

export const pushMedicalRecord = async (r: Record<string, any>) => {
  const { error } = await supabase.from('medical_records').upsert(
    {
      id: r.id,
      patient_id: r.patientId,
      recorded_at: r.timestamp || new Date().toISOString(),
      category: r.category,
      title: r.title,
      description: r.description || '',
      doctor_name: r.doctorName || '',
      doctor_role: r.doctorRole || '',
      clinic_branch: r.clinicBranch || '',
      attachments: r.attachments || [],
      updated_at: new Date().toISOString()
    },
    { onConflict: 'id' }
  );
  if (error) console.error('[WonaHealth] pushMedicalRecord error:', error.message);
};

export const fetchMedicalRecords = async (patientId: string) => {
  const { data, error } = await supabase
    .from('medical_records')
    .select('*')
    .eq('patient_id', patientId)
    .order('recorded_at', { ascending: false })
    .limit(200);
  if (error) return null;
  return data;
};

export const fetchVitalRecords = async (memberId: string) => {
  const { data, error } = await supabase
    .from('vital_records')
    .select('*')
    .eq('member_id', memberId)
    .order('recorded_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[WonaHealth] fetchVitalRecords error:', error.message);
    return null;
  }
  return data;
};

// ─────────────────────────────────────────────────────────────────────────────
// MEDICAL RECORDS / CONSULTATIONS
// ─────────────────────────────────────────────────────────────────────────────

export const sendConsultationMessage = async (
  memberId: string,
  clinicianId: string,
  messageText: string
) => {
  const { data, error } = await supabase
    .from('consultations')
    .insert({
      member_id: memberId,
      clinician_id: clinicianId,
      message_text: messageText,
      sent_at: new Date().toISOString(),
      direction: 'patient_to_doctor',
      status: 'delivered'
    })
    .select()
    .single();

  if (error) {
    console.error('[WonaHealth] sendConsultationMessage error:', error.message);
    return null;
  }
  return data;
};

export const fetchConsultationHistory = async (memberId: string, clinicianId: string) => {
  const { data, error } = await supabase
    .from('consultations')
    .select('*')
    .eq('member_id', memberId)
    .eq('clinician_id', clinicianId)
    .order('sent_at', { ascending: true });

  if (error) {
    console.error('[WonaHealth] fetchConsultationHistory error:', error.message);
    return null;
  }
  return data;
};

// ─────────────────────────────────────────────────────────────────────────────
// HOME CARE REQUESTS
// ─────────────────────────────────────────────────────────────────────────────

export const pushHomeCareRequest = async (memberId: string, request: Record<string, any>) => {
  const { data, error } = await supabase
    .from('home_care_requests')
    .upsert({
      id: request.id,
      member_id: memberId,
      service_type: request.serviceType,
      requested_date: request.requestedDate,
      address: request.address,
      notes: request.notes,
      status: request.status || 'pending',
      assigned_worker_id: request.assignedWorkerId
    }, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    console.error('[WonaHealth] pushHomeCareRequest error:', error.message);
    return null;
  }
  return data;
};

// ─────────────────────────────────────────────────────────────────────────────
// MEMBER PROFILES
// ─────────────────────────────────────────────────────────────────────────────

export const upsertMemberProfile = async (profile: Record<string, any>) => {
  const { data, error } = await supabase
    .from('member_profiles')
    .upsert({
      id: profile.id,
      full_name: profile.fullName,
      date_of_birth: profile.dateOfBirth,
      sex: profile.sex,
      phone: profile.phone,
      email: profile.email,
      location_district: profile.locationDistrict,
      membership_tier: profile.membershipTier || 'basic',
      avatar_url: profile.avatar,
      health_id: profile.healthId
    }, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    console.error('[WonaHealth] upsertMemberProfile error:', error.message);
    return null;
  }
  return data;
};

// ─────────────────────────────────────────────────────────────────────────────
// REALTIME — Subscribe to new messages
// ─────────────────────────────────────────────────────────────────────────────

export const subscribeToMessages = (
  memberId: string,
  clinicianId: string,
  onMessage: (msg: any) => void
) => {
  const channel = supabase
    .channel(`messages-${memberId}-${clinicianId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'consultations',
        filter: `member_id=eq.${memberId}`
      },
      (payload) => onMessage(payload.new)
    )
    .subscribe();

  return () => { supabase.removeChannel(channel); };
};

// ─────────────────────────────────────────────────────────────────────────────
// BATCH SYNC OUTBOX → Supabase
// ─────────────────────────────────────────────────────────────────────────────

export const pushSyncBatch = async (items: any[]) => {
  if (items.length === 0) return { processed: [] };

  const rows = items.map((item) => ({
    id: item.id,
    entity: item.entity,
    action: item.action,
    payload: item.payload,
    client_timestamp: item.clientTimestamp,
    user_id: item.userId,
    device_id: item.deviceId,
    version: item.version,
    status: 'received'
  }));

  const { data, error } = await supabase
    .from('sync_outbox_log')
    .upsert(rows, { onConflict: 'id' })
    .select('id');

  if (error) {
    console.error('[WonaHealth] pushSyncBatch error:', error.message);
    return { processed: [] };
  }

  // Also write to entity-specific tables
  for (const item of items) {
    try {
      if (item.entity === 'vitals' && item.action === 'create') {
        await pushVitalRecord(item.userId, item.payload);
      } else if (item.entity === 'homeVisit' && item.action === 'create') {
        await pushHomeCareRequest(item.userId, item.payload);
      } else if (item.entity === 'medicalRecord') {
        await pushMedicalRecord(item.payload);
      } else if (item.entity === 'consultation' && item.action === 'create') {
        await sendConsultationMessage(
          item.userId,
          item.payload.clinicianId,
          item.payload.messageText
        );
      }
    } catch (err) {
      console.warn('[WonaHealth] Entity push error for', item.entity, err);
    }
  }

  return {
    processed: (data || []).map((row) => ({ outboxId: row.id, status: 'synced' }))
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// HEALTH EDUCATION ARTICLES
// ─────────────────────────────────────────────────────────────────────────────

export const fetchEducationArticles = async () => {
  const { data, error } = await supabase
    .from('education_articles')
    .select('*')
    .eq('is_published', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[WonaHealth] fetchEducationArticles error:', error.message);
    return null;
  }
  return data;
};

/**
 * Upload a video file to Supabase Storage and save metadata to education_articles.
 * Returns the public video URL if successful.
 */
export const upsertEducationVideo = async (opts: {
  id: string;
  title: string;
  category: string;
  summary: string;
  videoFile: File;
  thumbnailDataUrl?: string;
  authorName: string;
  speakerRole?: string;
}): Promise<{ videoUrl: string | null; error: string | null }> => {
  try {
    const filePath = `education_videos/${opts.id}_${Date.now()}.${opts.videoFile.name.split('.').pop() || 'mp4'}`;
    const { error: uploadError } = await supabase.storage
      .from('vitanova-assets')
      .upload(filePath, opts.videoFile, { upsert: true, contentType: opts.videoFile.type || 'video/mp4' });

    if (uploadError) {
      console.warn('[WonaHealth] Video upload error:', uploadError.message);
      return { videoUrl: null, error: uploadError.message };
    }

    const { data: urlData } = supabase.storage.from('vitanova-assets').getPublicUrl(filePath);
    const publicVideoUrl = urlData.publicUrl;

    // Optionally upload thumbnail
    let publicThumbUrl: string | undefined;
    if (opts.thumbnailDataUrl) {
      try {
        const thumbPath = `education_thumbs/${opts.id}_${Date.now()}.jpg`;
        const res = await fetch(opts.thumbnailDataUrl);
        const thumbBlob = await res.blob();
        await supabase.storage.from('vitanova-assets').upload(thumbPath, thumbBlob, { upsert: true, contentType: 'image/jpeg' });
        const { data: tUrlData } = supabase.storage.from('vitanova-assets').getPublicUrl(thumbPath);
        publicThumbUrl = tUrlData.publicUrl;
      } catch (_) {}
    }

    // Insert or update the education_articles row
    const { error: dbError } = await supabase
      .from('education_articles')
      .upsert({
        id: opts.id,
        title: opts.title,
        category: opts.category,
        summary: opts.summary,
        video_url: publicVideoUrl,
        thumbnail_url: publicThumbUrl || null,
        author_name: opts.authorName,
        author_avatar: '/ki_ezra_avatar.jpg',
        is_published: true,
        view_count: 0
      }, { onConflict: 'id' });

    if (dbError) {
      console.warn('[WonaHealth] education_articles upsert error:', dbError.message);
    }

    return { videoUrl: publicVideoUrl, error: null };
  } catch (err: any) {
    return { videoUrl: null, error: String(err?.message || err) };
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// CALL SIGNALS — Cross-Device Telehealth Call Routing via Supabase Realtime
// Uses Supabase Realtime (free tier, no subscription cost).
// BroadcastChannel removed — only real Supabase signaling used.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Send a call signal to a specific doctor.
 * Inserts a row into call_signals; the doctor's subscribed Realtime listener fires.
 */
export interface CallSignalPayload {
  sessionId?: string;
  senderId?: string;
  fromRole?: 'patient' | 'doctor';
  sdp?: any;
  candidate?: any;
  message?: any;
  camOff?: boolean;
  [key: string]: unknown;
}

export interface CallSignalEvent {
  signalType: string;
  fromRole: 'patient' | 'doctor' | string;
  callerName: string;
  callType: 'video' | 'audio';
  sessionId?: string;
  senderId?: string;
  payload: CallSignalPayload;
}

/**
 * Send a call signal to a specific doctor or patient.
 * Inserts a row into call_signals; subscribers receive Realtime push.
 */
const PUSHED_SIGNALS = ['INCOMING_CALL', 'HANGUP', 'DECLINE', 'ANSWERED'];

export const sendCallSignal = async (opts: {
  signalType: 'INCOMING_CALL' | 'OFFER' | 'ANSWER' | 'ICE' | 'DECLINE' | 'HANGUP' | 'READY_FOR_OFFER' | 'CAMERA_STATUS' | 'CALL_CHAT' | string;
  fromRole: 'patient' | 'doctor';
  callerName: string;
  targetClinicianId: string;
  callType?: 'video' | 'audio';
  sessionId?: string;
  senderId?: string;
  payload?: CallSignalPayload;
}) => {
  const mergedPayload: CallSignalPayload = {
    ...(opts.payload || {}),
    sessionId: opts.sessionId,
    senderId: opts.senderId,
    fromRole: opts.fromRole
  };

  try {
    let res = await supabase
      .from('call_signals')
      .insert({
        signal_type: opts.signalType,
        from_role: opts.fromRole,
        caller_name: opts.callerName,
        target_clinician_id: opts.targetClinicianId,
        call_type: opts.callType || 'video',
        session_id: opts.sessionId,
        payload: mergedPayload
      })
      .select()
      .single();

    if (res.error) {
      // Fallback insert without session_id column in case schema has not added it yet
      res = await supabase
        .from('call_signals')
        .insert({
          signal_type: opts.signalType,
          from_role: opts.fromRole,
          caller_name: opts.callerName,
          target_clinician_id: opts.targetClinicianId,
          call_type: opts.callType || 'video',
          payload: mergedPayload
        })
        .select()
        .single();
    }
    // Ring the doctor's phone even when the app is closed (and stop it ringing when the call ends)
    const id = (res.data as any)?.id;
    if (id && PUSHED_SIGNALS.includes(opts.signalType)) {
      fetch('/api/push-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
        keepalive: true
      }).catch(() => {});
    }
    return res.data;
  } catch (err) {
    console.warn('[WonaHealth] sendCallSignal network error:', err);
    return null;
  }
};

/**
 * Fetch recent call signals (e.g. pending OFFER, ANSWER, or ICE candidates sent in the last 2 minutes).
 * Used when a doctor or patient opens the call modal to catch any signals sent prior to joining.
 */
export const fetchRecentCallSignals = async (
  clinicianId: string,
  signalTypes: string[],
  sessionId?: string,
  maxAgeSeconds = 120
): Promise<CallSignalEvent[]> => {
  try {
    const cutoff = new Date(Date.now() - maxAgeSeconds * 1000).toISOString();
    let query = supabase
      .from('call_signals')
      .select('*')
      .eq('target_clinician_id', clinicianId)
      .in('signal_type', signalTypes)
      .gt('created_at', cutoff)
      .order('created_at', { ascending: true })
      .limit(50);

    const { data, error } = await query;
    if (error || !data) return [];

    const results: CallSignalEvent[] = [];
    for (const row of data) {
      const p = (row.payload as CallSignalPayload) || {};
      const rowSessionId = row.session_id || p.sessionId;
      if (sessionId && rowSessionId && rowSessionId !== sessionId) {
        continue;
      }
      results.push({
        signalType: row.signal_type,
        fromRole: row.from_role || p.fromRole || 'patient',
        callerName: row.caller_name,
        callType: (row.call_type as 'video' | 'audio') || 'video',
        sessionId: rowSessionId,
        senderId: p.senderId,
        payload: p
      });
    }
    return results;
  } catch (err) {
    console.warn('[WonaHealth] fetchRecentCallSignals error:', err);
    return [];
  }
};

/**
 * Subscribe to incoming call signals for a specific doctor ID.
 * Fires callback in real-time when a patient or doctor signals — works across ANY device.
 */
export const subscribeToCallSignals = (
  clinicianId: string,
  onSignal: (signal: CallSignalEvent) => void
): (() => void) => {
  const channel = supabase
    .channel(`call_signals_${clinicianId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'call_signals',
        filter: `target_clinician_id=eq.${clinicianId}`
      },
      (payload) => {
        const row = payload.new as Record<string, any>;
        const p = (row.payload as CallSignalPayload) || {};
        onSignal({
          signalType: row.signal_type,
          fromRole: row.from_role || p.fromRole || 'patient',
          callerName: row.caller_name,
          callType: (row.call_type as 'video' | 'audio') || 'video',
          sessionId: row.session_id || p.sessionId,
          senderId: p.senderId,
          payload: p
        });
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

/**
 * Subscribe directly to call signals for a specific session ID (bidirectional room signaling).
 * Both caller and callee subscribe to this with the same sessionId.
 */
export const subscribeToCallSession = (
  sessionId: string,
  onSignal: (signal: CallSignalEvent) => void
): (() => void) => {
  const channel = supabase
    .channel(`call_session_${sessionId.replace(/[^a-zA-Z0-9_]/g, '_')}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'call_signals',
        filter: `session_id=eq.${sessionId}`
      },
      (payload) => {
        const row = payload.new as Record<string, any>;
        const p = (row.payload as CallSignalPayload) || {};
        onSignal({
          signalType: row.signal_type,
          fromRole: row.from_role || p.fromRole || 'patient',
          callerName: row.caller_name,
          callType: (row.call_type as 'video' | 'audio') || 'video',
          sessionId: row.session_id || p.sessionId,
          senderId: p.senderId,
          payload: p
        });
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

/**
 * Fetch all call signals for a session, optionally after a cutoff time.
 * Fallback polling ensures mobile networks on 4G/LTE never miss OFFER, ANSWER, or ICE signals.
 */
export const fetchCallSessionSignals = async (
  sessionId: string,
  sinceTimestamp?: string
): Promise<CallSignalEvent[]> => {
  try {
    let query = supabase
      .from('call_signals')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });

    if (sinceTimestamp) {
      query = query.gt('created_at', sinceTimestamp);
    }

    const { data, error } = await query;
    if (error || !data) return [];

    return data.map((row) => {
      const p = (row.payload as CallSignalPayload) || {};
      return {
        signalType: row.signal_type,
        fromRole: row.from_role || p.fromRole || 'patient',
        callerName: row.caller_name,
        callType: (row.call_type as 'video' | 'audio') || 'video',
        sessionId: row.session_id || p.sessionId,
        senderId: p.senderId,
        payload: p
      };
    });
  } catch (_) {
    return [];
  }
};

/** Clean up stale call signals older than 10 minutes */
export const cleanupStaleCallSignals = async () => {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  await supabase.from('call_signals').delete().lt('created_at', cutoff);
};

// ─────────────────────────────────────────────────────────────────────────────
// BIDIRECTIONAL CALL SIGNALING ROOM — Supabase Realtime Broadcast
// Both doctor and patient join the same session-scoped channel.
// Signals are broadcast to all members of the room (sender is filtered client-side).
// This is the CORRECT approach — postgres_changes only fires for inserts to a table,
// and only the subscriber matching target_clinician_id receives it (one-way).
// Broadcast channels are fully bidirectional and don't require DB writes for SDP/ICE.
// ─────────────────────────────────────────────────────────────────────────────

export interface BroadcastSignal {
  type: string;
  senderId: string;
  sessionId: string;
  role: 'patient' | 'doctor';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  camOff?: boolean;
  message?: { sender: string; text: string; time: string };
  [key: string]: unknown;
}

/**
 * Join a bidirectional WebRTC signaling room using Supabase Realtime Broadcast.
 * Both patient and doctor call this with the same sessionId.
 * 
 * KEY DESIGN:
 * - Waits for SUBSCRIBED status before sending (queues signals sent before ready)
 * - Returns a `ready` promise so callers can await subscription confirmation
 * - `send()` is safe to call at any time — it queues until the channel is live
 */
export const joinCallSignalingRoom = (
  sessionId: string,
  onSignal: (signal: BroadcastSignal) => void
): { send: (signal: BroadcastSignal) => void; leave: () => void; ready: Promise<void> } => {
  const channelName = `webrtc_${sessionId}`;
  let isSubscribed = false;
  const pendingQueue: BroadcastSignal[] = [];

  const channel = supabase
    .channel(channelName, {
      config: {
        broadcast: { self: false, ack: false }
      }
    })
    .on('broadcast', { event: 'signal' }, (payload) => {
      if (payload?.payload) {
        onSignal(payload.payload as BroadcastSignal);
      }
    });

  // Ready promise resolves when channel reaches SUBSCRIBED status or on any state
  const ready = new Promise<void>((resolve) => {
    let settled = false;
    const safeResolve = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    // Never allow ready promise to hang longer than 600ms
    const fallbackTimer = setTimeout(safeResolve, 600);

    try {
      channel.subscribe((status) => {
        console.log('[Supabase Broadcast] Channel status:', status, 'for session:', sessionId);
        if (status === 'SUBSCRIBED') {
          isSubscribed = true;
          // Flush any signals that were queued before subscription was ready
          while (pendingQueue.length > 0) {
            const queued = pendingQueue.shift()!;
            channel.send({
              type: 'broadcast',
              event: 'signal',
              payload: queued
            }).catch(() => {});
          }
          clearTimeout(fallbackTimer);
          safeResolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          clearTimeout(fallbackTimer);
          safeResolve();
        }
      });
    } catch (_) {
      safeResolve();
    }
  });

  const send = (signal: BroadcastSignal) => {
    try {
      if (isSubscribed) {
        channel.send({
          type: 'broadcast',
          event: 'signal',
          payload: signal
        }).catch(() => {});
      } else {
        // Queue until channel is subscribed
        pendingQueue.push(signal);
      }
    } catch (_) {}
  };

  const leave = () => {
    isSubscribed = false;
    try {
      supabase.removeChannel(channel);
    } catch (_) {}
  };

  return { send, leave, ready };
};

// ─────────────────────────────────────────────────────────────────────────────
// WHATSAPP-STYLE MESSAGING — Persistent chat between patients & doctors
// ─────────────────────────────────────────────────────────────────────────────

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: 'patient' | 'doctor' | 'system';
  senderName: string;
  recipientId: string;
  messageType: 'text' | 'image' | 'voice' | 'document' | 'system' | 'call_event';
  content: string;
  mediaUrl?: string;
  mediaMimeType?: string;
  replyToId?: string;
  isRead: boolean;
  isDelivered: boolean;
  isStarred: boolean;
  callType?: 'video' | 'audio';
  callDurationSec?: number;
  createdAt: string;
}

/** Generate a deterministic conversation ID for two parties */
export const getConversationId = (id1: string, id2: string): string => {
  return id1 < id2 ? `${id1}__${id2}` : `${id2}__${id1}`;
};

/** Send a WhatsApp-style message */
export const sendMessage = async (opts: {
  senderId: string;
  senderRole: 'patient' | 'doctor';
  senderName: string;
  recipientId: string;
  content: string;
  messageType?: 'text' | 'image' | 'voice' | 'document' | 'system' | 'call_event';
  mediaUrl?: string;
  mediaMimeType?: string;
  replyToId?: string;
  callType?: 'video' | 'audio';
  callDurationSec?: number;
}): Promise<ChatMessage | null> => {
  const conversationId = getConversationId(opts.senderId, opts.recipientId);
  // Phone numbers, emails and WhatsApp links never leave the app's chat
  const isText = !opts.messageType || opts.messageType === 'text';
  const content = isText ? maskContactInfo(opts.content) : opts.content;
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: opts.senderId,
      sender_role: opts.senderRole,
      sender_name: opts.senderName,
      recipient_id: opts.recipientId,
      message_type: opts.messageType || 'text',
      content,
      media_url: opts.mediaUrl || null,
      media_mime_type: opts.mediaMimeType || null,
      reply_to_id: opts.replyToId || null,
      is_delivered: true,
      call_type: opts.callType || null,
      call_duration_sec: opts.callDurationSec || null
    })
    .select()
    .single();

  if (error) {
    console.error('[WonaHealth] sendMessage error:', error.message);
    return null;
  }
  return mapDbRowToChatMessage(data);
};

/** Fetch all messages for a conversation */
export const fetchMessages = async (
  conversationId: string,
  limit = 100
): Promise<ChatMessage[]> => {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) {
    console.error('[WonaHealth] fetchMessages error:', error.message);
    return [];
  }
  return (data || []).map(mapDbRowToChatMessage);
};

/** Fetch all conversations for a user (latest message per conversation) */
export const fetchConversations = async (
  userId: string
): Promise<Array<{ conversationId: string; otherPartyId: string; lastMessage: ChatMessage; unreadCount: number }>> => {
  // Fetch all messages where user is sender or recipient, ordered by time
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error || !data) return [];

  // Group by conversation and take latest message
  const convMap = new Map<string, { msg: any; unread: number }>();
  for (const row of data) {
    const convId = row.conversation_id;
    if (!convMap.has(convId)) {
      convMap.set(convId, { msg: row, unread: 0 });
    }
    if (row.recipient_id === userId && !row.is_read) {
      const entry = convMap.get(convId)!;
      entry.unread++;
    }
  }

  return Array.from(convMap.entries()).map(([convId, { msg, unread }]) => ({
    conversationId: convId,
    otherPartyId: msg.sender_id === userId ? msg.recipient_id : msg.sender_id,
    lastMessage: mapDbRowToChatMessage(msg),
    unreadCount: unread
  }));
};

/** Mark all messages in a conversation as read */
export const markMessagesAsRead = async (conversationId: string, recipientId: string) => {
  await supabase
    .from('messages')
    .update({ is_read: true, updated_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('recipient_id', recipientId)
    .eq('is_read', false);
};

/** Subscribe to new messages in a conversation (Supabase Realtime) */
export const subscribeToMessages_v2 = (
  conversationId: string,
  onNewMessage: (msg: ChatMessage) => void
): (() => void) => {
  const channel = supabase
    .channel(`chat_${conversationId}_${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`
      },
      (payload) => {
        onNewMessage(mapDbRowToChatMessage(payload.new as any));
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

/** Send typing indicator via Supabase Realtime Broadcast (ephemeral, not stored) */
export const sendTypingIndicator = (conversationId: string, userId: string, userName: string, isTyping: boolean) => {
  const channel = supabase.channel(`typing_${conversationId}`);
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId, userName, isTyping }
      });
      // Cleanup after sending
      setTimeout(() => supabase.removeChannel(channel), 500);
    }
  });
};

/** Subscribe to typing indicators */
export const subscribeToTyping = (
  conversationId: string,
  onTyping: (data: { userId: string; userName: string; isTyping: boolean }) => void
): (() => void) => {
  const channel = supabase
    .channel(`typing_${conversationId}`)
    .on('broadcast', { event: 'typing' }, (payload) => {
      onTyping(payload.payload as any);
    })
    .subscribe();

  return () => { supabase.removeChannel(channel); };
};

// ─────────────────────────────────────────────────────────────────────────────
// CALL LOGS — Persistent call history
// ─────────────────────────────────────────────────────────────────────────────

export interface CallLog {
  id: string;
  callerId: string;
  callerName: string;
  callerRole: 'patient' | 'doctor';
  calleeId: string;
  calleeName: string;
  callType: 'video' | 'audio';
  status: 'ringing' | 'answered' | 'missed' | 'declined' | 'ended';
  sessionId?: string;
  startedAt: string;
  answeredAt?: string;
  endedAt?: string;
  durationSec: number;
}

/** Create a call log entry */
export const createCallLog = async (opts: {
  callerId: string;
  callerName: string;
  callerRole: 'patient' | 'doctor';
  calleeId: string;
  calleeName: string;
  callType: 'video' | 'audio';
  sessionId?: string;
}): Promise<CallLog | null> => {
  const { data, error } = await supabase
    .from('call_logs')
    .insert({
      caller_id: opts.callerId,
      caller_name: opts.callerName,
      caller_role: opts.callerRole,
      callee_id: opts.calleeId,
      callee_name: opts.calleeName,
      call_type: opts.callType,
      session_id: opts.sessionId || null,
      status: 'ringing'
    })
    .select()
    .single();

  if (error) {
    console.error('[WonaHealth] createCallLog error:', error.message);
    return null;
  }
  return mapDbRowToCallLog(data);
};

/** Update call log status (answered, ended, missed, declined) */
export const updateCallLog = async (logId: string, updates: {
  status?: string;
  answeredAt?: string;
  endedAt?: string;
  durationSec?: number;
}) => {
  const row: Record<string, any> = {};
  if (updates.status) row.status = updates.status;
  if (updates.answeredAt) row.answered_at = updates.answeredAt;
  if (updates.endedAt) row.ended_at = updates.endedAt;
  if (updates.durationSec !== undefined) row.duration_sec = updates.durationSec;

  await supabase.from('call_logs').update(row).eq('id', logId);
};

/** Update call log by sessionId */
export const updateCallLogBySession = async (sessionId: string, updates: {
  status?: string;
  answeredAt?: string;
  endedAt?: string;
  durationSec?: number;
}) => {
  const row: Record<string, any> = {};
  if (updates.status) row.status = updates.status;
  if (updates.answeredAt) row.answered_at = updates.answeredAt;
  if (updates.endedAt) row.ended_at = updates.endedAt;
  if (updates.durationSec !== undefined) row.duration_sec = updates.durationSec;

  try {
    await supabase.from('call_logs').update(row).eq('session_id', sessionId);
  } catch (_) {}
};

/** Fetch call history for a user */
export const fetchCallLogs = async (userId: string, limit = 50): Promise<CallLog[]> => {
  const { data, error } = await supabase
    .from('call_logs')
    .select('*')
    .or(`caller_id.eq.${userId},callee_id.eq.${userId}`)
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) return [];
  return (data || []).map(mapDbRowToCallLog);
};

/** Every call in the clinic (admin console) */
export const fetchAllCallLogs = async (limit = 500): Promise<CallLog[]> => {
  const { data, error } = await supabase
    .from('call_logs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data || []).map(mapDbRowToCallLog);
};

// ── Mapping helpers ──────────────────────────────────────────────────────────

const mapDbRowToChatMessage = (row: any): ChatMessage => ({
  id: row.id,
  conversationId: row.conversation_id,
  senderId: row.sender_id,
  senderRole: row.sender_role,
  senderName: row.sender_name,
  recipientId: row.recipient_id,
  messageType: row.message_type,
  content: row.content,
  mediaUrl: row.media_url,
  mediaMimeType: row.media_mime_type,
  replyToId: row.reply_to_id,
  isRead: row.is_read,
  isDelivered: row.is_delivered,
  isStarred: row.is_starred,
  callType: row.call_type,
  callDurationSec: row.call_duration_sec,
  createdAt: row.created_at
});

const mapDbRowToCallLog = (row: any): CallLog => ({
  id: row.id,
  callerId: row.caller_id,
  callerName: row.caller_name,
  callerRole: row.caller_role,
  calleeId: row.callee_id,
  calleeName: row.callee_name,
  callType: row.call_type,
  status: row.status,
  sessionId: row.session_id,
  startedAt: row.started_at,
  answeredAt: row.answered_at,
  endedAt: row.ended_at,
  durationSec: row.duration_sec || 0
});

// ── NEARBY CLINICS & MEDICAL CENTERS ──────────────────────────────────────────

export interface NearbyClinic {
  id: string;
  name: string;
  address: string;
  city?: string;
  latitude: number;
  longitude: number;
  imageUrl: string;
  phone?: string;
  operatingHours?: string;
  services?: string[];
  distanceKm?: number;
}

export const DEFAULT_NEARBY_CLINICS: NearbyClinic[] = [
  {
    id: 'clinic_vitanova_main',
    name: 'WonaHealth Medical Centre',
    address: 'Plot 14 Lumumba Avenue, Nakasero',
    city: 'Kampala',
    latitude: 0.3204,
    longitude: 32.5788,
    imageUrl: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=600&q=80',
    phone: '+256 700 123 456',
    operatingHours: '24 Hours / 7 Days',
    services: ['Emergency Care', 'Laboratory', 'Maternity', 'Physiotherapy']
  },
  {
    id: 'clinic_nakasero_hub',
    name: 'Nakasero Outpatient Clinic',
    address: 'Akii Bua Road, Nakasero',
    city: 'Kampala',
    latitude: 0.3262,
    longitude: 32.5805,
    imageUrl: 'https://images.unsplash.com/photo-1586773860418-d37222d8fce3?auto=format&fit=crop&w=600&q=80',
    phone: '+256 312 531 400',
    operatingHours: '7:00 AM – 10:00 PM',
    services: ['Family Medicine', 'Ultrasound', 'Vaccination', 'Pediatrics']
  },
  {
    id: 'clinic_ntinda_care',
    name: 'Ntinda Community Medical Centre',
    address: 'Ntinda - Kiwatule Road',
    city: 'Kampala',
    latitude: 0.3547,
    longitude: 32.6186,
    imageUrl: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=600&q=80',
    phone: '+256 752 987 654',
    operatingHours: '8:00 AM – 9:00 PM',
    services: ['General Consultation', 'Dental', 'Antenatal Care']
  },
  {
    id: 'clinic_entebbe_point',
    name: 'Entebbe Peninsula Health Center',
    address: 'Portal Road, Near Entebbe Zoo',
    city: 'Entebbe',
    latitude: 0.0592,
    longitude: 32.4735,
    imageUrl: 'https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=600&q=80',
    phone: '+256 414 320 024',
    operatingHours: '24 Hours',
    services: ['Travel Medicine', 'Emergency', 'Laboratory', 'Pharmacy']
  },
  {
    id: 'clinic_jinja_metro',
    name: 'Jinja Highway Medical Hub',
    address: 'Main Street & Bell Avenue',
    city: 'Jinja',
    latitude: 0.4244,
    longitude: 33.2041,
    imageUrl: 'https://images.unsplash.com/photo-1538108149393-fbbd81895907?auto=format&fit=crop&w=600&q=80',
    phone: '+256 434 122 550',
    operatingHours: '8:00 AM – 8:00 PM',
    services: ['General Outpatient', 'Minor Surgery', 'Maternity']
  }
];

// Clinics are stored as one JSON file in Supabase Storage (site/clinics.json) so the
// admin's changes reach every device without needing an extra database table.
const CLINICS_BUCKET = 'vitanova-assets';
const CLINICS_PATH = 'site/clinics.json';
const CLINICS_CACHE = 'vitanova_nearby_clinics';

const readClinicCache = (): NearbyClinic[] | null => {
  try {
    const raw = localStorage.getItem(CLINICS_CACHE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/** Clinics shown right away (last saved list, or the built-in list) */
export const getCachedClinics = (): NearbyClinic[] => readClinicCache() || DEFAULT_NEARBY_CLINICS;

/** Latest clinic list from Supabase */
export const fetchNearbyClinics = async (): Promise<NearbyClinic[]> => {
  try {
    const { data } = supabase.storage.from(CLINICS_BUCKET).getPublicUrl(CLINICS_PATH);
    const res = await fetch(`${data.publicUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const list = (await res.json()) as NearbyClinic[];
      if (Array.isArray(list)) {
        localStorage.setItem(CLINICS_CACHE, JSON.stringify(list));
        return list;
      }
    }
  } catch {
    /* offline or never saved */
  }
  return getCachedClinics();
};

const saveClinicList = async (list: NearbyClinic[]): Promise<string | null> => {
  const clean = list.map(({ distanceKm, ...c }) => c);
  const blob = new Blob([JSON.stringify(clean)], { type: 'application/json' });
  const { error } = await supabase.storage
    .from(CLINICS_BUCKET)
    .upload(CLINICS_PATH, blob, { upsert: true, contentType: 'application/json', cacheControl: '0' });
  if (error) return error.message;
  localStorage.setItem(CLINICS_CACHE, JSON.stringify(clean));
  return null;
};

/** Add or update a clinic (admin) */
export const upsertNearbyClinic = async (
  clinic: NearbyClinic,
  imageFile?: File | null
): Promise<{ clinic: NearbyClinic; error: string | null }> => {
  let imageUrl = clinic.imageUrl;
  if (imageFile) {
    const ext = (imageFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `clinics/${clinic.id}_${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from(CLINICS_BUCKET)
      .upload(path, imageFile, { contentType: imageFile.type || 'image/jpeg' });
    if (error) return { clinic, error: `Photo upload failed: ${error.message}` };
    imageUrl = supabase.storage.from(CLINICS_BUCKET).getPublicUrl(path).data.publicUrl;
  }
  const saved: NearbyClinic = { ...clinic, imageUrl };
  const current = await fetchNearbyClinics();
  const idx = current.findIndex((c) => c.id === saved.id);
  const next = idx >= 0 ? current.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...current];
  const error = await saveClinicList(next);
  return { clinic: saved, error };
};

/** Remove a clinic (admin) */
export const deleteNearbyClinic = async (clinicId: string): Promise<string | null> => {
  const current = await fetchNearbyClinics();
  return saveClinicList(current.filter((c) => c.id !== clinicId));
};
