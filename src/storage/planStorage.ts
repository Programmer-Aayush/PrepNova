import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  CURRENT_DATA_VERSION,
  RevisionPlan,
  RevisionPlanDay,
} from '@/types/planner';

const REVISION_PLAN_STORAGE_KEY = '@pyq_revision_planner/revision_plan';

export function migrateRevisionPlan(raw: unknown): RevisionPlan | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const parsed = raw as Partial<RevisionPlan>;
  if (!parsed.setup || !Array.isArray(parsed.days)) {
    return null;
  }

  const days: RevisionPlanDay[] = parsed.days
    .filter((d): d is RevisionPlanDay => Boolean(d && typeof d === 'object'))
    .map((day, index) => ({
      id:
        typeof day.id === 'string' && day.id.trim().length > 0
          ? day.id
          : `day_${day.date ?? index}`,
      dayNumber: typeof day.dayNumber === 'number' ? day.dayNumber : index + 1,
      date: typeof day.date === 'string' ? day.date : '',
      topicIds: Array.isArray(day.topicIds) ? day.topicIds : [],
      topics: Array.isArray(day.topics) ? day.topics : [],
      taskType: day.taskType ?? 'Revise',
      estimatedMinutes:
        typeof day.estimatedMinutes === 'number' ? day.estimatedMinutes : 60,
      completed: Boolean(day.completed),
      isBufferDay: Boolean(day.isBufferDay),
    }));

  return {
    version: CURRENT_DATA_VERSION,
    setup: {
      examDate: parsed.setup.examDate ?? '',
      dailyHours: parsed.setup.dailyHours ?? 2,
      topicConfidence: parsed.setup.topicConfidence ?? {},
      unavailableDates: Array.isArray(parsed.setup.unavailableDates)
        ? parsed.setup.unavailableDates
        : [],
    },
    days,
    createdAt:
      typeof parsed.createdAt === 'string'
        ? parsed.createdAt
        : new Date().toISOString(),
    updatedAt:
      typeof parsed.updatedAt === 'string'
        ? parsed.updatedAt
        : new Date().toISOString(),
  };
}

export async function loadRevisionPlan(): Promise<RevisionPlan | null> {
  try {
    const raw = await AsyncStorage.getItem(REVISION_PLAN_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return migrateRevisionPlan(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function saveRevisionPlan(plan: RevisionPlan): Promise<void> {
  const payload: RevisionPlan = {
    ...plan,
    version: CURRENT_DATA_VERSION,
  };
  await AsyncStorage.setItem(
    REVISION_PLAN_STORAGE_KEY,
    JSON.stringify(payload)
  );
}

export async function clearRevisionPlan(): Promise<void> {
  await AsyncStorage.removeItem(REVISION_PLAN_STORAGE_KEY);
}
