import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { Platform } from 'react-native';

import { readPickedUriBytes } from '@/services/pdfPickerService';
import {
  readPdfBytesFromStorage,
  savePdfToPersistentStorage,
} from '@/services/pdfStorageService';
import {
  clearAcademicState,
  loadAcademicState,
  migrateAcademicStoreState,
  saveAcademicState,
} from '@/storage/academicStorage';
import {
  clearStudyMaterials,
  loadStudyMaterials,
  migrateStudyMaterials,
  saveStudyMaterials,
} from '@/storage/materialsStorage';
import {
  clearRevisionPlan,
  loadRevisionPlan,
  migrateRevisionPlan,
  saveRevisionPlan,
} from '@/storage/planStorage';
import {
  loadUserPreferences,
  migrateUserPreferences,
  saveUserPreferences,
} from '@/storage/preferencesStorage';
import {
  clearSavedTopics,
  loadSavedTopics,
  migrateTopicAnalysis,
  saveSavedTopics,
} from '@/storage/topicsStorage';
import {
  AcademicStoreState,
  AppBackupPayload,
  BACKUP_FORMAT_VERSION,
  CURRENT_DATA_VERSION,
  RevisionPlan,
  StudyMaterials,
  TopicAnalysisResult,
  UserPreferences,
} from '@/types/planner';

export type ExportKind =
  | 'syllabus'
  | 'pyqs'
  | 'topics'
  | 'plan'
  | 'full_backup'
  | 'full_package';

export interface BackupValidationResult {
  valid: boolean;
  payload?: AppBackupPayload;
  embeddedPdfs?: Record<string, Uint8Array>;
  error?: string;
  summary?: {
    profileCount: number;
    subjectCount: number;
    pyqCount: number;
    topicCount: number;
    planDaysCount: number;
    pdfFilesCount: number;
    exportedAt: string;
  };
}

export async function buildFullBackupPayload(): Promise<AppBackupPayload> {
  const [materials, topicAnalysis, revisionPlan, preferences, academicState] =
    await Promise.all([
      loadStudyMaterials(),
      loadSavedTopics(),
      loadRevisionPlan(),
      loadUserPreferences(),
      loadAcademicState(),
    ]);

  return {
    backupVersion: BACKUP_FORMAT_VERSION,
    app: 'pyq-revision-planner',
    exportedAt: new Date().toISOString(),
    dataVersion: CURRENT_DATA_VERSION,
    materials,
    topicAnalysis,
    revisionPlan,
    preferences,
    academicState,
  };
}

export function formatSyllabusExportText(
  materials: StudyMaterials | null,
  academicState?: AcademicStoreState
): string {
  const sections: string[] = [
    `PrepNova — Course Syllabus\nExported: ${new Date().toLocaleString()}`,
  ];

  if (academicState && academicState.syllabusDocs.length > 0) {
    for (const doc of academicState.syllabusDocs) {
      const subj = academicState.subjects.find((s) => s.id === doc.subjectId);
      const label = subj
        ? `${subj.shortCode} – ${subj.name}`
        : doc.subjectId;
      sections.push(`=== ${label} ===\n\n${doc.extractedText}`);
    }
  }

  if (materials && materials.syllabus.trim()) {
    sections.push(`=== General / Legacy Syllabus ===\n\n${materials.syllabus}`);
  }

  return `${sections.join('\n\n----------------------------------------\n\n')}\n`;
}

export function formatPyqsExportText(
  materials: StudyMaterials | null,
  academicState?: AcademicStoreState
): string {
  const sections: string[] = [
    `PrepNova — Previous Year Question Papers\nExported: ${new Date().toLocaleString()}`,
  ];

  if (academicState && academicState.pyqDocs.length > 0) {
    for (const paper of academicState.pyqDocs) {
      const subj = academicState.subjects.find((s) => s.id === paper.subjectId);
      const subjCode = subj ? `[${subj.shortCode}] ` : '';
      const title = [paper.examYear, paper.paperTitle]
        .filter(Boolean)
        .join(' – ');
      sections.push(
        `=== ${subjCode}${title || paper.originalFileName || 'PYQ Paper'} ===\n\n${paper.extractedText}`
      );
    }
  }

  if (materials && materials.pyqs.length > 0) {
    materials.pyqs.forEach((paper, index) => {
      sections.push(
        `=== Legacy Paper ${index + 1}: ${paper.title} ===\n\n${paper.content}`
      );
    });
  }

  return `${sections.join('\n\n----------------------------------------\n\n')}\n`;
}

