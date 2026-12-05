import { createClient, SupabaseClient } from '@supabase/supabase-js';

const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// Detect if an external remote Supabase project is configured with valid non-placeholder keys
export const hasRemoteSupabase = Boolean(
  envUrl &&
  envKey &&
  !envUrl.includes('your-project') &&
  !envKey.includes('your-anon')
);

export const supabaseUrl: string = hasRemoteSupabase ? envUrl : '';
export const supabaseAnonKey: string = hasRemoteSupabase ? envKey : '';

export const isSupabaseConfigured: boolean = hasRemoteSupabase;

// Keep browser auth tokens scoped to the current tab instead of long-lived localStorage.
const authStorage = (() => {
  if (typeof window === 'undefined') {
    const memory = new Map<string, string>();
    return {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, value); },
      removeItem: (key: string) => { memory.delete(key); },
    };
  }

  try {
    // Remove the legacy persistent Supabase session once; users will sign in again.
    const projectRef = new URL(envUrl).hostname.split('.')[0];
    localStorage.removeItem(`sb-${projectRef}-auth-token`);
    localStorage.removeItem(`sb-${projectRef}-auth-token-code-verifier`);
    return window.sessionStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, value); },
      removeItem: (key: string) => { memory.delete(key); },
    };
  }
})();

export const supabase: SupabaseClient | null = hasRemoteSupabase
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: authStorage,
      },
    })
  : null;

const MAX_IMAGE_DIMENSION = 1800;
const MAX_IMAGE_BYTES = 900 * 1024;

/**
 * Convert admin-selected images to optimized WebP in the browser before upload.
 * This avoids paid server-side image transformations and keeps originals untouched.
 */
export async function optimizeImageForUpload(file: File): Promise<File> {
  const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
  if (!allowedMimeTypes.has(file.type) || file.size <= 0 || file.size > 10 * 1024 * 1024) {
    throw new Error('اختر صورة JPEG أو PNG أو WebP أو AVIF بحجم لا يتجاوز 10 ميجابايت.');
  }

  // Verify the actual file signature; do not trust the browser-provided MIME type alone.
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng = header.length >= 8 &&
    header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47 &&
    header[4] === 0x0d && header[5] === 0x0a && header[6] === 0x1a && header[7] === 0x0a;
  const isWebp = header.length >= 12 &&
    String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...header.slice(8, 12)) === 'WEBP';
  const isAvif = header.length >= 12 &&
    String.fromCharCode(...header.slice(4, 8)) === 'ftyp' &&
    ['avif', 'avis'].includes(String.fromCharCode(...header.slice(8, 12)));

  const signatureMatches =
    (file.type === 'image/jpeg' && isJpeg) ||
    (file.type === 'image/png' && isPng) ||
    (file.type === 'image/webp' && isWebp) ||
    (file.type === 'image/avif' && isAvif);

  if (!signatureMatches) {
    throw new Error('محتوى الملف لا يطابق نوع الصورة المسموح به.');
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('تعذر قراءة الصورة. جرّب صورة أخرى.'));
    });

    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth * image.naturalHeight > 40_000_000
    ) {
      throw new Error('أبعاد الصورة غير صالحة أو تتجاوز الحد الآمن للمعالجة.');
    }

    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / image.naturalWidth,
      MAX_IMAGE_DIMENSION / image.naturalHeight
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('المتصفح لا يدعم معالجة الصور المطلوبة.');
    }

    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const toWebP = (quality: number) =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('فشل ضغط الصورة.'));
              return;
            }
            if (blob.type !== 'image/webp') {
              reject(new Error('المتصفح لا يدعم تحويل الصور إلى WebP. حدّث المتصفح ثم حاول مرة أخرى.'));
              return;
            }
            resolve(blob);
          },
          'image/webp',
          quality
        );
      });

    let blob = await toWebP(0.82);

    if (blob.size > MAX_IMAGE_BYTES) {
      blob = await toWebP(0.68);
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Upload image to Supabase Storage bucket 'product-images'.
 * Every uploaded image is converted and compressed to WebP before it leaves the device.
 */
export async function uploadOptimizedImage(
  file: File,
  category: 'product' | 'editorial'
): Promise<string> {
  const optimizedFile = await optimizeImageForUpload(file);

  if (!isSupabaseConfigured || !supabase) {
    throw new Error('خدمة تخزين الصور غير متاحة حاليًا.');
  }

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('يجب تسجيل الدخول كمسؤول قبل رفع الصور.');
  }

  const response = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'image/webp',
      'X-Upload-Category': category,
    },
    body: optimizedFile,
  });
  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result?.url) {
    throw new Error(result?.error || 'فشل رفع الصورة. حاول مرة أخرى.');
  }

  return result.url;
}

export async function uploadProductImage(file: File): Promise<string> {
  return uploadOptimizedImage(file, 'product');
}
