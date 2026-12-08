import React, { useState } from 'react';
import { useLang, TKey } from '../../lib/i18n';
import {
  Home,
  UserCheck,
  FileText,
  Watch,
  Building2,
  Menu,
  X,
  ChevronRight,
  User,
  LogOut,
  Stethoscope,
  UserPlus,
  Trash2,
  MessageCircle,
  Shield,
  CalendarDays,
  Moon
} from 'lucide-react';
import { useTheme } from '../../lib/theme';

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
  | 'admin'
  | 'appointments';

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
  onPatientDeleteAccount?: () => void | Promise<void>;
}

// Signed-in doctors, health workers and the admin get "Chat" instead of "Call Doctor"
const buildMainTabs = (isStaff: boolean, t: (k: TKey) => string): { id: NavTab; label: string; icon: any }[] => [
  { id: 'home', label: t('nav.home'), icon: Home },
  isStaff
    ? { id: 'consultation', label: t('nav.chat'), icon: MessageCircle }
    : { id: 'consultation', label: t('nav.callDoctor'), icon: UserCheck },
  { id: 'family', label: t('nav.nearby'), icon: Building2 },
  { id: 'watch', label: t('nav.watch'), icon: Watch }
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
  onPatientLogout,
  onPatientDeleteAccount
}) => {
  const { t } = useLang();
  const { theme, setTheme } = useTheme();
  const [isMoreOpen, setIsMoreOpen] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const handleTabClick = (tab: NavTab) => {
    onSelectTab(tab);
    setIsMoreOpen(false);
  };

  const openAuth = (role: 'patient' | 'doctor', action: 'signin' | 'signup' = 'signin') => {
    setIsMoreOpen(false);
    onOpenAuthModal?.(role, action);
  };

  const closeMore = () => {
    setIsMoreOpen(false);
    setConfirmDelete(false);
  };

  const mainTabs = buildMainTabs(isDoctorLoggedIn || isAdmin, t);
  const mainIds = mainTabs.map((t) => t.id);
  const isMoreActive = !mainIds.includes(activeTab);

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
              <span>{t('nav.more')}</span>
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
            <span className="text-[10px] font-medium">{t('nav.more')}</span>
          </button>
        </div>
      </div>

      {/* ── "MORE" SHEET (bottom sheet on phones, side panel on desktop) ── */}
      {isMoreOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200 flex flex-col justify-end md:flex-row md:justify-end"
          onClick={closeMore}
        >
          <div
            className="bg-white rounded-t-3xl md:rounded-none md:rounded-l-3xl max-h-[85vh] md:max-h-none md:h-full md:w-[400px] flex flex-col shadow-2xl animate-in slide-in-from-bottom md:slide-in-from-right duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Header */}
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/logo-emblem.png" alt="" className="w-8 h-8 object-contain" />
                <h3 className="text-base font-extrabold text-slate-900">{t('nav.more')}</h3>
              </div>
              <button
                onClick={closeMore}
                className="p-1.5 rounded-xl bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200"
                aria-label={t('common.close')}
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
                      <p className="text-sm font-bold text-slate-900 truncate">{loggedInDoctorName || t('acc.doctor')}</p>
                      <p className="text-[11px] text-emerald-700">{t('acc.signedInDoctor')}</p>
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
                    {t('acc.signOut')}
                  </button>
                </div>
              ) : isPatientLoggedIn ? (
                <div className="p-3 rounded-2xl border border-teal-200 bg-teal-50 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{currentPatientName || t('auth.patient')}</p>
                      <p className="text-[11px] text-teal-700">{t('acc.signedIn')}</p>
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
                    {t('acc.signOut')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => openAuth('patient', 'signin')}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
                  >
                    <User className="w-4 h-4" />
                    {t('acc.signIn')}
                  </button>
                  <button
                    onClick={() => openAuth('patient', 'signup')}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold border border-slate-200"
                  >
                    <UserPlus className="w-4 h-4" />
                    {t('acc.signUp')}
                  </button>
                </div>
              )}

              <div className="pt-2" />

              {/* Appointments */}
              <button
                onClick={() => {
                  handleTabClick('appointments');
                  setConfirmDelete(false);
                }}
                className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                  activeTab === 'appointments'
                    ? 'bg-teal-50 border-teal-300'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-600">
                    <CalendarDays className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-bold text-slate-900">{t('ap.title')}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
              </button>

              {/* Medical Records */}
              <button
                onClick={() => {
                  handleTabClick('records');
                  setConfirmDelete(false);
                }}
                className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                  activeTab === 'records'
                    ? 'bg-teal-50 border-teal-300'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-600">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-bold text-slate-900">{t('acc.records')}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
              </button>

              {/* Admin dashboard (admin only) */}
              {isAdmin && (
                <button
                  onClick={() => handleTabClick('admin')}
                  className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${
                    activeTab === 'admin'
                      ? 'bg-teal-50 border-teal-300'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-600">
                      <Shield className="w-5 h-5" />
                    </div>
                    <span className="text-sm font-bold text-slate-900">{t('acc.admin')}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                </button>
              )}

              {/* Dark mode */}
              <button
                type="button"
                role="switch"
                aria-checked={theme === 'dark'}
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="w-full p-3 rounded-2xl border bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-left flex items-center justify-between transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-100 text-slate-600">
                    <Moon className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-bold text-slate-900">{t('acc.darkMode')}</span>
                </div>
                <span
                  className={`relative w-11 h-6 rounded-full shrink-0 ml-2 transition-colors ${
                    theme === 'dark' ? 'bg-teal-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-[#fff] shadow transition-transform ${
                      theme === 'dark' ? 'translate-x-5' : ''
                    }`}
                  />
                </span>
              </button>

              {/* Delete account (signed-in patients) */}
              {isPatientLoggedIn && !isDoctorLoggedIn && onPatientDeleteAccount && (
                confirmDelete ? (
                  <div className="p-3 rounded-2xl border border-red-200 bg-red-50 space-y-2.5">
                    <p className="text-sm font-bold text-red-700">{t('acc.deleteTitle')}</p>
                    <p className="text-[12px] text-red-700/90">
                      {t('acc.deleteText')}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => setConfirmDelete(false)}
                        className="py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-semibold"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        onClick={async () => {
                          await onPatientDeleteAccount();
                          closeMore();
                        }}
                        className="py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold"
                      >
                        {t('common.delete')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(true)}
                    className="w-full p-3 rounded-2xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-left flex items-center gap-3 transition-all"
                  >
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-red-50 text-red-600">
                      <Trash2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-red-600">{t('acc.delete')}</span>
                    </div>
                  </button>
                )
              )}

            </div>
          </div>
        </div>
      )}
    </>
  );
};