export function formatTopicAnalysisExportJson(
  topics: TopicAnalysisResult | null,
  academicState?: AcademicStoreState
): string {
  return JSON.stringify(
    {
      subjectTopics: academicState?.subjectTopics ?? {},
      legacyTopics: topics,
    },
    null,
    2
  );
}

export function formatRevisionPlanExportJson(plan: RevisionPlan): string {
  return JSON.stringify(plan, null, 2);
}

async function shareOrDownloadBytes(
  filename: string,
  bytes: Uint8Array,
  mimeType: string
): Promise<{ ok: boolean; method: 'shared' | 'downloaded' | 'saved'; uri?: string }> {
  if (Platform.OS === 'web') {
    const bufferCopy = new Uint8Array(bytes.byteLength);
    bufferCopy.set(bytes);
    const blob = new Blob([bufferCopy.buffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { ok: true, method: 'downloaded' };
  }

  const file = new File(Paths.cache, filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(bytes, { append: false });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle: `Export ${filename}`,
    });
    return { ok: true, method: 'shared', uri: file.uri };
  }

  return { ok: true, method: 'saved', uri: file.uri };
}

async function shareOrDownloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<{ ok: boolean; method: 'shared' | 'downloaded' | 'saved'; uri?: string }> {
  return shareOrDownloadBytes(filename, strToU8(content), mimeType);
}

export async function buildMultiFileBackupArchive(): Promise<{
  filename: string;
  archiveBytes: Uint8Array;
  pdfCount: number;
}> {
  const payload = await buildFullBackupPayload();
  const entries: Record<string, Uint8Array> = {};
  const embeddedPdfPaths: string[] = [];
  let pdfCount = 0;

  if (payload.academicState) {
    for (const doc of payload.academicState.syllabusDocs) {
      if (doc.localFileUri) {
        const pdfBytes = await readPdfBytesFromStorage(doc.localFileUri);
        if (pdfBytes && pdfBytes.length > 0) {
          const entryPath = `pdfs/${doc.subjectId}/${doc.id}.pdf`;
          entries[entryPath] = pdfBytes;
          embeddedPdfPaths.push(entryPath);
          pdfCount += 1;
        }
      }
    }

    for (const doc of payload.academicState.pyqDocs) {
      if (doc.localFileUri) {
        const pdfBytes = await readPdfBytesFromStorage(doc.localFileUri);
        if (pdfBytes && pdfBytes.length > 0) {
          const entryPath = `pdfs/${doc.subjectId}/${doc.id}.pdf`;
          entries[entryPath] = pdfBytes;
          embeddedPdfPaths.push(entryPath);
          pdfCount += 1;
        }
      }
    }

    for (const doc of payload.academicState.combinedSyllabi) {
      if (doc.localFileUri) {
        const pdfBytes = await readPdfBytesFromStorage(doc.localFileUri);
        if (pdfBytes && pdfBytes.length > 0) {
          const entryPath = `pdfs/combined/${doc.id}.pdf`;
          entries[entryPath] = pdfBytes;
          embeddedPdfPaths.push(entryPath);
          pdfCount += 1;
        }
      }
    }
  }

  const sanitizedPreferences: UserPreferences = {
    ...payload.preferences,
    aiClientToken: '',
  };

  const manifestPayload: AppBackupPayload = {
    ...payload,
    preferences: sanitizedPreferences,
    embeddedPdfPaths,
  };
  entries['manifest.json'] = strToU8(JSON.stringify(manifestPayload, null, 2));

  const archiveBytes = zipSync(entries, { level: 6 });
  const dateStamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `pyq-revision-package-${dateStamp}.pyqbackup`,
    archiveBytes,
    pdfCount,
  };
}

