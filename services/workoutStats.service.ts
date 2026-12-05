import { api } from './api';
import type {
  ExerciseProgress,
  PlanAdherence,
  StateHistory,
  StatsEnvelope,
  StatsRange,
  WorkoutBreakdown,
  WorkoutOverview,
  WorkoutTrend,
} from '../types/workoutStats';

async function get<T>(path: string): Promise<T> {
  const { data } = await api.get<StatsEnvelope<T>>(path);
  return data.data;
}

export const workoutStatsService = {
  getOverview: (range: StatsRange = 7) => get<WorkoutOverview>(`/workout-stats/overview?range=${range}`),
  getTrend: (range: StatsRange = 30) => get<WorkoutTrend>(`/workout-stats/trend?range=${range}`),
  getBreakdown: (range: StatsRange = 30) =>
    get<WorkoutBreakdown>(`/workout-stats/breakdown?range=${range}`),
  getExerciseProgress: (exerciseId: number, range: StatsRange = 90) =>
    get<ExerciseProgress>(`/workout-stats/exercise-progress?exerciseId=${exerciseId}&range=${range}`),
  getPlanAdherence: (weeks = 8) => get<PlanAdherence>(`/workout-stats/plan-adherence?weeks=${weeks}`),
  getStateHistory: (range: StatsRange = 30) =>
    get<StateHistory>(`/workout-stats/state-history?range=${range}`),
};
