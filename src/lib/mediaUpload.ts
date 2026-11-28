import {
  createSupabaseBrowserClient,
  isSupabaseBrowserConfigured,
} from '@/src/lib/supabase/client';

export const MAX_RAW_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB strict limit

export interface RawFileValidationResult {
  valid: boolean;
  error?: string;
  sizeMb: string;
}

export function validateRawImageFile(
  file: Pick<File, 'size' | 'type' | 'name'>,
  options?: { allowPdf?: boolean; maxBytes?: number }
): RawFileValidationResult {
  const maxBytes = options?.maxBytes ?? MAX_RAW_UPLOAD_BYTES;
  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'Selected file is empty.',
      sizeMb,
    };
  }

  if (file.size > maxBytes) {
    const limitMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return {
      valid: false,
      error: `File exceeds the ${limitMb} MB upload limit (${sizeMb} MB selected). Please upload an uncompressed photo under ${limitMb} MB.`,
      sizeMb,
    };
  }

  const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
  if (options?.allowPdf) {
    allowedTypes.add('application/pdf');
  }

  if (file.type && !allowedTypes.has(file.type.toLowerCase())) {
    return {
      valid: false,
      error: options?.allowPdf
        ? 'Only original JPG, PNG, WebP, or PDF files are accepted.'
        : 'Only original JPG, PNG, or WebP photos are accepted.',
      sizeMb,
    };
  }

  return { valid: true, sizeMb };
}

/**
 * Reads the exact untouched binary bytes from a File without canvas re-encoding,
 * preserving EXIF GPS/DateTime headers intact for exifr forensics.
 */
export function readRawFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read original raw file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads the untouched raw File directly to Supabase Storage (`grievance-evidence` bucket)
 * when browser Supabase env keys are configured, cleanly falling back to local raw handling.
 */
export async function uploadRawEvidenceFile(
  file: File,
  folder: 'officer-after' | 'citizen-ocr' | 'citizen-docs'
): Promise<{
  uploadedTo: 'supabase-storage' | 'local-raw';
  storagePath: string | null;
  publicUrl: string | null;
}> {
  if (!isSupabaseBrowserConfigured()) {
    return { uploadedTo: 'local-raw', storagePath: null, publicUrl: null };
  }

  try {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return { uploadedTo: 'local-raw', storagePath: null, publicUrl: null };
    }

    const safeExt =
      file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) ||
      'jpg';
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
    const storagePath = `${folder}/${safeName}`;

    // Pass original File directly so EXIF headers remain completely unstripped
    const { data, error } = await supabase.storage
      .from('grievance-evidence')
      .upload(storagePath, file, {
        contentType: file.type || 'image/jpeg',
        cacheControl: '3600',
        upsert: false,
      });

    if (error || !data) {
      return { uploadedTo: 'local-raw', storagePath: null, publicUrl: null };
    }

    const { data: urlData } = supabase.storage
      .from('grievance-evidence')
      .getPublicUrl(data.path);

    return {
      uploadedTo: 'supabase-storage',
      storagePath: data.path,
      publicUrl: urlData?.publicUrl ?? null,
    };
  } catch {
    return { uploadedTo: 'local-raw', storagePath: null, publicUrl: null };
  }
}
