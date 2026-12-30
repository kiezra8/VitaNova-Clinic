import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, seedInitialDataIfEmpty } from './lib/db';
import { networkSentinel } from './lib/network';
import { syncEngine } from './lib/syncEngine';
import {
  UserRole,
  NetworkState,
  VitalRecord,
  MedicalRecordEntry,
  HomeCareRequest,
  HealthEducationArticle,
  FamilyMember,
  MembershipPlan,
  HealthcareWorker,
  PatientProfile
} from './types';

// Layout Components
import { Header } from './components/layout/Header';
import { Navigation, MorePage, NavTab } from './components/layout/Navigation';
import { ScreenErrorBoundary } from './components/layout/ScreenErrorBoundary';

// Views
import { PublicLandingView } from './components/views/PublicLandingView';
import { PatientDashboardView } from './components/views/PatientDashboardView';
import { ConsultationView } from './components/views/ConsultationView';
import { EmergencyView } from './components/views/EmergencyView';
import { VideoCallModal } from './components/views/VideoCallModal';
import { AuthModal } from './components/auth/AuthModal';
import { BookingSheet } from './components/views/BookingSheet';
import { useLang } from './lib/i18n';
import { isNativeApp } from './lib/native';
import { enableCallPush, disableCallPush, onCallAnswered, stopNativeRinging, setCallOverLockScreen, openFullScreenSettings } from './lib/callPush';
import {
  fetchClinicians,
  sendCallSignal,
  subscribeToCallSignals,
  signInDoctor,
  watchPasswordRecovery,
  signOutDoctor,
  onAuthChange,
  fetchClinicianByEmail,
  upsertClinician,
  createCallLog,
  updateCallLog,
  deletePatientAccount,
  savePatientProfile,
  fetchVitalRecords,
  fetchMedicalRecords,
  supabase
} from './lib/supabase';
import { canCall } from './lib/staff';
import { Phone, PhoneOff, Video, X } from 'lucide-react';
import { startIncomingCallTone, stopIncomingCallTone } from './lib/callSounds';

