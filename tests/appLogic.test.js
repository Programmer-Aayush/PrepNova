const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { beforeEach, describe, it } = require('node:test');
const { zlibSync } = require('fflate');

const DIST_DIR = path.resolve(__dirname, '../.test-dist');
const memoryStore = new Map();
const mockFiles = new Map();
const mockDirs = new Set(['doc://', 'cache://']);

class MockDirectory {
  constructor(...parts) {
    this.uri = parts
      .map((p) => (typeof p === 'string' ? p : p.uri))
      .join('/')
      .replace(/\/+/g, '/');
  }
  get exists() {
    return mockDirs.has(this.uri);
  }
  create() {
    mockDirs.add(this.uri);
  }
  delete() {
    mockDirs.delete(this.uri);
    for (const k of Array.from(mockFiles.keys())) {
      if (k.startsWith(this.uri)) {
        mockFiles.delete(k);
      }
    }
  }
}

class MockFile {
  constructor(...parts) {
    this.uri = parts
      .map((p) => (typeof p === 'string' ? p : p.uri))
      .join('/')
      .replace(/\/+/g, '/');
  }
  get exists() {
    return mockFiles.has(this.uri);
  }
  create() {
    if (!mockFiles.has(this.uri)) {
      mockFiles.set(this.uri, new Uint8Array(0));
    }
  }
  async write(data) {
    if (typeof data === 'string') {
      mockFiles.set(this.uri, Buffer.from(data, 'utf8'));
    } else {
      mockFiles.set(this.uri, new Uint8Array(data));
    }
  }
  async bytes() {
    const val = mockFiles.get(this.uri);
    if (!val) {
      throw new Error('File not found');
    }
    return new Uint8Array(val);
  }
  async text() {
    const b = await this.bytes();
    return Buffer.from(b).toString('utf8');
  }
  delete() {
    mockFiles.delete(this.uri);
  }
}

