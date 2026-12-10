import {
  ConfidenceLevel,
  PlanSetupInput,
  PlanSetupValidationResult,
  RevisionPlan,
  RevisionPlanDay,
  RevisionTaskType,
  TopicAnalysisItem,
  TopicPriority,
} from '@/types/planner';

const PRIORITY_SCORE: Record<TopicPriority, number> = {
  High: 30,
  Medium: 18,
  Low: 8,
};

const CONFIDENCE_BOOST: Record<ConfidenceLevel, number> = {
  Low: 28,
  Medium: 10,
  High: 0,
};

export const ALL_TASK_TYPES: RevisionTaskType[] = [
  'Learn',
  'Revise',
  'Solve PYQs',
  'Practice weak areas',
  'Mock test / final revision',
];

export function formatDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateString(): string {
  return formatDateString(new Date());
}

export function parseDateString(value: string): Date | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return null;
  }

  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const parsed = parseDateString(dateStr);
  if (!parsed) {
    return dateStr;
  }
  const next = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate() + days
  );
  return formatDateString(next);
}

export function diffDaysBetween(startStr: string, endStr: string): number {
  const start = parseDateString(startStr);
  const end = parseDateString(endStr);
  if (!start || !end) {
    return 0;
  }

  const startUtc = Date.UTC(
    start.getFullYear(),
    start.getMonth(),
    start.getDate()
  );
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / (1000 * 60 * 60 * 24));
}

export function formatDisplayDate(dateStr: string): string {
  const parsed = parseDateString(dateStr);
  if (!parsed) {
    return dateStr;
  }
  return parsed.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) {
    return `${mins} min`;
  }
  if (mins === 0) {
    return hrs === 1 ? '1 hr' : `${hrs} hrs`;
  }
  return `${hrs} hr ${mins} min`;
}

export function getAvailableStudyDates(
  startDateStr: string,
  examDateStr: string,
  unavailableDates: string[]
): string[] {
  const totalSpan = diffDaysBetween(startDateStr, examDateStr);
  if (totalSpan <= 0) {
    return [];
  }

  const unavailableSet = new Set(unavailableDates);
  const dates: string[] = [];

  for (let offset = 0; offset < totalSpan; offset += 1) {
    const dateStr = addDaysToDateString(startDateStr, offset);
    if (!unavailableSet.has(dateStr)) {
      dates.push(dateStr);
    }
  }

  return dates;
}

export function validatePlanSetup(
  setup: PlanSetupInput,
  todayStr = getTodayDateString()
): PlanSetupValidationResult {
  const parsedExam = parseDateString(setup.examDate);
  if (!parsedExam) {
    return {
      isValid: false,
      examDateError: 'Enter a valid exam date (YYYY-MM-DD).',
      summaryMessage: 'Please enter a valid exam date in YYYY-MM-DD format.',
    };
  }

  const daysUntilExam = diffDaysBetween(todayStr, setup.examDate);
  if (daysUntilExam <= 0) {
    return {
      isValid: false,
      examDateError: 'Exam date must be in the future (after today).',
      summaryMessage: 'Exam date must be after today.',
    };
  }

  const availableDates = getAvailableStudyDates(
    todayStr,
    setup.examDate,
    setup.unavailableDates
  );

  if (availableDates.length === 0) {
    return {
      isValid: false,
      availabilityError:
        'All days before your exam are marked unavailable. Free up at least 2 study days or choose a later exam date.',
      summaryMessage: 'Not enough available study days before your exam.',
    };
  }

  if (availableDates.length < 2) {
    return {
      isValid: false,
      availabilityError:
        'Not enough time to create a revision plan. At least 2 available study days before your exam are required.',
      summaryMessage:
        'Not enough time to create a plan. Pick a later exam date or remove unavailable dates.',
    };
  }

  return { isValid: true };
}

function getTopicsPerDay(dailyHours: PlanSetupInput['dailyHours']): number {
  if (dailyHours === 1) {
    return 1;
  }
  if (dailyHours === 2 || dailyHours === 3) {
    return 2;
  }
  return 3;
}

function scoreTopicForSchedule(
  topic: TopicAnalysisItem,
  confidence: ConfidenceLevel,
  alreadyCoveredCount: number
): number {
  const base =
    PRIORITY_SCORE[topic.priority] +
    topic.frequencyCount * 15 +
    CONFIDENCE_BOOST[confidence];
  return base - alreadyCoveredCount * 22;
}

