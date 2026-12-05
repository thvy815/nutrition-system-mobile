export type StatsRange = 7 | 30 | 90 | 180 | 365;
export type StatsTrend = 'up' | 'down' | 'flat';

export interface StatsMetric {
  value: number | null;
  previous: number | null;
  change: number | null;
  /** null khi kỳ trước bằng 0 (không có mốc so sánh) -> hiển thị "mới". */
  changePercent: number | null;
  trend: StatsTrend;
  higherIsBetter: boolean;
}

export interface WorkoutOverview {
  range: number;
  from: string;
  to: string;
  hasData: boolean;
  metrics: {
    sessions: StatsMetric;
    trainingDays: StatsMetric;
    totalMinutes: StatsMetric;
    totalCalories: StatsMetric;
    totalSets: StatsMetric;
    totalReps: StatsMetric;
    avgDifficulty: StatsMetric;
    avgPerformance: StatsMetric;
  };
  streak: { current: number; longest: number };
  weeklyStreak?: { current: number; longest: number; minRate: number };
  bestDay: { date: string; calories: number } | null;
}

export interface TrendPoint {
  date: string;
  sessions: number;
  trainingDays: number;
  minutes: number;
  calories: number;
  avgDifficulty: number | null;
  avgPerformance: number | null;
  avgFatigueImpact: number | null;
}
export interface WorkoutTrend {
  range: number;
  groupBy: 'day' | 'week';
  points: TrendPoint[];
}

export interface DistributionItem {
  name: string;
  count: number;
  minutes: number;
  percent: number;
}
export interface WorkoutBreakdown {
  range: number;
  totalSessions: number;
  muscleGroups: DistributionItem[];
  intensity: DistributionItem[];
  focus: DistributionItem[];
  topExercises: {
    exerciseId: number;
    name: string;
    count: number;
    calories: number;
    avgPerformance: number | null;
  }[];
}

export interface ExerciseProgress {
  range: number;
  exerciseId: number;
  name: string;
  points: {
    date: string;
    sets: number;
    reps: number;
    durationMinutes: number;
    calories: number;
    difficulty: number | null;
    performance: number | null;
  }[];
  change: {
    reps: StatsMetric;
    performance: StatsMetric;
    difficulty: StatsMetric;
  } | null;
}

export interface PlanAdherence {
  weeks: {
    week: number;
    weekStartDate: string | null;
    isActive: boolean;
    workoutDays: number;
    completedDays: number;
    skippedDays: number;
    completionRate: number;
    targetCalories: number;
    plannedCalories: number;
    burnedCalories: number;
  }[];
  averageCompletionRate: number;
}

export interface StateHistory {
  range: number;
  points: {
    date: string;
    readiness: number | null;
    fatigue: number | null;
    recovery: number | null;
    status: string | null;
    action: string | null;
  }[];
}

export interface StatsEnvelope<T> {
  success: boolean;
  data: T;
}
