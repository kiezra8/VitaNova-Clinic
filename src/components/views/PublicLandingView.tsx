import React from 'react';
import { PhoneCall, Building2, HeartPulse, Watch, FileText, ChevronRight } from 'lucide-react';

interface PublicLandingProps {
  onGetStarted: () => void;
  onSelectDoctor: () => void;
  onExplorePlans?: () => void;
  onEmergencyClick?: () => void;
  onNavigate?: (tab: string) => void;
}

export const PublicLandingView: React.FC<PublicLandingProps> = ({ onGetStarted, onSelectDoctor, onNavigate }) => {
  const items = [
    { icon: PhoneCall, title: 'Call Doctor', text: 'Video, voice or chat with a doctor.', go: onSelectDoctor },
    { icon: Building2, title: 'Nearby Clinics', text: 'Find a clinic and get directions.', go: () => onNavigate?.('family') },
    { icon: HeartPulse, title: 'Home Care', text: 'Nurses and carers at home.', go: () => onNavigate?.('homecare') },
    { icon: Watch, title: 'Care Watch', text: 'Connect your watch and save readings.', go: () => onNavigate?.('watch') },
    { icon: FileText, title: 'Medical Records', text: 'Keep your results and reports.', go: () => onNavigate?.('records') }
  ];

  return (
    <div className="max-w-xl mx-auto space-y-5 pb-24 text-slate-900">
      <h1 className="text-xl font-bold">What you can do</h1>

      <div className="divide-y divide-slate-100 border border-emerald-500 rounded-2xl overflow-hidden">
        {items.map(({ icon: Icon, title, text, go }) => (
          <button key={title} onClick={go} className="w-full flex items-center gap-3 p-4 text-left hover:bg-slate-50">
            <div className="w-10 h-10 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-slate-500">{text}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
        ))}
      </div>

      <button onClick={onGetStarted} className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold">
        Get started
      </button>
    </div>
  );
};
