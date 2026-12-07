import React, { useState } from 'react';
import {
  Home,
  UserCheck,
  FileText,
  Activity,
  HeartPulse,
  BookOpen,
  MessageSquare,
  Shield,
  Watch,
  Building2,
  Zap,
  Menu,
  X,
  ChevronRight,
  PhoneCall,
  User,
  LogOut,
  Stethoscope
} from 'lucide-react';

export type NavTab =
  | 'home'
  | 'landing'
  | 'consultation'
  | 'homecare'
  | 'records'
  | 'vitals'
  | 'chronic'
  | 'watch'
  | 'education'
  | 'family'
  | 'membership'
  | 'whatsapp'
  | 'emergency'
  | 'fitness'
  | 'clinician_portal'
  | 'admin';

interface NavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  pendingSyncCount: number;
  isAdmin?: boolean;
  // Account controls (moved here from the top bar)
  isDoctorLoggedIn?: boolean;
  loggedInDoctorName?: string;
  isPatientLoggedIn?: boolean;
  currentPatientName?: string;
  onOpenAuthModal?: (role?: 'patient' | 'doctor', action?: 'signin' | 'signup') => void;
  onDoctorLogout?: () => void;
  onPatientLogout?: () => void;
}

const mainTabs: { id: NavTab; label: string; icon: any }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'consultation', label: 'Call Doctor', icon: UserCheck },
  { id: 'family', label: 'Nearby Clinics', icon: Building2 },
  { id: 'watch', label: 'Care Watch', icon: Watch }
];

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  pendingSyncCount,
  isAdmin = false,
  isDoctorLoggedIn = false,
  loggedInDoctorName,
  isPatientLoggedIn = false,
  currentPatientName,
  onOpenAuthModal,
  onDoctorLogout,
  onPatientLogout
}) => {
  const [isMoreOpen, setIsMoreOpen] = useState<boolean>(false);

  const handleTabClick = (tab: NavTab) => {
    onSelectTab(tab);
    setIsMoreOpen(false);
  };

  const openAuth = (role: 'patient' | 'doctor') => {
    setIsMoreOpen(false);
    onOpenAuthModal?.(role, 'signin');
  };

  const mainIds = mainTabs.map((t) => t.id);
  const isMoreActive = !mainIds.includes(activeTab);

  const allServicesList: { id: NavTab; label: string; desc: string; icon: any; badge?: string }[] = [
    ...(isAdmin
      ? [
          {
            id: 'admin' as NavTab,
            label: 'Admin Staff Console',
            desc: 'Edit staff details, fees & upload gallery photos',
            icon: Shield,
            badge: 'Admin'
          }
        ]
      : []),
    { id: 'homecare', label: 'Home Care', desc: 'Nurses, midwives & physios home visits', icon: HeartPulse },
    { id: 'chronic', label: 'Care Plan', desc: 'Chronic disease tracking & authored plans', icon: Shield },
    { id: 'vitals', label: 'Vitals & Charts', desc: 'Blood pressure, glucose & pulse logs', icon: Activity },
    { id: 'records', label: 'Medical Records', desc: 'Clinical notes & prescriptions', icon: FileText },
    { id: 'education', label: 'Articles', desc: 'Medical guides & health articles', icon: BookOpen },
    { id: 'fitness', label: 'Fitness Hub', desc: 'Workouts, BMI & weight tracking', icon: Zap },
    { id: 'whatsapp', label: 'WhatsApp Reminders', desc: 'Direct medicine & follow-up alerts', icon: MessageSquare },
    { id: 'landing', label: 'Website', desc: 'Public portal & branches', icon: Building2 },
    { id: 'emergency', label: 'Emergency 999', desc: 'Ambulance dispatch & urgent care', icon: PhoneCall, badge: '999' }
  ];

  return (
    <>
      {/* ── DESKTOP NAVIGATION BAR ── */}
      <nav className="hidden md:block bg-white border-b border-slate-200 sticky top-16 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-1 py-2 text-sm font-semibold">
            {mainTabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => onSelectTab(t.id)}
                  className={`px-3.5 py-2 rounded-xl flex items-center gap-2 transition-colors whitespace-nowrap ${
                    active ? 'bg-teal-50 text-teal-700' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
            <button
              onClick={() => setIsMoreOpen(true)}
              className={`relative px-3.5 py-2 rounded-xl flex items-center gap-2 transition-colors whitespace-nowrap ${
                isMoreActive || isMoreOpen
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Menu className="w-4 h-4" />
              <span>More</span>
              {pendingSyncCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>
          </div>
        </div>
      </nav>

      {/* ── MOBILE BOTTOM NAVIGATION BAR ── */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] pb-safe">
        <div className="grid grid-cols-5 h-14">
          {mainTabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => onSelectTab(t.id)}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-teal-600 font-bold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium leading-tight text-center">{t.label}</span>
              </button>
            );
          })}
          <button
            onClick={() => setIsMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
              isMoreOpen || isMoreActive ? 'text-teal-600 font-bold' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] font-medium">More</span>
            {pendingSyncCount > 0 && (
              <span className="absolute top-1 right-3 w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>
        </div>
      </div>

      {/* ── "MORE" SHEET (bottom sheet on phones, side panel on desktop) ── */}
      {isMoreOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200 flex flex-col justify-end md:flex-row md:justify-end"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl md:rounded-none md:rounded-l-3xl max-h-[85vh] md:max-h-none md:h-full md:w-[400px] flex flex-col shadow-2xl animate-in slide-in-from-bottom md:slide-in-from-right duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Header */}
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/logo-emblem.png" alt="" className="w-8 h-8 object-contain" />
                <h3 className="text-base font-extrabold text-slate-900">More</h3>
              </div>
              <button
                onClick={() => setIsMoreOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 space-y-2">
              {/* Account */}
              {isDoctorLoggedIn ? (
                <div className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Stethoscope className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{loggedInDoctorName || 'Doctor'}</p>
                      <p className="text-[11px] text-emerald-700">Signed in as doctor</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setIsMoreOpen(false);
                      onDoctorLogout?.();
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:text-rose-600 text-xs font-semibold shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              ) : isPatientLoggedIn ? (
                <div className="p-3 rounded-2xl border border-teal-200 bg-teal-50 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{currentPatientName || 'Patient'}</p>
                      <p className="text-[11px] text-teal-700">Signed in</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setIsMoreOpen(false);
                      onPatientLogout?.();
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:text-rose-600 text-xs font-semibold shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => openAuth('patient')}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
                  >
                    <User className="w-4 h-4" />
                    Sign In
                  </button>
                  <button
                    onClick={() => openAuth('doctor')}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold border border-slate-200"
                  >
                    <Stethoscope className="w-4 h-4" />
                    Doctors
                  </button>
                </div>
              )}

              <div className="pt-2" />

              {allServicesList.map((svc) => {
                const Icon = svc.icon;
                const isSelected = activeTab === svc.id;
                const isAdminItem = svc.id === 'admin';
                const isEmergencyItem = svc.id === 'emergency';

                return (
                  <button
                    key={svc.id}
                    onClick={() => handleTabClick(svc.id)}
                    className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                      isSelected
                        ? isAdminItem
                          ? 'bg-amber-50 border-amber-300 text-slate-900'
                          : 'bg-teal-50 border-teal-300 text-slate-900'
                        : isAdminItem
                        ? 'bg-amber-50/60 border-amber-200 text-slate-900 hover:bg-amber-50'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isAdminItem
                            ? 'bg-amber-100 text-amber-700'
                            : isEmergencyItem
                            ? 'bg-red-50 text-red-600'
                            : isSelected
                            ? 'bg-teal-100 text-teal-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold truncate">{svc.label}</span>
                          {svc.badge && (
                            <span
                              className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md border ${
                                isEmergencyItem
                                  ? 'bg-red-50 text-red-600 border-red-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {svc.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{svc.desc}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                  </button>
                );
              })}

              {pendingSyncCount > 0 && (
                <p className="text-[11px] text-amber-700 text-center pt-2">
                  {pendingSyncCount} change{pendingSyncCount === 1 ? '' : 's'} waiting to sync
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
