import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Power,
  MessageSquare,
  Search,
  RefreshCw,
  Phone,
  Video,
  X,
  Lock,
  AlertTriangle,
  CheckCircle2,
  Camera
} from 'lucide-react';
import { SyncOutboxItem, HealthcareWorker } from '../../types';
import {
  createDoctorLogin,
  upsertClinician,
  deleteClinician,
  setClinicianActive,
  fetchAllCallLogs,
  CallLog
} from '../../lib/supabase';
import { AdminHomeEditor } from './AdminHomeEditor';
import { useLang, TKey } from '../../lib/i18n';

interface AdminDashboardProps {
  outboxItems?: SyncOutboxItem[];
  onTriggerGlobalSync?: () => Promise<void>;
  networkState?: string;
  clinicians?: HealthcareWorker[];
  onUpdateClinicians?: (clinicians: HealthcareWorker[]) => void;
  onTestCall?: (clinician: HealthcareWorker) => void;
  onMessageDoctor?: (clinician: HealthcareWorker) => void;
  isAdmin?: boolean;
  onOpenAuthModal?: () => void;
}

type Profession = HealthcareWorker['profession'];
const PROFESSIONS: Profession[] = ['Doctor', 'Nurse', 'Nanny', 'Midwife', 'Physiotherapist'];
const DEFAULT_PHOTO =
  'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=400&q=80';

