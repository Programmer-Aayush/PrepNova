import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

export const MAX_PDF_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_PDF_SIZE_LABEL = '25 MB';

export interface ValidatedPdfSelection {
  canceled: boolean;
  error?: string;
  file?: {
    uri: string;
    name: string;
    size: number;
    bytes: Uint8Array;
  };
}

function bytesToAsciiSample(bytes: Uint8Array, maxLen = 65536): string {
  const len = Math.min(bytes.length, maxLen);
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validatePdfBytes(
  bytes: Uint8Array,
  fileName: string,
  declaredSize?: number,
  mimeType?: string
): { valid: boolean; error?: string } {
  const lowerName = fileName.trim().toLowerCase();
  if (lowerName && !lowerName.endsWith('.pdf')) {
    return {
      valid: false,
      error: `Unsupported file type ("${fileName}"). Please select a .pdf file.`,
    };
  }

  if (
    mimeType &&
    mimeType !== 'application/pdf' &&
    mimeType !== 'application/x-pdf' &&
    mimeType !== 'application/octet-stream'
  ) {
    return {
      valid: false,
      error: `Unsupported MIME type (${mimeType}). Please select a valid PDF document.`,
    };
  }

  const actualSize = Math.max(bytes.length, declaredSize ?? 0);
  if (bytes.length === 0 || actualSize === 0) {
    return {
      valid: false,
      error: 'The selected PDF file is empty or unreadable.',
    };
  }

  if (actualSize > MAX_PDF_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `PDF exceeds the ${MAX_PDF_SIZE_LABEL} size limit (${formatFileSize(actualSize)}). Please choose a smaller file.`,
    };
  }

  const headAscii = bytesToAsciiSample(bytes.subarray(0, 1024), 1024);
  if (!headAscii.includes('%PDF-')) {
    return {
      valid: false,
      error:
        'Invalid or corrupted PDF file (missing %PDF header). Please choose a valid PDF document.',
    };
  }

  // Scan the whole buffer (capped for huge PDFs by checking head + tail) for encryption & basic structure.
  const fullAscii =
    bytes.length <= 512 * 1024
      ? bytesToAsciiSample(bytes, bytes.length)
      : `${bytesToAsciiSample(bytes.subarray(0, 131072), 131072)}\n${bytesToAsciiSample(
          bytes.subarray(bytes.length - 131072),
          131072
        )}`;

  if (/\/Encrypt\b/.test(fullAscii)) {
    return {
      valid: false,
      error:
        'This PDF is password-protected or encrypted. Remove the password before uploading.',
    };
  }

  const hasObjectMarker = /\b\d+\s+\d+\s+obj\b/.test(fullAscii);
  const hasRootOrPages =
    /\/Type\s*\/Page\b/.test(fullAscii) ||
    /\/Root\b/.test(fullAscii) ||
    /%%EOF/.test(fullAscii);

  if (!hasObjectMarker && !hasRootOrPages) {
    return {
      valid: false,
      error:
        'This PDF appears corrupted or incomplete and could not be parsed.',
    };
  }

  return { valid: true };
}

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (!clean) {
    return new Uint8Array(0);
  }

  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const byteLen = Math.floor((clean.length * 3) / 4) - padding;
  const output = new Uint8Array(Math.max(0, byteLen));

  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = BASE64_ALPHABET.indexOf(clean[i]);
    const c2 = BASE64_ALPHABET.indexOf(clean[i + 1]);
    const c3 = clean[i + 2] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[i + 2]);
    const c4 = clean[i + 3] === '=' ? 0 : BASE64_ALPHABET.indexOf(clean[i + 3]);

    if (c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) {
      break;
    }

    const combined = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < output.length) output[outIdx++] = (combined >> 16) & 0xff;
    if (outIdx < output.length) output[outIdx++] = (combined >> 8) & 0xff;
    if (outIdx < output.length) output[outIdx++] = combined & 0xff;
  }

  return output;
}

