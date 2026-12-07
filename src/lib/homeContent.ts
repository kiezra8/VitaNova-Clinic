import { supabase } from './supabase';

// Home page carousel and service cards. The admin can change the pictures and words;
// changes are stored as one JSON file in Supabase Storage so every device sees them.

export interface HomeSlide {
  id: string;
  label: string;
  subtitle: string;
  image: string;
  focus?: string;
}

export interface HomeService {
  id: string;
  title: string;
  image: string;
}

export interface HomeContent {
  slides: HomeSlide[];
  services: HomeService[];
}

export const DEFAULT_SLIDES: HomeSlide[] = [
  {
    id: 'call-doctor',
    focus: 'center 30%',
    label: 'Call a Doctor 24/7',
    subtitle: 'Video or voice call a verified doctor anytime, from anywhere.',
    image: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=1400&q=90'
  },
  {
    id: 'nearby-clinics',
    focus: 'center 45%',
    label: 'Nearby Clinics, Open 24/7',
    subtitle: 'Find the closest clinic and get directions in seconds.',
    image: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1400&q=90'
  },
  {
    id: 'bedside-care',
    focus: 'center 25%',
    label: 'Bedside Nurses & Nannies',
    subtitle: 'Trusted carers at home for your loved ones, day or night.',
    image: 'https://images.unsplash.com/photo-1576765608535-5f04d1e3f289?auto=format&fit=crop&w=1400&q=90'
  },
  {
    id: 'care-watch',
    focus: 'center 45%',
    label: 'Care Watch: Monitor Your Health',
    subtitle: 'Keep track of your heart rate, blood pressure and more, all in one place.',
    image: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=1400&q=90'
  },
  {
    id: 'about-app',
    focus: 'center 60%',
    label: 'Your Clinic in Your Pocket',
    subtitle: 'Call doctors, book home care, find clinics and keep your medical records, all in one app.',
    image: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?auto=format&fit=crop&w=1400&q=90'
  }
];

export const DEFAULT_SERVICES: HomeService[] = [
  {
    id: 'consultation',
    title: 'Call Doctor',
    image: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=600&h=450&q=80'
  },
  {
    id: 'homecare',
    title: 'Bedside Nurses & Nannies',
    image: 'https://images.unsplash.com/photo-1576765608535-5f04d1e3f289?auto=format&fit=crop&w=600&h=450&q=80'
  },
  {
    id: 'family',
    title: 'Nearby Clinics',
    image: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=600&h=450&q=80'
  },
  {
    id: 'watch',
    title: 'Care Watch',
    image: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=600&h=450&q=80'
  }
];

const BUCKET = 'vitanova-assets';
const CONTENT_PATH = 'site/home.json';
const CACHE_KEY = 'vitanova_home_content';

const merge = <T extends { id: string }>(defaults: T[], saved?: Partial<T>[]): T[] =>
  defaults.map((d) => ({ ...d, ...(saved?.find((s) => s.id === d.id) || {}) }));

export const withDefaults = (saved?: Partial<HomeContent> | null): HomeContent => ({
  slides: merge(DEFAULT_SLIDES, saved?.slides),
  services: merge(DEFAULT_SERVICES, saved?.services)
});

export const getCachedHomeContent = (): HomeContent => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return withDefaults(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  return withDefaults(null);
};

export const fetchHomeContent = async (): Promise<HomeContent> => {
  try {
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(CONTENT_PATH);
    const res = await fetch(`${data.publicUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      localStorage.setItem(CACHE_KEY, JSON.stringify(json));
      return withDefaults(json);
    }
  } catch {
    /* offline or not saved yet */
  }
  return getCachedHomeContent();
};

export const saveHomeContent = async (content: HomeContent): Promise<string | null> => {
  const blob = new Blob([JSON.stringify(content)], { type: 'application/json' });
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(CONTENT_PATH, blob, { upsert: true, contentType: 'application/json', cacheControl: '0' });
  if (error) return error.message;
  localStorage.setItem(CACHE_KEY, JSON.stringify(content));
  window.dispatchEvent(new Event('vitanova-home-content'));
  return null;
};

/** Upload a picture and return its public link */
export const uploadSiteImage = async (file: File): Promise<{ url: string | null; error: string | null }> => {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `site/img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'image/jpeg' });
  if (error) return { url: null, error: error.message };
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return { url: data.publicUrl, error: null };
};