const asyncStorageMock = {
  async getItem(key) {
    return memoryStore.has(key) ? memoryStore.get(key) : null;
  },
  async setItem(key, value) {
    memoryStore.set(key, String(value));
  },
  async removeItem(key) {
    memoryStore.delete(key);
  },
  async clear() {
    memoryStore.clear();
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '@react-native-async-storage/async-storage') {
    return { __esModule: true, default: asyncStorageMock };
  }
  if (request === 'react-native') {
    return { Platform: { OS: 'ios' } };
  }
  if (request === 'expo-file-system') {
    return {
      File: MockFile,
      Directory: MockDirectory,
      Paths: {
        document: new MockDirectory('doc://'),
        cache: new MockDirectory('cache://'),
      },
    };
  }
  if (request === 'expo-file-system/legacy') {
    return {
      readAsStringAsync: async (uri) => {
        const bytes = mockFiles.get(uri);
        if (!bytes) {
          throw new Error(`Missing mock file: ${uri}`);
        }
        return Buffer.from(bytes).toString('base64');
      },
    };
  }
  if (request === 'expo-sharing') {
    return {
      isAvailableAsync: async () => false,
      shareAsync: async () => {},
    };
  }
  if (request === 'expo-document-picker') {
    return { getDocumentAsync: async () => ({ canceled: true }) };
  }
  if (request.startsWith('@/')) {
    const resolved = path.join(DIST_DIR, request.slice(2));
    return originalLoad.call(this, resolved, parent, isMain);
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { LightColors, DarkColors } = require('@/constants/theme');
const {
  SAMPLE_SYLLABUS,
  createSamplePyqs,
} = require('@/services/sampleData');
const { validateMaterialsInput } = require('@/services/validationService');
const {
  applyManualTopicUpdate,
  synchronizeTopicsWithMaterials,
} = require('@/services/topicAnalysisService');
const {
  classifyPlanDays,
  generateRevisionPlan,
  regenerateRemainingPlan,
  updateScheduledTask,
  validatePlanSetup,
} = require('@/services/planGeneratorService');
const { computeProgressSnapshot } = require('@/services/progressService');
const {
  buildFullBackupPayload,
  buildMultiFileBackupArchive,
  restoreFromBackupPayload,
  validateBackupBytes,
  validateBackupJson,
} = require('@/services/backupService');
const {
  loadStudyMaterials,
  saveStudyMaterials,
} = require('@/storage/materialsStorage');
const {
  loadSavedTopics,
  saveSavedTopics,
} = require('@/storage/topicsStorage');
const { loadRevisionPlan, saveRevisionPlan } = require('@/storage/planStorage');
const {
  loadUserPreferences,
  resetUserProfilePreferences,
  updateStudentName,
  updateThemePreference,
} = require('@/storage/preferencesStorage');
const {
  MAX_PDF_FILE_SIZE_BYTES,
  validatePdfBytes,
} = require('@/services/pdfPickerService');
const {
  asciiToBytes,
  extractTextFromPdfBytes,
} = require('@/services/pdfExtractionService');
const { runLocalPdfOcr, setLocalOcrAdapter } = require('@/services/ocrService');
const { processPdfBytesForDocument } = require('@/services/documentManagerService');
const {
  addCustomSubject,
  assignUnassignedPyqToSubject,
  assignUnassignedSyllabusToSubject,
  createProfileFromPresetAndActivate,
  deleteSubjectPermanently,
  getInitializedAcademicState,
  runSubjectTopicAnalysis,
  saveSubjectSyllabusDocument,
  setSubjectArchiveStatus,
  updateSubjectDetails,
  upsertSubjectPyqDocument,
} = require('@/services/subjectService');

function buildSyntheticPdf(pagesContent, options = {}) {
  const parts = ['%PDF-1.4\n'];
  const pageObjNums = [];
  let nextObj = 3;
  const contentObjSpecs = [];

  for (const pageText of pagesContent) {
    const pageNum = nextObj;
    const contentNum = nextObj + 1;
    nextObj += 2;
    pageObjNums.push(pageNum);
    contentObjSpecs.push({ pageNum, contentNum, pageText });
  }

  parts.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  parts.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums
      .map((n) => `${n} 0 R`)
      .join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`
  );

  const chunks = [asciiToBytes(parts.join(''))];

  for (const spec of contentObjSpecs) {
    const imageRes = options.scannedImage
      ? ' /XObject << /Im1 99 0 R >>'
      : '';
    const pageDict = `${spec.pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /Resources <<${imageRes} >> /Contents ${spec.contentNum} 0 R >>\nendobj\n`;
    chunks.push(asciiToBytes(pageDict));

    const streamStr = options.scannedImage
      ? 'q 100 0 0 100 0 0 cm /Im1 Do Q'
      : `BT\n/F1 12 Tf\n72 720 Td\n${spec.pageText}\nET`;
    const rawStreamBytes = asciiToBytes(streamStr);
    const streamPayload = options.compressed
      ? zlibSync(rawStreamBytes)
      : rawStreamBytes;
    const filterPart = options.compressed ? '/Filter /FlateDecode ' : '';

    chunks.push(
      asciiToBytes(
        `${spec.contentNum} 0 obj\n<< ${filterPart}/Length ${streamPayload.length} >>\nstream\n`
      )
    );
    chunks.push(streamPayload);
    chunks.push(asciiToBytes('\nendstream\nendobj\n'));
  }

  if (options.scannedImage) {
    chunks.push(
      asciiToBytes(
        '99 0 obj\n<< /Type /XObject /Subtype /Image /Width 10 /Height 10 >>\nstream\n1234567890\nendstream\nendobj\n'
      )
    );
  }

  if (options.encrypted) {
    chunks.push(asciiToBytes('100 0 obj\n<< /Filter /Standard >>\nendobj\n'));
    chunks.push(asciiToBytes('trailer\n<< /Root 1 0 R /Encrypt 100 0 R >>\n%%EOF'));
  } else {
    chunks.push(asciiToBytes('trailer\n<< /Root 1 0 R >>\n%%EOF'));
  }

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.length;
  }
  return combined;
}

beforeEach(() => {
  memoryStore.clear();
  mockFiles.clear();
  mockDirs.clear();
  mockDirs.add('doc://');
  mockDirs.add('cache://');
  setLocalOcrAdapter(null);
});

describe('Syllabus & PYQ Validation', () => {
  it('requires syllabus and at least two complete PYQs', () => {
    const samplePyqs = createSamplePyqs();
    assert.equal(validateMaterialsInput(SAMPLE_SYLLABUS, samplePyqs).isValid, true);

    const noSyllabus = validateMaterialsInput('   ', samplePyqs);
    assert.equal(noSyllabus.isValid, false);
    assert.ok(noSyllabus.syllabusError);

    const onePyq = validateMaterialsInput(SAMPLE_SYLLABUS, [samplePyqs[0]]);
    assert.equal(onePyq.isValid, false);
    assert.ok(onePyq.pyqCountError);

    const blankTitle = validateMaterialsInput(SAMPLE_SYLLABUS, [
      { id: '1', title: '', content: 'Q1. Explain paging.' },
      { id: '2', title: '2023', content: 'Q1. Explain deadlock.' },
    ]);
    assert.equal(blankTitle.isValid, false);
    assert.ok(blankTitle.pyqErrors['1']?.title);
  });
});

describe('Topic Frequency, Priority & Synchronization', () => {
  it('calculates frequency, priority, and matched questions on sample data', async () => {
    const materials = {
      syllabus: SAMPLE_SYLLABUS,
      pyqs: createSamplePyqs(),
      updatedAt: '2026-12-10T01:00:00.000Z',
    };

    const result = await synchronizeTopicsWithMaterials(materials, null);
    assert.ok(result.topics.length >= 10);

    const top = result.topics[0];
    assert.equal(top.priority, 'High');
    assert.ok(top.frequencyCount >= 2);
    assert.ok(top.appearedInYears.length >= 2);
    assert.ok(top.matchedQuestions.length >= 2);

    for (let i = 1; i < result.topics.length; i += 1) {
      assert.ok(
        result.topics[i - 1].frequencyCount >= result.topics[i].frequencyCount
      );
    }
  });

  it('preserves manual edits during sync and resets only on forceFresh', async () => {
    const m1 = {
      syllabus: SAMPLE_SYLLABUS,
      pyqs: createSamplePyqs(),
      updatedAt: '2026-12-10T01:00:00.000Z',
    };
    const initial = await synchronizeTopicsWithMaterials(m1, null);
    const target = initial.topics[0];

    const manuallyUpdated = applyManualTopicUpdate(initial, m1, target.id, {
      topicName: 'Custom Scheduling Mastery',
      priority: 'Low',
      relatedKeywords: ['cpu scheduling', 'fcfs', 'srtf', 'round robin'],
    });

    const m2 = { ...m1, updatedAt: '2026-12-10T02:00:00.000Z' };
    const synced = await synchronizeTopicsWithMaterials(m2, manuallyUpdated, {
      forceFresh: false,
    });
    const preserved = synced.topics.find((t) => t.id === target.id);
    assert.equal(preserved?.topicName, 'Custom Scheduling Mastery');
    assert.equal(preserved?.priority, 'Low');
    assert.equal(preserved?.isManuallyEdited, true);
    assert.equal(
      synced.topics.filter((t) => t.id === target.id).length,
      1
    );

    const fresh = await synchronizeTopicsWithMaterials(m2, synced, {
      forceFresh: true,
    });
    const resetItem = fresh.topics.find((t) => t.id === target.id);
    assert.notEqual(resetItem?.topicName, 'Custom Scheduling Mastery');
    assert.equal(resetItem?.isManuallyEdited, false);
  });
});

describe('Revision Plan Generation, Editing & Regeneration', () => {
  it('validates exam date and insufficient study time', () => {
    assert.equal(
      validatePlanSetup(
        {
          examDate: '2026-12-10',
          dailyHours: 2,
          topicConfidence: {},
          unavailableDates: [],
        },
        '2026-12-10'
      ).isValid,
      false
    );

    assert.equal(
      validatePlanSetup(
        {
          examDate: '2026-12-09',
          dailyHours: 2,
          topicConfidence: {},
          unavailableDates: [],
        },
        '2026-12-10'
      ).isValid,
      false
    );

    assert.equal(
      validatePlanSetup(
        {
          examDate: '2026-12-11',
          dailyHours: 2,
          topicConfidence: {},
          unavailableDates: [],
        },
        '2026-12-10'
      ).isValid,
      false
    );

    assert.equal(
      validatePlanSetup(
        {
          examDate: '2026-12-12',
          dailyHours: 2,
          topicConfidence: {},
          unavailableDates: [],
        },
        '2026-12-10'
      ).isValid,
      true
    );
  });

  it('respects unavailable dates, daily limits, priority, confidence, buffer days, and preserves completed tasks', async () => {
    const materials = {
      syllabus: SAMPLE_SYLLABUS,
      pyqs: createSamplePyqs(),
      updatedAt: '2026-12-10T01:00:00.000Z',
    };
    const analyzed = await synchronizeTopicsWithMaterials(materials, null);
    const topics = analyzed.topics.slice(0, 10);
    const mediumBoostedTopic = topics[6];
    const lowFreqTopic = topics[8];
    const peerLowFreqTopic = topics[9];

    const plan = generateRevisionPlan(
      topics,
      {
        examDate: '2026-12-22',
        dailyHours: 2,
        topicConfidence: {
          [mediumBoostedTopic.id]: 'Low',
          [lowFreqTopic.id]: 'Low',
          [peerLowFreqTopic.id]: 'High',
        },
        unavailableDates: ['2026-12-12', '2026-12-15'],
      },
      '2026-12-10'
    );

    assert.equal(
      plan.days.some(
        (d) => d.date === '2026-12-12' || d.date === '2026-12-15'
      ),
      false
    );
    assert.equal(
      plan.days.some((d) => d.date >= '2026-12-22'),
      false
    );
    assert.equal(
      plan.days.every((d) => d.estimatedMinutes <= 120),
      true
    );
    assert.equal(
      plan.days.some((d) => d.isBufferDay),
      true
    );
    assert.ok(
      plan.days
        .slice(0, 2)
        .some((d) => d.topicIds.includes(mediumBoostedTopic.id))
    );
    const lowIdx = plan.days.findIndex((d) =>
      d.topicIds.includes(lowFreqTopic.id)
    );
    const highConfPeerIdx = plan.days.findIndex((d) =>
      d.topicIds.includes(peerLowFreqTopic.id)
    );
    assert.ok(
      lowIdx !== -1 && (highConfPeerIdx === -1 || lowIdx <= highConfPeerIdx)
    );

    const unavailableEdit = updateScheduledTask(
      plan,
      plan.days[1].id,
      {
        date: '2026-12-12',
        taskType: 'Solve PYQs',
        estimatedMinutes: 90,
        topics: plan.days[1].topics,
        topicIds: plan.days[1].topicIds,
      },
      '2026-12-10'
    );
    assert.ok(unavailableEdit.error);

    const overBudgetEdit = updateScheduledTask(
      plan,
      plan.days[1].id,
      {
        date: plan.days[1].date,
        taskType: 'Solve PYQs',
        estimatedMinutes: 180,
        topics: plan.days[1].topics,
        topicIds: plan.days[1].topicIds,
      },
      '2026-12-10'
    );
    assert.ok(overBudgetEdit.error);

    const validEdit = updateScheduledTask(
      plan,
      plan.days[1].id,
      {
        date: plan.days[1].date,
        taskType: 'Practice weak areas',
        estimatedMinutes: 90,
        topics: plan.days[1].topics,
        topicIds: plan.days[1].topicIds,
      },
      '2026-12-10'
    );
    assert.ok(validEdit.updatedPlan);
    assert.equal(validEdit.updatedPlan.days[1].estimatedMinutes, 90);

    validEdit.updatedPlan.days[0].completed = true;
    const completedDayId = validEdit.updatedPlan.days[0].id;

    const regenerated = regenerateRemainingPlan(
      validEdit.updatedPlan,
      topics,
      '2026-12-14'
    );
    const preserved = regenerated.days.filter((d) => d.completed);
    assert.equal(preserved.length, 1);
    assert.equal(preserved[0].id, completedDayId);

    const uniqueDates = new Set(regenerated.days.map((d) => d.date));
    assert.equal(uniqueDates.size, regenerated.days.length);

    const classified = classifyPlanDays(regenerated.days, '2026-12-16');
    assert.equal(classified.completed.length, 1);
    assert.ok(classified.missed.length >= 1);
    assert.ok(classified.pending.length >= 1);

    const snapshot = computeProgressSnapshot(
      materials,
      analyzed,
      regenerated,
      '2026-12-16'
    );
    assert.equal(snapshot.hasPlan, true);
    assert.equal(snapshot.completedTasks, 1);
    assert.equal(snapshot.missedTasks, classified.missed.length);
    assert.equal(snapshot.pendingTasks, classified.pending.length);
    assert.equal(snapshot.totalTopics, analyzed.topics.length);
  });
});

describe('Backup Validation, Restore & Theme Persistence', () => {
  it('exports, validates, rejects corrupt files, and restores without data loss', async () => {
    const materials = {
      syllabus: SAMPLE_SYLLABUS,
      pyqs: createSamplePyqs(),
      updatedAt: '2026-12-10T01:00:00.000Z',
    };
    await saveStudyMaterials(materials);
    const analyzed = await synchronizeTopicsWithMaterials(materials, null);
    await saveSavedTopics(analyzed);

    const plan = generateRevisionPlan(
      analyzed.topics.slice(0, 10),
      {
        examDate: '2026-12-20',
        dailyHours: 3,
        topicConfidence: {},
        unavailableDates: [],
      },
      '2026-12-10'
    );
    plan.days[0].completed = true;
    await saveRevisionPlan(plan);

    await updateStudentName('Aarav');
    await updateThemePreference('dark');

    const backup = await buildFullBackupPayload();
    assert.equal(backup.backupVersion, 3);
    assert.equal(backup.app, 'pyq-revision-planner');

    const backupJson = JSON.stringify(backup);
    const validCheck = validateBackupJson(backupJson);
    assert.equal(validCheck.valid, true);
    assert.equal(validCheck.summary?.pyqCount, 3);

    assert.equal(validateBackupJson('not json').valid, false);
    assert.equal(
      validateBackupJson(JSON.stringify({ app: 'other', backupVersion: 1 }))
        .valid,
      false
    );
    assert.equal(
      validateBackupJson(
        JSON.stringify({ app: 'pyq-revision-planner', backupVersion: 99 })
      ).valid,
      false
    );
    assert.equal(
      validateBackupJson(
        JSON.stringify({
          app: 'pyq-revision-planner',
          backupVersion: 1,
          materials: { syllabus: 123 },
        })
      ).valid,
      false
    );

    memoryStore.clear();
    assert.equal(await loadStudyMaterials(), null);

    await restoreFromBackupPayload(validCheck.payload);
    const restoredMaterials = await loadStudyMaterials();
    const restoredTopics = await loadSavedTopics();
    const restoredPlan = await loadRevisionPlan();
    const restoredPrefs = await loadUserPreferences();

    assert.equal(restoredMaterials?.pyqs.length, 3);
    assert.equal(restoredTopics?.topics.length, analyzed.topics.length);
    assert.equal(restoredPlan?.days[0].completed, true);
    assert.equal(restoredPrefs.studentName, 'Aarav');
    assert.equal(restoredPrefs.themeMode, 'dark');
  });

  it('persists Light, Dark, and System theme modes and handles reset cleanly', async () => {
    assert.equal(LightColors.background, '#FFF8F0');
    assert.equal(DarkColors.background, '#121212');

    const initialPrefs = await loadUserPreferences();
    assert.equal(initialPrefs.themeMode, 'system');

    await updateThemePreference('dark');
    assert.equal((await loadUserPreferences()).themeMode, 'dark');

    await updateThemePreference('light');
    assert.equal((await loadUserPreferences()).themeMode, 'light');

    await resetUserProfilePreferences(true);
    const afterReset = await loadUserPreferences();
    assert.equal(afterReset.studentName, '');
    assert.equal(afterReset.themeMode, 'light');
  });
});

describe('Task 6: Academic Profiles, Subjects & Legacy Migration', () => {
  it('initializes First Year Engineering Sem 1 preset with AM1..PCE and supports custom subjects', async () => {
    const state = await getInitializedAcademicState();
    assert.equal(state.profiles.length, 1);
    assert.equal(state.profiles[0].courseName, 'First Year Engineering');
    assert.equal(state.profiles[0].semester, 'Semester 1');

    const codes = state.subjects.map((s) => s.shortCode);
    assert.deepEqual(codes, ['AM1', 'AP1', 'AC1', 'EM', 'BEE', 'PCE']);

    // Add custom subject, edit, archive, restore, delete
    const { subject: dsa } = await addCustomSubject({
      profileId: state.profiles[0].id,
      shortCode: 'dsa',
      name: 'Data Structures',
      academicYear: 'First Year',
      semester: 'Semester 1',
    });
    assert.equal(dsa.shortCode, 'DSA');

    const edited = await updateSubjectDetails(dsa.id, {
      shortCode: 'DS1',
      name: 'Data Structures 1',
    });
    assert.equal(
      edited.subjects.find((s) => s.id === dsa.id)?.shortCode,
      'DS1'
    );

    const archived = await setSubjectArchiveStatus(dsa.id, 'archived');
    assert.equal(
      archived.subjects.find((s) => s.id === dsa.id)?.status,
      'archived'
    );

    const restored = await setSubjectArchiveStatus(dsa.id, 'active');
    assert.equal(
      restored.subjects.find((s) => s.id === dsa.id)?.status,
      'active'
    );

    const deleted = await deleteSubjectPermanently(dsa.id);
    assert.equal(
      deleted.subjects.some((s) => s.id === dsa.id),
      false
    );

    // Also supports non-engineering presets
    const { profile: bsc } = await createProfileFromPresetAndActivate('bsc_sem_1');
    assert.equal(bsc.courseName, 'BSc');
  });

  it('migrates Task 1-5 legacy data into Unassigned Materials without losing or arbitrarily assigning records', async () => {
    await saveStudyMaterials({
      syllabus: SAMPLE_SYLLABUS,
      pyqs: createSamplePyqs(),
      updatedAt: '2026-12-10T01:00:00.000Z',
    });

    const migrated = await getInitializedAcademicState();
    assert.ok(migrated.unassigned);
    assert.equal(migrated.unassigned.syllabusText, SAMPLE_SYLLABUS);
    assert.equal(migrated.unassigned.pyqs.length, 3);
    assert.equal(migrated.syllabusDocs.length, 0);
    assert.equal(migrated.pyqDocs.length, 0);

    const am1 = migrated.subjects.find((s) => s.shortCode === 'AM1');
    assert.ok(am1);

    const afterSyl = await assignUnassignedSyllabusToSubject(am1.id);
    assert.equal(afterSyl.syllabusDocs.length, 1);
    assert.equal(afterSyl.syllabusDocs[0].subjectId, am1.id);
    assert.equal(afterSyl.unassigned?.syllabusText, null);

    const afterPyq = await assignUnassignedPyqToSubject(
      afterSyl.unassigned.pyqs[0].id,
      am1.id
    );
    assert.equal(afterPyq.pyqDocs.length, 1);
    assert.equal(afterPyq.pyqDocs[0].subjectId, am1.id);
    assert.equal(afterPyq.unassigned?.pyqs.length, 2);
  });
});

describe('Task 6: PDF Validation, Extraction, OCR & Multi-Subject Planner', () => {
  it('validates PDF integrity, rejects invalid/corrupted/encrypted/oversized files', () => {
    const validPdf = buildSyntheticPdf(['(Unit 1: Differentiation) Tj'], {
      compressed: true,
    });
    assert.equal(validatePdfBytes(validPdf, 'am1.pdf').valid, true);

    assert.equal(validatePdfBytes(validPdf, 'notes.docx').valid, false);
    assert.equal(
      validatePdfBytes(asciiToBytes('not a pdf'), 'bad.pdf').valid,
      false
    );

    const encryptedPdf = buildSyntheticPdf(['(Secret) Tj'], {
      encrypted: true,
    });
    assert.equal(validatePdfBytes(encryptedPdf, 'locked.pdf').valid, false);

    assert.equal(
      validatePdfBytes(
        validPdf,
        'huge.pdf',
        MAX_PDF_FILE_SIZE_BYTES + 1024,
        'application/pdf'
      ).valid,
      false
    );
  });

  it('extracts multi-page compressed PDF text and handles scanned PDFs honestly via OCR fallback', async () => {
    const multiPagePdf = buildSyntheticPdf(
      [
        '(Unit 1: Matrices and Eigenvalues) Tj\n0 -18 Td\n(Q1. Find eigenvalues of matrix A.) Tj',
        '(Unit 2: Partial Differentiation) Tj\n0 -18 Td\n(Q2. State Euler theorem.) Tj',
      ],
      { compressed: true }
    );

    const extracted = extractTextFromPdfBytes(multiPagePdf);
    assert.equal(extracted.pageCount, 2);
    assert.equal(extracted.isLikelyScanned, false);
    assert.ok(extracted.text.includes('Matrices and Eigenvalues'));
    assert.ok(extracted.text.includes('Partial Differentiation'));

    const scannedPdf = buildSyntheticPdf([''], { scannedImage: true });
    const scannedOut = extractTextFromPdfBytes(scannedPdf);
    assert.equal(scannedOut.isLikelyScanned, true);

    // Without native OCR adapter, does not fabricate text
    const ocrFallback = await runLocalPdfOcr(scannedPdf, scannedOut.pageCount);
    assert.equal(ocrFallback.success, false);
    assert.equal(ocrFallback.requiresDevBuild, true);
    assert.equal(ocrFallback.status, 'needs_manual_review');

    // With custom local OCR adapter registered, completes OCR
    setLocalOcrAdapter({
      name: 'MockLocalOCR',
      async recognizePdfPages() {
        return 'Q1. Explain Wave Optics interference.';
      },
    });
    const ocrWithAdapter = await runLocalPdfOcr(scannedPdf, 1);
    assert.equal(ocrWithAdapter.success, true);
    assert.equal(ocrWithAdapter.status, 'extraction_completed');
    assert.ok(ocrWithAdapter.text.includes('Wave Optics'));
  });

  it('isolates topics by subject, balances multi-subject plan, and round-trips .pyqbackup with PDFs', async () => {
    const state = await getInitializedAcademicState();
    const am1 = state.subjects.find((s) => s.shortCode === 'AM1');
    const ap1 = state.subjects.find((s) => s.shortCode === 'AP1');
    assert.ok(am1 && ap1);

    const am1SylPdf = buildSyntheticPdf(
      ['(Unit 1: Calculus) Tj\n0 -18 Td\n(- Integration, Waves) Tj'],
      { compressed: true }
    );
    const am1SylRes = await processPdfBytesForDocument({
      subjectId: am1.id,
      docId: 'am1_syl',
      originalFileName: 'am1_syllabus.pdf',
      bytes: am1SylPdf,
    });
    assert.equal(am1SylRes.extractionStatus, 'extraction_completed');

    await saveSubjectSyllabusDocument(am1.id, {
      id: 'am1_syl',
      originalFileName: am1SylRes.fileName,
      localFileUri: am1SylRes.localFileUri,
      extractedText: am1SylRes.extractedText,
      extractionStatus: am1SylRes.extractionStatus,
      fileSize: am1SylRes.fileSize,
      pageCount: am1SylRes.pageCount,
    });

    await upsertSubjectPyqDocument(am1.id, {
      id: 'am1_pyq1',
      examYear: '2024',
      paperTitle: 'End Sem',
      originalFileName: '',
      localFileUri: '',
      extractedText: 'Q1. Solve Integration by parts.\nQ2. Explain Waves equation.',
      extractionStatus: 'manual_entry',
      fileSize: 0,
    });

    await saveSubjectSyllabusDocument(ap1.id, {
      id: 'ap1_syl',
      originalFileName: '',
      localFileUri: '',
      extractedText: 'Unit 1: Optics\n- Wave Optics, Diffraction, Waves',
      extractionStatus: 'manual_entry',
      fileSize: 0,
    });

    await upsertSubjectPyqDocument(ap1.id, {
      id: 'ap1_pyq1',
      examYear: '2024',
      paperTitle: 'End Sem',
      originalFileName: '',
      localFileUri: '',
      extractedText: 'Q1. Explain Wave Optics and Diffraction.\nQ2. Explain Waves.',
      extractionStatus: 'manual_entry',
      fileSize: 0,
    });

    const am1Analysis = await runSubjectTopicAnalysis(am1.id, false);
    const ap1Analysis = await runSubjectTopicAnalysis(ap1.id, false);

    assert.equal(
      am1Analysis.result.topics.every((t) => t.subjectId === am1.id),
      true
    );
    assert.equal(
      ap1Analysis.result.topics.every((t) => t.subjectId === ap1.id),
      true
    );
    assert.notEqual(
      am1Analysis.result.topics[0].id,
      ap1Analysis.result.topics[0].id
    );

    const combinedTopics = [
      ...am1Analysis.result.topics,
      ...ap1Analysis.result.topics,
    ];
    const multiPlan = generateRevisionPlan(
      combinedTopics,
      {
        examDate: '2026-12-20',
        dailyHours: 2,
        topicConfidence: {},
        unavailableDates: [],
        selectedSubjectIds: [am1.id, ap1.id],
      },
      '2026-12-10'
    );
    await saveRevisionPlan(multiPlan);

    const scheduledCodes = new Set(
      multiPlan.days.map((d) => d.subjectShortCode).filter(Boolean)
    );
    assert.ok(scheduledCodes.has('AM1'));
    assert.ok(scheduledCodes.has('AP1'));

    // Multi-file .pyqbackup archive round trip including original PDF
    const { archiveBytes, pdfCount } = await buildMultiFileBackupArchive();
    assert.equal(pdfCount, 1);

    const validatedArchive = validateBackupBytes(archiveBytes);
    assert.equal(validatedArchive.valid, true);
    assert.equal(validatedArchive.summary?.pdfFilesCount, 1);

    memoryStore.clear();
    mockFiles.clear();

    await restoreFromBackupPayload(
      validatedArchive.payload,
      validatedArchive.embeddedPdfs
    );
    const restoredState = await getInitializedAcademicState();
    const restoredSyl = restoredState.syllabusDocs.find(
      (d) => d.subjectId === am1.id
    );
    assert.ok(restoredSyl?.localFileUri);
    assert.equal(mockFiles.has(restoredSyl.localFileUri), true);
  });
});

describe('Task 7: Optional Syllabus, Scanned PYQ Persistence, Combined Mapping & API Security', () => {
  it('analyzes PYQs cleanly without syllabus text (PYQ-Only mode) and updates status', async () => {
    const fsNode = require('node:fs');
    const pathNode = require('node:path');
    const {
      skipSubjectSyllabus,
      saveSubjectAiAnalysisResult,
      upsertSubjectPyqDocument,
      applyCombinedSyllabusMappingsToSubjects,
      saveCombinedSyllabusMappingRecord,
    } = require('@/services/subjectService');
    const {
      computeSubjectMaterialStatus,
    } = require('@/services/academicPresetService');
    const {
      splitCombinedSyllabusLocally,
    } = require('@/services/geminiBackendService');
    const {
      analyzeSubjectTopics,
    } = require('@/services/topicAnalysisService');

    const state = await getInitializedAcademicState();
    const em = state.subjects.find((s) => s.shortCode === 'EM');
    const bee = state.subjects.find((s) => s.shortCode === 'BEE');
    assert.ok(em && bee);

    // 1. Skip syllabus explicitly and confirm saving a scanned PYQ without extracted text works
    await skipSubjectSyllabus(em.id);
    const scannedPdf = buildSyntheticPdf([''], { scannedImage: true });
    const pyqSavedState = await upsertSubjectPyqDocument(em.id, {
      examYear: '2024',
      paperTitle: 'EM May 2024 Scanned',
      originalFileName: 'em-2024.pdf',
      localFileUri: 'doc://subject_pdfs/' + em.id + '/scanned.pdf',
      extractedText: '',
      extractionStatus: 'pdf_selected',
      pdfClassification: 'scanned',
      fileSize: scannedPdf.length,
      pageCount: 2,
    });

    const savedPyq = pyqSavedState.pyqDocs.find((d) => d.subjectId === em.id);
    assert.ok(savedPyq);
    assert.equal(savedPyq.pdfClassification, 'scanned');

    // 2. Also allow offline PYQ-only local analysis when PYQ has text & NO syllabus
    const textPyqResult = await analyzeSubjectTopics({
      subjectId: bee.id,
      subjectShortCode: bee.shortCode,
      syllabusText: '',
      pyqDocs: [
        {
          id: 'p1',
          examYear: '2024',
          paperTitle: '2024 End Sem',
          extractedText: 'Q1 Derive Thevenin equivalent theorem for DC circuit.\nQ2 Draw Phasor diagram for RLC series resonance.',
        },
        {
          id: 'p2',
          examYear: '2023',
          paperTitle: '2023 End Sem',
          extractedText: 'Q1 State Thevenin equivalent theorem and find load current.\nQ2 Explain RLC series resonance condition.',
        },
      ],
      existingResult: null,
      materialsUpdatedAt: '2026-12-10T02:00:00.000Z',
    });
    assert.ok(textPyqResult.topics.length > 0);
    assert.match(textPyqResult.providerName, /PYQ-Only|Offline/i);

    // 3. Save AI analysis result and verify subject status marks Analysis Completed without syllabus
    const afterAi = await saveSubjectAiAnalysisResult(em.id, {
      subjectId: em.id,
      subjectShortCode: 'EM',
      subjectName: em.name,
      provider: 'gemini',
      modelName: 'gemini-3.5-flash-lite',
      cached: false,
      cacheKey: 'hash_em_1',
      analyzedAt: '2026-12-10T03:00:00.000Z',
      papersAnalyzed: 1,
      examYears: ['2024'],
      totalQuestionsIdentified: 1,
      repeatedConceptsCount: 1,
      diagramQuestionsCount: 1,
      analysisMode: 'pyq_only',
      hasSyllabusContext: false,
      scannedVisualFallbackUsed: true,
      topics: [
        {
          id: `${em.id}__fbd`,
          subjectId: em.id,
          subjectShortCode: 'EM',
          topicName: 'Free Body Diagrams',
          moduleName: 'Equilibrium',
          frequencyCount: 3,
          appearedInYears: ['2024'],
          priority: 'High',
          priorityReason: 'Repeated beam FBD problems',
          matchedQuestions: [],
          relatedKeywords: ['fbd', 'beam'],
        },
      ],
      questions: [],
      exactRepeatedQuestions: [],
      conceptualRepetitions: [],
      numericalPatterns: [],
      diagramQuestions: [],
      importantPatterns: [],
      suggestedPreparation: {
        topicsToStudyFirst: ['Free Body Diagrams'],
        questionsToPractice: [],
        diagramsToUnderstand: [],
        weakAreasToRevise: [],
        limitedEvidenceTopics: [],
        disclaimer: 'Historical trend only.',
      },
      warnings: [],
    });

    const status = computeSubjectMaterialStatus({
      syllabusDoc: afterAi.syllabusDocs.find((d) => d.subjectId === em.id),
      pyqDocs: afterAi.pyqDocs.filter((d) => d.subjectId === em.id),
      topicsResult: afterAi.subjectTopics[em.id],
    });
    assert.equal(status, 'Analysis Completed');

    // 4. Combined semester syllabus local splitter & per-subject mapping without file duplication
    const split = splitCombinedSyllabusLocally(
      'AM1: Matrices and Eigenvalues, Differential Calculus\nBEE: DC Circuits, AC Phasor Analysis, Transformers',
      [
        state.subjects.find((s) => s.shortCode === 'AM1'),
        bee,
      ].filter(Boolean)
    );
    assert.equal(split.mappings.length, 2);

    const { record } = await saveCombinedSyllabusMappingRecord({
      profileId: state.activeProfileId,
      originalFileName: 'sem1-combined.pdf',
      localFileUri: 'doc://subject_pdfs/combined/c1.pdf',
      extractedFullText: 'AM1 & BEE combined',
      extractionStatus: 'extraction_completed',
      fileSize: 1024,
      mappings: split.mappings,
      unassignedSections: [],
    });
    const afterApply = await applyCombinedSyllabusMappingsToSubjects(
      record.id,
      record.mappings
    );
    const beeSyl = afterApply.syllabusDocs.find((d) => d.subjectId === bee.id);
    assert.equal(beeSyl?.sourceType, 'combined_syllabus');
    assert.equal(beeSyl?.localFileUri, '');
    assert.match(beeSyl?.extractedText ?? '', /DC Circuits/);

    // 5. Strict client security & single-AI-provider verification
    const clientPkg = fsNode.readFileSync(
      pathNode.resolve(__dirname, '../package.json'),
      'utf8'
    );
    const serverPkg = fsNode.readFileSync(
      pathNode.resolve(__dirname, '../server/package.json'),
      'utf8'
    );
    assert.equal(/openai|anthropic|groq|deepseek/i.test(clientPkg), false);
    assert.equal(/openai|anthropic|groq|deepseek/i.test(serverPkg), false);
    assert.match(serverPkg, /@google\/genai/);
  });

  it('decodes base64 PDFs and falls back cleanly when primary File API fails on Android URIs', async () => {
    const {
      decodeBase64ToBytes,
      readPickedUriBytes,
    } = require('@/services/pdfPickerService');

    const sampleBytes = buildSyntheticPdf(['Q1 Fallback Test Content']);
    const b64 = Buffer.from(sampleBytes).toString('base64');
    const decoded = decodeBase64ToBytes(b64);
    assert.deepEqual(Array.from(decoded), Array.from(sampleBytes));

    // Simulate a URI where MockFile.bytes() fails (e.g. Android unscoped cacheDir permission error)
    // but legacyFS/fetch fallback still reads the content cleanly.
    const uncachedContentUri = 'content://com.android.providers.downloads/doc/123';
    mockFiles.set(uncachedContentUri, sampleBytes);
    const origBytes = MockFile.prototype.bytes;
    MockFile.prototype.bytes = async function () {
      if (this.uri.startsWith('content://')) {
        throw new Error('InvalidPermissionException');
      }
      return origBytes.call(this);
    };
    try {
      const resolved = await readPickedUriBytes(uncachedContentUri);
      assert.deepEqual(Array.from(resolved), Array.from(sampleBytes));
    } finally {
      MockFile.prototype.bytes = origBytes;
    }
  });
});
