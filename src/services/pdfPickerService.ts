import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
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
    if (Platform.OS === 'web') {
      if (asset.file) {
        const buffer = await asset.file.arrayBuffer();
        bytes = new Uint8Array(buffer);
      } else {
        const response = await fetch(asset.uri);
        if (!response.ok) {
          throw new Error('Could not read file');
        }
        bytes = new Uint8Array(await response.arrayBuffer());
      }
    } else {
      const file = new File(asset.uri);
      bytes = await file.bytes();
    }
  } catch {
    return {
      canceled: false,
      error:
        'Could not read the selected PDF file. Please verify file permissions and try again.',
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
