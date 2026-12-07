import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw } from 'lucide-react';
import {
  HomeContent,
  DEFAULT_SLIDES,
  DEFAULT_SERVICES,
  fetchHomeContent,
  getCachedHomeContent,
  saveHomeContent,
  uploadSiteImage
} from '../../lib/homeContent';
import { useLang } from '../../lib/i18n';

interface Props {
  onResult: (kind: 'ok' | 'error', text: string) => void;
}

const MAX_BYTES = 8 * 1024 * 1024;

export const AdminHomeEditor: React.FC<Props> = ({ onResult }) => {
  const { t } = useLang();
  const [content, setContent] = useState<HomeContent>(getCachedHomeContent);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<{ kind: 'slide' | 'service'; id: string } | null>(null);

  useEffect(() => {
    fetchHomeContent().then(setContent);
  }, []);

  const persist = async (next: HomeContent, okText: string) => {
    setSaving(true);
    const err = await saveHomeContent(next);
    setSaving(false);
    if (err) onResult('error', `${t('adm.couldNotSave')}: ${err}`);
    else onResult('ok', okText);
  };

  const pickPhoto = (kind: 'slide' | 'service', id: string) => {
    target.current = { kind, id };
    fileRef.current?.click();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const tg = target.current;
    if (!file || !tg) return;
    if (!file.type.startsWith('image/')) return onResult('error', t('adm.choosePicture'));
    if (file.size > MAX_BYTES) return onResult('error', t('adm.tooBig'));
    setBusyId(tg.id);
    const { url, error } = await uploadSiteImage(file);
    setBusyId(null);
    if (!url) return onResult('error', `${t('adm.uploadFailed')}: ${error}`);
    const next: HomeContent =
      tg.kind === 'slide'
        ? { ...content, slides: content.slides.map((s) => (s.id === tg.id ? { ...s, image: url } : s)) }
        : { ...content, services: content.services.map((s) => (s.id === tg.id ? { ...s, image: url } : s)) };
    setContent(next);
    await persist(next, t('adm.pictureChanged'));
  };

  const setSlideText = (id: string, field: 'label' | 'subtitle', value: string) =>
    setContent((c) => ({ ...c, slides: c.slides.map((s) => (s.id === id ? { ...s, [field]: value } : s)) }));
  const setServiceTitle = (id: string, value: string) =>
    setContent((c) => ({ ...c, services: c.services.map((s) => (s.id === id ? { ...s, title: value } : s)) }));

  const resetOne = (kind: 'slide' | 'service', id: string) => {
    const next: HomeContent =
      kind === 'slide'
        ? { ...content, slides: content.slides.map((s) => (s.id === id ? DEFAULT_SLIDES.find((d) => d.id === id) || s : s)) }
        : { ...content, services: content.services.map((s) => (s.id === id ? DEFAULT_SERVICES.find((d) => d.id === id) || s : s)) };
    setContent(next);
    persist(next, t('adm.restored'));
  };

  const input = 'w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/40';

  const PhotoBox: React.FC<{ src: string; id: string; kind: 'slide' | 'service'; wide?: boolean }> = ({ src, id, kind, wide }) => (
    <button
      type="button"
      onClick={() => pickPhoto(kind, id)}
      className={`relative shrink-0 rounded-xl overflow-hidden border border-emerald-500 bg-slate-100 ${wide ? 'w-24 h-[84px]' : 'w-20 h-14'}`}
    >
      <img src={src} alt="" className="w-full h-full object-cover" />
      <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
        {busyId === id ? <span className="text-xs font-semibold">{t('adm.uploading')}</span> : <Camera className="w-5 h-5" />}
      </span>
    </button>
  );

  return (
    <div className="space-y-6">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />

      <section className="space-y-3">
        <h2 className="font-semibold">{t('adm.carousel')}</h2>
        {content.slides.map((s) => (
          <div key={s.id} className="flex gap-3 items-start">
            <PhotoBox src={s.image} id={s.id} kind="slide" wide />
            <div className="flex-1 min-w-0 space-y-1.5">
              <input value={s.label} onChange={(e) => setSlideText(s.id, 'label', e.target.value)} className={`${input} font-semibold text-xs`} />
              <textarea rows={3} value={s.subtitle} onChange={(e) => setSlideText(s.id, 'subtitle', e.target.value)} className={`${input} resize-none text-xs`} />
            </div>
            <button type="button" onClick={() => resetOne('slide', s.id)} className="p-2 text-slate-400 hover:text-slate-700" title={t('adm.restore')}>
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">{t('adm.serviceCards')}</h2>
        {content.services.map((s) => (
          <div key={s.id} className="flex gap-3 items-center">
            <PhotoBox src={s.image} id={s.id} kind="service" />
            <input value={s.title} onChange={(e) => setServiceTitle(s.id, e.target.value)} className={`${input} flex-1 font-semibold`} />
            <button type="button" onClick={() => resetOne('service', s.id)} className="p-2 text-slate-400 hover:text-slate-700" title={t('adm.restore')}>
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ))}
      </section>

      <button
        type="button"
        disabled={saving}
        onClick={() => persist(content, t('adm.homeSaved'))}
        className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold"
      >
        {saving ? t('common.saving') : t('adm.saveText')}
      </button>
    </div>
  );
};
