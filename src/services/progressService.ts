import {
  classifyPlanDays,
  formatDisplayDate,
  getTodayDateString,
} from '@/services/planGeneratorService';
import {
  ProgressSnapshot,
  RevisionPlan,
  StudyMaterials,
  TopicAnalysisResult,
} from '@/types/planner';

export function computeProgressSnapshot(
  _materials: StudyMaterials | null,
  topicAnalysis: TopicAnalysisResult | null,
  plan: RevisionPlan | null,
  todayStr = getTodayDateString()
): ProgressSnapshot {
  const topics = topicAnalysis?.topics ?? [];
  const totalTopics = topics.length;
  const highPriorityTopics = topics.filter((t) => t.priority === 'High').length;

  if (!plan || plan.days.length === 0) {
    return {
      hasPlan: false,
      completionPercent: 0,
      completedTasks: 0,
      pendingTasks: 0,
      missedTasks: 0,
      totalTasks: 0,
      totalTopics,
      completedTopics: 0,
      remainingTopics: totalTopics,
      highPriorityTopics,
      totalStudyHoursCompleted: 0,
      totalStudyHoursPlanned: 0,
      recentProgressBars: [],
    };
  }

  const { completed, pending, missed } = classifyPlanDays(plan.days, todayStr);
  const totalTasks = plan.days.length;
  const completionPercent = Math.round((completed.length / totalTasks) * 100);

  const completedTopicIds = new Set<string>();
  for (const day of completed) {
    for (const topicId of day.topicIds) {
      completedTopicIds.add(topicId);
    }
  }

  const matchedCompletedTopicsCount =
    totalTopics > 0
      ? topics.filter((t) => completedTopicIds.has(t.id)).length
      : completedTopicIds.size;

  const remainingTopics = Math.max(0, totalTopics - matchedCompletedTopicsCount);

  const totalMinutesCompleted = completed.reduce(
    (sum, day) => sum + day.estimatedMinutes,
    0
  );
  const totalMinutesPlanned = plan.days.reduce(
    (sum, day) => sum + day.estimatedMinutes,
    0
  );

  const sortedDays = [...plan.days].sort((a, b) => a.date.localeCompare(b.date));
  const recentWindow = sortedDays.slice(0, 7);

  const recentProgressBars = recentWindow.map((day) => ({
    label: `D${day.dayNumber}`,
    date: formatDisplayDate(day.date),
    completed: day.completed,
    missed: !day.completed && day.date < todayStr,
    hours: Number((day.estimatedMinutes / 60).toFixed(1)),
  }));

  return {
    hasPlan: true,
    completionPercent,
    completedTasks: completed.length,
    pendingTasks: pending.length,
    missedTasks: missed.length,
    totalTasks,
    totalTopics,
    completedTopics: matchedCompletedTopicsCount,
    remainingTopics,
    highPriorityTopics,
    totalStudyHoursCompleted: Number((totalMinutesCompleted / 60).toFixed(1)),
    totalStudyHoursPlanned: Number((totalMinutesPlanned / 60).toFixed(1)),
    recentProgressBars,
  };
}
