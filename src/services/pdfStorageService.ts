import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

function getSubjectPdfDirectory(subjectId: string): Directory {
  return new Directory(Paths.document, 'pyq_pdfs', subjectId);
}

export async function savePdfToPersistentStorage(
  subjectId: string,
  docId: string,
  bytes: Uint8Array,
  fallbackUri = ''
): Promise<string> {
  if (Platform.OS === 'web') {
    return fallbackUri || `web_pdf://${subjectId}/${docId}.pdf`;
  }

  const subjectDir = getSubjectPdfDirectory(subjectId);
  if (!subjectDir.exists) {
    subjectDir.create({ intermediates: true, idempotent: true });
  }

  const targetFile = new File(subjectDir, `${docId}.pdf`);
  targetFile.create({ intermediates: true, overwrite: true });
  await targetFile.write(bytes, { append: false });
  return targetFile.uri;
}

export async function readPdfBytesFromStorage(
  localFileUri: string
): Promise<Uint8Array | null> {
  if (!localFileUri || Platform.OS === 'web') {
    return null;
  }

  try {
    const file = new File(localFileUri);
    if (!file.exists) {
      return null;
    }
    return await file.bytes();
  } catch {
    return null;
  }
}

export function pdfFileExists(localFileUri: string): boolean {
  if (!localFileUri) {
    return false;
  }
  if (Platform.OS === 'web') {
    return localFileUri.startsWith('web_pdf://') || localFileUri.startsWith('blob:');
  }
  try {
    const file = new File(localFileUri);
    return file.exists;
  } catch {
    return false;
  }
}

export function deletePersistentPdf(localFileUri: string): void {
  if (!localFileUri || Platform.OS === 'web') {
    return;
  }
  try {
    const file = new File(localFileUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore already-deleted or inaccessible cache/doc paths.
  }
}

export function deleteSubjectPdfDirectory(subjectId: string): void {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    const dir = getSubjectPdfDirectory(subjectId);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Ignore missing directory.
  }
}
