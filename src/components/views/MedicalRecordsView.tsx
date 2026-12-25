import React, { useState, useMemo } from 'react';
import {
  FileText,
  ShieldCheck,
  UserCheck,
  FlaskConical,
  Pill,
  Clock,
  AlertCircle,
  Calendar,
  Building2,
  CheckCircle2,
  Lock,
  Plus,
  Search,
  Printer,
  Copy,
  Check,
  Layers,
  Table as TableIcon,
  Syringe,
  X,
  User,
  Phone,
  Edit2,
  Save,
  Target,
  Camera,
  Upload,
  Eye,
  Download
} from 'lucide-react';
import { MedicalRecordEntry, PatientProfile, CarePlan } from '../../types';
import { useLang } from '../../lib/i18n';

interface MedicalRecordsViewProps {
  records: MedicalRecordEntry[];
  patient: PatientProfile;
  onAddRecord: (entry: Omit<MedicalRecordEntry, 'id' | 'syncStatus'>) => Promise<void>;
  isClinicianView?: boolean;
  isAdmin?: boolean;
  carePlan?: CarePlan;
  onUpdateDemographics?: (demographics: Partial<PatientProfile>) => Promise<void>;
}

export const MedicalRecordsView: React.FC<MedicalRecordsViewProps> = ({
  records = [],
  patient,
  onAddRecord,
  isClinicianView = false,
  isAdmin = false,
  carePlan,
  onUpdateDemographics
}) => {
  const { t } = useLang();
  // Use ONLY real records, no hardcoded demo records
  const allRecords = useMemo(() => records || [], [records]);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDoctor, setSelectedDoctor] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'timeline' | 'grouped' | 'table'>('timeline');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  // Modals & Document Views
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [selectedDocRecord, setSelectedDocRecord] = useState<MedicalRecordEntry | null>(null);
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [copyFeedbackId, setCopyFeedbackId] = useState<string | null>(null);

  // Demographic edit state (Patient fills this in)
  const [isEditingDemographics, setIsEditingDemographics] = useState<boolean>(false);
  const [demoFullName, setDemoFullName] = useState<string>(patient.fullName || '');
  const [demoDob, setDemoDob] = useState<string>(patient.dateOfBirth || '');
  const [demoSex, setDemoSex] = useState<string>(patient.sex || 'Female');
  const [demoPhone, setDemoPhone] = useState<string>(patient.phone || '');
  const [demoLocation, setDemoLocation] = useState<string>(patient.location || '');
  const [demoBloodGroup, setDemoBloodGroup] = useState<string>(patient.bloodGroup || 'O+');
  const [demoEmergencyName, setDemoEmergencyName] = useState<string>(patient.emergencyContact?.name || '');
  const [demoEmergencyPhone, setDemoEmergencyPhone] = useState<string>(patient.emergencyContact?.phone || '');
  const [demoEmergencyRel, setDemoEmergencyRel] = useState<string>(patient.emergencyContact?.relationship || 'Family');
  const [isSavingDemographics, setIsSavingDemographics] = useState<boolean>(false);

  // Document Scanner & File Attachments State
  const [showScanModal, setShowScanModal] = useState<boolean>(false);
  const [scanTitle, setScanTitle] = useState<string>('');
  const [scanCategory, setScanCategory] = useState<MedicalRecordEntry['category']>('imaging');
  const [scanDate, setScanDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [scanFacility, setScanFacility] = useState<string>('');
  const [scanNotes, setScanNotes] = useState<string>('');
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [viewingAttachmentUrl, setViewingAttachmentUrl] = useState<string | null>(null);

  // New Record Form State (Only for Healthcare Team)
  const [category, setCategory] = useState<MedicalRecordEntry['category']>('consultation');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [doctorName, setDoctorName] = useState<string>('Dr. Israel Kisakye');
  const [doctorRole, setDoctorRole] = useState<string>('Medical Consultant');
  const [clinicBranch, setClinicBranch] = useState<string>('WonaHealth Central Clinic, Kampala');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: allRecords.length,
      consultation: 0,
      lab: 0,
      medication: 0,
      condition: 0,
      immunization: 0,
      allergy: 0
    };
    allRecords.forEach((r) => {
      if (counts[r.category] !== undefined) {
        counts[r.category]++;
      }
    });
    return counts;
  }, [allRecords]);

  const categories = [
    { id: 'all', label: t('mr.all'), count: categoryCounts.all, icon: Layers },
    { id: 'consultation', label: t('mr.doctorNotes'), count: categoryCounts.consultation, icon: UserCheck },
    { id: 'lab', label: t('mr.labReports'), count: categoryCounts.lab, icon: FlaskConical },
    { id: 'medication', label: t('mr.prescriptions'), count: categoryCounts.medication, icon: Pill },
    { id: 'condition', label: t('mr.diagnoses'), count: categoryCounts.condition, icon: ShieldCheck },
    { id: 'immunization', label: t('mr.vaccines'), count: categoryCounts.immunization, icon: Syringe },
    { id: 'allergy', label: t('mr.allergies'), count: categoryCounts.allergy, icon: AlertCircle }
  ];

  const uniqueDoctors = useMemo(() => {
    const docs = new Set<string>();
    allRecords.forEach((r) => {
      if (r.doctorName) docs.add(r.doctorName);
    });
    return Array.from(docs);
  }, [allRecords]);

  const filteredRecords = useMemo(() => {
    return allRecords
      .filter((r) => selectedCategory === 'all' || r.category === selectedCategory)
      .filter((r) => selectedDoctor === 'all' || r.doctorName === selectedDoctor)
      .filter((r) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.doctorName.toLowerCase().includes(q) ||
          r.clinicBranch.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const timeA = new Date(a.timestamp).getTime();
        const timeB = new Date(b.timestamp).getTime();
        return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
      });
  }, [allRecords, selectedCategory, selectedDoctor, searchQuery, sortOrder]);

  const formatUgDate = (iso: string): string => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  const formatUgDateTime = (iso: string): string => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} at ${hh}:${min}`;
  };

  const groupedByMonth = useMemo(() => {
    const groups: { [key: string]: MedicalRecordEntry[] } = {};
    filteredRecords.forEach((rec) => {
      const d = new Date(rec.timestamp);
      const key = isNaN(d.getTime()) ? 'Recent' : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      if (!groups[key]) groups[key] = [];
      groups[key].push(rec);
    });
    return groups;
  }, [filteredRecords]);

  const handleSaveDemographics = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingDemographics(true);
    try {
      if (onUpdateDemographics) {
        await onUpdateDemographics({
          fullName: demoFullName,
          dateOfBirth: demoDob,
          sex: demoSex as any,
          phone: demoPhone,
          location: demoLocation,
          bloodGroup: demoBloodGroup as any,
          emergencyContact: {
            name: demoEmergencyName,
            phone: demoEmergencyPhone,
            relationship: demoEmergencyRel
          }
        });
      }
      setIsEditingDemographics(false);
    } finally {
      setIsSavingDemographics(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !description) return;
    setIsSubmitting(true);
    try {
      await onAddRecord({
        patientId: patient.id,
        timestamp: new Date().toISOString(),
        category,
        title,
        description,
        doctorName,
        doctorRole,
        clinicBranch,
        auditTrail: {
          createdAt: new Date().toISOString(),
          author: `${doctorName} (${doctorRole})`,
          device: 'vitanova_pwa_client',
          version: 1
        }
      });
      setShowAddModal(false);
      setTitle('');
      setDescription('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScanFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!scanTitle) {
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');
        setScanTitle(cleanName);
      }
      const reader = new FileReader();
      reader.onload = () => {
        setScanPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanTitle.trim() || !scanPreviewUrl) return;
    setIsScanning(true);
    try {
      await onAddRecord({
        patientId: patient.id,
        timestamp: scanDate ? new Date(scanDate).toISOString() : new Date().toISOString(),
        category: scanCategory,
        title: scanTitle.trim(),
        description: scanNotes.trim() || 'Scanned medical document.',
        doctorName: scanFacility.trim() || 'External Clinic / Self Scan',
        doctorRole: 'Archived Document',
        clinicBranch: scanFacility.trim() || 'External Facility',
        attachments: [scanPreviewUrl],
        auditTrail: {
          createdAt: new Date().toISOString(),
          author: patient.fullName || 'Patient',
          device: 'vitanova_document_scanner',
          version: 1
        }
      });
      setShowScanModal(false);
      setScanTitle('');
      setScanNotes('');
      setScanFacility('');
      setScanPreviewUrl(null);
    } finally {
      setIsScanning(false);
    }
  };

  const handleCopyNotes = (rec: MedicalRecordEntry) => {
    const text = `[WonaHealth — Medical Record]\nDate: ${formatUgDateTime(rec.timestamp)}\nCategory: ${rec.category.toUpperCase()}\nTitle: ${rec.title}\nClinician: ${rec.doctorName} (${rec.doctorRole})\nFacility: ${rec.clinicBranch}\n\nClinical Summary:\n${rec.description}`;
    navigator.clipboard.writeText(text);
    setCopyFeedbackId(rec.id);
    setTimeout(() => setCopyFeedbackId(null), 2500);
  };

  const getCategoryTheme = (cat: MedicalRecordEntry['category']) => {
    switch (cat) {
      case 'lab':
        return {
          bg: 'bg-purple-50',
          border: 'border-purple-200',
          text: 'text-purple-700',
          badge: 'bg-purple-100 text-purple-800 border-purple-200',
          dot: 'bg-purple-500',
          icon: FlaskConical,
          label: t('mr.laboratory')
        };
      case 'medication':
        return {
          bg: 'bg-emerald-50',
          border: 'border-emerald-200',
          text: 'text-emerald-700',
          badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          dot: 'bg-emerald-500',
          icon: Pill,
          label: t('mr.prescription')
        };
      case 'condition':
        return {
          bg: 'bg-rose-50',
          border: 'border-rose-200',
          text: 'text-rose-700',
          badge: 'bg-rose-100 text-rose-800 border-rose-200',
          dot: 'bg-rose-500',
          icon: ShieldCheck,
          label: t('mr.condition')
        };
      case 'immunization':
        return {
          bg: 'bg-amber-50',
          border: 'border-amber-200',
          text: 'text-amber-700',
          badge: 'bg-amber-100 text-amber-800 border-amber-200',
          dot: 'bg-amber-500',
          icon: Syringe,
          label: t('mr.vaccine')
        };
      case 'allergy':
        return {
          bg: 'bg-red-50',
          border: 'border-red-200',
          text: 'text-red-700',
          badge: 'bg-red-100 text-red-800 border-red-200',
          dot: 'bg-red-500',
          icon: AlertCircle,
          label: t('mr.allergyAlert')
        };
      case 'consultation':
      default:
        return {
          bg: 'bg-teal-50',
          border: 'border-teal-200',
          text: 'text-teal-700',
          badge: 'bg-teal-100 text-teal-800 border-teal-200',
          dot: 'bg-teal-500',
          icon: UserCheck,
          label: t('mr.consultation')
        };
    }
  };

  return (
    <div className="space-y-6 pb-24 bg-white min-h-screen">
      {/* ── 1. PATIENT DEMOGRAPHIC SECTION (PATIENT FILLS THIS IN) ── */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center border border-teal-100 shrink-0">
              <User className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                  {patient.fullName || t('mr.profile')}
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                  {t('mr.blood')}: {patient.bloodGroup || 'O+'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsEditingDemographics((prev) => !prev)}
              className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-all flex items-center space-x-1.5"
            >
              <Edit2 className="w-3.5 h-3.5 text-teal-600" />
              <span>{isEditingDemographics ? t('common.close') : t('mr.edit')}</span>
            </button>

            {/* Scan Previous Medical Documents */}
            <button
              onClick={() => setShowScanModal(true)}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-all flex items-center space-x-1.5 shadow-sm active:scale-95"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t('mr.scan')}</span>
            </button>

            {/* Print Summary */}
            <button
              onClick={() => setShowExportModal(true)}
              className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition-all flex items-center space-x-1.5"
            >
              <Printer className="w-3.5 h-3.5 text-teal-600" />
              <span>{t('mr.print')}</span>
            </button>

            {/* New Entry Button — Visible ONLY to Healthcare Team / Admin */}
            {(isClinicianView || isAdmin) && (
              <button
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-white font-extrabold text-xs shadow-sm shadow-teal-500/20 transition-all flex items-center space-x-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{t('mr.addEntry')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Demographic Fields View or Edit Form */}
        {isEditingDemographics ? (
          <form onSubmit={handleSaveDemographics} className="pt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('auth.fullName')}</label>
                <input
                  type="text"
                  value={demoFullName}
                  onChange={(e) => setDemoFullName(e.target.value)}
                  placeholder={t('mr.enterName')}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('mr.dob')}</label>
                <input
                  type="date"
                  value={demoDob}
                  onChange={(e) => setDemoDob(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('mr.sex')}</label>
                <select
                  value={demoSex}
                  onChange={(e) => setDemoSex(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                >
                  <option value="Female">{t('mr.female')}</option>
                  <option value="Male">{t('mr.male')}</option>
                  <option value="Other">{t('mr.other')}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('auth.phone')}</label>
                <input
                  type="tel"
                  value={demoPhone}
                  onChange={(e) => setDemoPhone(e.target.value)}
                  placeholder="e.g. +256 700 000 000"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('mr.address')}</label>
                <input
                  type="text"
                  value={demoLocation}
                  onChange={(e) => setDemoLocation(e.target.value)}
                  placeholder="e.g. Ntinda, Kampala"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('auth.bloodGroup')}</label>
                <select
                  value={demoBloodGroup}
                  onChange={(e) => setDemoBloodGroup(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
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
            </div>

            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-bold text-slate-700 mb-2">{t('mr.emContact')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <input
                    type="text"
                    value={demoEmergencyName}
                    onChange={(e) => setDemoEmergencyName(e.target.value)}
                    placeholder={t('mr.contactName')}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <input
                    type="tel"
                    value={demoEmergencyPhone}
                    onChange={(e) => setDemoEmergencyPhone(e.target.value)}
                    placeholder={t('mr.contactPhone')}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    value={demoEmergencyRel}
                    onChange={(e) => setDemoEmergencyRel(e.target.value)}
                    placeholder={t('mr.relationship')}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setIsEditingDemographics(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={isSavingDemographics}
                className="px-5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-white font-bold text-xs flex items-center space-x-1.5 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingDemographics ? t('common.saving') : t('common.save')}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 block font-semibold uppercase">{t('mr.dob')}</span>
              <span className="font-bold text-slate-800">{patient.dateOfBirth || t('mr.notSpecified')}</span>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 block font-semibold uppercase">{t('mr.gender')}</span>
              <span className="font-bold text-slate-800">{patient.sex === 'Male' ? t('mr.male') : patient.sex === 'Other' ? t('mr.other') : t('mr.female')}</span>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 block font-semibold uppercase">{t('mr.phone')}</span>
              <span className="font-bold text-slate-800">{patient.phone || t('mr.notProvided')}</span>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="text-[10px] text-slate-500 block font-semibold uppercase">{t('auth.location')}</span>
              <span className="font-bold text-slate-800">{patient.location || 'Kampala, Uganda'}</span>
            </div>
          </div>
        )}
      </div>

      {/* ── 2. ACTIVE CARE PLAN IN RECORDS (DOCTOR & NURSE AUTHORED, PATIENT CANNOT CHANGE) ── */}
      {carePlan && (
        <div className="bg-white rounded-3xl border border-teal-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Target className="w-5 h-5 text-teal-600" />
              <h2 className="text-base font-extrabold text-slate-900">
                {t('mr.carePlan')}: {carePlan.condition}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {carePlan.goals?.slice(0, 4).map((g, idx) => (
              <div key={idx} className="flex items-start space-x-2 text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <CheckCircle2 className="w-4 h-4 text-teal-500 shrink-0 mt-0.5" />
                <span>{g}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── 3. HEALTHCARE TEAM RECORDS TOOLBAR (SEARCH & CATEGORIES) ── */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder={t('mr.search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-teal-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 text-xs"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

        </div>

        {/* Category Pills Bar */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 no-scrollbar pt-1">
          {categories.map((cat) => {
            const IconComp = cat.icon;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center space-x-1.5 border active:scale-95 ${
                  isSelected
                    ? 'bg-teal-500 text-white border-teal-500 shadow-sm'
                    : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 border-slate-200'
                }`}
              >
                <IconComp className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isSelected ? 'bg-white/20 text-slate-900 font-extrabold' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 4. RECORDS DISPLAY SECTION ── */}
      {filteredRecords.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-200 p-12 text-center space-y-3">
          <FileText className="w-10 h-10 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">{t('mr.none')}</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {allRecords.length === 0 ? t('mr.noneHint') : t('mr.noMatch')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              onClick={() => setShowScanModal(true)}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-sm flex items-center space-x-1.5 transition-all"
            >
              <Camera className="w-4 h-4" />
              <span>{t('mr.scanUpload')}</span>
            </button>
            {(isClinicianView || isAdmin) && (
              <button
                onClick={() => setShowAddModal(true)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 transition-all"
              >
                {t('mr.addClinical')}
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'timeline' ? (
        <div className="space-y-6">
          {Object.entries(groupedByMonth).map(([monthYear, monthRecords]) => (
            <div key={monthYear} className="space-y-4">
              <div className="flex items-center space-x-3">
                <span className="px-3 py-1 rounded-full bg-slate-100 text-teal-800 text-xs font-bold border border-slate-200 flex items-center space-x-1.5">
                  <Calendar className="w-3.5 h-3.5 text-teal-600" />
                  <span>{monthYear}</span>
                </span>
                <div className="h-px bg-slate-200 flex-1" />
                <span className="text-[11px] text-slate-500 font-semibold">{t('mr.count', { n: monthRecords.length })}</span>
              </div>

              <div className="space-y-3">
                {monthRecords.map((entry) => {
                  const theme = getCategoryTheme(entry.category);
                  const IconComp = theme.icon;

                  return (
                    <div
                      key={entry.id}
                      className="bg-white rounded-2xl border border-slate-200 hover:border-teal-300 p-4 sm:p-5 space-y-3 transition-all shadow-sm"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${theme.badge}`}>
                              {theme.label}
                            </span>
                            <h3 className="text-sm sm:text-base font-bold text-slate-900">
                              {entry.title}
                            </h3>
                          </div>
                          <div className="flex items-center space-x-2 text-[11px] text-slate-500">
                            <span>{formatUgDateTime(entry.timestamp)}</span>
                            <span>•</span>
                            <span className="text-teal-600 font-semibold">{entry.doctorName}</span>
                            <span>({entry.doctorRole})</span>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => handleCopyNotes(entry)}
                            className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-medium border border-slate-200 flex items-center space-x-1"
                          >
                            {copyFeedbackId === entry.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-600">{t('mr.copied')}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3 text-slate-500" />
                                <span>{t('mr.copy')}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">
                        {entry.description}
                      </p>

                      {/* Scanned Document Attachment */}
                      {entry.attachments && entry.attachments.length > 0 && (
                        <div className="p-3 bg-teal-50/50 rounded-xl border border-teal-100 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-teal-800 flex items-center space-x-1.5">
                              <Camera className="w-3.5 h-3.5 text-teal-600" />
                              <span>{t('mr.scanned')}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setViewingAttachmentUrl(entry.attachments![0])}
                              className="text-xs font-bold text-teal-700 hover:text-teal-900 flex items-center space-x-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t('mr.viewFull')}</span>
                            </button>
                          </div>
                          <div
                            onClick={() => setViewingAttachmentUrl(entry.attachments![0])}
                            className="w-28 sm:w-36 h-20 sm:h-24 rounded-lg overflow-hidden border border-slate-200 cursor-pointer hover:opacity-90 bg-slate-100 relative group"
                          >
                            <img
                              src={entry.attachments[0]}
                              alt="Document scan"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <Eye className="w-5 h-5 drop-shadow" />
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="flex items-center space-x-1">
                          <Building2 className="w-3 h-3" />
                          <span>{entry.clinicBranch}</span>
                        </span>
                        <span className="font-mono text-[10px]">
                          ✓ {t('mr.verified')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Table View */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="p-3">{t('mr.date')}</th>
                  <th className="p-3">{t('mr.category')}</th>
                  <th className="p-3">{t('mr.titleSummary')}</th>
                  <th className="p-3">{t('mr.clinician')}</th>
                  <th className="p-3">{t('mr.facility')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((r) => {
                  const theme = getCategoryTheme(r.category);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="p-3 text-slate-500 whitespace-nowrap">{formatUgDate(r.timestamp)}</td>
                      <td className="p-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${theme.badge}`}>
                          {theme.label}
                        </span>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{r.title}</p>
                        <p className="text-slate-500 line-clamp-1 text-[11px] mt-0.5">{r.description}</p>
                      </td>
                      <td className="p-3 text-slate-700 whitespace-nowrap font-medium">{r.doctorName}</td>
                      <td className="p-3 text-slate-500 whitespace-nowrap">{r.clinicBranch}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── 5. NEW CLINICAL RECORD ENTRY MODAL (HEALTHCARE TEAM & ADMIN ONLY) ── */}
      {showAddModal && (isClinicianView || isAdmin) && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{t('mr.docRecord')}</h3>
                <p className="text-[11px] text-slate-500">Record for {patient.fullName}</p>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mr.entryCategory')}</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                >
                  <option value="consultation">{t('mr.optConsult')}</option>
                  <option value="lab">{t('mr.optLab')}</option>
                  <option value="medication">{t('mr.optMed')}</option>
                  <option value="condition">{t('mr.optCond')}</option>
                  <option value="immunization">{t('mr.optImm')}</option>
                  <option value="allergy">{t('mr.optAllergy')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mr.clinTitle')}</label>
                <input
                  type="text"
                  placeholder={t('mr.clinTitlePh')}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mr.findings')}</label>
                <textarea
                  rows={4}
                  placeholder={t('mr.findingsPh')}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mr.professional')}</label>
                  <input
                    type="text"
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mr.role')}</label>
                  <input
                    type="text"
                    value={doctorRole}
                    onChange={(e) => setDoctorRole(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('mr.branch')}</label>
                <input
                  type="text"
                  value={clinicBranch}
                  onChange={(e) => setClinicBranch(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-white font-extrabold text-xs shadow-md transition-all active:scale-95"
                >
                  {isSubmitting ? t('common.saving') : t('mr.saveSign')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 6. PRINT SUMMARY MODAL ── */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{t('mr.summaryTitle')}</h3>
                <p className="text-[11px] text-slate-500">{t('mr.summaryFor', { name: patient.fullName })}</p>
              </div>
              <button onClick={() => setShowExportModal(false)} className="text-slate-500 hover:text-slate-700 text-lg">✕</button>
            </div>

            <div className="space-y-4 text-xs text-slate-800">
              <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                <p><strong>{t('mr.patientLbl')}</strong> {patient.fullName} (MRN: {patient.id})</p>
                <p><strong>{t('mr.dobSexLbl')}</strong> {patient.dateOfBirth} / {patient.sex}</p>
                <p><strong>{t('mr.bloodLbl')}</strong> {patient.bloodGroup}</p>
                <p><strong>{t('mr.addressLbl')}</strong> {patient.location}</p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-1">{t('mr.history', { n: allRecords.length })}</h4>
                {allRecords.length === 0 ? (
                  <p className="text-slate-500 italic">{t('mr.noEntries')}</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {allRecords.map((r) => (
                      <div key={r.id} className="py-2 space-y-0.5">
                        <div className="flex justify-between font-bold">
                          <span>{r.title}</span>
                          <span className="text-slate-500 font-normal">{formatUgDate(r.timestamp)}</span>
                        </div>
                        <p className="text-slate-600">{r.description}</p>
                        <p className="text-[10px] text-teal-600 font-medium">{t('mr.by')} {r.doctorName} • {r.clinicBranch}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end space-x-2">
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-white font-bold text-xs shadow-sm"
              >
                {t('mr.printPdf')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 7. SCAN / UPLOAD PREVIOUS MEDICAL DOCUMENT MODAL ── */}
      {showScanModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-lg p-6 space-y-4 shadow-2xl my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center border border-teal-100 shrink-0">
                  <Camera className="w-5 h-5 text-teal-600" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">{t('mr.scanTitle')}</h3>
                  <p className="text-xs text-slate-500">{t('mr.scanSub')}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowScanModal(false);
                  setScanPreviewUrl(null);
                }}
                className="text-slate-500 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveScan} className="space-y-4 text-xs text-slate-800">
              {/* Camera / File Upload Box */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {t('mr.photo')}
                </label>
                <label className="border-2 border-dashed border-teal-300 hover:border-teal-500 bg-teal-50/30 rounded-2xl p-4 flex flex-col items-center justify-center cursor-pointer transition-all">
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    capture="environment"
                    onChange={handleScanFile}
                    className="hidden"
                  />
                  {scanPreviewUrl ? (
                    <div className="space-y-2 text-center w-full">
                      <div className="relative max-h-48 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 mx-auto">
                        <img
                          src={scanPreviewUrl}
                          alt="Document Preview"
                          className="max-h-48 w-auto mx-auto object-contain"
                        />
                      </div>
                      <p className="text-[11px] font-bold text-teal-700">{t('mr.retake')}</p>
                    </div>
                  ) : (
                    <div className="text-center space-y-1.5 py-3">
                      <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center mx-auto shadow-sm">
                        <Camera className="w-6 h-6" />
                      </div>
                      <p className="text-xs font-bold text-slate-900">
                        {t('mr.takePhoto')}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        JPEG, PNG, or scanned sheet
                      </p>
                    </div>
                  )}
                </label>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('mr.docTitle')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t('mr.docTitlePh')}
                  value={scanTitle}
                  onChange={(e) => setScanTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                />
              </div>

              {/* Category & Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('mr.docCategory')}
                  </label>
                  <select
                    value={scanCategory}
                    onChange={(e) => setScanCategory(e.target.value as any)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                  >
                    <option value="lab">{t('mr.labReport')}</option>
                    <option value="imaging">{t('mr.imaging')}</option>
                    <option value="medication">{t('mr.prescription')}</option>
                    <option value="consultation">{t('mr.docNote')}</option>
                    <option value="condition">{t('mr.diagSummary')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('mr.docDate')}
                  </label>
                  <input
                    type="date"
                    value={scanDate}
                    onChange={(e) => setScanDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                  />
                </div>
              </div>

              {/* Facility / Doctor Origin */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('mr.facilityOpt')}
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mulago Hospital, Lancet Labs"
                  value={scanFacility}
                  onChange={(e) => setScanFacility(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('mr.notesOpt')}
                </label>
                <textarea
                  rows={2}
                  placeholder={t('mr.notesPh')}
                  value={scanNotes}
                  onChange={(e) => setScanNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-teal-500 font-medium resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowScanModal(false);
                    setScanPreviewUrl(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!scanPreviewUrl || !scanTitle.trim() || isScanning}
                  className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all active:scale-95 flex items-center space-x-1.5"
                >
                  {isScanning ? t('common.saving') : t('mr.saveDoc')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 8. VIEW SCANNED DOCUMENT MODAL ── */}
      {viewingAttachmentUrl && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <span className="text-xs font-bold text-slate-900 flex items-center space-x-1.5">
                <Camera className="w-4 h-4 text-teal-600" />
                <span>{t('mr.scanned')}</span>
              </span>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold"
                >
                  {t('mr.print')}
                </button>
                <button
                  onClick={() => setViewingAttachmentUrl(null)}
                  className="p-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto max-h-[78vh] flex items-center justify-center bg-slate-100">
              <img
                src={viewingAttachmentUrl}
                alt="Full Scanned Document"
                className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default MedicalRecordsView;