function buildScheduleDays(
  topics: TopicAnalysisItem[],
  setup: PlanSetupInput,
  availableDates: string[],
  initialCompletedCounts: Map<string, number>,
  existingFingerprints: Set<string>
): RevisionPlanDay[] {
  if (availableDates.length === 0 || topics.length === 0) {
    return [];
  }

  const dailyMinutes = setup.dailyHours * 60;
  const topicsPerDay = Math.min(getTopicsPerDay(setup.dailyHours), topics.length);
  const totalDays = availableDates.length;

  // Include buffer revision day + final mock day when enough days are available.
  const hasBufferAndFinal = totalDays >= 5;
  const finalMockDaysCount = totalDays >= 7 ? 2 : 1;
  const bufferDaysCount = hasBufferAndFinal ? 1 : 0;
  const coreDaysCount = Math.max(
    1,
    totalDays - finalMockDaysCount - bufferDaysCount
  );

  const coveredCount = new Map<string, number>(initialCompletedCounts);
  const subjectScheduledCount = new Map<string, number>();
  const generatedDays: RevisionPlanDay[] = [];
  let previousPrimaryTopicId: string | null = null;
  let previousSubjectId: string | null = null;

  for (let idx = 0; idx < totalDays; idx += 1) {
    const dateStr = availableDates[idx];
    const isBufferDay =
      hasBufferAndFinal &&
      idx >= coreDaysCount &&
      idx < coreDaysCount + bufferDaysCount;
    const isFinalPhase = idx >= coreDaysCount + bufferDaysCount;

    const rankedPool = [...topics].sort((a, b) => {
      const confA = setup.topicConfidence[a.id] ?? 'Medium';
      const confB = setup.topicConfidence[b.id] ?? 'Medium';
      const subjPenaltyA = a.subjectId
        ? (subjectScheduledCount.get(a.subjectId) ?? 0) * 24 +
          (a.subjectId === previousSubjectId ? 14 : 0)
        : 0;
      const subjPenaltyB = b.subjectId
        ? (subjectScheduledCount.get(b.subjectId) ?? 0) * 24 +
          (b.subjectId === previousSubjectId ? 14 : 0)
        : 0;
      const scoreA =
        scoreTopicForSchedule(a, confA, coveredCount.get(a.id) ?? 0) -
        subjPenaltyA -
        (a.id === previousPrimaryTopicId && topics.length > 1 ? 8 : 0);
      const scoreB =
        scoreTopicForSchedule(b, confB, coveredCount.get(b.id) ?? 0) -
        subjPenaltyB -
        (b.id === previousPrimaryTopicId && topics.length > 1 ? 8 : 0);
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }
      return b.frequencyCount - a.frequencyCount;
    });

    if (isFinalPhase) {
      const topFocusTopics = [...topics]
        .sort((a, b) => {
          const confA = setup.topicConfidence[a.id] ?? 'Medium';
          const confB = setup.topicConfidence[b.id] ?? 'Medium';
          return (
            scoreTopicForSchedule(b, confB, 0) -
            scoreTopicForSchedule(a, confA, 0)
          );
        })
        .slice(0, Math.min(3, topics.length));

      const uniqueShortCodes = Array.from(
        new Set(
          topFocusTopics
            .map((t) => t.subjectShortCode)
            .filter((code): code is string => Boolean(code))
        )
      );

      generatedDays.push({
        id: `day_${dateStr}_${idx}`,
        dayNumber: idx + 1,
        date: dateStr,
        subjectId:
          uniqueShortCodes.length === 1 ? topFocusTopics[0]?.subjectId : undefined,
        subjectShortCode:
          uniqueShortCodes.length > 0 ? uniqueShortCodes.join(' / ') : undefined,
        topicIds: topFocusTopics.map((t) => t.id),
        topics: topFocusTopics.map((t) => t.topicName),
        taskType: 'Mock test / final revision',
        estimatedMinutes: dailyMinutes,
        completed: false,
      });
      continue;
    }

    if (isBufferDay) {
      const bufferTopics = rankedPool.slice(0, Math.min(2, rankedPool.length));
      const bufferCodes = Array.from(
        new Set(
          bufferTopics
            .map((t) => t.subjectShortCode)
            .filter((code): code is string => Boolean(code))
        )
      );
      generatedDays.push({
        id: `day_${dateStr}_buffer`,
        dayNumber: idx + 1,
        date: dateStr,
        subjectId:
          bufferCodes.length === 1 ? bufferTopics[0]?.subjectId : undefined,
        subjectShortCode:
          bufferCodes.length > 0 ? bufferCodes.join(' / ') : undefined,
        topicIds: bufferTopics.map((t) => t.id),
        topics: bufferTopics.map((t) => t.topicName),
        taskType: 'Revise',
        estimatedMinutes: dailyMinutes,
        completed: false,
        isBufferDay: true,
      });
      continue;
    }

    const primaryTopic = rankedPool[0];
    const activeSubjectId = primaryTopic.subjectId;
    const sameSubjectPool = activeSubjectId
      ? rankedPool.filter((t) => t.subjectId === activeSubjectId)
      : rankedPool;
    const selectedTopics = (
      sameSubjectPool.length > 0 ? sameSubjectPool : rankedPool
    ).slice(0, topicsPerDay);

    previousPrimaryTopicId = primaryTopic.id;
    if (activeSubjectId) {
      previousSubjectId = activeSubjectId;
      subjectScheduledCount.set(
        activeSubjectId,
        (subjectScheduledCount.get(activeSubjectId) ?? 0) + 1
      );
    }

    const primaryConf = setup.topicConfidence[primaryTopic.id] ?? 'Medium';
    const primaryPassCount = coveredCount.get(primaryTopic.id) ?? 0;

    let taskType: RevisionTaskType;
    if (primaryPassCount === 0) {
      if (primaryConf === 'Low') {
        taskType = idx % 3 === 2 ? 'Practice weak areas' : 'Learn';
      } else if (primaryConf === 'High') {
        taskType = idx % 2 === 0 ? 'Revise' : 'Solve PYQs';
      } else {
        taskType = idx < Math.ceil(coreDaysCount * 0.45) ? 'Learn' : 'Revise';
      }
    } else if (primaryConf === 'Low') {
      taskType =
        primaryPassCount % 2 === 1 ? 'Practice weak areas' : 'Solve PYQs';
    } else if (idx >= Math.ceil(coreDaysCount * 0.5) && idx % 3 === 1) {
      taskType = 'Practice weak areas';
    } else {
      taskType = primaryPassCount % 2 === 1 ? 'Solve PYQs' : 'Revise';
    }

    const fingerprint = `${dateStr}|${taskType}|${selectedTopics
      .map((t) => t.id)
      .join(',')}`;
    if (existingFingerprints.has(fingerprint)) {
      continue;
    }
    existingFingerprints.add(fingerprint);

    for (const selected of selectedTopics) {
      coveredCount.set(selected.id, (coveredCount.get(selected.id) ?? 0) + 1);
    }

    generatedDays.push({
      id: `day_${dateStr}_${idx}`,
      dayNumber: idx + 1,
      date: dateStr,
      subjectId: primaryTopic.subjectId,
      subjectShortCode: primaryTopic.subjectShortCode,
      topicIds: selectedTopics.map((t) => t.id),
      topics: selectedTopics.map((t) => t.topicName),
      taskType,
      estimatedMinutes: dailyMinutes,
      completed: false,
    });
  }

  return generatedDays;
}