const initialsOf = (name: string) =>
  name
    .replace(/^(dr|rn|sr)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';

const fmtDuration = (sec: number) =>
  sec > 0 ? `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, '0')}` : '';

const STATUS_STYLE: Record<string, string> = {
  answered: 'text-emerald-700 bg-emerald-50',
  ended: 'text-emerald-700 bg-emerald-50',
  missed: 'text-rose-700 bg-rose-50',
  declined: 'text-amber-700 bg-amber-50',
  ringing: 'text-slate-600 bg-slate-100'
};
const STATUS_LABEL: Record<string, string> = {
  answered: 'adm.st.answered',
  ended: 'ap.status.completed',
  missed: 'adm.st.missed',
  declined: 'ap.status.declined',
  ringing: 'adm.st.ringing'
};

// Suggestions for the specialty box (the admin can also type any other)
const SPECIALTIES = [
  'General Doctor',
  'Family Medicine',
  'Internal Medicine',
  'Cardiologist',
  'Paediatrician',
  'Obstetrician & Gynaecologist',
  'Midwife',
  'Surgeon',
  'Orthopaedic Surgeon',
  'Dermatologist',
  'Psychiatrist',
  'Neurologist',
  'Ophthalmologist',
  'ENT Specialist',
  'Dentist',
  'Urologist',
  'Oncologist',
  'Endocrinologist (Diabetes)',
  'Pulmonologist',
  'Gastroenterologist',
  'Radiologist',
  'Physiotherapist',
  'Nutritionist',
  'Pharmacist',
  'Counsellor',
  'Registered Nurse',
  'Home Care Nurse',
  'Nanny / Carer'
];

export const AdminDashboardView: React.FC<AdminDashboardProps> = ({
  clinicians = [],
  onUpdateClinicians,
  onMessageDoctor,
  isAdmin = false,
  onOpenAuthModal
}) => {
  const { t: tr } = useLang();
  const [tab, setTab] = useState<'doctors' | 'calls' | 'home'>('doctors');
  const [doctorSearch, setDoctorSearch] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Add / edit form
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HealthcareWorker | null>(null);
  const [fName, setFName] = useState('');
  const [fProfession, setFProfession] = useState<Profession>('Doctor');
  const [fSpecialty, setFSpecialty] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fPassword, setFPassword] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fFee, setFFee] = useState<number>(45000);
  const [fPhoto, setFPhoto] = useState('');
  const [fPhotoFile, setFPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  // Calls
  const [calls, setCalls] = useState<CallLog[]>([]);
  const [callsLoading, setCallsLoading] = useState(false);
  const [callDoctor, setCallDoctor] = useState('all');
  const [callSearch, setCallSearch] = useState('');

  const showToast = (kind: 'ok' | 'error', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), kind === 'error' ? 7000 : 3500);
  };

  const loadCalls = useCallback(async () => {
    setCallsLoading(true);
    try {
      setCalls(await fetchAllCallLogs(1000));
    } finally {
      setCallsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    loadCalls();
    const t = setInterval(loadCalls, 30000);
    return () => clearInterval(t);
  }, [isAdmin, loadCalls]);

  if (!isAdmin) {
    return (
      <div className="max-w-sm mx-auto my-16 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-600 mx-auto flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">{tr('adm.only')}</h2>
        {onOpenAuthModal && (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm"
          >
            {tr('acc.signIn')}
          </button>
        )}
      </div>
    );
  }

  // ── Doctors ────────────────────────────────────────────────────────────────

  const openAdd = () => {
    setEditing(null);
    setFName('');
    setFProfession('Doctor');
    setFSpecialty('');
    setFEmail('');
    setFPassword('');
    setFPhone('');
    setFFee(45000);
    setFPhoto('');
    setFPhotoFile(null);
    setFormOpen(true);
  };

  const openEdit = (doc: HealthcareWorker) => {
    setEditing(doc);
    setFName(doc.name);
    setFProfession(doc.profession);
    setFSpecialty(doc.specialty || '');
    setFEmail(doc.email || '');
    setFPassword('');
    setFPhone(doc.phone || '');
    setFFee(doc.feeUGX || 45000);
    setFPhoto(doc.avatar || '');
    setFPhotoFile(null);
    setFormOpen(true);
  };

  const onPickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFPhotoFile(file);
    setFPhoto(URL.createObjectURL(file));
  };

  const saveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateClinicians) return;
    const name = fName.trim();
    const email = fEmail.trim().toLowerCase();
    const password = fPassword.trim();
    if (!name || !email) {
      showToast('error', tr('adm.nameEmail'));
      return;
    }
    // The password is optional: the login can also be made in Supabase → Authentication
    if (password && password.length < 6) {
      showToast('error', tr('adm.min6'));
      return;
    }

    setSaving(true);
    const newId = `doc_${Date.now()}`;
    try {
      // 1. Login (new doctor, or an existing doctor who has no login yet)
      let passwordNote: string | null = null;
      if (password) {
        const { error } = await createDoctorLogin(email, password, editing?.id || newId);
        // Still save the profile; the login can be made in Supabase → Authentication instead
        if (error) passwordNote = `Profile saved, but the login could not be made here (${error}). Add the login in Supabase → Authentication.`;
      }

      // 2. Profile
      const id = editing?.id || newId;
      const active = editing ? editing.verified !== false : true;
      const photo = fPhotoFile ? '' : fPhoto.trim() || editing?.avatar || DEFAULT_PHOTO;
      const record: HealthcareWorker = {
        ...(editing || {
          experienceYears: 5,
          bio: '',
          languages: ['English', 'Luganda'],
          rating: 5,
          reviewCount: 1,
          hospitalAffiliation: 'WonaHealth'
        }),
        id,
        name,
        profession: fProfession,
        specialty: fSpecialty.trim() || (fProfession === 'Doctor' ? 'General Doctor' : fProfession),
        email,
        phone: fPhone.trim(),
        whatsapp: fPhone.trim(),
        feeUGX: Number(fFee) || 0,
        avatar: photo || DEFAULT_PHOTO,
        verified: active,
        available: active,
        inAppCallRoom: `vitanova-${id.replace(/_/g, '-')}`
      } as HealthcareWorker;

      const res = await upsertClinician(
        {
          id: record.id,
          name: record.name,
          profession: record.profession,
          specialty: record.specialty,
          email: record.email || '',
          phone: record.phone,
          whatsapp: record.whatsapp,
          experienceYears: record.experienceYears || 5,
          feeUGX: record.feeUGX,
          bio: record.bio || '',
          avatar: photo || undefined,
          avatarUrl: photo || undefined,
          languages: record.languages || ['English', 'Luganda'],
          verified: active,
          available: active,
          hospitalAffiliation: record.hospitalAffiliation || 'WonaHealth'
        },
        fPhotoFile
      );
      if (res?.error) {
        showToast('error', `${tr('adm.couldNotSave')}: ${res.error}`);
        return;
      }
      if (res?.data?.avatar_url) record.avatar = res.data.avatar_url;

      const others = clinicians.filter((c) => c.id !== record.id);
      onUpdateClinicians(editing ? clinicians.map((c) => (c.id === record.id ? record : c)) : [record, ...others]);
      setFormOpen(false);
      if (passwordNote) {
        showToast('error', passwordNote);
        return;
      }
      showToast(
        'ok',
        editing
          ? tr('adm.saved', { name: record.name })
          : tr('adm.canSignIn', { name: record.name, email })
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (doc: HealthcareWorker) => {
    if (!onUpdateClinicians) return;
    const makeActive = doc.verified === false;
    if (!makeActive && !window.confirm(tr('adm.confirmDeactivate', { name: doc.name }))) {
      return;
    }
    const { error } = await setClinicianActive(doc.id, makeActive);
    if (error) {
      showToast('error', `${tr('adm.couldNotSave')}: ${error}`);
      return;
    }
    onUpdateClinicians(
      clinicians.map((c) => (c.id === doc.id ? { ...c, verified: makeActive, available: makeActive } : c))
    );
    showToast('ok', tr(makeActive ? 'adm.activated' : 'adm.deactivated', { name: doc.name }));
  };

  const removeDoctor = async (doc: HealthcareWorker) => {
    if (!onUpdateClinicians) return;
    if (!window.confirm(tr('adm.confirmDelete', { name: doc.name }))) return;
    const { error } = await deleteClinician(doc.id);
    if (error) {
      showToast('error', `${tr('adm.couldNotDelete')}: ${error}`);
      return;
    }
    onUpdateClinicians(clinicians.filter((c) => c.id !== doc.id));
    showToast('ok', tr('adm.deleted', { name: doc.name }));
  };

  const ds = doctorSearch.trim().toLowerCase();
  const shownDoctors = clinicians.filter(
    (c) =>
      !ds ||
      c.name.toLowerCase().includes(ds) ||
      (c.specialty || '').toLowerCase().includes(ds) ||
      (c.email || '').toLowerCase().includes(ds)
  );

  // ── Calls ──────────────────────────────────────────────────────────────────

  const docIds = new Set(clinicians.map((c) => c.id));
  const cs = callSearch.trim().toLowerCase();
  const callRows = calls
    .map((cl) => {
      const doctorId = docIds.has(cl.calleeId) ? cl.calleeId : docIds.has(cl.callerId) ? cl.callerId : cl.calleeId;
      const doctorIsCallee = doctorId === cl.calleeId;
      const doctor = clinicians.find((c) => c.id === doctorId);
      return {
        ...cl,
        doctorId,
        doctorName: doctor?.name || (doctorIsCallee ? cl.calleeName : cl.callerName),
        patientName: (doctorIsCallee ? cl.callerName : cl.calleeName) || 'Patient'
      };
    })
    .filter((r) => callDoctor === 'all' || r.doctorId === callDoctor)
    .filter((r) => !cs || r.doctorName.toLowerCase().includes(cs) || r.patientName.toLowerCase().includes(cs));

  return (
    <div className="pb-24 max-w-5xl mx-auto space-y-5 text-slate-900">
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[300] w-[min(92vw,460px)] px-4 py-3 rounded-2xl text-sm font-semibold flex items-start gap-2 shadow-xl text-white ${
            toast.kind === 'ok' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {toast.kind === 'ok' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
          <span className="flex-1">{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} aria-label={tr('common.close')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{tr('adm.title')}</h1>
        {tab === 'doctors' && (
          <button
            onClick={openAdd}
            className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {tr('adm.addStaff')}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 p-1 rounded-xl bg-slate-100 text-sm font-semibold max-w-sm">
        {(['doctors', 'calls', 'home'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`py-2 rounded-lg transition-colors ${tab === t ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
          >
            {t === 'doctors' ? `${tr('adm.staff')} (${clinicians.length})` : t === 'calls' ? tr('adm.calls') : tr('nav.home')}
          </button>
        ))}
      </div>

      {tab === 'doctors' && (
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={doctorSearch}
              onChange={(e) => setDoctorSearch(e.target.value)}
              placeholder={tr('adm.searchStaff')}
              className="w-full bg-slate-100 rounded-full pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
          </div>

          <div className="divide-y divide-slate-100 border-y border-slate-100">
            {shownDoctors.map((doc) => {
              const inactive = doc.verified === false;
              return (
                <div key={doc.id} className={`flex items-center gap-3 py-3 ${inactive ? 'opacity-60' : ''}`}>
                  {doc.avatar ? (
                    <img src={doc.avatar} alt={doc.name} className="w-12 h-12 rounded-full object-cover shrink-0 border border-slate-200" />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center shrink-0">
                      {initialsOf(doc.name)}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-[15px] font-semibold truncate">{doc.name}</p>
                      {inactive && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                          {tr('adm.inactive')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {doc.specialty}
                      {doc.email ? ` · ${doc.email}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onMessageDoctor && (
                      <button
                        onClick={() => onMessageDoctor(doc)}
                        className="w-9 h-9 rounded-full bg-teal-50 hover:bg-teal-100 text-teal-700 flex items-center justify-center"
                        title={tr('act.text')}
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => openEdit(doc)}
                      className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center"
                      title={tr('mr.edit')}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => toggleActive(doc)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center ${
                        inactive ? 'text-emerald-600 hover:bg-emerald-50' : 'text-amber-600 hover:bg-amber-50'
                      }`}
                      title={inactive ? tr('adm.activate') : tr('adm.deactivate')}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => removeDoctor(doc)}
                      className="w-9 h-9 rounded-full text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                      title={tr('common.delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
            {shownDoctors.length === 0 && <p className="py-8 text-center text-sm text-slate-500">{tr('adm.noStaff')}</p>}
          </div>
        </>
      )}

      {tab === 'calls' && (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={callSearch}
                onChange={(e) => setCallSearch(e.target.value)}
                placeholder={tr('adm.searchCalls')}
                className="w-full bg-slate-100 rounded-full pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={callDoctor}
                onChange={(e) => setCallDoctor(e.target.value)}
                className="flex-1 sm:flex-none bg-slate-100 rounded-full px-4 py-2.5 text-sm focus:outline-none"
              >
                <option value="all">{tr('adm.allDoctors')}</option>
                {clinicians.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                onClick={loadCalls}
                className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0"
                title={tr('adm.refresh')}
              >
                <RefreshCw className={`w-4 h-4 ${callsLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            {tr('adm.callCount', { n: callRows.length })}
          </p>

          <div className="divide-y divide-slate-100 border-y border-slate-100">
            {callRows.map((r) => (
              <div key={r.id} className="flex items-center gap-3 py-3">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    r.status === 'missed' || r.status === 'declined' ? 'bg-rose-50 text-rose-600' : 'bg-teal-50 text-teal-700'
                  }`}
                >
                  {r.callType === 'audio' ? <Phone className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {r.doctorName} <span className="text-slate-400 font-normal">·</span>{' '}
                    <span className="font-normal text-slate-700">{r.patientName}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {r.startedAt
                      ? new Date(r.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                      : ''}
                    {fmtDuration(r.durationSec) ? ` · ${fmtDuration(r.durationSec)}` : ''}
                  </p>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                    STATUS_STYLE[r.status] || 'text-slate-600 bg-slate-100'
                  }`}
                >
                  {STATUS_LABEL[r.status] ? tr(STATUS_LABEL[r.status] as TKey) : r.status}
                </span>
              </div>
            ))}
            {callRows.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">{callsLoading ? tr('adm.loading') : tr('adm.noCalls')}</p>
            )}
          </div>
        </>
      )}

      {tab === 'home' && <AdminHomeEditor onResult={showToast} />}

      {/* Add / edit doctor */}
      {formOpen && (
        <div
          className="fixed inset-0 z-[250] bg-slate-900/40 flex items-end sm:items-center justify-center"
          onClick={() => !saving && setFormOpen(false)}
        >
          <form
            onSubmit={saveForm}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">{editing ? tr('mr.edit') : tr('adm.addStaff')}</h3>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1.5 rounded-full hover:bg-slate-100" aria-label={tr('common.close')}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="flex items-center gap-3 cursor-pointer w-fit">
              {fPhoto ? (
                <img src={fPhoto} alt="" className="w-16 h-16 rounded-full object-cover border border-slate-200" />
              ) : (
                <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center">
                  <Camera className="w-6 h-6" />
                </div>
              )}
              <span className="text-sm font-semibold text-teal-700">{tr('auth.photo')}</span>
              <input type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
            </label>

            {[
              { label: tr('auth.fullName'), value: fName, set: setFName, type: 'text', required: true, placeholder: 'Dr. Jane Kigozi' },
              { label: tr('adm.specialty'), value: fSpecialty, set: setFSpecialty, type: 'text', placeholder: 'General Doctor', list: 'wh-specialties' },
              { label: tr('adm.emailSignIn'), value: fEmail, set: setFEmail, type: 'email', required: true, placeholder: 'doctor@vitanova.ug' }
            ].map((f) => (
              <label key={f.label} className="block">
                <span className="text-xs font-semibold text-slate-600">{f.label}</span>
                <input
                  type={f.type}
                  required={f.required}
                  value={f.value}
                  placeholder={f.placeholder}
                  onChange={(e) => f.set(e.target.value)}
                  list={(f as any).list}
                  className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </label>
            ))}
            <datalist id="wh-specialties">
              {SPECIALTIES.map((sp) => (
                <option key={sp} value={sp} />
              ))}
            </datalist>

            <label className="block">
              <span className="text-xs font-semibold text-slate-600">
                {editing ? tr('adm.passwordEdit') : tr('auth.password')}
              </span>
              <input
                type="text"
                autoComplete="new-password"
                required={!editing}
                minLength={editing ? undefined : 6}
                value={fPassword}
                placeholder={editing ? tr('adm.leaveEmpty') : tr('adm.min6')}
                onChange={(e) => setFPassword(e.target.value)}
                className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">{tr('adm.role')}</span>
                <select
                  value={fProfession}
                  onChange={(e) => setFProfession(e.target.value as Profession)}
                  className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none"
                >
                  {PROFESSIONS.map((p) => (
                    <option key={p} value={p}>
                      {tr(`prof.${p}` as TKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-600">{tr('adm.fee')}</span>
                <input
                  type="number"
                  min={0}
                  value={fFee}
                  onChange={(e) => setFFee(Number(e.target.value))}
                  className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-slate-600">{tr('adm.phonePrivate')}</span>
              <input
                type="tel"
                value={fPhone}
                placeholder="+256 7…"
                onChange={(e) => setFPhone(e.target.value)}
                className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold"
            >
              {saving ? tr('common.saving') : editing ? tr('common.save') : tr('adm.add')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminDashboardView;