function readUriViaXhr(uri: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (typeof XMLHttpRequest === 'undefined') {
      reject(new Error('XMLHttpRequest unavailable'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      if (xhr.response instanceof ArrayBuffer) {
        resolve(new Uint8Array(xhr.response));
      } else {
        reject(new Error('Empty XHR response'));
      }
    };
    xhr.onerror = () => reject(new Error('XHR failed to read local URI'));
    xhr.responseType = 'arraybuffer';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

/**
 * Reads bytes from a DocumentPicker URI reliably across iOS, Android (both Expo Go & APK), and Web,
 * falling back cleanly from expo-file-system File -> XHR/fetch -> legacy readAsStringAsync.
 */
export async function readPickedUriBytes(
  uri: string,
  webFile?: { arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<Uint8Array> {
  if (Platform.OS === 'web' && webFile) {
    return new Uint8Array(await webFile.arrayBuffer());
  }

  const errors: string[] = [];

  // 1. Primary modern expo-file-system File.bytes() (handles file:// and SAF content:// in standalone builds)
  if (Platform.OS !== 'web') {
    const uriCandidates = Array.from(new Set([uri, encodeURI(uri)]));
    for (const candidateUri of uriCandidates) {
      try {
        const file = new File(candidateUri);
        const result = await file.bytes();
        if (result && result.length > 0) {
          return result;
        }
      } catch (err) {
        errors.push(
          `FileAPI: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  // 2. React Native / Web fetch(uri) — bypasses Expo Go DocumentPicker cacheDir scope restrictions
  if (typeof fetch !== 'undefined') {
    try {
      const response = await fetch(uri);
      if (response.ok || response.status === 0) {
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > 0) {
          return new Uint8Array(buffer);
        }
      }
    } catch (err) {
      errors.push(`fetch: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. XHR arraybuffer fallback (reliable on Android file:// and content:// URIs)
  try {
    const xhrBytes = await readUriViaXhr(uri);
    if (xhrBytes.length > 0) {
      return xhrBytes;
    }
  } catch (err) {
    errors.push(`xhr: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 4. Legacy expo-file-system base64 reader fallback (supports content:// SAF URIs)
  if (Platform.OS !== 'web' && typeof LegacyFileSystem?.readAsStringAsync === 'function') {
    try {
      const base64 = await LegacyFileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
      });
      const decoded = decodeBase64ToBytes(base64);
      if (decoded.length > 0) {
        return decoded;
      }
    } catch (err) {
      errors.push(
        `legacyFS: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  throw new Error(errors[0] || 'Unable to read bytes from selected file URI.');
}

export async function pickAndValidatePdfFile(): Promise<ValidatedPdfSelection> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true };
  }

  const asset = result.assets[0];
  const fileName = asset.name ?? 'document.pdf';

  if (asset.size && asset.size > MAX_PDF_FILE_SIZE_BYTES) {
    return {
      canceled: false,
      error: `PDF exceeds the ${MAX_PDF_SIZE_LABEL} size limit (${formatFileSize(asset.size)}).`,
    };
  }

  let bytes: Uint8Array;
  try {
    bytes = await readPickedUriBytes(asset.uri, asset.file);
  } catch (err) {
    const detail =
      err instanceof Error && err.message ? ` (${err.message})` : '';
    return {
      canceled: false,
      error: `Could not read the selected PDF file. Please verify the file is downloaded locally on your device and try again.${detail}`,
    };
  }

  const validation = validatePdfBytes(
    bytes,
    fileName,
    asset.size,
    asset.mimeType
  );
  if (!validation.valid) {
    return {
      canceled: false,
      error: validation.error ?? 'Invalid PDF document.',
    };
  }

  return {
    canceled: false,
    file: {
      uri: asset.uri,
      name: fileName,
      size: bytes.length,
      bytes,
    },
  };
}
