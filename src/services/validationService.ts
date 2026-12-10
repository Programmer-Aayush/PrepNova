import {
  MaterialsValidationResult,
  PyqFieldError,
  PyqPaper,
} from '@/types/planner';

const MIN_REQUIRED_PYQS = 2;

export function validateMaterialsInput(
  syllabus: string,
  pyqs: PyqPaper[]
): MaterialsValidationResult {
  const pyqErrors: Record<string, PyqFieldError> = {};
  let syllabusError: string | undefined;
  let pyqCountError: string | undefined;

  if (!syllabus.trim()) {
    syllabusError = 'Please enter your course syllabus before saving.';
  }

  if (pyqs.length < MIN_REQUIRED_PYQS) {
    pyqCountError = `Please include at least ${MIN_REQUIRED_PYQS} PYQ papers.`;
  }

  let completePyqCount = 0;

  for (const pyq of pyqs) {
    const fieldError: PyqFieldError = {};
    const hasTitle = pyq.title.trim().length > 0;
    const hasContent = pyq.content.trim().length > 0;

    if (!hasTitle) {
      fieldError.title = 'Enter a year or exam title (e.g., 2024 End-Sem).';
    }
    if (!hasContent) {
      fieldError.content = 'Paste the question paper text for this PYQ.';
    }

    if (hasTitle && hasContent) {
      completePyqCount += 1;
    } else {
      pyqErrors[pyq.id] = fieldError;
    }
  }

  if (!pyqCountError && completePyqCount < MIN_REQUIRED_PYQS) {
    pyqCountError = `At least ${MIN_REQUIRED_PYQS} complete PYQs are required.`;
  }

  const hasPyqFieldErrors = Object.keys(pyqErrors).length > 0;
  const isValid = !syllabusError && !pyqCountError && !hasPyqFieldErrors;

  let summaryMessage: string | undefined;
  if (!isValid) {
    summaryMessage =
      syllabusError ??
      pyqCountError ??
      'Please complete the highlighted fields in your PYQ cards.';
  }

  return {
    isValid,
    syllabusError,
    pyqCountError,
    pyqErrors,
    summaryMessage,
  };
}
