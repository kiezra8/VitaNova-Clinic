import React, { useState, useEffect, useRef, useCallback } from 'react';
import { canCall } from '../../lib/staff';
import { useLang } from '../../lib/i18n';
import {
  Video,
  Phone,
  MessageSquare,
  Send,
  BadgeCheck,
  Star,
  Clock,
  Search,
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCheck,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Paperclip,
  Smile,
  MoreVertical,
  ArrowDown,
  Users,
  Mic,
  MicOff,
  Square,
  Trash2,
  Image as ImageIcon,
  Camera,
  X,
  Calendar,
  UserCheck,
  MapPin,
  Sparkles,
  Lock,
  CalendarPlus
} from 'lucide-react';
import { HealthcareWorker, HomeCareRequest } from '../../types';
import {
  sendMessage,
  fetchMessages,
  markMessagesAsRead,
  subscribeToMessages_v2,
  getConversationId,
  fetchCallLogs,
  fetchConversations,
  ChatMessage,
  CallLog
} from '../../lib/supabase';
import { hasContactInfo, maskContactInfo } from '../../lib/contactFilter';

interface ConsultationViewProps {
  clinicians: HealthcareWorker[];
  networkState: string;
  onQueueOfflineMessage: (clinicianId: string, messageText: string) => Promise<void>;
  onInitiatePayment: (clinician: HealthcareWorker) => void;
  activeCallClinician?: HealthcareWorker | null;
  callType?: 'video' | 'audio' | null;
  onEndCall?: () => void;
  onTriggerCall?: (clinician: HealthcareWorker, type: 'video' | 'audio') => void;
  /** Current user info for messaging */
  currentUserId?: string;
  currentUserName?: string;
  currentUserRole?: 'patient' | 'doctor';
  onRequestHomeCare?: (req: Omit<HomeCareRequest, 'id' | 'syncStatus'>) => Promise<void>;
  directChatClinician?: HealthcareWorker | null;
  defaultTab?: 'directory' | 'chats' | 'calls';
  onBook?: (worker: HealthcareWorker) => void;
  /** Returns true if the user may contact staff; otherwise asks them to sign in */
  onNeedAccount?: () => boolean;
}