export function generateRevisionPlan(
  topics: TopicAnalysisItem[],
  setup: PlanSetupInput,
  todayStr = getTodayDateString()
): RevisionPlan {
  const validation = validatePlanSetup(setup, todayStr);
  if (!validation.isValid) {
    throw new Error(
      validation.summaryMessage ?? 'Unable to generate revision plan.'
    );
  }

  if (topics.length === 0) {
    throw new Error(
      'No analyzed topics found. Please add your syllabus and PYQs first.'
    );
  }

  const availableDates = getAvailableStudyDates(
    todayStr,
    setup.examDate,
    setup.unavailableDates
  );
  const days = buildScheduleDays(
    topics,
    setup,
    availableDates,
    new Map(),
    new Set()
  );
  const now = new Date().toISOString();

  return {
    setup,
    days,
    createdAt: now,
    updatedAt: now,
  };
}

export function regenerateRemainingPlan(
  existingPlan: RevisionPlan,
  topics: TopicAnalysisItem[],
  todayStr = getTodayDateString()
): RevisionPlan {
  if (diffDaysBetween(todayStr, existingPlan.setup.examDate) <= 0) {
    throw new Error(
      'Your exam date is today or has already passed. Update your exam date in Plan Setup to generate a new plan.'
    );
  }

  const completedDays = existingPlan.days.filter((day) => day.completed);
  const completedDatesSet = new Set(completedDays.map((day) => day.date));
  const initialCounts = new Map<string, number>();
  const existingFingerprints = new Set<string>();

  for (const day of completedDays) {
    existingFingerprints.add(
      `${day.date}|${day.taskType}|${day.topicIds.join(',')}`
    );
    for (const topicId of day.topicIds) {
      initialCounts.set(topicId, (initialCounts.get(topicId) ?? 0) + 1);
    }
  }

  const remainingDates = getAvailableStudyDates(
    todayStr,
    existingPlan.setup.examDate,
    existingPlan.setup.unavailableDates
  ).filter((dateStr) => !completedDatesSet.has(dateStr));

  if (remainingDates.length === 0) {
    throw new Error(
      'No available study days remain before your exam. Adjust your exam date or unavailable dates in Plan Setup.'
    );
  }

  const newRemainingDays = buildScheduleDays(
    topics,
    existingPlan.setup,
    remainingDates,
    initialCounts,
    existingFingerprints
  );

  const combinedDays = [...completedDays, ...newRemainingDays]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day, index) => ({
      ...day,
      dayNumber: index + 1,
    }));

  return {
    ...existingPlan,
    days: combinedDays,
    updatedAt: new Date().toISOString(),
  };
}

