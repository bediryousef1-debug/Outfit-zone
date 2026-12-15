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

export const supabase: SupabaseClient | null = hasRemoteSupabase
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

const MAX_IMAGE_EDGE = 1200;
const THUMB_EDGE = 640;
const WEBP_QUALITY = 0.75;
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

async function decodeImage(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('حجم الصورة أكبر من 25 ميجابايت. صغّرها قبل الرفع.');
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
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('أبعاد الصورة غير صالحة.');
    }
    return image;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Re-encode one image to WebP at a capped long edge.
 * Canvas re-encoding also drops EXIF and every other metadata block.
 */
async function encodeWebp(image: HTMLImageElement, maxEdge: number): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('المتصفح لا يدعم معالجة الصور المطلوبة.');
  }
  context.drawImage(image, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/webp', WEBP_QUALITY);
  });

  if (!blob) {
    throw new Error('فشل ضغط الصورة إلى WebP.');
  }
  if (blob.type !== 'image/webp') {
    throw new Error('المتصفح لا يدعم تحويل الصور إلى WebP. حدّث المتصفح ثم حاول مرة أخرى.');
  }
  return blob;
}

export interface OptimizedUpload {
  main: File;
  thumb: File;
}

/**
 * The single conversion step every admin upload goes through.
 * Produces a 1200px WebP for detail views and a 640px WebP for cards and thumbnails,
 * so the storefront srcSet always has real files behind it.
 */
export async function optimizeImageForUpload(file: File): Promise<OptimizedUpload> {
  const image = await decodeImage(file);
  const baseName = (file.name.replace(/\.[^.]+$/, '') || 'image').replace(/[^\w-]+/g, '-');
  const mainBlob = await encodeWebp(image, MAX_IMAGE_EDGE);
  const thumbBlob = await encodeWebp(image, THUMB_EDGE);

  return {
    main: new File([mainBlob], `${baseName}-1200.webp`, { type: 'image/webp', lastModified: Date.now() }),
    thumb: new File([thumbBlob], `${baseName}-640.webp`, { type: 'image/webp', lastModified: Date.now() }),
  };
}

/**
 * Upload every admin image through the same pipeline.
 * Returns the 1200px URL; the 640px sibling lives at the same path with `-640.webp`.
 */
export type UploadSurface = 'products' | 'hero' | 'categories' | 'editorial';

export async function uploadProductImage(file: File, surface: UploadSurface = 'products'): Promise<string> {
  const { main, thumb } = await optimizeImageForUpload(file);

  if (isSupabaseConfigured && supabase) {
    const stamp = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const mainPath = `${surface}/${stamp}-1200.webp`;
    const thumbPath = `${surface}/${stamp}-640.webp`;

    try {
      const { error: mainError } = await supabase.storage
        .from('site-images')
        .upload(mainPath, main, { cacheControl: '31536000', contentType: 'image/webp', upsert: false });
      if (mainError) throw mainError;

      const { error: thumbError } = await supabase.storage
        .from('site-images')
        .upload(thumbPath, thumb, { cacheControl: '31536000', contentType: 'image/webp', upsert: false });
      if (thumbError) {
        await supabase.storage.from('site-images').remove([mainPath]);
        throw thumbError;
      }

      const { data } = supabase.storage.from('site-images').getPublicUrl(mainPath);
      if (data?.publicUrl) {
        return data.publicUrl;
      }
      throw new Error('لم يتم استلام رابط صالح للصورة بعد الرفع.');
    } catch (error) {
      console.warn('Supabase image upload failed:', error instanceof Error ? error.message : error);
      throw new Error('تعذر رفع الصورة إلى التخزين. تأكد من الصلاحيات ثم حاول مرة أخرى.');
    }
  }

  // No Supabase project configured: fail loudly instead of storing the original.
  throw new Error('تخزين الصور غير مهيأ. تأكد من إعداد Supabase Storage ثم حاول مرة أخرى.');
}
