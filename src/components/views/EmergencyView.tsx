import React from 'react';
import { PhoneCall, MapPin, ShieldAlert } from 'lucide-react';
import { useLang } from '../../lib/i18n';

interface EmergencyViewProps {
  networkState?: string;
  nextOfKinName?: string;
  nextOfKinPhone?: string;
}

export const EmergencyView: React.FC<EmergencyViewProps> = ({ nextOfKinName, nextOfKinPhone }) => {
  const { t } = useLang();
  const kinPhone = (nextOfKinPhone || '').replace(/\s+/g, '');

  const shareLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude, longitude } = pos.coords;
      const link = `https://maps.google.com/?q=${latitude},${longitude}`;
      const text = `Emergency. I need help. My location: ${link}`;
      if ((navigator as any).share) {
        (navigator as any).share({ text }).catch(() => {});
      } else {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
      }
    });
  };

  const btn = 'w-full p-4 rounded-2xl font-bold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition-transform';

  return (
    <div className="max-w-md mx-auto space-y-4 pb-24 text-slate-900">
      <div className="flex items-center gap-2">
        <ShieldAlert className="w-6 h-6 text-red-600" />
        <h1 className="text-xl font-bold">{t('em.title')}</h1>
      </div>

      <a href="tel:999" className={`${btn} bg-red-600 hover:bg-red-700 text-white`}>
        <PhoneCall className="w-5 h-5" />
        {t('em.call999')}
      </a>

      <a href="tel:112" className={`${btn} bg-white border-2 border-red-600 text-red-700`}>
        <PhoneCall className="w-5 h-5" />
        {t('em.call112')}
      </a>

      {kinPhone && (
        <a href={`tel:${kinPhone}`} className={`${btn} bg-white border border-slate-200 text-slate-800`}>
          <PhoneCall className="w-5 h-5 text-teal-600" />
          {t('em.callKin', { name: nextOfKinName || t('em.nextOfKin') })}
        </a>
      )}

      <button onClick={shareLocation} className={`${btn} bg-white border border-slate-200 text-slate-800`}>
        <MapPin className="w-5 h-5 text-teal-600" />
        {t('em.share')}
      </button>
    </div>
  );
};