export async function exportAppData(kind: ExportKind): Promise<{
  filename: string;
  method: 'shared' | 'downloaded' | 'saved';
  pdfCount?: number;
}> {
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (kind === 'syllabus') {
    const [materials, academicState] = await Promise.all([
      loadStudyMaterials(),
      loadAcademicState(),
    ]);
    const hasSubjectSyllabus = academicState.syllabusDocs.some((d) =>
      d.extractedText.trim()
    );
    if (!hasSubjectSyllabus && (!materials || !materials.syllabus.trim())) {
      throw new Error('No saved syllabus found to export.');
    }
    const filename = `pyq-syllabus-${dateStamp}.txt`;
    const content = formatSyllabusExportText(materials, academicState);
    const res = await shareOrDownloadTextFile(filename, content, 'text/plain');
    return { filename, method: res.method };
  }

  if (kind === 'pyqs') {
    const [materials, academicState] = await Promise.all([
      loadStudyMaterials(),
      loadAcademicState(),
    ]);
    if (
      academicState.pyqDocs.length === 0 &&
      (!materials || materials.pyqs.length === 0)
    ) {
      throw new Error('No saved PYQ papers found to export.');
    }
    const filename = `pyq-papers-${dateStamp}.txt`;
    const content = formatPyqsExportText(materials, academicState);
    const res = await shareOrDownloadTextFile(filename, content, 'text/plain');
    return { filename, method: res.method };
  }

  if (kind === 'topics') {
    const [topics, academicState] = await Promise.all([
      loadSavedTopics(),
      loadAcademicState(),
    ]);
    const hasSubjectTopics = Object.values(academicState.subjectTopics).some(
      (res) => res.topics.length > 0
    );
    if (!hasSubjectTopics && (!topics || topics.topics.length === 0)) {
      throw new Error('No topic analysis results found to export.');
    }
    const filename = `pyq-topic-analysis-${dateStamp}.json`;
    const content = formatTopicAnalysisExportJson(topics, academicState);
    const res = await shareOrDownloadTextFile(
      filename,
      content,
      'application/json'
    );
    return { filename, method: res.method };
  }

  if (kind === 'plan') {
    const plan = await loadRevisionPlan();
    if (!plan || plan.days.length === 0) {
      throw new Error('No revision plan found to export.');
    }
    const filename = `pyq-revision-plan-${dateStamp}.json`;
    const content = formatRevisionPlanExportJson(plan);
    const res = await shareOrDownloadTextFile(
      filename,
      content,
      'application/json'
    );
    return { filename, method: res.method };
  }

  if (kind === 'full_package') {
    const { filename, archiveBytes, pdfCount } =
      await buildMultiFileBackupArchive();
    const res = await shareOrDownloadBytes(
      filename,
      archiveBytes,
      'application/octet-stream'
    );
    return { filename, method: res.method, pdfCount };
  }

  const backup = await buildFullBackupPayload();
  const filename = `pyq-revision-backup-${dateStamp}.json`;
  const content = JSON.stringify(backup, null, 2);
  const res = await shareOrDownloadTextFile(
    filename,
    content,
    'application/json'
  );
  return { filename, method: res.method };
}

