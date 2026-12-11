import type {
  AnalysisMode,
  PreparedPdfDocument,
  PyqPaperInputMeta,
  SubjectMappingTarget,
} from '../types.js';

function getSubjectVisualGuidance(shortCode: string, subjectName: string): string {
  const code = shortCode.toUpperCase();
  const name = subjectName.toLowerCase();

  if (code === 'AM1' || name.includes('math')) {
    return 'Focus on mathematical expressions, integration, differentiation, matrices, determinants, series, graphs, and step-by-step equations.';
  }
  if (code === 'AP1' || name.includes('physics')) {
    return 'Focus on wave optics, interference/diffraction diagrams, quantum/energy-level illustrations, semiconductor band diagrams, graphs, derivations, and numericals.';
  }
  if (code === 'AC1' || name.includes('chem')) {
    return 'Focus on chemical structures, molecular/polymer diagrams, reaction schemes, balanced chemical equations, spectroscopy/electrochemistry cells, and numericals.';
  }
  if (code === 'EM' || name.includes('mechanics')) {
    return 'Pay special attention to free-body diagrams (FBDs), force systems, support reactions, beams, trusses, centroid/moment illustrations, friction wedges, and kinematics diagrams.';
  }
  if (code === 'BEE' || name.includes('electrical') || name.includes('electronic')) {
    return 'Pay special attention to electrical circuit diagrams, RLC networks, op-amp/diode/transistor symbols, component labels/values, phasor diagrams, and waveforms.';
  }
  if (code === 'PCE' || name.includes('communication') || name.includes('ethics')) {
    return 'Focus on theory questions, technical communication scenarios, case studies, ethical reasoning prompts, and letter/report formats.';
  }
  return 'Extract both readable text and any technical diagrams, graphs, formulas, circuits, structures, or illustrations accurately.';
}

