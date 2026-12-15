// functions/_lib/photos.js — validación de imágenes + claves R2
import { slugify } from './shared.js';

export const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8MB por archivo

function startsWith(bytes, sig, offset = 0) {
  return sig.every((b, i) => bytes[offset + i] === b);
}

// Detecta el formato real por "magic bytes" (no confía en la extensión)
export function sniffImage(bytes) {
  if (bytes.length < 12) return null;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return 'png';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return null;
}

// Lee un campo de FormData y valida que sea un WebP real y no exceda el tamaño.
export async function readWebp(formData, field) {
  const file = formData.get(field);
  if (!file || typeof file === 'string') throw new Error(`Campo "${field}" requerido`);
  if (file.size > MAX_FILE_BYTES) throw new Error(`"${field}" excede ${MAX_FILE_BYTES / 1024 / 1024}MB`);
  const buf = await file.arrayBuffer();
  if (sniffImage(new Uint8Array(buf)) !== 'webp') {
    throw new Error(`"${field}" no es un WebP válido (si usas Safari/iPhone, sube desde Chrome o Firefox)`);
  }
  return buf;
}

export function newBaseName() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// original = limpio (privado) · preview/thumb = con marca de agua horneada (públicos)
export function buildKeys(eventSlug, base) {
  const slug = slugify(eventSlug) || 'evento';
  return {
    original: `conjoapp/${slug}/original/${base}.webp`,
    preview: `conjoapp/${slug}/preview/${base}-wm.webp`,
    thumb: `conjoapp/${slug}/thumb/${base}-wm.webp`,
  };
}

export const WEBP_META = { httpMetadata: { contentType: 'image/webp' } };