export function validateBackupJson(
  rawText: string,
  embeddedPdfs?: Record<string, Uint8Array>
): BackupValidationResult {
  if (!rawText || !rawText.trim()) {
    return { valid: false, error: 'Backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      error: 'Invalid JSON format. This file does not appear to be a valid backup.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Backup file structure is invalid.' };
  }

  const obj = parsed as Partial<AppBackupPayload>;
  if (obj.app !== 'pyq-revision-planner') {
    return {
      valid: false,
      error: 'Incompatible backup file: missing PrepNova backup signature.',
    };
  }

  if (
    typeof obj.backupVersion !== 'number' ||
    obj.backupVersion < 1 ||
    obj.backupVersion > BACKUP_FORMAT_VERSION
  ) {
    return {
      valid: false,
      error: `Unsupported backup version (${String(obj.backupVersion)}).`,
    };
  }

  const materials =
    obj.materials === null || obj.materials === undefined
      ? null
      : migrateStudyMaterials(obj.materials);
  if (obj.materials !== null && obj.materials !== undefined && !materials) {
    return {
      valid: false,
      error: 'Corrupted backup: syllabus/PYQ section is invalid.',
    };
  }

  const topicAnalysis =
    obj.topicAnalysis === null || obj.topicAnalysis === undefined
      ? null
      : migrateTopicAnalysis(obj.topicAnalysis);
  if (
    obj.topicAnalysis !== null &&
    obj.topicAnalysis !== undefined &&
    !topicAnalysis
  ) {
    return {
      valid: false,
      error: 'Corrupted backup: topic analysis section is invalid.',
    };
  }

  const revisionPlan =
    obj.revisionPlan === null || obj.revisionPlan === undefined
      ? null
      : migrateRevisionPlan(obj.revisionPlan);
  if (
    obj.revisionPlan !== null &&
    obj.revisionPlan !== undefined &&
    !revisionPlan
  ) {
    return {
      valid: false,
      error: 'Corrupted backup: revision plan section is invalid.',
    };
  }

  const academicState =
    obj.academicState === undefined
      ? undefined
      : migrateAcademicStoreState(obj.academicState);

  const preferences: UserPreferences = migrateUserPreferences(obj.preferences);

  const hasAcademicContent = Boolean(
    academicState &&
      (academicState.profiles.length > 0 || academicState.subjects.length > 0)
  );

  if (
    !materials &&
    !topicAnalysis &&
    !revisionPlan &&
    !hasAcademicContent &&
    !preferences.studentName
  ) {
    return {
      valid: false,
      error: 'Backup contains no study materials, subjects, topics, or revision plan.',
    };
  }

  const validatedPayload: AppBackupPayload = {
    backupVersion: obj.backupVersion,
    app: 'pyq-revision-planner',
    exportedAt:
      typeof obj.exportedAt === 'string'
        ? obj.exportedAt
        : new Date().toISOString(),
    dataVersion:
      typeof obj.dataVersion === 'number'
        ? obj.dataVersion
        : CURRENT_DATA_VERSION,
    materials,
    topicAnalysis,
    revisionPlan,
    preferences,
    academicState,
    embeddedPdfPaths: Array.isArray(obj.embeddedPdfPaths)
      ? obj.embeddedPdfPaths
      : undefined,
  };

  const subjectTopicCount = academicState
    ? Object.values(academicState.subjectTopics).reduce(
        (sum, item) => sum + item.topics.length,
        0
      )
    : 0;

  return {
    valid: true,
    payload: validatedPayload,
    embeddedPdfs,
    summary: {
      profileCount: academicState?.profiles.length ?? 0,
      subjectCount: academicState?.subjects.length ?? 0,
      pyqCount:
        (academicState?.pyqDocs.length ?? 0) + (materials?.pyqs.length ?? 0),
      topicCount: subjectTopicCount + (topicAnalysis?.topics.length ?? 0),
      planDaysCount: revisionPlan?.days.length ?? 0,
      pdfFilesCount: embeddedPdfs ? Object.keys(embeddedPdfs).length : 0,
      exportedAt: validatedPayload.exportedAt,
    },
  };
}

export function validateBackupBytes(bytes: Uint8Array): BackupValidationResult {
  // Check PK zip header for multi-file .pyqbackup archives.
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const entries = unzipSync(bytes);
      const manifestEntry = entries['manifest.json'];
      if (!manifestEntry) {
        return {
          valid: false,
          error: 'Corrupted backup package: manifest.json is missing.',
        };
      }
      const manifestText = strFromU8(manifestEntry);
      const pdfEntries: Record<string, Uint8Array> = {};
      for (const [entryPath, entryBytes] of Object.entries(entries)) {
        if (entryPath.startsWith('pdfs/') && entryPath.endsWith('.pdf')) {
          pdfEntries[entryPath] = entryBytes;
        }
      }
      return validateBackupJson(manifestText, pdfEntries);
    } catch {
      return {
        valid: false,
        error: 'Corrupted or unreadable backup package.',
      };
    }
  }

  return validateBackupJson(strFromU8(bytes));
}