// Screens that aren't on the first page load only when opened, so the app starts faster
const VitalsChartsView = lazy(() => import('./components/views/VitalsChartsView').then((m) => ({ default: m.VitalsChartsView })));
const MedicalRecordsView = lazy(() => import('./components/views/MedicalRecordsView').then((m) => ({ default: m.MedicalRecordsView })));
const HomeCareView = lazy(() => import('./components/views/HomeCareView').then((m) => ({ default: m.HomeCareView })));
const ChronicCareView = lazy(() => import('./components/views/ChronicCareView').then((m) => ({ default: m.ChronicCareView })));
const HealthWatchView = lazy(() => import('./components/views/HealthWatchView').then((m) => ({ default: m.HealthWatchView })));
const EducationView = lazy(() => import('./components/views/EducationView').then((m) => ({ default: m.EducationView })));
const NearbyClinicsView = lazy(() => import('./components/views/NearbyClinicsView').then((m) => ({ default: m.NearbyClinicsView })));
const MembershipView = lazy(() => import('./components/views/MembershipView').then((m) => ({ default: m.MembershipView })));
const WhatsAppFollowUpView = lazy(() => import('./components/views/WhatsAppFollowUpView').then((m) => ({ default: m.WhatsAppFollowUpView })));
const ClinicianPortalView = lazy(() => import('./components/views/ClinicianPortalView').then((m) => ({ default: m.ClinicianPortalView })));
const AdminDashboardView = lazy(() => import('./components/views/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView })));
const PaymentModal = lazy(() => import('./components/views/PaymentModal').then((m) => ({ default: m.PaymentModal })));
const FitnessView = lazy(() => import('./components/views/FitnessView').then((m) => ({ default: m.FitnessView })));
const AppointmentsView = lazy(() => import('./components/views/AppointmentsView').then((m) => ({ default: m.AppointmentsView })));

// Default verified Ugandan clinicians registry — Dr. Israel Kisakye as Lead Director
export const DEFAULT_CLINICIANS: HealthcareWorker[] = [
  {
    id: 'doc_israel',
    name: 'Dr. Israel Kisakye',
    profession: 'Doctor',
    specialty: 'Chief Medical Consultant & Telehealth Lead',
    experienceYears: 12,
    verified: true,
    available: true,
    feeUGX: 45000,
    avatar: '/ki_ezra_avatar.jpg',
    phone: '+256 772 888 888',
    whatsapp: '+256 772 888 888',
    email: 'israelerzrakisakye@gmail.com',
    inAppCallRoom: 'vitanova-doc-israel-kisakye',
    bio: 'Chief Medical Officer at WonaHealth. Over 12 years directing clinical telemedicine, chronic disease reversal, and family healthcare programs.',
    languages: ['English', 'Luganda'],
    rating: 5.0,
    reviewCount: 164,
    registrationNumber: 'UMDPC-MED-2010-3104',
    education: 'MBChB (Makerere University), MSc Telemedicine (Edinburgh)',
    hospitalAffiliation: 'WonaHealth Central Nakawa Clinic & Mulago Referral',
    conditionsTreated: [
      'Hypertension & Cardiovascular Health',
      'Diabetes Mellitus & Metabolic Therapy',
      'Telehealth Clinical Triage',
      'Elderly Care & Bedside Follow-up'
    ],
    availabilityHours: 'Daily: 7:00 AM – 10:00 PM (EAT)',
    responseSpeed: '< 2 mins direct response'
  },
  {
    id: 'doc_mukasa',
    name: 'Dr. Ronald Mukasa',
    profession: 'Doctor',
    specialty: 'Cardiologist & Internal Medicine',
    experienceYears: 14,
    verified: true,
    available: true,
    feeUGX: 45000,
    avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=400&q=80',
    phone: '+256 702 110 334',
    whatsapp: '+256 702 110 334',
    email: 'mukasa.ronald@vitanova.ug',
    inAppCallRoom: 'vitanova-doc-mukasa',
    bio: 'Senior Consultant Physician at WonaHealth Nakawa. Over 14 years managing complex adult illnesses with a dedicated focus on hypertension control, heart failure prevention, and personalized lifestyle medicine.',
    languages: ['English', 'Luganda'],
    rating: 4.9,
    reviewCount: 128,
    registrationNumber: 'UMDPC-MED-2012-4821',
    education: 'MBChB (Makerere University), MMed Internal Medicine (Mulago)',
    hospitalAffiliation: 'Mulago National Referral Hospital & WonaHealth Nakawa Branch',
    conditionsTreated: [
      'High Blood Pressure & Hypertension',
      'Heart Palpitations & Arrhythmia',
      'Type 2 Diabetes Mellitus Management',
      'Chest Tightness & Cardiovascular Risk Review',
      'Long-term Medication Safety & Dose Titration'
    ],
    availabilityHours: 'Mon – Sat: 8:00 AM – 7:30 PM (EAT)',
    responseSpeed: '< 5 mins average response'
  },
  {
    id: 'nurse_florence',
    name: 'Sister Florence Nabatanzi',
    profession: 'Nurse',
    specialty: 'Community Health & Chronic Wound Care',
    experienceYears: 11,
    verified: true,
    available: true,
    feeUGX: 25000,
    avatar: 'https://i.pinimg.com/736x/aa/3d/91/aa3d912bc1941855c80362753d11ef2d.jpg',
    phone: '+256 774 229 881',
    whatsapp: '+256 774 229 881',
    email: 'florence.nabatanzi@vitanova.ug',
    inAppCallRoom: 'vitanova-nurse-florence',
    bio: 'Lead Community Outreach Nurse. Passionate about home-based elder care, post-surgical wound healing, and family health education. Certified in gentle sterile wound dressing and diabetic foot prophylaxis.',
    languages: ['Luganda', 'English'],
    rating: 5.0,
    reviewCount: 94,
    registrationNumber: 'UNMC-RN-2015-9943',
    education: 'BSc Nursing Science (Aga Khan University, Kampala)',
    hospitalAffiliation: 'WonaHealth Community Outreach & Kawempe General Hospital',
    conditionsTreated: [
      'Chronic Diabetic Wound Dressing & Care',
      'Post-Surgical Suture Care & Inspection',
      'In-Home Vital Signs Assessment (BP, Glucose, SpO2)',
      'Intravenous & Intramuscular Medication Administration',
      'Elderly Bedside Care & Pressure Sore Prevention'
    ],
    availabilityHours: 'Daily: 7:00 AM – 9:00 PM (EAT)',
    responseSpeed: '< 3 mins average response'
  },
  {
    id: 'midwife_agnes',
    name: 'Midwife Agnes Akello',
    profession: 'Midwife',
    specialty: 'Antenatal, Postnatal & Lactation Counseling',
    experienceYears: 9,
    verified: true,
    available: true,
    feeUGX: 30000,
    avatar: 'https://images.unsplash.com/photo-1582750433449-648ed127bb54?auto=format&fit=crop&w=400&q=80',
    phone: '+256 782 443 192',
    whatsapp: '+256 782 443 192',
    email: 'agnes.akello@vitanova.ug',
    inAppCallRoom: 'vitanova-midwife-agnes',
    bio: 'Certified Registered Midwife dedicated to reassuring expectant mothers and new parents. Experienced in maternal danger sign screening, lactation guidance, newborn cord care, and maternal mental health support.',
    languages: ['English', 'Ateso', 'Luganda'],
    rating: 4.8,
    reviewCount: 76,
    registrationNumber: 'UNMC-RM-2017-3310',
    education: 'Diploma in Midwifery (Nsambya School of Nursing & Midwifery)',
    hospitalAffiliation: 'St. Francis Hospital Nsambya & WonaHealth Maternal Center',
    conditionsTreated: [
      'Antenatal Health Assessment & Guidance',
      'Postpartum Recovery & Bleeding Checks',
      'Breastfeeding Technique & Mastitis Prevention',
      'Newborn Jaundice & Cord Care Guidance',
      'Birth Planning & Family Planning Consultations'
    ],
    availabilityHours: 'Mon – Sun: 24/7 On-Call Support',
    responseSpeed: '< 10 mins average response'
  },
  {
    id: 'physio_kato',
    name: 'Dr. Brian Kato (PT)',
    profession: 'Physiotherapist',
    specialty: 'Orthopaedic & Neurological Rehabilitation',
    experienceYears: 8,
    verified: true,
    available: true,
    feeUGX: 40000,
    avatar: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=400&q=80',
    phone: '+256 701 556 782',
    whatsapp: '+256 701 556 782',
    email: 'brian.kato@vitanova.ug',
    inAppCallRoom: 'vitanova-physio-kato',
    bio: 'Licensed Physical Therapist specializing in post-stroke functional recovery, chronic spine & lower back pain relief, joint rehabilitation, and home-based mobility regain for seniors.',
    languages: ['English', 'Luganda'],
    rating: 4.9,
    reviewCount: 62,
    registrationNumber: 'UPTA-PT-2018-0419',
    education: 'BSc Physiotherapy (Makerere University College of Health Sciences)',
    hospitalAffiliation: 'CoRSU Rehabilitation Hospital & WonaHealth Physio Clinic',
    conditionsTreated: [
      'Post-Stroke Movement Re-education',
      'Chronic Lower Back Pain & Sciatica',
      'Post-Fracture Joint Stiffness & Rehab',
      'Knee Osteoarthritis & Walking Aid Training',
      'Ergonomic Posture & Workplace Pain Management'
    ],
    availabilityHours: 'Mon – Sat: 8:30 AM – 6:00 PM (EAT)',
    responseSpeed: '< 15 mins average response'
  }
];

export const App: React.FC = () => {
  const { t } = useLang();
  const [currentRole, setCurrentRole] = useState<UserRole>('patient');
  // Addresses like /services/online-doctor/ open the app on the matching screen
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const path = window.location.pathname.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
    const start: Record<string, NavTab> = {
      '/services/online-doctor/': 'consultation',
      '/services/maternal-care/': 'consultation',
      '/services/home-nursing/': 'homecare',
      '/services/clinics-near-me/': 'family',
      '/about/': 'home'
    };
    if (start[path]) {
      window.history.replaceState(null, '', '/' + window.location.search + window.location.hash);
      return start[path];
    }
    return 'home';
  });
  // Android app: the phone's Back button goes to Home first, and closes the app from Home
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  useEffect(() => {
    if (!isNativeApp) return;
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App: NativeApp }) =>
      NativeApp.addListener('backButton', () => {
        if (activeTabRef.current !== 'home') setActiveTab('home');
        else NativeApp.exitApp();
      }).then((h) => (remove = () => h.remove()))
    );
    return () => remove?.();
  }, []);

  const [networkState, setNetworkState] = useState<NetworkState>(networkSentinel.getState());
  const [lowBandwidth, setLowBandwidth] = useState<boolean>(() => {
    return localStorage.getItem('vitanova_low_bandwidth') === 'true';
  });

  const [syncInfo, setSyncInfo] = useState<{
    status: string;
    pendingCount: number;
    lastSyncedTime: string | null;
    message: string;
  }>({
    status: 'synced',
    pendingCount: 0,
    lastSyncedTime: null,
    message: 'All changes synced'
  });

  // Clinicians List — Initialized immediately with DEFAULT_CLINICIANS + any custom clinicians
  const [clinicians, setClinicians] = useState<HealthcareWorker[]>(() => {
    try {
      const saved = localStorage.getItem('vitanova_custom_clinicians');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const ids = new Set(parsed.map((c: any) => c.id));
          const merged = [...parsed];
          DEFAULT_CLINICIANS.forEach((d) => {
            if (!ids.has(d.id)) merged.push(d);
          });
          // Self-heal any broken legacy avatar for Sister Florence Nabatanzi
          return merged.map((c: HealthcareWorker) =>
            c.id === 'nurse_florence' || c.name.toLowerCase().includes('nabatanzi')
              ? { ...c, avatar: 'https://i.pinimg.com/736x/aa/3d/91/aa3d912bc1941855c80362753d11ef2d.jpg' }
              : c
          );
        }
      }
    } catch (_) {}
    return DEFAULT_CLINICIANS;
  });

  // Payment Modal State
  const [paymentModalOpen, setPaymentModalOpen] = useState<boolean>(false);
  const [paymentDetails, setPaymentDetails] = useState<{
    title: string;
    amountUGX: number;
    purpose: string;
  }>({
    title: 'Consultation Fee',
    amountUGX: 45000,
    purpose: 'Clinical Consultation'
  });

  // Modal for quick vitals logging
  const [showQuickVitals, setShowQuickVitals] = useState<boolean>(false);

  // URL query parameter parsing for 1-click test tabs (e.g. ?role=doctor&docId=doc_israel&autoAnswer=true)
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isDoctorFromUrl = urlParams ? urlParams.get('doctor') === 'true' || urlParams.get('role') === 'doctor' : false;
  const docIdFromUrl = urlParams ? urlParams.get('docId') : null;
  const autoAnswerFromUrl = urlParams ? urlParams.get('autoAnswer') === 'true' : false;
  const sessionIdFromUrl = urlParams ? urlParams.get('sessionId') : null;

  // Unified Auth Modal State
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalRole, setAuthModalRole] = useState<'patient' | 'doctor'>('patient');
  const [authModalAction, setAuthModalAction] = useState<'signin' | 'signup'>('signin');
  const [authModalCallPrompt, setAuthModalCallPrompt] = useState<string | null>(null);
  const [pendingCall, setPendingCall] = useState<{ clinician: HealthcareWorker; type: 'video' | 'audio' } | null>(null);
  // Appointment booking
  const [bookingWorker, setBookingWorker] = useState<HealthcareWorker | null>(null);
  const [pendingBooking, setPendingBooking] = useState<HealthcareWorker | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Visitors who aren't signed in get one stable id per device (used for chats and calls)
  const [guestId] = useState<string>(() => {
    let g = localStorage.getItem('vitanova_guest_id');
    if (!g) {
      g = `pat_guest_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('vitanova_guest_id', g);
    }
    return g;
  });

  // Patient Authentication State
  const [currentPatientId, setCurrentPatientId] = useState<string | null>(() => {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('vitanova_current_patient_id') : null;
  });
  const [isPatientLoggedIn, setIsPatientLoggedIn] = useState<boolean>(() => {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('vitanova_patient_logged_in') === 'true' : false;
  });

  // Admin Flag State
  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('vitanova_is_admin') === 'true' : false;
  });

  // Doctor Authentication State (Supabase Auth-backed)
  const [isDoctorLoggedIn, setIsDoctorLoggedIn] = useState<boolean>(() => {
    if (isDoctorFromUrl) return true;
    return localStorage.getItem('vitanova_doctor_logged_in') === 'true';
  });
  const [loggedInDoctor, setLoggedInDoctor] = useState<HealthcareWorker | null>(() => {
    const savedDocId = typeof localStorage !== 'undefined' ? localStorage.getItem('vitanova_logged_in_doctor_id') : null;
    const isDocSaved = typeof localStorage !== 'undefined' ? localStorage.getItem('vitanova_doctor_logged_in') === 'true' : false;
    if (isDoctorFromUrl && docIdFromUrl) {
      return DEFAULT_CLINICIANS.find((c) => c.id === docIdFromUrl) || DEFAULT_CLINICIANS[0];
    } else if (isDoctorFromUrl || isDocSaved) {
      if (savedDocId && savedDocId !== 'doc_israel') {
        // Doctors created by the admin aren't in the built-in list: restore the saved profile
        try {
          const saved = JSON.parse(localStorage.getItem('vitanova_logged_in_doctor') || 'null');
          if (saved && saved.id === savedDocId) return saved as HealthcareWorker;
        } catch (_) {}
        return DEFAULT_CLINICIANS.find((c) => c.id === savedDocId) || DEFAULT_CLINICIANS[0];
      }
      return DEFAULT_CLINICIANS[0]; // Dr. Israel Kisakye
    }
    return null;
  });
  const [authLoading, setAuthLoading] = useState<boolean>(false);

  // Active Direct In-App Call State (Video & Audio Calls)
  const [activeCallClinician, setActiveCallClinician] = useState<HealthcareWorker | null>(() => {
    if (autoAnswerFromUrl && docIdFromUrl) {
      return DEFAULT_CLINICIANS.find((c) => c.id === docIdFromUrl) || DEFAULT_CLINICIANS[0];
    }
    return null;
  });
  const [callType, setCallType] = useState<'video' | 'audio' | null>(() => {
    if (autoAnswerFromUrl) {
      const ct = urlParams?.get('callType');
      return ct === 'audio' ? 'audio' : 'video';
    }
    return null;
  });
  const [activeCallSessionId, setActiveCallSessionId] = useState<string | null>(sessionIdFromUrl || null);
  const [activeCallerName, setActiveCallerName] = useState<string>('Patient');
  const [isCallInitiator, setIsCallInitiator] = useState(false);

  // Initialize DB, Network subscriptions, and restore Supabase Auth session
  useEffect(() => {
    seedInitialDataIfEmpty();

    const unsubNet = networkSentinel.subscribe((state) => { setNetworkState(state); });
    const unsubSync = syncEngine.subscribe((info) => { setSyncInfo(info); });

    // Pull clinicians from Supabase — the database is the source of truth, so doctors the admin
    // deleted don't come back from this device's cache. Deactivated ones are kept (admin sees them).
    fetchClinicians(true)
      .then((data) => {
        if (data && data.length > 0) {
          setClinicians(data as any[]);
          // A doctor the admin deactivated or deleted is signed out
          const docId = localStorage.getItem('vitanova_logged_in_doctor_id');
          const signedInAsDoctor = localStorage.getItem('vitanova_doctor_logged_in') === 'true';
          const adminFlag = localStorage.getItem('vitanova_is_admin') === 'true';
          if (signedInAsDoctor && docId && !adminFlag) {
            const row = (data as any[]).find((d) => d.id === docId);
            if (!row || row.verified === false) {
              signOutDoctor().catch(() => {});
              setIsDoctorLoggedIn(false);
              setLoggedInDoctor(null);
              setCurrentRole('patient');
              localStorage.removeItem('vitanova_doctor_logged_in');
              localStorage.removeItem('vitanova_logged_in_doctor_id');
              localStorage.removeItem('vitanova_logged_in_doctor');
            } else {
              setLoggedInDoctor(row);
              localStorage.setItem('vitanova_logged_in_doctor', JSON.stringify(row));
            }
          }
          try {
            localStorage.setItem('vitanova_custom_clinicians', JSON.stringify(data));
          } catch (_) {}
        }
      })
      .catch(() => {});

    // Opened from a "reset password" email: choose a new password
    const unsubRecovery = watchPasswordRecovery(
      () => {
        let pw = window.prompt(t('auth.newPassword')) || '';
        while (pw && pw.length < 6) pw = window.prompt(t('auth.newPassword')) || '';
        return pw || null;
      },
      (ok) => alert(ok ? t('auth.pwUpdated') : t('auth.pwFailed'))
    );

    // Restore Supabase Auth session on app load
    const unsubAuth = onAuthChange(async (user) => {
      if (!user) return;

      const email = user.email || '';

      // Super admin check
      if (
        email === 'israelerzrakisakye@gmail.com' ||
        email === 'israelezrakisakye@gmail.com'
      ) {
        const drIsrael =
          DEFAULT_CLINICIANS.find((c) => c.id === 'doc_israel') || DEFAULT_CLINICIANS[0];
        setIsDoctorLoggedIn(true);
        setLoggedInDoctor(drIsrael);
        setIsAdmin(true);
        setCurrentRole('doctor');
        localStorage.setItem('vitanova_doctor_logged_in', 'true');
        localStorage.setItem('vitanova_logged_in_doctor_id', 'doc_israel');
        localStorage.setItem('vitanova_is_admin', 'true');
        return;
      }

      // Clinician lookup by email
      try {
        const clinician = await fetchClinicianByEmail(email);
        if (clinician) {
          setIsDoctorLoggedIn(true);
          setLoggedInDoctor(clinician as any);
          setCurrentRole('doctor');
          localStorage.setItem('vitanova_doctor_logged_in', 'true');
          localStorage.setItem('vitanova_logged_in_doctor_id', clinician.id);
          localStorage.setItem('vitanova_logged_in_doctor', JSON.stringify(clinician));
        }
      } catch (_) {}
    });

    return () => {
      unsubNet();
      unsubSync();
      unsubAuth();
      unsubRecovery();
    };
  }, []);

  // Sync low-bandwidth body class
  useEffect(() => {
    if (lowBandwidth) {
      document.body.classList.add('low-bandwidth');
    } else {
      document.body.classList.remove('low-bandwidth');
    }
    localStorage.setItem('vitanova_low_bandwidth', String(lowBandwidth));
  }, [lowBandwidth]);

  // Reactive IndexedDB Data Queries via Dexie — Dynamic for authenticated patient
  const patient = useLiveQuery(async () => {
    if (currentPatientId) {
      const p = await db.patients.get(currentPatientId);
      if (p) return p;
    }
    // Fallback: load first patient profile in Dexie if available
    const first = await db.patients.toCollection().first();
    return first || null;
  }, [currentPatientId]);
  const vitals = useLiveQuery(() => db.vitals.orderBy('timestamp').reverse().toArray()) || [];
  const medicalRecords = useLiveQuery(() => db.medicalRecords.orderBy('timestamp').reverse().toArray()) || [];
  const carePlan = useLiveQuery(async () => {
    if (patient?.id) {
      const pPlan = await db.carePlans.where('patientId').equals(patient.id).first();
      if (pPlan) return pPlan;
    }
    return await db.carePlans.toCollection().first();
  }, [patient?.id]);
  const homeVisits = useLiveQuery(() => db.homeVisits.toArray()) || [];
  const educationArticles = useLiveQuery(() => db.healthEducation.toArray()) || [];
  const familyMembers = useLiveQuery(() => db.familyMembers.toArray()) || [];
  const watchTelemetry = useLiveQuery(() => db.watchTelemetry.get('watch_001'));
  const outboxItems = useLiveQuery(() => db.syncOutbox.orderBy('clientTimestamp').reverse().toArray()) || [];

  // Signed-in patients: bring their saved readings and records down from Supabase
  useEffect(() => {
    if (!isPatientLoggedIn || !currentPatientId) return;
    const pid = currentPatientId;
    (async () => {
      try {
        const [vRows, rRows] = await Promise.all([fetchVitalRecords(pid), fetchMedicalRecords(pid)]);
        for (const r of vRows || []) {
          if (await db.vitals.get(r.id)) continue;
          await db.vitals.put({
            id: r.id,
            patientId: pid,
            timestamp: r.recorded_at,
            systolicBP: r.systolic_bp ?? undefined,
            diastolicBP: r.diastolic_bp ?? undefined,
            heartRate: r.heart_rate ?? undefined,
            temperature: r.temperature ?? undefined,
            spO2: r.spo2 ?? undefined,
            weight: r.weight_kg ?? undefined,
            bloodGlucose: r.glucose_mg_dl ?? undefined,
            notes: r.notes ?? undefined,
            recordedBy: r.recorded_by || pid,
            recordedByRole: r.recorded_by_role || 'patient',
            deviceId: 'cloud',
            syncStatus: 'synced'
          } as VitalRecord);
        }
        for (const r of rRows || []) {
          if (await db.medicalRecords.get(r.id)) continue;
          await db.medicalRecords.put({
            id: r.id,
            patientId: pid,
            timestamp: r.recorded_at,
            category: r.category,
            title: r.title,
            description: r.description || '',
            doctorName: r.doctor_name || '',
            doctorRole: r.doctor_role || '',
            clinicBranch: r.clinic_branch || '',
            attachments: Array.isArray(r.attachments) ? r.attachments : [],
            syncStatus: 'synced',
            auditTrail: { createdAt: r.created_at || r.recorded_at, author: r.doctor_name || '', device: 'cloud', version: 1 }
          } as MedicalRecordEntry);
        }
      } catch (err) {
        console.warn('[WonaHealth] Could not load saved data', err);
      }
    })();
  }, [isPatientLoggedIn, currentPatientId]);

  // Vitals CRUD (Offline-first: Write to IndexedDB, then queue to Outbox)
  const handleAddVital = async (vitalData: Omit<VitalRecord, 'id' | 'syncStatus'>) => {
    const id = 'vit_' + Date.now().toString(36);
    const newVital: VitalRecord = {
      ...vitalData,
      id,
      syncStatus: 'pending'
    };

    await db.vitals.add(newVital);
    await syncEngine.queueChange('vitals', 'create', newVital, vitalData.patientId || patient?.id || guestId);
  };

  // Medical Record Entry
  const handleAddRecord = async (entryData: Omit<MedicalRecordEntry, 'id' | 'syncStatus'>) => {
    const id = 'emr_' + Date.now().toString(36);
    const newEntry: MedicalRecordEntry = {
      ...entryData,
      id,
      syncStatus: 'pending'
    };

    await db.medicalRecords.add(newEntry);
    await syncEngine.queueChange('medicalRecord', 'create', newEntry, newEntry.patientId || patient?.id);
  };

  // Home Care Request
  const handleRequestHomeCare = async (requestData: Omit<HomeCareRequest, 'id' | 'syncStatus'>) => {
    const id = 'hcr_' + Date.now().toString(36);
    const newReq: HomeCareRequest = {
      ...requestData,
      id,
      syncStatus: 'pending'
    };

    await db.homeVisits.add(newReq);
    await syncEngine.queueChange('homeVisit', 'create', newReq, patient?.id);
  };

  // Complete Home Care Visit
  const handleCompleteVisit = async (visitId: string, notes: string) => {
    await db.homeVisits.update(visitId, {
      status: 'completed',
      clinicalNotes: notes,
      signatureCaptured: true,
      syncStatus: 'pending'
    });

    const updated = await db.homeVisits.get(visitId);
    if (updated) {
      await syncEngine.queueChange('homeVisit', 'update', updated, patient?.id);
    }
  };

  // Clinician Document Visit
  const handleClinicianDocumentVisit = async (visitId: string, notes: string, vitalsData: Partial<VitalRecord>) => {
    // 1. Record vital if provided
    if (vitalsData.systolicBP && vitalsData.diastolicBP) {
      await handleAddVital({
        patientId: patient?.id || 'pat_sarah_001',
        timestamp: new Date().toISOString(),
        systolicBP: vitalsData.systolicBP,
        diastolicBP: vitalsData.diastolicBP,
        heartRate: vitalsData.heartRate,
        temperature: vitalsData.temperature,
        recordedBy: currentRole === 'doctor' ? 'Dr. Ronald Mukasa' : 'Sister Florence Nabatanzi',
        recordedByRole: currentRole as UserRole,
        deviceId: 'bedside_tablet',
        notes: `Recorded during bedside home visit. ${notes}`
      });
    }

    // 2. Mark visit completed
    await handleCompleteVisit(visitId, notes);
  };

  // Toggle Health Education Offline Download
  const handleToggleEducationDownload = async (articleId: string) => {
    const article = await db.healthEducation.get(articleId);
    if (article) {
      await db.healthEducation.update(articleId, {
        isDownloaded: !article.isDownloaded,
        downloadedAt: !article.isDownloaded ? new Date().toISOString() : undefined
      });
    }
  };

  // Add Family Member
  const handleAddFamilyMember = async (memberData: Omit<FamilyMember, 'id' | 'syncStatus'>) => {
    const id = 'fam_' + Date.now().toString(36);
    const newMember: FamilyMember = {
      ...memberData,
      id,
      syncStatus: 'pending'
    };
    await db.familyMembers.add(newMember);
  };

  // Sync Watch Telemetry
  const handleSyncWatchData = async () => {
    if (watchTelemetry) {
      const simulatedNewTelemetry = {
        ...watchTelemetry,
        heartRateCurrent: Math.floor(68 + Math.random() * 8),
        stepsToday: watchTelemetry.stepsToday + Math.floor(Math.random() * 120),
        lastSyncedLocal: new Date().toISOString()
      };
      await db.watchTelemetry.put(simulatedNewTelemetry);

      // Also log vital entry
      await handleAddVital({
        patientId: patient?.id || 'pat_sarah_001',
        timestamp: new Date().toISOString(),
        heartRate: simulatedNewTelemetry.heartRateCurrent,
        spO2: simulatedNewTelemetry.spO2Current,
        notes: 'Automated BLE sync from WonaHealth CareWatch Pro',
        recordedBy: 'CareWatch Pro',
        recordedByRole: 'patient',
        deviceId: simulatedNewTelemetry.deviceId
      });
    }
  };

  // Initiate MoMo Payment
  const handleInitiatePayment = (clinician: HealthcareWorker) => {
    setPaymentDetails({
      title: `Consultation with ${clinician.name}`,
      amountUGX: clinician.feeUGX,
      purpose: `${clinician.specialty} Consultation`
    });
    setPaymentModalOpen(true);
  };

  const handleUpgradePlan = (plan: MembershipPlan) => {
    setPaymentDetails({
      title: `${plan.name} Membership`,
      amountUGX: plan.priceUGX,
      purpose: `${plan.name} Health Plan (Monthly)`
    });
    setPaymentModalOpen(true);
  };

  const handleQueueOfflineConsultation = async (clinicianId: string, messageText: string) => {
    await syncEngine.queueChange('consultation', 'create', {
      clinicianId,
      patientId: patient?.id,
      messageText,
      timestamp: new Date().toISOString()
    });
  };

  // Incoming Call State (Rings on Doctor App when Patient calls)
  const [incomingCall, setIncomingCall] = useState<{
    callerName: string;
    callerPhone?: string;
    clinician: HealthcareWorker;
    callType: 'video' | 'audio';
    sessionId?: string;
    patientDetails?: {
      complaint?: string;
      age?: string;
      phone?: string;
      name?: string;
    };
  } | null>(null);

  const answerIncomingCall = (call: {
    callerName: string;
    clinician: HealthcareWorker;
    callType: 'video' | 'audio';
    sessionId?: string;
  }) => {
    stopRingingFor(call.sessionId);
    // Tell this doctor's other phones/tabs to stop ringing
    sendCallSignal({
      signalType: 'ANSWERED',
      fromRole: 'doctor',
      callerName: loggedInDoctor?.name || 'Doctor',
      targetClinicianId: call.clinician.id,
      callType: call.callType,
      sessionId: call.sessionId
    }).catch(() => {});
    setActiveCallClinician(call.clinician);
    setCallType(call.callType);
    setActiveCallSessionId(call.sessionId || null);
    setActiveCallerName(call.callerName || 'Patient');
    setIsCallInitiator(false);
    setIncomingCall(null);
  };

  // Pre-Call Details Modal State (Asks patient for details before initiating call)
  const [pendingCallForDetails, setPendingCallForDetails] = useState<{
    clinician: HealthcareWorker;
    type: 'video' | 'audio';
  } | null>(null);
  const [preCallForm, setPreCallForm] = useState({
    name: '',
    complaint: '',
    age: '',
    phone: ''
  });

  // Calls that were already answered, declined or hung up. Survives the listener restarting
  // (e.g. when a call starts or ends), so the same call never rings a second time.
  const finishedCallSessionsRef = useRef<Set<string>>(new Set());
  const ringingSessionRef = useRef<string | null>(null);

  const stopRingingFor = useCallback((sessionId?: string | null) => {
    if (sessionId) finishedCallSessionsRef.current.add(sessionId);
    stopNativeRinging(sessionId || undefined);
    if (!sessionId || !ringingSessionRef.current || ringingSessionRef.current === sessionId) {
      ringingSessionRef.current = null;
      stopIncomingCallTone();
      setIncomingCall((cur) => (!cur || !sessionId || cur.sessionId === sessionId ? null : cur));
    }
  }, []);

  // Stop ringing if nobody answers within 65 s (the caller gives up after 60 s)
  useEffect(() => {
    if (!incomingCall) return;
    const t = setTimeout(() => stopRingingFor(incomingCall.sessionId), 65_000);
    return () => clearTimeout(t);
  }, [incomingCall, stopRingingFor]);

  // ── Incoming call listener — Supabase Realtime + DB Polling + BroadcastChannel (Cross-Device & Cross-Tab) ──
  useEffect(() => {
    // Allows receiving calls if logged in as doctor, in doctor role, admin, or Dr. Israel
    const canReceiveDoctorCalls = isDoctorLoggedIn || currentRole === 'doctor' || isAdmin;
    if (!canReceiveDoctorCalls) return;

    const handleIncomingSignal = (
      callerName: string,
      type: 'video' | 'audio',
      targetDoc: HealthcareWorker,
      callSessionId?: string,
      patientDetails?: { complaint?: string; age?: string; phone?: string; name?: string }
    ) => {
      // Prevent caller from ringing itself
      if (activeCallSessionId && activeCallSessionId === callSessionId) return;
      // Already answered / declined / ended, or already ringing for this call
      if (callSessionId && finishedCallSessionsRef.current.has(callSessionId)) return;
      if (callSessionId && ringingSessionRef.current === callSessionId) return;

      const isTargetDrIsrael =
        targetDoc.id === 'doc_israel' ||
        (targetDoc.email && targetDoc.email.toLowerCase().includes('israel')) ||
        (targetDoc.name && targetDoc.name.toLowerCase().includes('israel'));

      const isForMe =
        !loggedInDoctor ||
        loggedInDoctor.id === targetDoc.id ||
        loggedInDoctor.id === 'doc_israel' ||
        isTargetDrIsrael ||
        (loggedInDoctor.email && targetDoc.email && loggedInDoctor.email.toLowerCase() === targetDoc.email.toLowerCase());

      if (isForMe) {
        ringingSessionRef.current = callSessionId || null;
        setIncomingCall({
          callerName: callerName || 'WonaHealth Patient',
          clinician: targetDoc,
          callType: type,
          sessionId: callSessionId,
          patientDetails
        });
        startIncomingCallTone();
      }
    };

    // Combine default and custom clinicians for universal routing
    const allDocs = [...DEFAULT_CLINICIANS, ...clinicians];
    const uniqueDocMap = new Map<string, HealthcareWorker>();
    allDocs.forEach((d) => uniqueDocMap.set(d.id, d));

    // 1. Same-device cross-tab BroadcastChannel listener (instant 0ms response)
    let bChan: BroadcastChannel | null = null;
    try {
      bChan = new BroadcastChannel('vitanova_app_signaling');
      bChan.onmessage = (event) => {
        const data = event.data;
        if (!data) return;
        if (data.type === 'INCOMING_CALL') {
          const doc = uniqueDocMap.get(data.clinicianId) || DEFAULT_CLINICIANS[0];
          handleIncomingSignal(data.callerName, data.callType, doc, data.sessionId, data.patientDetails);
        } else if (data.type === 'CALL_ENDED' || data.type === 'DECLINE' || data.type === 'ANSWERED') {
          stopRingingFor(data.sessionId);
        }
      };
    } catch (_) {}

    // 2. Supabase Realtime listener across all clinician IDs
    const unsubscribers: Array<() => void> = [];
    uniqueDocMap.forEach((doc, docId) => {
      const unsub = subscribeToCallSignals(docId, (signal) => {
        if (signal.signalType === 'INCOMING_CALL') {
          const pDetails = (signal.payload as any)?.patientDetails;
          handleIncomingSignal(signal.callerName, signal.callType, doc, signal.sessionId, pDetails);
        } else if (
          signal.signalType === 'DECLINE' ||
          signal.signalType === 'HANGUP' ||
          signal.signalType === 'ANSWERED'
        ) {
          // ANSWERED = picked up on another of this doctor's devices
          stopRingingFor(signal.sessionId);
        }
      });
      if (unsub) unsubscribers.push(unsub);
    });

    // 3. Robust Supabase DB Polling Fallback (ensures mobile phones on 4G/LTE never miss incoming calls)
    const handledIncomingIds = new Set<string>();
    // Just opened or brought back (e.g. from the call notification): look back over the whole ringing minute
    let wideLookback = true;
    const onVisible = () => {
      if (document.visibilityState === 'visible') wideLookback = true;
    };
    document.addEventListener('visibilitychange', onVisible);
    const ringPollInterval = setInterval(async () => {
      try {
        const targetIds = Array.from(uniqueDocMap.keys());
        const cutoff = new Date(Date.now() - (wideLookback ? 60000 : 15000)).toISOString();
        wideLookback = false;
        // Calls that ended / were answered elsewhere (in case a realtime message was missed)
        const { data: doneRows } = await supabase
          .from('call_signals')
          .select('session_id, payload')
          .in('target_clinician_id', targetIds)
          .in('signal_type', ['HANGUP', 'DECLINE', 'ANSWERED'])
          .gt('created_at', new Date(Date.now() - 90000).toISOString())
          .limit(20);
        (doneRows || []).forEach((r: any) => {
          const sid = r.session_id || r.payload?.sessionId;
          if (sid && !finishedCallSessionsRef.current.has(sid)) stopRingingFor(sid);
        });

        const { data, error } = await supabase
          .from('call_signals')
          .select('*')
          .in('target_clinician_id', targetIds)
          .eq('signal_type', 'INCOMING_CALL')
          .gt('created_at', cutoff)
          .order('created_at', { ascending: false })
          .limit(3);

        if (!error && data && data.length > 0) {
          for (const row of data) {
            if (handledIncomingIds.has(row.id)) continue;
            handledIncomingIds.add(row.id);
            const p = (row.payload as any) || {};
            const sid = row.session_id || p.sessionId;
            if (sid && sid === activeCallSessionId) continue; // Don't ring caller's own session
            const doc = uniqueDocMap.get(row.target_clinician_id) || DEFAULT_CLINICIANS[0];
            handleIncomingSignal(row.caller_name, (row.call_type as any) || 'video', doc, sid, p.patientDetails);
          }
        }
      } catch (_) {}
    }, 1500);

    return () => {
      clearInterval(ringPollInterval);
      document.removeEventListener('visibilitychange', onVisible);
      if (bChan) {
        try { bChan.close(); } catch (_) {}
      }
      unsubscribers.forEach((u) => u());
    };
  }, [isDoctorLoggedIn, currentRole, isAdmin, loggedInDoctor, clinicians, activeCallSessionId, stopRingingFor]);

  // Android app: ring this phone even when the app is closed (like WhatsApp)
  const [callPushNeedsFullScreen, setCallPushNeedsFullScreen] = useState(false);
  const callPushOnRef = useRef(false);
  useEffect(() => {
    if (!isNativeApp) return;
    const canReceive = isDoctorLoggedIn || currentRole === 'doctor' || isAdmin;
    if (canReceive) {
      callPushOnRef.current = true;
      // A signed-in doctor gets their own calls; an admin without a doctor profile gets every call (as in the app)
      enableCallPush(loggedInDoctor?.id || '*').then((r) => setCallPushNeedsFullScreen(!!r && !r.fullScreen));
    } else if (callPushOnRef.current) {
      callPushOnRef.current = false;
      disableCallPush();
    }
  }, [isDoctorLoggedIn, currentRole, isAdmin, loggedInDoctor?.id]);

  // Answer tapped on the call notification or the lock-screen call screen
  useEffect(
    () =>
      onCallAnswered((c) => {
        if (!c.sessionId) return;
        const doc =
          [...DEFAULT_CLINICIANS, ...clinicians].find((d) => d.id === c.clinicianId) ||
          loggedInDoctor ||
          DEFAULT_CLINICIANS[0];
        answerIncomingCall({
          callerName: c.callerName || 'Patient',
          clinician: doc,
          callType: c.callType === 'audio' ? 'audio' : 'video',
          sessionId: c.sessionId
        });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clinicians, loggedInDoctor]
  );

  // A call answered from the lock screen stays on top of it only while the call lasts
  useEffect(() => {
    if (!activeCallSessionId) setCallOverLockScreen(false);
  }, [activeCallSessionId]);

  // Stop the ringtone if the doctor signs out / stops receiving calls
  useEffect(() => {
    const canReceive = isDoctorLoggedIn || currentRole === 'doctor' || isAdmin;
    if (!canReceive) stopRingingFor(null);
  }, [isDoctorLoggedIn, currentRole, isAdmin, stopRingingFor]);

  const handleUpdateClinicians = async (updated: HealthcareWorker[]) => {
    setClinicians(updated);
    try {
      localStorage.setItem('vitanova_custom_clinicians', JSON.stringify(updated));
    } catch (e) {
      console.warn('Could not save clinicians to localStorage:', e);
    }
    // Also push to Supabase clinicians table so it persists across devices & reloads
    try {
      for (const doc of updated) {
        await upsertClinician({
          id: doc.id,
          name: doc.name,
          profession: doc.profession,
          specialty: doc.specialty,
          email: doc.email || '',
          phone: doc.phone || '',
          whatsapp: doc.whatsapp || '',
          experienceYears: doc.experienceYears || 5,
          feeUGX: doc.feeUGX || 45000,
          bio: doc.bio || '',
          languages: doc.languages || ['English'],
          verified: doc.verified !== false,
          available: doc.available !== false,
          hospitalAffiliation: doc.hospitalAffiliation || ''
        });
      }
    } catch (err) {
      console.warn('[WonaHealth] Could not sync clinicians to Supabase:', err);
    }
  };

  // ── Doctor & Admin Login Handlers ────────────────────
  const handleDoctorLogin = async (email: string, pass: string): Promise<string | true> => {
    setAuthLoading(true);
    const cleanEmail = email.toLowerCase().trim();

    // Admin signs in with their real Supabase login; rights are checked by the database
    const isAdminEmail =
      cleanEmail === 'israelezrakisakye@gmail.com' ||
      cleanEmail === 'israelerzrakisakye@gmail.com';
    const adminLogin = isAdminEmail ? await signInDoctor(cleanEmail, pass) : null;

    if (isAdminEmail && adminLogin && !adminLogin.error && adminLogin.user) {
      const drIsrael =
        clinicians.find((c) => c.id === 'doc_israel') ||
        DEFAULT_CLINICIANS.find((c) => c.id === 'doc_israel') ||
        DEFAULT_CLINICIANS[0];

      setIsDoctorLoggedIn(true);
      setLoggedInDoctor(drIsrael);
      setIsAdmin(true);
      setCurrentRole('doctor');
      setActiveTab('home');
      localStorage.setItem('vitanova_doctor_logged_in', 'true');
      localStorage.setItem('vitanova_logged_in_doctor_id', 'doc_israel');
      localStorage.setItem('vitanova_is_admin', 'true');
      setAuthLoading(false);
      return true;
    }

    // Try Supabase Auth sign-in
    const { user, error } = await signInDoctor(cleanEmail, pass);
    setAuthLoading(false);

    if (error || !user) {
      return 'Invalid email or password. Please verify your credentials.';
    }

    // Check if this user is an authorized clinician
    const clinician = await fetchClinicianByEmail(cleanEmail);
    if (clinician) {
      setIsDoctorLoggedIn(true);
      setLoggedInDoctor(clinician as any);
      setCurrentRole('doctor');
      setActiveTab('consultation');
      localStorage.setItem('vitanova_doctor_logged_in', 'true');
      localStorage.setItem('vitanova_logged_in_doctor_id', clinician.id);
      localStorage.setItem('vitanova_logged_in_doctor', JSON.stringify(clinician));
      return true;
    }

    await signOutDoctor();
    return 'Your account is not yet authorized by the admin. Please contact WonaHealth admin.';
  };

  const handleDoctorLoginFromModal = (doctor: HealthcareWorker, adminFlag: boolean) => {
    setIsDoctorLoggedIn(true);
    setLoggedInDoctor(doctor);
    setIsAdmin(adminFlag);
    setCurrentRole('doctor');
    localStorage.setItem('vitanova_doctor_logged_in', 'true');
    localStorage.setItem('vitanova_logged_in_doctor_id', doctor.id);
    localStorage.setItem('vitanova_logged_in_doctor', JSON.stringify(doctor));
    localStorage.setItem('vitanova_is_admin', String(adminFlag));

    setClinicians((prev) => {
      if (!prev.some((d) => d.id === doctor.id)) {
        return [doctor, ...prev];
      }
      return prev.map((d) => (d.id === doctor.id ? doctor : d));
    });
  };

  const handleRegisterDoctor = async (newDoctor: HealthcareWorker) => {
    setClinicians((prev) => [newDoctor, ...prev.filter((d) => d.id !== newDoctor.id)]);
    try {
      if (newDoctor.email) {
        await upsertClinician({
          ...newDoctor,
          email: newDoctor.email
        });
      }
    } catch (_) {}
  };

  const handleDoctorLogout = async () => {
    await signOutDoctor();
    setIsDoctorLoggedIn(false);
    setLoggedInDoctor(null);
    setIsAdmin(false);
    setCurrentRole('patient');
    setActiveTab('home');
    localStorage.removeItem('vitanova_doctor_logged_in');
    localStorage.removeItem('vitanova_logged_in_doctor_id');
    localStorage.removeItem('vitanova_logged_in_doctor');
    localStorage.removeItem('vitanova_is_admin');
  };

  // ── Patient Authentication Handlers ────────────────────
  const handlePatientLogin = (loggedInPatient: PatientProfile) => {
    setCurrentPatientId(loggedInPatient.id);
    setIsPatientLoggedIn(true);
    localStorage.setItem('vitanova_current_patient_id', loggedInPatient.id);
    localStorage.setItem('vitanova_patient_logged_in', 'true');

    // If a booking was pending before sign-in, open it now
    if (pendingBooking) {
      const w = pendingBooking;
      setPendingBooking(null);
      setTimeout(() => setBookingWorker(w), 400);
    }

    // If a call was pending before authentication, start it automatically!
    if (pendingCall) {
      const call = pendingCall;
      setPendingCall(null);
      setTimeout(() => {
        handleStartCall(call.clinician, call.type);
      }, 400);
    }
  };

  const handlePatientLogout = () => {
    if (!isDoctorLoggedIn) signOutDoctor().catch(() => {});
    setIsPatientLoggedIn(false);
    setCurrentPatientId(null);
    localStorage.removeItem('vitanova_patient_logged_in');
    localStorage.removeItem('vitanova_current_patient_id');
  };

  // Permanently delete the signed-in patient's account and their records on this device
  const handlePatientDeleteAccount = async () => {
    const id = currentPatientId;
    if (!id) return;
    try {
      await db.transaction(
        'rw',
        [db.patients, db.vitals, db.medicalRecords, db.carePlans, db.homeVisits],
        async () => {
          await db.vitals.where('patientId').equals(id).delete();
          await db.medicalRecords.where('patientId').equals(id).delete();
          await db.carePlans.where('patientId').equals(id).delete();
          await db.homeVisits.where('patientId').equals(id).delete();
          await db.patients.delete(id);
        }
      );
      const deletedOnline = await deletePatientAccount(id);
      if (!deletedOnline) alert(t('acc.deletePending'));
    } catch (err) {
      console.error('[WonaHealth] Account deletion failed', err);
      alert(t('acc.deleteFailed'));
      return;
    }
    handlePatientLogout();
    setActiveTab('home');
  };

  // Stable End Call Callback
  const handleEndCall = useCallback(() => {
    setActiveCallClinician(null);
    setCallType(null);
    setActiveCallSessionId(null);
  }, []);

  // Direct In-App Call Initiation — Immediate one-tap dial without pre-call questions
  const handleStartCall = (clinician: HealthcareWorker, type: 'video' | 'audio') => {
    if (!requireAccount()) return;
    // Nurses, nannies and other carers are text only
    if (!canCall(clinician)) {
      handleOpenDirectChat(clinician);
      return;
    }
    executeCall(clinician, type);
  };

  const executeCall = (
    clinician: HealthcareWorker,
    type: 'video' | 'audio',
    details?: { name?: string; complaint?: string; age?: string; phone?: string }
  ) => {
    const newSessionId = `vitanova_call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    setActiveCallSessionId(newSessionId);
    setActiveCallClinician(clinician);
    setCallType(type);
    setIsCallInitiator(true);

    const callerDisplayName = isDoctorLoggedIn
      ? (loggedInDoctor?.name || 'Dr. Israel Kisakye')
      : (details?.name?.trim() || (isPatientLoggedIn ? patient?.fullName?.trim() : '') || 'Patient');
    setActiveCallerName(callerDisplayName);

    // Broadcast across same device tabs via BroadcastChannel (instant zero-delay ring)
    try {
      const bChan = new BroadcastChannel('vitanova_app_signaling');
      bChan.postMessage({
        type: 'INCOMING_CALL',
        callerName: callerDisplayName,
        clinicianId: clinician.id,
        callType: type,
        sessionId: newSessionId,
        patientDetails: details
      });
      setTimeout(() => {
        try { bChan.close(); } catch (_) {}
      }, 2000);
    } catch (_) {}

    // Send to local server signaling relay (rings doctors in Incognito, Edge, or separate devices on WiFi)
    try {
      fetch('/api/calls/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'INCOMING_CALL',
          callerName: callerDisplayName,
          clinicianId: clinician.id,
          callType: type,
          sessionId: newSessionId,
          targetClinicianId: clinician.id,
          patientDetails: details
        })
      }).catch(() => {});
    } catch (_) {}

    // Send via Supabase Realtime — rings doctor on any device they're logged in from
    sendCallSignal({
      signalType: 'INCOMING_CALL',
      fromRole: isDoctorLoggedIn ? 'doctor' : 'patient',
      callerName: callerDisplayName,
      targetClinicianId: clinician.id,
      callType: type,
      sessionId: newSessionId,
      payload: {
        patientDetails: details
      }
    }).catch(() => {
      console.warn('[WonaHealth] Could not reach Supabase to signal call.');
    });

    // Record Call in Local History, Supabase call_logs, & Doctor Customers
    try {
      const callerId = isDoctorLoggedIn
        ? (loggedInDoctor?.id || 'doc_israel')
        : (isPatientLoggedIn && patient?.id ? patient.id : guestId);
      const rawCalls = localStorage.getItem('vitanova_recent_calls');
      const existingCalls = rawCalls ? JSON.parse(rawCalls) : [];
      const newLog = {
        id: `call_${Date.now()}`,
        callerId,
        callerName: callerDisplayName,
        callerRole: isDoctorLoggedIn ? 'doctor' : 'patient',
        calleeId: clinician.id,
        calleeName: clinician.name,
        calleeRole: clinician.profession?.toLowerCase() === 'doctor' ? 'doctor' : 'nurse',
        callType: type,
        status: 'completed',
        startedAt: new Date().toISOString(),
        endedAt: new Date().toISOString(),
        durationSec: 0,
        sessionId: newSessionId,
        patientDetails: details
      };
      localStorage.setItem('vitanova_recent_calls', JSON.stringify([newLog, ...existingCalls]));

      // Persist to Supabase call_logs table for permanent cross-device history
      createCallLog({
        callerId,
        callerName: callerDisplayName,
        callerRole: isDoctorLoggedIn ? 'doctor' : 'patient',
        calleeId: clinician.id,
        calleeName: clinician.name,
        callType: type,
        sessionId: newSessionId
      }).catch(() => {});

      // Record Customer for Doctor
      const doctorId = isDoctorLoggedIn ? (loggedInDoctor?.id || 'doc_israel') : clinician.id;
      const customerId = isDoctorLoggedIn ? clinician.id : callerId;
      const customerName = isDoctorLoggedIn ? clinician.name : callerDisplayName;
      const customerAvatar = isDoctorLoggedIn ? clinician.avatar : ((patient as any)?.avatar || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80');

      const custKey = `vitanova_doctor_customers_${doctorId}`;
      const rawCusts = localStorage.getItem(custKey);
      const custs = rawCusts ? JSON.parse(rawCusts) : [];
      if (!custs.some((c: any) => c.id === customerId)) {
        custs.unshift({
          id: customerId,
          name: customerName,
          avatar: customerAvatar,
          lastInteraction: new Date().toISOString(),
          lastType: `${type.toUpperCase()} Call`
        });
        localStorage.setItem(custKey, JSON.stringify(custs));
      }
    } catch (_) {}
  };

  const [directChatTarget, setDirectChatTarget] = useState<HealthcareWorker | null>(null);

  // Anyone can open and browse the app; talking to staff needs a free account
  const requireAccount = (): boolean => {
    if (isPatientLoggedIn || isDoctorLoggedIn || isAdmin) return true;
    setAuthModalRole('patient');
    setAuthModalAction('signin');
    setAuthModalCallPrompt(t('auth.signInToContact'));
    setAuthModalOpen(true);
    return false;
  };

  // Book an appointment with a doctor, nurse, nanny or other worker (patients only)
  const handleBook = (worker: HealthcareWorker) => {
    if (!isPatientLoggedIn) {
      setPendingBooking(worker);
      setAuthModalRole('patient');
      setAuthModalAction('signin');
      setAuthModalCallPrompt(t('ap.signInFirst'));
      setAuthModalOpen(true);
      return;
    }
    setBookingWorker(worker);
  };
  // Staff don't book with each other
  const bookHandler = isDoctorLoggedIn || isAdmin ? undefined : handleBook;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleOpenDirectChat = (clinician: HealthcareWorker) => {
    if (!requireAccount()) return;
    setDirectChatTarget(clinician);
    setActiveTab('consultation');
  };

  // A chat opened from elsewhere (e.g. the admin's doctor list) only opens once
  useEffect(() => {
    if (activeTab !== 'consultation') setDirectChatTarget(null);
  }, [activeTab]);

  // Patients only see active (not deactivated) clinicians
  const activeClinicians = clinicians.filter((c) => c.verified !== false);

  // Fallback guest profile so interface remains interactive before user signs in
  const guestPatient: PatientProfile = {
    id: currentPatientId || 'pat_guest',
    fullName: 'Guest Patient',
    dateOfBirth: '1998-01-01',
    sex: 'Female',
    phone: '',
    email: '',
    location: 'Kampala, Uganda',
    emergencyContact: {
      name: 'Emergency Contact',
      relationship: 'Family',
      phone: '+256 800 200 999'
    },
    bloodGroup: 'O+',
    allergies: [],
    medicalConditions: [],
    currentMedications: [],
    profileImage: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
    consentGiven: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    syncStatus: 'synced'
  };
  const activePatient = patient || guestPatient;

  useEffect(() => {
    document.body.style.backgroundColor = '#ffffff';
  }, []);

  // Everyone needs an account: until someone signs in or signs up, only the sign-in screen
  // (with the emergency numbers) is shown.

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col selection:bg-teal-500 selection:text-white">
      {/* Header */}
      <Header
        currentRole={currentRole}
        onRoleChange={(role) => {
          setCurrentRole(role);
          if (role !== 'patient' && role !== 'admin') {
            setActiveTab('clinician_portal');
          } else if (role === 'admin') {
            setActiveTab('admin');
          } else {
            setActiveTab('home');
          }
        }}
        onEmergencyClick={() => setActiveTab('emergency')}
        onNavigateHome={() => setActiveTab('home')}
        onNavigateAdmin={() => setActiveTab('admin')}
        onNavigateTab={(tab) => setActiveTab(tab)}
        activeTab={activeTab}
        lowBandwidth={lowBandwidth}
        onToggleLowBandwidth={() => setLowBandwidth(!lowBandwidth)}
        isDoctorLoggedIn={isDoctorLoggedIn}
        loggedInDoctorName={loggedInDoctor?.name}
        isAdmin={isAdmin}
        isPatientLoggedIn={isPatientLoggedIn}
        currentPatientName={patient?.fullName}
        onOpenAuthModal={(role = 'patient', action = 'signin') => {
          setAuthModalRole(role);
          setAuthModalAction(action);
          setAuthModalCallPrompt(null);
          setAuthModalOpen(true);
        }}
        onDoctorLogout={handleDoctorLogout}
        onPatientLogout={handlePatientLogout}
      />

      {/* Navigation Subheader / Desktop Bar */}
      <Navigation
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        pendingSyncCount={syncInfo.pendingCount}
        isAdmin={isAdmin}
        isDoctorLoggedIn={isDoctorLoggedIn}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <ScreenErrorBoundary resetKey={activeTab}>
        <Suspense fallback={<div className="flex justify-center py-16"><div className="w-8 h-8 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" /></div>}>
        {/* Public Website View */}
        {activeTab === 'landing' && (
          <PublicLandingView
            onGetStarted={() => setActiveTab('home')}
            onSelectDoctor={() => setActiveTab('consultation')}
            onExplorePlans={() => setActiveTab('membership')}
            onEmergencyClick={() => setActiveTab('emergency')}
            onNavigate={(tab) => setActiveTab(tab as NavTab)}
          />
        )}

        {/* Patient Dashboard */}
        {activeTab === 'home' && (
          <PatientDashboardView
            patient={activePatient}
            latestVitals={vitals}
            activeCarePlan={carePlan}
            upcomingHomeVisits={homeVisits}
            clinicians={activeClinicians}
            onNavigate={(tab) => setActiveTab(tab)}
            onOpenAddVitals={() => setActiveTab('vitals')}
            onStartCall={handleStartCall}
            onOpenDirectChat={handleOpenDirectChat}
            networkState={networkState}
            lastSyncedTime={syncInfo.lastSyncedTime}
            pendingCount={syncInfo.pendingCount}
            onRequestHomeCare={handleRequestHomeCare}
            isAdmin={isAdmin}
            onBook={bookHandler}
          />
        )}

        {/* Vitals & Charts View */}
        {activeTab === 'vitals' && (
          <VitalsChartsView
            vitals={vitals}
            onAddVital={handleAddVital}
            networkState={networkState}
          />
        )}

        {/* Medical Records (EMR) */}
        {activeTab === 'records' && (
          <MedicalRecordsView
            records={medicalRecords}
            patient={activePatient}
            onAddRecord={handleAddRecord}
            isClinicianView={isDoctorLoggedIn || currentRole === 'doctor' || currentRole === 'nurse'}
            isAdmin={isAdmin}
            carePlan={carePlan}
            onUpdateDemographics={async (updated) => {
              if (activePatient?.id) {
                await db.patients.update(activePatient.id, updated);
                if (isPatientLoggedIn) {
                  const fresh = await db.patients.get(activePatient.id);
                  if (fresh) await savePatientProfile(fresh);
                }
              }
            }}
          />
        )}

        {/* Consultation, Direct In-App Inbox & Telehealth Calls */}
        {activeTab === 'consultation' && (
          <ConsultationView
            clinicians={activeClinicians}
            networkState={networkState}
            onQueueOfflineMessage={handleQueueOfflineConsultation}
            onInitiatePayment={handleInitiatePayment}
            activeCallClinician={activeCallClinician}
            callType={callType}
            onEndCall={() => {
              setActiveCallClinician(null);
              setCallType(null);
            }}
            onTriggerCall={handleStartCall}
            currentUserId={isDoctorLoggedIn ? (loggedInDoctor?.id || 'doc_israel') : (isPatientLoggedIn && patient?.id ? patient.id : guestId)}
            currentUserName={isDoctorLoggedIn ? (loggedInDoctor?.name || 'Doctor') : (isPatientLoggedIn && patient?.fullName ? patient.fullName : 'Patient')}
            currentUserRole={isDoctorLoggedIn ? 'doctor' : 'patient'}
            onRequestHomeCare={handleRequestHomeCare}
            directChatClinician={directChatTarget}
            onBook={bookHandler}
            onNeedAccount={requireAccount}
          />
        )}


        {/* Community Home Care */}
        {activeTab === 'homecare' && (
          <HomeCareView
            requests={homeVisits}
            onRequestHomeCare={handleRequestHomeCare}
            onCompleteVisit={handleCompleteVisit}
            networkState={networkState}
            clinicians={activeClinicians}
            onOpenAdminChat={() => {
              const adminDoctor = clinicians.find((c) => c.id === 'doc_israel') || DEFAULT_CLINICIANS[0];
              handleOpenDirectChat(adminDoctor);
            }}
            onBook={bookHandler}
          />
        )}

        {/* More */}
        {activeTab === 'more' && (
          <MorePage
            activeTab={activeTab}
            onSelectTab={(tab) => setActiveTab(tab)}
            isAdmin={isAdmin}
            isDoctorLoggedIn={isDoctorLoggedIn}
            loggedInDoctorName={loggedInDoctor?.name}
            isPatientLoggedIn={isPatientLoggedIn}
            currentPatientName={patient?.fullName}
            onOpenAuthModal={(role = 'patient', action = 'signin') => {
              setAuthModalRole(role);
              setAuthModalAction(action);
              setAuthModalCallPrompt(null);
              setAuthModalOpen(true);
            }}
            onDoctorLogout={handleDoctorLogout}
            onPatientLogout={handlePatientLogout}
            onPatientDeleteAccount={handlePatientDeleteAccount}
          />
        )}

        {/* Appointments */}
        {activeTab === 'appointments' &&
          (isAdmin || isDoctorLoggedIn || (isPatientLoggedIn && patient?.id) ? (
            <AppointmentsView
              viewer={isAdmin ? 'admin' : isDoctorLoggedIn ? 'staff' : 'patient'}
              userId={isDoctorLoggedIn ? loggedInDoctor?.id || '' : patient?.id || ''}
              clinicians={clinicians}
              onMessageWorker={handleOpenDirectChat}
            />
          ) : (
            <div className="max-w-md mx-auto py-16 text-center space-y-4">
              <p className="text-slate-600">{t('ap.signInFirst')}</p>
              <button
                onClick={() => {
                  setAuthModalRole('patient');
                  setAuthModalAction('signin');
                  setAuthModalCallPrompt(null);
                  setAuthModalOpen(true);
                }}
                className="px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold"
              >
                {t('acc.signIn')}
              </button>
            </div>
          ))}

        {/* Chronic Care ("My Care Plan") */}
        {activeTab === 'chronic' && (
          <ChronicCareView
            carePlan={carePlan}
            onRecordVital={() => setActiveTab('vitals')}
          />
        )}

        {/* Smart Health Watch */}
        {activeTab === 'watch' && (
          <HealthWatchView
            patientId={isPatientLoggedIn && patient?.id ? patient.id : guestId}
            vitals={vitals}
            onAddVital={handleAddVital}
          />
        )}

        {/* Fitness & Weight Loss Journey */}
        {activeTab === 'fitness' && (
          <FitnessView
            onNavigateVitals={() => setActiveTab('vitals')}
          />
        )}

        {/* Health Education Video Talks */}
        {activeTab === 'education' && (
          <EducationView
            articles={educationArticles}
            onToggleDownload={handleToggleEducationDownload}
            onConsultDoctor={(_docName) => {
              setActiveTab('consultation');
            }}
            isAdmin={isAdmin}
          />
        )}

        {/* Nearby Clinics & Medical Centers (GPS-based) */}
        {activeTab === 'family' && (
          <NearbyClinicsView
            isAdmin={isAdmin}
            onOpenAdminChat={(clinicName) => {
              const adminDoctor = clinicians.find((c) => c.id === 'doc_israel') || DEFAULT_CLINICIANS[0];
              handleOpenDirectChat(adminDoctor);
            }}
          />
        )}

        {/* Health Membership */}
        {activeTab === 'membership' && (
          <MembershipView
            onUpgradePlan={handleUpgradePlan}
            networkState={networkState}
          />
        )}

        {/* WhatsApp Follow-up */}
        {activeTab === 'whatsapp' && (
          <WhatsAppFollowUpView networkState={networkState} />
        )}

        {/* Emergency Response */}
        {activeTab === 'emergency' && (
          <EmergencyView
            networkState={networkState}
            nextOfKinName={isPatientLoggedIn ? activePatient?.emergencyContact?.name : undefined}
            nextOfKinPhone={isPatientLoggedIn ? activePatient?.emergencyContact?.phone : undefined}
          />
        )}

        {/* Clinician Portal (Doctor / Nurse / Midwife / Physio) */}
        {activeTab === 'clinician_portal' && (
          <ClinicianPortalView
            currentRole={currentRole}
            patient={activePatient}
            assignedVisits={homeVisits}
            onDocumentVisit={handleClinicianDocumentVisit}
            networkState={networkState}
          />
        )}

        {/* Admin Dashboard */}
        {activeTab === 'admin' && (
          <AdminDashboardView
            outboxItems={outboxItems}
            onTriggerGlobalSync={async () => {
              await syncEngine.triggerSync('admin_console');
            }}
            networkState={networkState}
            clinicians={clinicians}
            onUpdateClinicians={handleUpdateClinicians}
            onTestCall={(doc) => handleStartCall(doc, 'video')}
            onMessageDoctor={handleOpenDirectChat}
            isAdmin={isAdmin}
            onOpenAuthModal={() => {
              setAuthModalRole('doctor');
              setAuthModalAction('signin');
              setAuthModalCallPrompt(null);
              setAuthModalOpen(true);
            }}
          />
        )}
        </Suspense>
        </ScreenErrorBoundary>
      </main>

      {/* Uganda Mobile Money Payment Modal */}
      <Suspense fallback={null}>
      <PaymentModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title={paymentDetails.title}
        amountUGX={paymentDetails.amountUGX}
        purpose={paymentDetails.purpose}
        onPaymentSuccess={(txId) => {
          console.log('[WonaHealth Payment] Successful transaction:', txId);
        }}
      />
      </Suspense>

      {/* ── LIVE VIDEO / VOICE CALL OVERLAY ── */}
      {activeCallClinician && callType && (
        <VideoCallModal
          key={activeCallSessionId || activeCallClinician.id}
          clinician={activeCallClinician}
          callType={callType}
          userRole={isDoctorLoggedIn ? 'doctor' : 'patient'}
          isCaller={isCallInitiator}
          memberName={isDoctorLoggedIn ? (loggedInDoctor?.name || 'Dr. Israel Kisakye') : (patient?.fullName || 'Patient')}
          callerName={activeCallerName}
          sessionId={activeCallSessionId || undefined}
          onEnd={handleEndCall}
        />
      )}

      {/* ── INCOMING CALL — WhatsApp-style full overlay ── */}
      {/* Android 14+: calls can only fill the lock screen after this switch is on */}
      {callPushNeedsFullScreen && !incomingCall && (
        <div className="fixed bottom-20 inset-x-3 z-[250] rounded-2xl bg-slate-900 text-white p-4 shadow-xl flex items-center gap-3">
          <p className="text-sm flex-1">Allow WonaHealth to show incoming calls on the lock screen, so you never miss a patient.</p>
          <button
            onClick={() => {
              openFullScreenSettings();
              setCallPushNeedsFullScreen(false);
            }}
            className="px-3 py-2 rounded-xl bg-teal-500 text-sm font-bold shrink-0"
          >
            Allow
          </button>
          <button onClick={() => setCallPushNeedsFullScreen(false)} aria-label="Close" className="text-white/60 px-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {incomingCall && (
        <div className="fixed inset-0 z-[10001] bg-gradient-to-b from-[#0b3b36] via-slate-900 to-black flex flex-col items-center justify-between text-center animate-in fade-in duration-200 pt-[max(env(safe-area-inset-top),3.5rem)] pb-[max(env(safe-area-inset-bottom),3rem)]">
          <div className="w-full flex flex-col items-center">
            {/* Caller name + call type (WhatsApp style) */}
            <h2 className="text-3xl font-semibold text-white tracking-tight px-6 truncate max-w-full">
              {incomingCall.callerName}
            </h2>
            <p className="text-sm text-white/70 mt-2 flex items-center gap-1.5">
              {incomingCall.callType === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
              <span>{t(incomingCall.callType === 'video' ? 'call.incomingVideo' : 'call.incomingVoice')}</span>
            </p>
          </div>

          {/* Caller picture (initials) */}
          <div className="relative w-36 h-36">
            <span className="absolute inset-0 rounded-full bg-white/10 animate-ping [animation-duration:2s]" />
            <div className="relative w-full h-full rounded-full bg-gradient-to-br from-teal-500 to-emerald-700 flex items-center justify-center text-5xl font-bold text-white shadow-2xl">
              {(incomingCall.callerName || 'P')
                .replace(/^dr\.?\s+/i, '')
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase())
                .join('') || 'P'}
            </div>
          </div>

          <div className="w-full">
            {/* Answer / Decline */}
            <div className="flex items-center justify-center gap-24">
              {/* Decline */}
              <div className="flex flex-col items-center space-y-2">
                <button
                  onClick={() => {
                    stopRingingFor(incomingCall.sessionId);
                    sendCallSignal({
                      signalType: 'DECLINE',
                      fromRole: 'doctor',
                      callerName: loggedInDoctor?.name || 'Dr. Israel Kisakye',
                      targetClinicianId: incomingCall.clinician.id,
                      sessionId: incomingCall.sessionId
                    }).catch(() => {});
                    setIncomingCall(null);
                  }}
                  className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 flex items-center justify-center shadow-lg shadow-rose-600/30 transition-all"
                  title={t('call.decline')}
                >
                  <PhoneOff className="w-7 h-7 text-white" />
                </button>
                <span className="text-sm text-white/80">{t('call.decline')}</span>
              </div>

              {/* Answer */}
              <div className="flex flex-col items-center space-y-2">
                <button
                  onClick={() => answerIncomingCall(incomingCall)}
                  className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 flex items-center justify-center shadow-lg shadow-emerald-500/30 transition-all"
                  title={t('call.accept')}
                >
                  <Phone className="w-7 h-7 text-white" />
                </button>
                <span className="text-sm text-white/80">{t('call.accept')}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── APPOINTMENT BOOKING ── */}
      {bookingWorker && patient && (
        <BookingSheet
          worker={bookingWorker}
          patient={{ id: patient.id, fullName: patient.fullName }}
          onClose={() => setBookingWorker(null)}
          onBooked={(msg) => {
            setBookingWorker(null);
            setToast(msg);
          }}
        />
      )}

      {toast && (
        <button
          onClick={() => {
            setToast(null);
            setActiveTab('appointments');
          }}
          className="fixed left-1/2 -translate-x-1/2 bottom-24 md:bottom-8 z-[270] max-w-[90vw] px-4 py-3 rounded-2xl bg-slate-900 text-white text-sm font-semibold shadow-xl"
        >
          {toast}
        </button>
      )}

      {/* ── UNIFIED AUTH MODAL (Patients & Doctors) ── */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthModalCallPrompt(null);
        }}
        initialRole={authModalRole}
        initialAction={authModalAction}
        callPromptMessage={authModalCallPrompt}
        onPatientLogin={handlePatientLogin}
        onDoctorLogin={handleDoctorLoginFromModal}
        onRegisterDoctor={handleRegisterDoctor}
      />
    </div>
  );
};

export default App;
