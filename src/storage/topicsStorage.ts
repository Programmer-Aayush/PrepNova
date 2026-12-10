import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  CURRENT_DATA_VERSION,
  TopicAnalysisItem,
  TopicAnalysisResult,
  TopicMatchedQuestion,
  TopicPriority,
} from '@/types/planner';

const TOPICS_STORAGE_KEY = '@pyq_revision_planner/topic_analysis';

function isValidPriority(value: unknown): value is TopicPriority {
  return value === 'High' || value === 'Medium' || value === 'Low';
}

export function migrateTopicAnalysis(raw: unknown): TopicAnalysisResult | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const parsed = raw as Partial<TopicAnalysisResult>;
  if (!Array.isArray(parsed.topics)) {
    return null;
  }

  const topics: TopicAnalysisItem[] = parsed.topics
    .filter(
      (item): item is TopicAnalysisItem =>
        Boolean(item && typeof item === 'object' && typeof item.topicName === 'string')
    )
    .map((item, idx) => {
      const matchedQuestions: TopicMatchedQuestion[] = Array.isArray(
        item.matchedQuestions
      )
        ? item.matchedQuestions
        : [];
      const relatedKeywords: string[] = Array.isArray(item.relatedKeywords)
        ? item.relatedKeywords.filter((kw): kw is string => typeof kw === 'string')
        : [];

      return {
        id:
          typeof item.id === 'string' && item.id.trim().length > 0
            ? item.id
            : `topic_migrated_${idx}`,
        topicName: item.topicName,
        originalTopicName:
          typeof item.originalTopicName === 'string'
            ? item.originalTopicName
            : item.topicName,
        moduleName:
          typeof item.moduleName === 'string' ? item.moduleName : 'General Syllabus',
        frequencyCount:
          typeof item.frequencyCount === 'number' ? item.frequencyCount : 0,
        appearedInYears: Array.isArray(item.appearedInYears)
          ? item.appearedInYears.filter((y): y is string => typeof y === 'string')
          : [],
        priority: isValidPriority(item.priority) ? item.priority : 'Low',
        matchedQuestions,
        relatedKeywords,
        isManuallyEdited: Boolean(item.isManuallyEdited),
      };
    });

  return {
    version: CURRENT_DATA_VERSION,
    topics,
    analyzedAt:
      typeof parsed.analyzedAt === 'string'
        ? parsed.analyzedAt
        : new Date().toISOString(),
    materialsUpdatedAt:
      typeof parsed.materialsUpdatedAt === 'string'
        ? parsed.materialsUpdatedAt
        : undefined,
    totalPyqsAnalyzed:
      typeof parsed.totalPyqsAnalyzed === 'number' ? parsed.totalPyqsAnalyzed : 0,
    providerName:
      typeof parsed.providerName === 'string'
        ? parsed.providerName
        : 'Local Keyword Analyzer',
  };
}

export async function loadSavedTopics(): Promise<TopicAnalysisResult | null> {
  try {
    const raw = await AsyncStorage.getItem(TOPICS_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return migrateTopicAnalysis(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function saveSavedTopics(
  result: TopicAnalysisResult
): Promise<void> {
  const payload: TopicAnalysisResult = {
    ...result,
    version: CURRENT_DATA_VERSION,
  };
  await AsyncStorage.setItem(TOPICS_STORAGE_KEY, JSON.stringify(payload));
}

export async function clearSavedTopics(): Promise<void> {
  await AsyncStorage.removeItem(TOPICS_STORAGE_KEY);
}