export function buildPyqAnalysisPrompt(params: {
  subjectId: string;
  subjectShortCode: string;
  subjectName: string;
  analysisMode: AnalysisMode;
  syllabusText: string;
  papers: {
    meta: PyqPaperInputMeta;
    preparedPdf?: PreparedPdfDocument;
  }[];
  visualFallbackPageMode?: boolean;
}): string {
  const paperRoster = params.papers
    .map((p, i) => {
      const pdfInfo = p.preparedPdf
        ? `PDF "${p.preparedPdf.originalFileName}" (${p.preparedPdf.pageCount} pages, detected=${p.preparedPdf.classification})`
        : 'Manual/text input';
      return `- Paper ${i + 1}: paperId="${p.meta.paperId}", examYear="${p.meta.examYear || 'Unknown Year'}", title="${p.meta.paperTitle || 'Question Paper'}", source=${pdfInfo}`;
    })
    .join('\n');

  const syllabusSection = params.syllabusText.trim()
    ? `SYLLABUS CONTEXT (${params.analysisMode === 'combined_syllabus_pyq' ? 'Combined Semester Syllabus Section' : 'Subject Syllabus'}):\n"""\n${params.syllabusText.trim().slice(0, 18000)}\n"""`
    : 'NO SYLLABUS PROVIDED (MODE A: PYQ-Only Trend Analysis). Do NOT ask for syllabus or complain it is missing; infer modules/topics cleanly from historical PYQ evidence alone.';

  const textEvidenceBlocks = params.papers
    .map((p) => {
      const extracted =
        p.preparedPdf?.combinedExtractedText ||
        p.meta.manualOrExtractedText ||
        '';
      if (!extracted.trim()) {
        return `Paper paperId="${p.meta.paperId}" (${p.meta.examYear}): No local text extracted — inspect the attached PDF or rendered page images visually page-by-page.`;
      }
      return `Locally extracted text hint for paperId="${p.meta.paperId}" (${p.meta.examYear}):\n"""\n${extracted.trim().slice(0, 14000)}\n"""`;
    })
    .join('\n\n');

  return `You are an expert engineering & university exam analyst analyzing Previous Year Question Papers (PYQs) ONLY from the attached documents and text for:
Subject: ${params.subjectShortCode} – ${params.subjectName} (subjectId: "${params.subjectId}")
Analysis Mode: ${params.analysisMode}
Visual Domain Guidance: ${getSubjectVisualGuidance(params.subjectShortCode, params.subjectName)}
${params.visualFallbackPageMode ? '\nIMPORTANT: You are receiving ordered rendered PNG images of scanned/hybrid PDF pages. Read every visible question, sub-question, equation, and diagram label carefully and preserve the exact labeled pageNumber.' : ''}

PAPERS SUBMITTED:
${paperRoster}

${syllabusSection}

${textEvidenceBlocks}

STRICT RULES:
1. Analyze ONLY ${params.subjectShortCode} – ${params.subjectName}. Never invent questions or topics from unrelated subjects.
2. For EVERY attached PDF or rendered page image, inspect BOTH selectable text AND visual diagrams/circuits/FBDs/structures/equations/graphs. Never ignore diagrams in hybrid PDFs just because text exists.
3. Preserve accurate paperId, examYear, questionNumber, and original 1-based pageNumber for every question and diagram.
4. If diagram text or handwritten labels are blurry or unreadable, explicitly mark "[uncertain - verify original page]" inside diagramDescription and set extractionConfidence to "Low" or "Medium" — NEVER fabricate diagram values or unreadable text.
5. Never promise or guarantee that any topic or question will definitely appear in the upcoming exam; express priority purely as historical PYQ evidence ("Very Frequently Repeated", "Frequently Tested", "Repeated Concept", "Important Numerical Pattern", "Limited Historical Evidence").
6. Return ONLY valid JSON matching this exact structure (no markdown commentary outside JSON):
{
  "questions": [
    {
      "id": "string",
      "paperId": "exact paperId from PAPERS SUBMITTED",
      "examYear": "string",
      "pageNumber": 1,
      "questionNumber": "Q1(a)",
      "questionText": "clear full question statement",
      "relatedTopic": "concise normalized topic name",
      "moduleName": "unit/module name or PYQ Trend Module",
      "categories": ["Theory" | "Numerical" | "Derivation" | "Diagram-based" | "Circuit-based" | "Graph-based" | "Chemical structure or reaction-based" | "Case study" | "Short answer" | "Long answer" | "Multi-step problems"],
      "difficulty": "Easy" | "Medium" | "Hard",
      "marks": "e.g. 6M or empty",
      "hasVisualContent": true | false,
      "diagramDescription": "description of diagram/circuit/graph/structure if present",
      "formulasOrConcepts": ["string"],
      "extractionConfidence": "High" | "Medium" | "Low"
    }
  ],
  "topics": [
    {
      "topicName": "concise topic name (Top 10-15)",
      "moduleName": "string",
      "frequencyCount": 3,
      "appearedInYears": ["2024", "2023"],
      "priority": "High" | "Medium" | "Low",
      "priorityReason": "specific historical reason citing years/repetition/marks",
      "trendLabel": "Very Frequently Repeated" | "Frequently Tested" | "Repeated Concept" | "Important Numerical Pattern" | "Limited Historical Evidence",
      "relatedKeywords": ["keyword1", "keyword2"],
      "supportingQuestionIds": ["question id strings"],
      "pageReferences": [{"paperId": "string", "examYear": "string", "pageNumber": 1, "questionNumber": "Q1(a)"}],
      "hasLimitedEvidence": false
    }
  ],
  "exactRepeatedQuestions": [
    {
      "canonicalQuestion": "string",
      "topicName": "string",
      "occurrences": [{"paperId": "string", "examYear": "string", "pageNumber": 1, "questionNumber": "Q2(b)", "questionExcerpt": "string"}],
      "explanation": "string"
    }
  ],
  "conceptualRepetitions": [
    {
      "canonicalQuestion": "shared underlying concept asked differently",
      "topicName": "string",
      "occurrences": [{"paperId": "string", "examYear": "string", "pageNumber": 1, "questionNumber": "Q3(a)", "questionExcerpt": "string"}],
      "explanation": "string"
    }
  ],
  "numericalPatterns": [
    {
      "patternTitle": "string",
      "topicName": "string",
      "formulaOrMethod": "string",
      "typicalSteps": ["step 1", "step 2"],
      "occurrences": [{"paperId": "string", "examYear": "string", "pageNumber": 1, "questionNumber": "Q4(b)"}]
    }
  ],
  "diagramQuestions": [
    {
      "paperId": "string",
      "examYear": "string",
      "pageNumber": 1,
      "questionNumber": "Q1(c)",
      "visualType": "Free-Body Diagram | Electrical Circuit | Chemical Structure | Graph | Ray Diagram | Equation Sheet",
      "diagramDescription": "detailed description of visual content",
      "relatedTopic": "string",
      "keyElementsOrLabels": ["string"]
    }
  ],
  "importantPatterns": [
    {
      "category": "Numerical Patterns" | "Important Derivations" | "Frequently Tested Theory" | "Diagram-Based Problems" | "Application & Case Studies",
      "items": [{"title": "string", "topicName": "string", "evidenceCount": 2, "years": ["2024"], "pageRefs": ["2024 p.2"]}]
    }
  ],
  "suggestedPreparation": {
    "topicsToStudyFirst": ["string"],
    "questionsToPractice": ["string"],
    "diagramsToUnderstand": ["string"],
    "weakAreasToRevise": ["string"],
    "limitedEvidenceTopics": ["string"]
  }
}`;
}

export function buildCombinedSyllabusMappingPrompt(params: {
  targets: SubjectMappingTarget[];
  extractedTextHint?: string;
}): string {
  const subjectList = params.targets
    .map(
      (s) =>
        `- subjectId="${s.subjectId}", shortCode="${s.shortCode}", subjectName="${s.name}"`
    )
    .join('\n');

  const hintBlock = params.extractedTextHint?.trim()
    ? `\nLocally extracted syllabus text:\n"""\n${params.extractedTextHint.trim().slice(0, 24000)}\n"""`
    : '';

  return `You are extracting and splitting a COMBINED SEMESTER SYLLABUS document into subject-specific sections.
Match content carefully to these student subjects:
${subjectList}
${hintBlock}

RULES:
1. Extract units, modules, and topic lists belonging to each matching subject. Do NOT mix content between subjects.
2. Put any syllabus preamble, general exam rules, or subjects not matching the target list into "unassignedSections".
3. Never fabricate topics that are not in the attached syllabus document.
4. Return ONLY valid JSON matching:
{
  "extractedFullText": "concise full extracted syllabus overview",
  "mappings": [
    {
      "subjectId": "exact subjectId",
      "shortCode": "exact shortCode",
      "extractedSyllabusText": "clean units/modules/topics text for this subject",
      "modulesDetected": ["Module 1: ...", "Module 2: ..."],
      "confidence": "High" | "Medium" | "Low",
      "pageNumbers": [1, 2]
    }
  ],
  "unassignedSections": ["string"],
  "warnings": ["string"]
}`;
}