export async function pickAndValidateBackupFile(): Promise<{
  canceled: boolean;
  validation?: BackupValidationResult;
}> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true };
  }

  const asset = result.assets[0];
  const fileName = (asset.name ?? '').toLowerCase();
  if (
    fileName &&
    !fileName.endsWith('.json') &&
    !fileName.endsWith('.txt') &&
    !fileName.endsWith('.pyqbackup') &&
    !fileName.endsWith('.zip')
  ) {
    return {
      canceled: false,
      validation: {
        valid: false,
        error:
          'Unsupported file type. Please select a .pyqbackup or .json PrepNova backup file.',
      },
    };
  }

  try {
    const bytes = await readPickedUriBytes(asset.uri, asset.file);

    return {
      canceled: false,
      validation: validateBackupBytes(bytes),
    };
  } catch {
    return {
      canceled: false,
      validation: {
        valid: false,
        error:
          'Could not read the selected file. Please make sure the file exists and is accessible.',
      },
    };
  }
}

export async function restoreFromBackupPayload(
  payload: AppBackupPayload,
  embeddedPdfs?: Record<string, Uint8Array>
): Promise<void> {
  if (payload.academicState) {
    const nextAcademicState: AcademicStoreState = {
      ...payload.academicState,
      syllabusDocs: await Promise.all(
        payload.academicState.syllabusDocs.map(async (doc) => {
          const pdfKey = `pdfs/${doc.subjectId}/${doc.id}.pdf`;
          const pdfBytes = embeddedPdfs?.[pdfKey];
          if (pdfBytes && pdfBytes.length > 0) {
            const restoredUri = await savePdfToPersistentStorage(
              doc.subjectId,
              doc.id,
              pdfBytes
            );
            return { ...doc, localFileUri: restoredUri };
          }
          return {
            ...doc,
            localFileUri: '',
          };
        })
      ),
      pyqDocs: await Promise.all(
        payload.academicState.pyqDocs.map(async (doc) => {
          const pdfKey = `pdfs/${doc.subjectId}/${doc.id}.pdf`;
          const pdfBytes = embeddedPdfs?.[pdfKey];
          if (pdfBytes && pdfBytes.length > 0) {
            const restoredUri = await savePdfToPersistentStorage(
              doc.subjectId,
              doc.id,
              pdfBytes
            );
            return { ...doc, localFileUri: restoredUri };
          }
          return {
            ...doc,
            localFileUri: '',
          };
        })
      ),
      combinedSyllabi: await Promise.all(
        (payload.academicState.combinedSyllabi ?? []).map(async (doc) => {
          const pdfKey = `pdfs/combined/${doc.id}.pdf`;
          const pdfBytes = embeddedPdfs?.[pdfKey];
          if (pdfBytes && pdfBytes.length > 0) {
            const restoredUri = await savePdfToPersistentStorage(
              'combined',
              doc.id,
              pdfBytes
            );
            return { ...doc, localFileUri: restoredUri };
          }
          return {
            ...doc,
            localFileUri: '',
          };
        })
      ),
    };
    await saveAcademicState(nextAcademicState);
  } else {
    await clearAcademicState();
  }

  if (payload.materials) {
    await saveStudyMaterials(payload.materials);
  } else {
    await clearStudyMaterials();
  }

  if (payload.topicAnalysis) {
    await saveSavedTopics(payload.topicAnalysis);
  } else {
    await clearSavedTopics();
  }

  if (payload.revisionPlan) {
    await saveRevisionPlan(payload.revisionPlan);
  } else {
    await clearRevisionPlan();
  }

  await saveUserPreferences(payload.preferences);
}