const formatMessageTime = (dateStr: string) => {
  const d = new Date(dateStr);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const formatDateSeparator = (dateStr: string) => {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString([], { weekday: 'long' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatCallDuration = (sec: number) => {
  if (!sec) return '0:00';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

type ViewTab = 'directory' | 'calls' | 'chats';

interface ChatItem {
  id: string;
  name: string;
  avatar?: string;
  lastText: string;
  at: string;
  unread: number;
  missed?: boolean;
  worker?: HealthcareWorker;
}

const listTime = (iso: string, yesterday: string) => {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return yesterday;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

const initialsOf = (name: string) =>
  name
    .replace(/^(dr|rn|sr)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';

const Avatar: React.FC<{ name: string; src?: string; size?: string }> = ({ name, src, size = 'w-12 h-12' }) =>
  src ? (
    <img src={src} alt={name} className={`${size} rounded-full object-cover shrink-0 border border-slate-200`} />
  ) : (
    <div className={`${size} rounded-full shrink-0 bg-teal-600 text-white font-bold text-sm flex items-center justify-center`}>
      {initialsOf(name)}
    </div>
  );

// Everyday words → specialty words, so patients can search the way they talk
const SEARCH_SYNONYMS: [RegExp, string[]][] = [
  [/heart|cardi|blood pressure|hypertension|\bbp\b/, ['cardi', 'internal medicine']],
  [/child|kid|baby|infant|paed|ped/, ['paediatric', 'paediatrician', 'pediatric', 'child']],
  [/pregnan|birth|maternal|midwi|obstet|gyn|women|antenatal/, ['midwi', 'obstet', 'gyn', 'maternal']],
  [/skin|rash|derma|acne/, ['derma', 'skin']],
  [/mental|depress|stress|anxiety|psych|counsel/, ['psych', 'counsel', 'mental']],
  [/bone|joint|fracture|ortho|back pain/, ['ortho', 'bone', 'physio']],
  [/eye|vision|ophth/, ['ophth', 'eye']],
  [/\bears?\b|nose|throat|\bent\b/, ['ent specialist', 'otolaryng', 'ear, nose']],
  [/teeth|tooth|dent/, ['dentist', 'dental']],
  [/diabet|sugar|endocr/, ['diabet', 'endocr']],
  [/brain|nerve|neuro|seizure|epilep/, ['neuro']],
  [/lung|chest|breath|asthma|pulmo/, ['pulmo', 'chest', 'lung']],
  [/stomach|gut|digest|gastro|liver/, ['gastro', 'stomach']],
  [/cancer|tumou?r|onco/, ['onco', 'cancer']],
  [/kidney|urin|\buro/, ['urolog', 'kidney', 'nephro']],
  [/surg|operation/, ['surg']],
  [/general|gp|family|checkup|check-up/, ['general', 'family', 'gp', 'physician']],
  [/nurs|home care|bedside/, ['nurse', 'nursing', 'home care']],
  [/nann|carer|caregiver/, ['nann', 'carer']],
  [/physio|exercise|rehab/, ['physio']],
  [/food|diet|nutri|weight/, ['nutri', 'diet']]
];

const expandSearch = (q: string): string[] => {
  const terms = new Set<string>([q]);
  for (const [re, words] of SEARCH_SYNONYMS) if (re.test(q)) words.forEach((w) => terms.add(w));
  return [...terms];
};

export const ConsultationView: React.FC<ConsultationViewProps> = ({
  clinicians,
  networkState,
  onQueueOfflineMessage,
  onInitiatePayment,
  onTriggerCall,
  currentUserId = 'pat_sarah_001',
  currentUserName = 'Sarah Namubiru',
  currentUserRole = 'patient',
  onRequestHomeCare,
  directChatClinician = null,
  defaultTab = 'directory',
  onBook,
  onNeedAccount
}) => {
  const { t } = useLang();
  const [viewTab, setViewTab] = useState<ViewTab>(directChatClinician ? 'chats' : defaultTab);
  const [selectedClinician, setSelectedClinician] = useState<HealthcareWorker | null>(directChatClinician);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [chatItems, setChatItems] = useState<ChatItem[]>([]);
  const [callLogs, setCallLogs] = useState<CallLog[]>([]);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [lastMessages, setLastMessages] = useState<Record<string, { text: string; time: string }>>({});

  // Doctor's Talked Customers state
  const [talkedCustomers, setTalkedCustomers] = useState<Array<{
    id: string;
    name: string;
    avatar: string;
    lastMessage?: string;
    lastTime?: string;
  }>>([]);

  // Booking Modal State for Nurses, Midwives & Physiotherapists
  const [selectedWorkerForBooking, setSelectedWorkerForBooking] = useState<HealthcareWorker | null>(null);
  const [bookingDate, setBookingDate] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split('T')[0];
  });
  const [bookingAddress, setBookingAddress] = useState<string>('Plot 14, Ntinda-Nakawa Road, Kampala');
  const [bookingNotes, setBookingNotes] = useState<string>('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState<boolean>(false);
  const [bookingSuccessMsg, setBookingSuccessMsg] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Voice note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [contactWarning, setContactWarning] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string>('');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Group clinicians into Doctors on Call vs Allied Health Staff
  const doctorsOnCall = clinicians.filter(
    (c) => c.profession?.toLowerCase() === 'doctor' || !c.profession
  );

  const alliedWorkers = clinicians.filter(
    (c) => c.profession?.toLowerCase() !== 'doctor' && !!c.profession
  );

  // Listen to external direct chat selection
  useEffect(() => {
    if (directChatClinician) {
      setSelectedClinician(directChatClinician);
      setViewTab('chats');
    }
  }, [directChatClinician]);

  // Scroll to bottom of chat
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  }, []);

  // Load messages when clinician/customer selected
  useEffect(() => {
    if (!selectedClinician) return;

    const conversationId = getConversationId(currentUserId, selectedClinician.id);

    // Fetch existing messages
    fetchMessages(conversationId).then((msgs) => {
      setMessages(msgs);
      setTimeout(() => scrollToBottom('instant'), 100);
    });

    // Mark as read
    markMessagesAsRead(conversationId, currentUserId).catch(() => {});

    // Subscribe to new messages in real-time
    const unsub = subscribeToMessages_v2(conversationId, (newMsg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === newMsg.id)) return prev;
        return [...prev, newMsg];
      });
      setTimeout(() => scrollToBottom(), 100);
      if (newMsg.recipientId === currentUserId) {
        markMessagesAsRead(conversationId, currentUserId).catch(() => {});
      }
    });

    return () => unsub();
  }, [selectedClinician, currentUserId, scrollToBottom]);

  // ── WhatsApp-style chat list: everyone this user has texted or called, newest first ──
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const map = new Map<string, ChatItem>();
      const upsert = (id: string, name: string | undefined, text: string, at: string, unread = 0, missed = false) => {
        if (!id || id === currentUserId) return;
        const cur = map.get(id);
        const goodName = (n?: string) => !!n && n !== 'Patient';
        if (!cur) {
          map.set(id, { id, name: name || 'Patient', lastText: text, at, unread, missed });
          return;
        }
        if (new Date(at).getTime() > new Date(cur.at).getTime()) {
          cur.lastText = text;
          cur.missed = missed;
          cur.at = at;
        }
        if (!goodName(cur.name) && goodName(name)) cur.name = name!;
        cur.unread += unread;
      };

      const [convs, calls] = await Promise.all([
        fetchConversations(currentUserId).catch(() => []),
        fetchCallLogs(currentUserId, 300).catch(() => [] as CallLog[])
      ]);
      for (const c of convs) {
        const m = c.lastMessage;
        const theirName = m.senderId !== currentUserId ? m.senderName : undefined;
        const text = m.messageType === 'voice' ? t('cd.voiceMessage') : maskContactInfo(m.content);
        upsert(c.otherPartyId, theirName, (m.senderId === currentUserId ? `${t('cd.you')}: ` : '') + text, m.createdAt, c.unreadCount);
      }
      for (const cl of calls) {
        const outgoing = cl.callerId === currentUserId;
        const otherId = outgoing ? cl.calleeId : cl.callerId;
        const otherName = outgoing ? cl.calleeName : cl.callerName;
        const missed = cl.status === 'missed' || cl.status === 'declined';
        const voice = cl.callType === 'audio';
        const label = missed
          ? t(voice ? 'cd.missedVoice' : 'cd.missedVideo')
          : outgoing
          ? t(voice ? 'cd.outgoingVoice' : 'cd.outgoingVideo')
          : t(voice ? 'cd.incomingVoice' : 'cd.incomingVideo');
        upsert(otherId, otherName, label, cl.startedAt, 0, missed);
      }

      const list = Array.from(map.values()).map((it) => {
        const worker = clinicians.find((c) => c.id === it.id);
        return worker ? { ...it, name: worker.name, avatar: worker.avatar, worker } : it;
      });
      list.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
      if (!cancelled) setChatItems(list);
    };
    load();
    const timer = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [currentUserId, clinicians, selectedClinician, t]);

  // Handle scroll to detect if user scrolled up
  const handleChatScroll = () => {
    if (!chatContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatContainerRef.current;
    setShowScrollDown(scrollHeight - scrollTop - clientHeight > 120);
  };

  // Send message
  const handleSendMessage = async (e: React.FormEvent) => {
    if (onNeedAccount && !onNeedAccount()) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    if (!chatDraft.trim() || !selectedClinician) return;
    if (hasContactInfo(chatDraft)) {
      setContactWarning(true);
      return;
    }

    setIsSending(true);
    const text = chatDraft.trim();
    setChatDraft('');

    try {
      const sent = await sendMessage({
        senderId: currentUserId,
        senderRole: currentUserRole,
        senderName: currentUserName,
        recipientId: selectedClinician.id,
        content: text
      });

      if (sent) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === sent.id)) return prev;
          return [...prev, sent];
        });
        setTimeout(() => scrollToBottom(), 100);
      } else if (networkState === 'offline') {
        await onQueueOfflineMessage(selectedClinician.id, text);
        setMessages((prev) => [
          ...prev,
          {
            id: 'local_' + Date.now(),
            conversationId: getConversationId(currentUserId, selectedClinician.id),
            senderId: currentUserId,
            senderRole: currentUserRole,
            senderName: currentUserName,
            recipientId: selectedClinician.id,
            messageType: 'text',
            content: text,
            isRead: false,
            isDelivered: false,
            isStarred: false,
            createdAt: new Date().toISOString()
          }
        ]);
        setTimeout(() => scrollToBottom(), 100);
      }
    } catch (err) {
      console.warn('[WonaHealth] Send message error:', err);
    } finally {
      setIsSending(false);
      inputRef.current?.focus();
    }
  };

  // Start call
  const handleStartCall = (clinician: HealthcareWorker, type: 'video' | 'audio') => {
    if (onTriggerCall) {
      onTriggerCall(clinician, type);
    }
  };

  // ── Voice Note Recording ─────────────────────────────────────────────────
  const handleStartRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const mr = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType });
        setAudioBlob(blob);
        const url = URL.createObjectURL(blob);
        setAudioPreviewUrl(url);
        setIsRecording(false);
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        setRecordingSeconds(0);
      };
      mr.start();
      setIsRecording(true);
      setAudioBlob(null);
      setAudioPreviewUrl('');
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } catch (err) {
      console.warn('[WonaHealth] Mic access denied:', err);
      alert(t('cd.micNeeded'));
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
  };

  const handleCancelVoiceNote = () => {
    handleStopRecording();
    setAudioBlob(null);
    setAudioPreviewUrl('');
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleSendVoiceNote = async () => {
    if (!audioBlob || !selectedClinician) return;
    setIsSending(true);
    try {
      const reader = new FileReader();
      const dataUrl: string = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(audioBlob);
      });

      const sent = await sendMessage({
        senderId: currentUserId,
        senderRole: currentUserRole,
        senderName: currentUserName,
        recipientId: selectedClinician.id,
        content: 'Voice note',
        messageType: 'voice',
        mediaUrl: dataUrl,
        mediaMimeType: audioBlob.type || 'audio/webm'
      });

      if (sent) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === sent.id)) return prev;
          return [...prev, sent];
        });
        setTimeout(() => scrollToBottom(), 100);
      }
    } catch (err) {
      console.warn('[WonaHealth] Send voice note error:', err);
    } finally {
      setIsSending(false);
      setAudioBlob(null);
      setAudioPreviewUrl('');
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  // Booking submit for allied workers
  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkerForBooking) return;
    setIsSubmittingBooking(true);
    try {
      if (onRequestHomeCare) {
        await onRequestHomeCare({
          patientId: currentUserId || 'pat_sarah_001',
          patientName: currentUserName || 'Sarah Namubiru',
          serviceType:
            selectedWorkerForBooking.profession === 'Physiotherapist'
              ? 'Physiotherapy'
              : selectedWorkerForBooking.profession === 'Midwife'
              ? 'Midwifery'
              : 'Nursing',
          address: bookingAddress,
          scheduledDate: bookingDate,
          status: 'confirmed',
          clinicalNotes: bookingNotes || `Booked appointment with ${selectedWorkerForBooking.name} (${selectedWorkerForBooking.profession})`,
          assignedWorkerId: selectedWorkerForBooking.id,
          assignedWorkerName: selectedWorkerForBooking.name,
          assignedWorkerAvatar: selectedWorkerForBooking.avatar
        });
      }
      setBookingSuccessMsg(`Appointment booked with ${selectedWorkerForBooking.name}!`);
      setTimeout(() => setBookingSuccessMsg(null), 4000);
      setSelectedWorkerForBooking(null);
      setBookingNotes('');
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  // Filter clinicians by search
  const filteredClinicians = clinicians.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.specialty.toLowerCase().includes(q) ||
      c.profession.toLowerCase().includes(q)
    );
  });

  const getDateKey = (dateStr: string) => new Date(dateStr).toDateString();

  const isStaff = currentUserRole === 'doctor';
  const openChatWith = (item: ChatItem) => {
    if (onNeedAccount && !onNeedAccount()) return;
    setSelectedClinician(
      item.worker || {
        id: item.id,
        name: item.name,
        avatar: '',
        profession: 'Doctor' as any,
        specialty: '',
        experienceYears: 0,
        verified: true,
        available: true,
        feeUGX: 0,
        bio: '',
        languages: [],
        rating: 5,
        reviewCount: 0
      }
    );
    setChatItems((prev) => prev.map((c) => (c.id === item.id ? { ...c, unread: 0 } : c)));
  };

  const isGeneral = (d: HealthcareWorker) => /general|family|gp\b|physician|primary/i.test(d.specialty || '');
  const specialties = Array.from(new Set(doctorsOnCall.map((d) => d.specialty).filter(Boolean))).slice(0, 8);
  const q = searchQuery.trim().toLowerCase();
  // Searching looks through every health worker (doctors, nurses, midwives…), by name,
  // specialty, profession, conditions treated, and everyday words ("heart" finds cardiologists).
  const searchTerms = q ? expandSearch(q) : [];
  const doctorList = (q ? clinicians.filter((c) => c.verified !== false) : doctorsOnCall).filter((d) => {
    const hay = [d.name, d.specialty, d.profession, ...(d.conditionsTreated || [])].join(' ').toLowerCase();
    const matchesQ = !q || searchTerms.some((term) => hay.includes(term));
    const matchesF =
      specialtyFilter === 'all' || (specialtyFilter === 'general' ? isGeneral(d) : d.specialty === specialtyFilter);
    return matchesQ && matchesF;
  });
  const visibleChats = (isStaff ? chatItems : chatItems.filter((c) => !!c.worker)).filter(
    (c) => !isStaff || !q || c.name.toLowerCase().includes(q)
  );

  const chatRow = (item: ChatItem) => (
    <button
      key={item.id}
      onClick={() => openChatWith(item)}
      className="w-full flex items-center gap-3 px-1 py-3 text-left hover:bg-slate-50 rounded-xl transition-colors"
    >
      <Avatar name={item.name} src={item.avatar} />
      <div className="flex-1 min-w-0 border-b border-slate-100 pb-3 -mb-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[15px] font-semibold text-slate-900 truncate">{item.name}</span>
          <span className={`text-[11px] shrink-0 ${item.unread > 0 ? 'text-emerald-600 font-semibold' : 'text-slate-400'}`}>
            {listTime(item.at, t('cd.yesterday'))}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5">
          <p className={`text-[13px] truncate ${item.missed ? 'text-rose-600' : 'text-slate-500'}`}>
            {item.lastText}
          </p>
          {item.unread > 0 && (
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {item.unread}
            </span>
          )}
        </div>
      </div>
    </button>
  );

  return (
    <div className="space-y-5 pb-20 max-w-3xl bg-white min-h-screen text-slate-900">
      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={isStaff ? t('cd.searchChats') : t('cd.search')}
          className="w-full bg-slate-100 rounded-full pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
        />
      </div>

      {!isStaff && (
        <>
          {/* Specialty filter */}
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
            {[
              { id: 'all', label: t('cd.all') },
              { id: 'general', label: t('cd.general') },
              ...specialties.map((sp) => ({ id: sp, label: sp }))
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setSpecialtyFilter(f.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                  specialtyFilter === f.id
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Doctors */}
          <div>
            <h2 className="text-base font-bold text-slate-900 mb-2">{t('cd.doctors')}</h2>
            {doctorList.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">{t('cd.noDoctors')}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {doctorList.map((doc) => (
                  <div key={doc.id} className="flex items-center gap-3 py-3">
                    <Avatar name={doc.name} src={doc.avatar} size="w-14 h-14" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-semibold text-slate-900 truncate">{doc.name}</p>
                      <p className="text-xs text-slate-500 truncate">{doc.specialty}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          if (onNeedAccount && !onNeedAccount()) return;
                          setSelectedClinician(doc);
                        }}
                        className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-teal-700 flex items-center justify-center"
                        title={t('act.text')}
                      >
                        <MessageSquare className="w-[18px] h-[18px]" />
                      </button>
                      {canCall(doc) && (<>
                      <button
                        onClick={() => handleStartCall(doc, 'audio')}
                        className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-teal-700 flex items-center justify-center"
                        title={t('act.voice')}
                      >
                        <Phone className="w-[18px] h-[18px]" />
                      </button>
                      <button
                        onClick={() => handleStartCall(doc, 'video')}
                        className="w-10 h-10 rounded-full bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center"
                        title={t('act.video')}
                      >
                        <Video className="w-[18px] h-[18px]" />
                      </button>
                      </>)}
                      {onBook && (
                        <button
                          onClick={() => onBook(doc)}
                          className="w-10 h-10 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center"
                          title={t('ap.book')}
                          aria-label={t('ap.book')}
                        >
                          <CalendarPlus className="w-[18px] h-[18px]" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Chats */}
      <div>
        <h2 className="text-base font-bold text-slate-900 mb-1">{t('cd.chats')}</h2>
        {visibleChats.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">{t('cd.noChats')}</p>
        ) : (
          <div>{visibleChats.map(chatRow)}</div>
        )}
      </div>

      {/* Open chat (full screen, WhatsApp style) */}
      {selectedClinician && (
        <div className="fixed inset-0 z-[200] bg-white flex flex-col">
              <div className="flex-1 flex flex-col h-full">
                {/* Chat Header */}
                <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-slate-200">
                  <div className="flex items-center space-x-3 min-w-0">
                    <button
                      onClick={() => setSelectedClinician(null)}
                      className="p-1.5 -ml-1 rounded-lg hover:bg-slate-100 text-slate-600"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <Avatar name={selectedClinician.name} src={selectedClinician.avatar || undefined} size="w-10 h-10" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">{selectedClinician.name}</h3>
                      {selectedClinician.specialty && (
                        <p className="text-[11px] text-teal-600 font-semibold truncate">{selectedClinician.specialty}</p>
                      )}
                    </div>
                  </div>

                  <div className={`flex items-center space-x-1.5 ${clinicians.some((c) => c.id === selectedClinician.id) && canCall(selectedClinician) ? '' : 'hidden'}`}>
                    <button
                      onClick={() => handleStartCall(selectedClinician, 'video')}
                      className="p-2 rounded-xl bg-teal-500/10 hover:bg-teal-500 text-teal-700 hover:text-slate-950 transition-colors"
                      title={t('act.video')}
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleStartCall(selectedClinician, 'audio')}
                      className="p-2 rounded-xl bg-slate-50 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors"
                      title={t('act.voice')}
                    >
                      <Phone className="w-4 h-4 text-teal-600" />
                    </button>
                  </div>
                </div>

                {/* Messages Body */}
                <div
                  ref={chatContainerRef}
                  onScroll={handleChatScroll}
                  className="flex-1 overflow-y-auto p-4 space-y-3"
                >
                  {messages.length > 0 ? (
                    messages.map((msg) => {
                      const isMe = msg.senderId === currentUserId;
                      return (
                        <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} mb-2`}>
                          <div
                            className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 text-xs ${
                              isMe
                                ? 'bg-teal-600 text-white rounded-br-none shadow-sm'
                                : 'bg-white border border-slate-200 text-slate-800 rounded-bl-none shadow-sm'
                            }`}
                          >
                            {msg.messageType === 'voice' && msg.mediaUrl ? (
                              <div className="space-y-1.5 py-1 min-w-[200px] sm:min-w-[240px]">
                                <div className="flex items-center space-x-2 text-[11px] font-bold opacity-90">
                                  <Mic className="w-3.5 h-3.5" />
                                  <span>{t('cd.voiceMessage')}</span>
                                </div>
                                <audio
                                  controls
                                  src={msg.mediaUrl}
                                  className="w-full h-8 rounded-lg outline-none"
                                />
                              </div>
                            ) : (
                              <p className="leading-relaxed whitespace-pre-wrap">{maskContactInfo(msg.content)}</p>
                            )}
                            <span className="text-[9.5px] opacity-70 block text-right mt-1">
                              {formatMessageTime(msg.createdAt)}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-500 text-center">
                      <MessageSquare className="w-10 h-10 mb-2 opacity-30 text-teal-600" />
                      <p className="text-xs text-slate-500">{t('cd.noMessages')}</p>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Input form with Voice Note Support */}
                <div className="p-3 bg-white border-t border-slate-200">
                  {contactWarning && (
                    <p className="mb-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {t('cd.noContacts')}
                    </p>
                  )}
                  {isRecording ? (
                    /* Active Recording Bar */
                    <div className="flex items-center justify-between bg-rose-500/10 border border-rose-500/30 rounded-2xl p-2.5 animate-pulse">
                      <div className="flex items-center space-x-2.5 text-rose-600 font-bold text-xs pl-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                        <span>{t('cd.recording')}</span>
                        <span className="font-mono text-slate-900 text-xs">
                          0:{recordingSeconds < 10 ? '0' : ''}{recordingSeconds}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={handleCancelVoiceNote}
                          className="p-2 rounded-xl bg-slate-50 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors"
                          title={t('common.cancel')}
                        >
                          <Trash2 className="w-4 h-4 text-rose-600" />
                        </button>
                        <button
                          type="button"
                          onClick={handleStopRecording}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-colors"
                          title={t('cd.done')}
                        >
                          <Square className="w-3.5 h-3.5 fill-white" />
                          <span>{t('cd.done')}</span>
                        </button>
                      </div>
                    </div>
                  ) : audioPreviewUrl ? (
                    /* Recorded Audio Preview Bar */
                    <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-2xl p-2">
                      <button
                        type="button"
                        onClick={handleCancelVoiceNote}
                        className="p-2 rounded-xl hover:bg-slate-750 text-slate-500 hover:text-rose-700 transition-colors"
                        title={t('common.delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <audio controls src={audioPreviewUrl} className="flex-1 h-8 rounded-lg" />
                      <button
                        type="button"
                        onClick={handleSendVoiceNote}
                        disabled={isSending}
                        className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 active:scale-95 text-slate-950 font-black text-xs flex items-center space-x-1.5 transition-all shadow-md shadow-teal-500/20"
                        title={t('cd.send')}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{t('cd.send')}</span>
                      </button>
                    </div>
                  ) : (
                    /* Standard text input + Voice note record button */
                    <form onSubmit={handleSendMessage} className="flex items-center space-x-2">
                      <input
                        ref={inputRef}
                        type="text"
                        value={chatDraft}
                        onChange={(e) => {
                          setChatDraft(e.target.value);
                          setContactWarning(false);
                        }}
                        placeholder={t('cd.message')}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-teal-500"
                      />
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-200 text-teal-600 hover:text-teal-700 border border-slate-200 transition-all"
                        title={t('cd.record')}
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                      <button
                        type="submit"
                        disabled={isSending || !chatDraft.trim()}
                        className="p-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-bold transition-all shadow-sm"
                        title={t('cd.send')}
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  )}
                </div>
              </div>
        </div>
      )}

      {/* ── Booking Modal for Nurses, Midwives & Physiotherapists ── */}
      {selectedWorkerForBooking && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-3">
                <img
                  src={selectedWorkerForBooking.avatar}
                  alt={selectedWorkerForBooking.name}
                  className="w-12 h-12 rounded-2xl object-cover border border-slate-200"
                />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">{selectedWorkerForBooking.name}</h3>
                  <span className="inline-block text-[11px] font-bold text-teal-700 bg-teal-500/20 px-2 py-0.5 rounded-full border border-teal-500/30">
                    {selectedWorkerForBooking.profession}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedWorkerForBooking(null)}
                className="text-slate-500 hover:text-slate-900 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1 flex items-center space-x-1">
                  <Calendar className="w-3.5 h-3.5 text-teal-600" />
                  <span>Preferred Date</span>
                </label>
                <input
                  type="date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1 flex items-center space-x-1">
                  <MapPin className="w-3.5 h-3.5 text-teal-600" />
                  <span>Home Visit Address (Kampala / Wakiso)</span>
                </label>
                <input
                  type="text"
                  value={bookingAddress}
                  onChange={(e) => setBookingAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-teal-500 font-medium"
                  placeholder="Plot 14, Ntinda-Nakawa Road"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1 flex items-center space-x-1">
                  <Clock className="w-3.5 h-3.5 text-teal-600" />
                  <span>Care Notes / Reason for Visit</span>
                </label>
                <textarea
                  rows={3}
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:border-teal-500 font-medium resize-none"
                  placeholder="Describe needed care: e.g. Postpartum counseling, wound dressing, or mobility rehab."
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setSelectedWorkerForBooking(null)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-500 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingBooking}
                  className="px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 active:scale-95 text-slate-950 font-bold shadow-md shadow-teal-500/20 flex items-center space-x-1.5"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{isSubmittingBooking ? 'Booking...' : 'Confirm Appointment'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConsultationView;
