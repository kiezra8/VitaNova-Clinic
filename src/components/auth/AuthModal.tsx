import React, { useState, useRef } from 'react';
import {
  X,
  User,
  Shield,
  Lock,
  Mail,
  Phone,
  Camera,
  Upload,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import { db } from '../../lib/db';
import { useLang } from '../../lib/i18n';
import { signInDoctor, signOutDoctor, fetchClinicianByEmail, signInPatient, signUpPatient, savePatientProfile, sendPasswordReset } from '../../lib/supabase';
import { PatientProfile, HealthcareWorker } from '../../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialRole?: 'patient' | 'doctor';
  initialAction?: 'signin' | 'signup';
  callPromptMessage?: string | null;
  onPatientLogin: (patient: PatientProfile) => void;
  onDoctorLogin: (doctor: HealthcareWorker, isAdmin: boolean) => void;
  onRegisterDoctor: (newDoctor: HealthcareWorker) => Promise<void> | void;
  /** Shown as the app's front door: can't be closed until the person signs in or signs up */
  locked?: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialRole = 'patient',
  initialAction = 'signin',
  callPromptMessage,
  onPatientLogin,
  onDoctorLogin,
  onRegisterDoctor,
  locked = false
}) => {
  const { t } = useLang();
  // One sign-in for everyone: staff are recognised from the clinicians table (the role the admin gave them)
  const [role] = useState<'patient' | 'doctor'>('patient');
  const [action, setAction] = useState<'signin' | 'signup'>(initialAction);

  // Common Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+256 ');
  const [fullName, setFullName] = useState('');

  // Patient Extra Fields
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [sex, setSex] = useState<'Male' | 'Female'>('Female');
  const [bloodGroup, setBloodGroup] = useState<'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'>('O+');
  const [location, setLocation] = useState('Kampala, Uganda');

  // Doctor Extra Fields
  const [specialty, setSpecialty] = useState('General Physician & Telehealth');
  const [feeUGX, setFeeUGX] = useState<number>(45000);
  const [experienceYears, setExperienceYears] = useState<number>(8);
  const [profilePictureUrl, setProfilePictureUrl] = useState<string>('');
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // States
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  // Handle local image file upload & convert to base64 Data URL
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage(t('auth.imgTooBig'));
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      setProfilePreview(result);
      setProfilePictureUrl(result);
    };
    reader.readAsDataURL(file);
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPass = password.trim();

      // Admin (Dr. Israel Kisakye)
      const isAdminEmail =
        cleanEmail === 'israelezrakisakye@gmail.com' ||
        cleanEmail === 'israelerzrakisakye@gmail.com';
      // The admin signs in with their real login (set in Supabase → Authentication).
      // Admin rights are checked by the database (app_admins), not by this screen.
      if (isAdminEmail && action === 'signin') {
        const { user, error } = await signInDoctor(cleanEmail, cleanPass);
        if (error || !user) {
          setErrorMessage(t('auth.wrong'));
          return;
        }
        const drIsrael: HealthcareWorker = {
          id: 'doc_israel',
          name: 'Dr. Israel Kisakye',
          profession: 'Doctor',
          specialty: 'Chief Medical Consultant & Telehealth Lead',
          experienceYears: 12,
          verified: true,
          available: true,
          feeUGX: 45000,
          avatar: profilePictureUrl || '/ki_ezra_avatar.jpg',
          phone: '+256 772 888 888',
          whatsapp: '+256 772 888 888',
          email: 'israelezrakisakye@gmail.com',
          inAppCallRoom: 'vitanova-doc-israel-kisakye',
          bio: 'Chief Medical Officer at WonaHealth. Lead Telehealth Consultant and Clinical Director.',
          languages: ['English', 'Luganda'],
          rating: 5.0,
          reviewCount: 180,
          registrationNumber: 'UMDPC-MED-2010-3104',
          education: 'MBChB (Makerere University), MSc Telemedicine (Edinburgh)',
          hospitalAffiliation: 'WonaHealth Central Nakawa Clinic & Mulago Referral',
          conditionsTreated: [
            'Cardiovascular & Hypertension Therapy',
            'Family Health Consultation',
            'Telehealth Clinical Triage'
          ],
          availabilityHours: 'Daily: 7:00 AM – 10:00 PM (EAT)',
          responseSpeed: '< 2 mins direct response'
        };

        setSuccessMessage('Welcome Dr. Israel Kisakye (Admin Access Enabled)');
        setTimeout(() => {
          onDoctorLogin(drIsrael, true);
          onClose();
        }, 500);
        return;
      }

      // STAFF: if the admin added this email as a doctor, nurse, nanny…, sign in with that role
      if (action === 'signin' && cleanEmail) {
        const clinician = await fetchClinicianByEmail(cleanEmail);
        if (clinician) {
          const { user, error } = await signInDoctor(cleanEmail, cleanPass);
          if (error || !user) {
            setErrorMessage(t('auth.wrong'));
            return;
          }
          setSuccessMessage(t('auth.welcomeBack', { name: clinician.name }));
          setTimeout(() => {
            onDoctorLogin(clinician as HealthcareWorker, false);
            onClose();
          }, 500);
          return;
        }
      }

      // PATIENT FLOW
      if (role === 'patient') {
        if (action === 'signin') {
          if (!cleanEmail || !cleanPass) {
            setErrorMessage(t('auth.enterEmailPw'));
            return;
          }
          const { patient: online, error } = await signInPatient(cleanEmail, cleanPass);
          let signedIn = online as PatientProfile | null;

          if (!signedIn) {
            // Accounts created before online sign-in existed only live on this device:
            // move them online with the password entered now.
            const local = (await db.patients.toArray()).find(
              (p) => p.email && p.email.toLowerCase() === cleanEmail
            );
            if (local && cleanPass.length >= 6) {
              const res = await signUpPatient(local, cleanPass);
              if (!res.error) signedIn = local;
            }
          }

          if (!signedIn) {
            setErrorMessage(
              error && /invalid login/i.test(error)
                ? t('auth.wrong')
                : error || t('auth.wrong')
            );
            return;
          }

          await db.patients.put(signedIn);
          setSuccessMessage(t('auth.welcomeBack', { name: signedIn.fullName }));
          const who = signedIn;
          setTimeout(() => {
            onPatientLogin(who);
            onClose();
          }, 400);
          return;
        } else {
          // PATIENT SIGN UP
          if (!fullName.trim()) {
            setErrorMessage(t('auth.enterName'));
            return;
          }
          if (cleanPass.length < 6) {
            setErrorMessage(t('adm.min6'));
            return;
          }

          const patId = `pat_${Date.now().toString(36)}`;
          const newPatient: PatientProfile = {
            id: patId,
            fullName: fullName.trim(),
            dateOfBirth: dateOfBirth || '',
            sex,
            phone: phone.trim(),
            email: cleanEmail,
            location: location.trim(),
            emergencyContact: {
              name: '',
              relationship: '',
              phone: ''
            },
            bloodGroup,
            allergies: [],
            medicalConditions: [],
            currentMedications: [],
            profileImage: profilePictureUrl || '',
            consentGiven: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            syncStatus: 'synced'
          };

          const res = await signUpPatient(newPatient, cleanPass);
          if (res.error) {
            setErrorMessage(res.error);
            return;
          }
          await db.patients.put(newPatient);
          await savePatientProfile(newPatient);

          setSuccessMessage(t('auth.welcome', { name: newPatient.fullName }));
          setTimeout(() => {
            onPatientLogin(newPatient);
            onClose();
          }, 400);
          return;
        }
      }
    } catch (err: any) {
      console.warn('[WonaHealth Auth Error]:', err);
      setErrorMessage(err?.message || t('auth.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-3 sm:p-4 overflow-y-auto ${
        locked ? 'bg-white' : 'bg-black/80 backdrop-blur-md'
      }`}
    >
      {locked && (
        <div className="flex flex-col items-center text-center gap-2 mb-5 mt-auto">
          <img src="/logo-emblem.png" alt="" className="w-16 h-16 object-contain" />
          <h1 className="text-2xl font-extrabold text-slate-900">WonaHealth</h1>
          <p className="text-sm text-slate-500 max-w-xs">{t('auth.needAccount')}</p>
        </div>
      )}
      <div
        className={`bg-white border border-slate-200 rounded-3xl w-full max-w-md p-5 sm:p-6 space-y-4 relative ${
          locked ? 'shadow-sm' : 'shadow-2xl my-auto'
        }`}
      >
        {/* Close Button */}
        {!locked && (
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-1 rounded-lg bg-slate-50 border border-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Call Prompt Notice */}
        {callPromptMessage && (
          <div className="p-3 rounded-2xl bg-teal-500/15 border border-teal-500/30 flex items-center space-x-2 text-xs text-teal-700">
            <Sparkles className="w-4 h-4 shrink-0 text-teal-600 animate-pulse" />
            <span>{callPromptMessage}</span>
          </div>
        )}

        {/* Title & Action Switcher */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {role === 'doctor'
                ? action === 'signin'
                  ? t('auth.signIn')
                  : t('auth.create')
                : action === 'signin'
                ? t('auth.signIn')
                : t('auth.create')}
            </h3>
          </div>

          <div className="flex rounded-lg bg-slate-50 p-0.5 text-[11px] font-semibold border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setAction('signin');
                setErrorMessage(null);
              }}
              className={`px-2 py-1 rounded-md transition-colors ${
                action === 'signin' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {t('acc.signIn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setAction('signup');
                setErrorMessage(null);
              }}
              className={`px-2 py-1 rounded-md transition-colors ${role === 'doctor' ? 'hidden' : ''} ${
                action === 'signup' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {t('acc.signUp')}
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {/* PROFILE PICTURE UPLOAD FOR DOCTOR SIGNUP (or Patient) */}
          {action === 'signup' && (
            <div className="flex items-center space-x-4 p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="relative group shrink-0">
                <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-50 border-2 border-teal-500/40 flex items-center justify-center">
                  {profilePreview ? (
                    <img
                      src={profilePreview}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-8 h-8 text-slate-500" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 p-1 rounded-lg bg-teal-500 text-slate-950 shadow-md hover:bg-teal-400"
                  title={t('auth.choosePhoto')}
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileChange}
                  className="hidden"
                />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-900">
                  {t('auth.photo')}
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1.5 inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-100 text-[10px] font-semibold text-teal-700 hover:bg-slate-200"
                >
                  <Upload className="w-3 h-3" />
                  <span>{t('auth.choosePhoto')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Full Name for Sign Up */}
          {action === 'signup' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {t('auth.fullName')}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={role === 'doctor' ? 'Dr. Name' : t('auth.fullName')}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            </div>
          )}

          {/* Doctor Specialty & Consultation Fee for Doctor Sign Up */}
          {role === 'doctor' && action === 'signup' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('adm.specialty')}</label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="e.g. Cardiologist"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('adm.fee')}</label>
                <input
                  type="number"
                  value={feeUGX}
                  onChange={(e) => setFeeUGX(Number(e.target.value))}
                  placeholder="45000"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>
            </div>
          )}

          {/* Email Input */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {t('auth.email')}
            </label>
            <div className="relative">
              <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={role === 'doctor' ? 'doctor@vitanova.ug' : 'you@example.com'}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            </div>
          </div>

          {/* Phone Number (Sign up or patient sign in) */}
          {action === 'signup' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('auth.phone')}</label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+256 700 000 000"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>
            </div>
          )}

          {/* Patient Details on Sign Up: Blood group & Location */}
          {role === 'patient' && action === 'signup' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('auth.bloodGroup')}</label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                >
                  <option value="O+">O+</option>
                  <option value="O-">O-</option>
                  <option value="A+">A+</option>
                  <option value="A-">A-</option>
                  <option value="B+">B+</option>
                  <option value="B-">B-</option>
                  <option value="AB+">AB+</option>
                  <option value="AB-">AB-</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('auth.location')}</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Kampala, Uganda"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>
            </div>
          )}

          {/* Password Input */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{t('auth.password')}</label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            </div>
            {action === 'signin' && (
              <button
                type="button"
                onClick={async () => {
                  setErrorMessage(null);
                  setSuccessMessage(null);
                  const e = email.trim().toLowerCase();
                  if (!e) {
                    setErrorMessage(t('auth.enterEmailFirst'));
                    return;
                  }
                  await sendPasswordReset(e);
                  // Same answer whether or not the email has an account
                  setSuccessMessage(t('auth.resetSent'));
                }}
                className="mt-1.5 text-[11px] font-semibold text-teal-700 hover:underline"
              >
                {t('auth.forgot')}
              </button>
            )}
          </div>

          {/* Messages */}
          {errorMessage && (
            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-[11px] text-red-700 flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-700 flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Action Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-black text-xs shadow-lg shadow-teal-500/20 flex items-center justify-center space-x-2 transition-all active:scale-[0.98]"
          >
            {loading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>{t('auth.wait')}</span>
              </>
            ) : (
              <span>
                {role === 'doctor'
                  ? action === 'signin'
                    ? t('auth.signIn')
                    : t('auth.create')
                  : action === 'signin'
                  ? t('auth.signIn')
                  : t('auth.create')}
              </span>
            )}
          </button>
        </form>
      </div>

      {/* Emergencies never need an account */}
      {locked && (
        <div className="mt-5 mb-auto flex items-center gap-2">
          <a href="tel:999" className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold">
            {t('em.call999')}
          </a>
          <a href="tel:112" className="px-4 py-2 rounded-xl border-2 border-red-600 text-red-700 text-sm font-bold">
            {t('em.call112')}
          </a>
        </div>
      )}
    </div>
  );
};