export function classifyPlanDays(
  days: RevisionPlanDay[],
  todayStr = getTodayDateString()
): {
  completed: RevisionPlanDay[];
  pending: RevisionPlanDay[];
  missed: RevisionPlanDay[];
} {
  const completed: RevisionPlanDay[] = [];
  const pending: RevisionPlanDay[] = [];
  const missed: RevisionPlanDay[] = [];

  for (const day of days) {
    if (day.completed) {
      completed.push(day);
    } else if (diffDaysBetween(day.date, todayStr) > 0) {
      missed.push(day);
    } else {
      pending.push(day);
    }
  }

  return { completed, pending, missed };
}

export function updateScheduledTask(
  plan: RevisionPlan,
  dayId: string,
  updates: {
    date: string;
    taskType: RevisionTaskType;
    estimatedMinutes: number;
    topics: string[];
    topicIds: string[];
  },
  todayStr = getTodayDateString()
): { updatedPlan?: RevisionPlan; error?: string } {
  const targetDate = updates.date.trim();
  if (!parseDateString(targetDate)) {
    return { error: 'Enter a valid date in YYYY-MM-DD format.' };
  }

  if (diffDaysBetween(targetDate, plan.setup.examDate) <= 0) {
    return { error: 'Task date must be before your exam date.' };
  }

  if (diffDaysBetween(todayStr, targetDate) < 0) {
    return { error: 'Cannot reschedule a task to a past date.' };
  }

  if (plan.setup.unavailableDates.includes(targetDate)) {
    return {
      error: 'That date is marked unavailable. Choose another available date.',
    };
  }

  const maxDailyMinutes = plan.setup.dailyHours * 60;
  if (updates.estimatedMinutes < 15 || updates.estimatedMinutes > maxDailyMinutes) {
    return {
      error: `Duration must be between 15 min and ${formatDuration(maxDailyMinutes)} (your daily limit).`,
    };
  }

  const otherMinutesOnTargetDate = plan.days
    .filter((d) => d.id !== dayId && d.date === targetDate && !d.completed)
    .reduce((sum, d) => sum + d.estimatedMinutes, 0);

  if (otherMinutesOnTargetDate + updates.estimatedMinutes > maxDailyMinutes) {
    return {
      error: `Moving this task would exceed your ${formatDuration(maxDailyMinutes)} daily study limit on ${formatDisplayDate(targetDate)}.`,
    };
  }

  if (updates.topics.length === 0) {
    return { error: 'Select or keep at least one topic for this task.' };
  }

  const nextDays = plan.days
    .map((day) => {
      if (day.id !== dayId) {
        return day;
      }
      const nextCodes = Array.from(
        new Set(
          updates.topicIds
            .map((tid) => {
              if (tid.includes('__')) {
                return undefined;
              }
              return undefined;
            })
            .filter(Boolean)
        )
      );
      void nextCodes;
      return {
        ...day,
        date: targetDate,
        taskType: updates.taskType,
        estimatedMinutes: updates.estimatedMinutes,
        topics: updates.topics,
        topicIds: updates.topicIds,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day, index) => ({
      ...day,
      dayNumber: index + 1,
    }));

  return {
    updatedPlan: {
      ...plan,
      days: nextDays,
      updatedAt: new Date().toISOString(),
    },
  };
}
