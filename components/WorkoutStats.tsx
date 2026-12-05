import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Chip, EmptyState, ErrorState, LoadingState, ScoreBar, SectionHeader, Segmented } from './ui';
import {
  BORDER_RADIUS,
  BOTTOM_SPACER,
  COLORS,
  METRIC_COLORS,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../constants/theme';
import { getErrorMessage } from '../services/api';
import { workoutStatsService } from '../services/workoutStats.service';
import type {
  ExerciseProgress,
  PlanAdherence,
  StateHistory,
  StatsMetric,
  StatsRange,
  WorkoutBreakdown,
  WorkoutOverview,
  WorkoutTrend,
} from '../types/workoutStats';

const INTENSITY_VI: Record<string, string> = { light: 'Nhẹ', moderate: 'Vừa', vigorous: 'Mạnh' };

const RANGE_OPTIONS: { value: `${StatsRange}`; label: string }[] = [
  { value: '7', label: '7 ngày' },
  { value: '30', label: '30 ngày' },
  { value: '90', label: '90 ngày' },
];

const fmt = (n: number | null | undefined, digits = 0) =>
  typeof n === 'number' && isFinite(n)
    ? n.toLocaleString('vi-VN', { maximumFractionDigits: digits })
    : '—';

const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-');
  return d && m ? `${d}/${m}` : iso;
};

/* ------------------------------------------------------------------ */
/* KPI card                                                            */
/* ------------------------------------------------------------------ */

function trendColor(m: StatsMetric) {
  if (m.trend === 'flat') return COLORS.textMuted;
  const good = (m.trend === 'up') === m.higherIsBetter;
  return good ? COLORS.success : COLORS.error;
}

function ChangeLabel({ metric }: { metric: StatsMetric }) {
  if (metric.value === null) return null;
  const color = trendColor(metric);
  const icon =
    metric.trend === 'up' ? 'arrow-up' : metric.trend === 'down' ? 'arrow-down' : 'remove';

  // Kỳ trước bằng 0 -> không có % để so sánh
  const isNew = metric.previous !== null && metric.changePercent === null && metric.trend !== 'flat';
  const text = isNew
    ? 'Mới'
    : metric.changePercent === null
      ? 'Chưa có mốc so sánh'
      : `${Math.abs(metric.changePercent)}%`;

  return (
    <View style={styles.changeRow}>
      <Ionicons name={icon} size={12} color={color} />
      <Text style={[styles.changeText, { color }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const KpiCard = memo(function KpiCard({
  icon,
  label,
  metric,
  unit,
  color,
  digits = 0,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  metric: StatsMetric;
  unit?: string;
  color: string;
  digits?: number;
}) {
  return (
    <View style={styles.kpi}>
      <View style={[styles.kpiIcon, { backgroundColor: `${color}1A` }]}>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      <Text style={styles.kpiLabel} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.kpiValueRow}>
        <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>
          {fmt(metric.value, digits)}
        </Text>
        {unit && metric.value !== null ? <Text style={styles.kpiUnit}>{unit}</Text> : null}
      </View>
      <ChangeLabel metric={metric} />
    </View>
  );
});

/* ------------------------------------------------------------------ */
/* Bar chart (thuần View, không cần thư viện)                          */
/* ------------------------------------------------------------------ */

function BarChart({
  data,
  color,
  height = 120,
  max,
  formatTop,
}: {
  data: { label: string; value: number }[];
  color: string;
  height?: number;
  max?: number;
  formatTop?: (v: number) => string;
}) {
  const top = Math.max(max ?? 0, ...data.map((d) => d.value), 1);
  const dense = data.length > 14;
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);

  return (
    <View>
      <View style={[styles.chart, { height }]}>
        {data.map((d, i) => (
          <View key={`${d.label}-${i}`} style={styles.barCol}>
            <View
              style={[
                styles.bar,
                {
                  height: Math.max(d.value > 0 ? 3 : 1, (d.value / top) * (height - 16)),
                  backgroundColor: d.value > 0 ? color : COLORS.border,
                  opacity: d.value > 0 && i !== peak ? 0.75 : 1,
                },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.axisRow}>
        <Text style={styles.axisText}>{data[0]?.label}</Text>
        {!dense && data.length > 2 ? (
          <Text style={styles.axisText}>{data[Math.floor(data.length / 2)]?.label}</Text>
        ) : null}
        <Text style={styles.axisText}>{data[data.length - 1]?.label}</Text>
      </View>
      {data.some((d) => d.value > 0) ? (
        <Text style={styles.chartHint}>
          Cao nhất: {formatTop ? formatTop(data[peak].value) : fmt(data[peak].value)} ({data[peak].label})
        </Text>
      ) : null}
    </View>
  );
}

function HBar({ label, percent, right, color }: { label: string; percent: number; right: string; color: string }) {
  return (
    <View style={styles.hbarRow}>
      <View style={styles.hbarHead}>
        <Text style={styles.hbarLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.hbarRight}>{right}</Text>
      </View>
      <View style={styles.hbarTrack}>
        <View
          style={[
            styles.hbarFill,
            { width: `${Math.max(2, Math.min(100, percent))}%`, backgroundColor: color },
          ]}
        />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

type TrendMetric = 'calories' | 'minutes';
const TREND_OPTIONS: { value: TrendMetric; label: string }[] = [
  { value: 'calories', label: 'Kcal' },
  { value: 'minutes', label: 'Phút' },
];

export function WorkoutStatsView() {
  const [range, setRange] = useState<StatsRange>(7);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<WorkoutOverview | null>(null);
  const [trend, setTrend] = useState<WorkoutTrend | null>(null);
  const [breakdown, setBreakdown] = useState<WorkoutBreakdown | null>(null);
  const [adherence, setAdherence] = useState<PlanAdherence | null>(null);
  const [state, setState] = useState<StateHistory | null>(null);

  const [trendMetric, setTrendMetric] = useState<TrendMetric>('calories');
  const [exerciseId, setExerciseId] = useState<number | null>(null);
  const [progress, setProgress] = useState<ExerciseProgress | null>(null);
  const [progressLoading, setProgressLoading] = useState(false);

  const load = useCallback(
    async (r: StatsRange, isRefresh = false) => {
      if (!isRefresh) setLoading(true);
      setError(null);
      try {
        // Overview là bắt buộc; các phần còn lại lỗi thì chỉ ẩn phần đó.
        const [ov, tr, br, ad, st] = await Promise.allSettled([
          workoutStatsService.getOverview(r),
          workoutStatsService.getTrend(r),
          workoutStatsService.getBreakdown(r),
          workoutStatsService.getPlanAdherence(8),
          workoutStatsService.getStateHistory(r),
        ]);
        if (ov.status === 'rejected') throw ov.reason;
        setOverview(ov.value);
        setTrend(tr.status === 'fulfilled' ? tr.value : null);
        setBreakdown(br.status === 'fulfilled' ? br.value : null);
        setAdherence(ad.status === 'fulfilled' ? ad.value : null);
        setState(st.status === 'fulfilled' ? st.value : null);
        setExerciseId((cur) => {
          const top = br.status === 'fulfilled' ? br.value.topExercises : [];
          return cur && top.some((e) => e.exerciseId === cur) ? cur : (top[0]?.exerciseId ?? null);
        });
      } catch (e) {
        setError(getErrorMessage(e, 'Không tải được thống kê luyện tập.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    load(range);
  }, [range, load]);

  useEffect(() => {
    if (exerciseId === null) {
      setProgress(null);
      return;
    }
    let cancelled = false;
    setProgressLoading(true);
    workoutStatsService
      .getExerciseProgress(exerciseId, range)
      .then((p) => !cancelled && setProgress(p))
      .catch(() => !cancelled && setProgress(null))
      .finally(() => !cancelled && setProgressLoading(false));
    return () => {
      cancelled = true;
    };
  }, [exerciseId, range]);

  const trendData = useMemo(
    () =>
      (trend?.points ?? []).map((p) => ({
        label: shortDate(p.date),
        value: trendMetric === 'calories' ? p.calories : p.minutes,
      })),
    [trend, trendMetric],
  );

  if (loading) return <LoadingState message="Đang tải thống kê..." style={styles.fill} />;
  if (error || !overview) {
    return <ErrorState message={error ?? undefined} onRetry={() => load(range)} style={styles.fill} />;
  }

  const m = overview.metrics;

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load(range, true);
          }}
          colors={[COLORS.primary]}
          tintColor={COLORS.primary}
        />
      }
    >
      <Segmented
        options={RANGE_OPTIONS}
        value={`${range}` as `${StatsRange}`}
        onChange={(v) => setRange(Number(v) as StatsRange)}
        style={styles.rangeToggle}
      />

      {!overview.hasData ? (
        <EmptyState
          icon="stats-chart-outline"
          title="Chưa có dữ liệu luyện tập"
          message={`Hoàn thành một buổi tập trong ${range} ngày qua để xem thống kê.`}
        />
      ) : (
        <>
          <StreakCards overview={overview} />

          {/* KPI */}
          <Text style={styles.compareNote}>So với {range} ngày trước đó</Text>
          <View style={styles.kpiGrid}>
            <KpiCard icon="barbell" label="Buổi tập" metric={m.sessions} color={COLORS.primary} />
            <KpiCard icon="calendar" label="Ngày tập" metric={m.trainingDays} unit="ngày" color={COLORS.secondary} />
            <KpiCard icon="flame" label="Năng lượng" metric={m.totalCalories} unit="kcal" color={METRIC_COLORS.calories} />
            <KpiCard icon="time" label="Thời gian" metric={m.totalMinutes} unit="phút" color={METRIC_COLORS.activeMinutes} />
            <KpiCard icon="trending-up" label="Hiệu suất TB" metric={m.avgPerformance} unit="/10" color={METRIC_COLORS.performance} digits={1} />
            <KpiCard icon="speedometer" label="Độ khó TB" metric={m.avgDifficulty} unit="/10" color={COLORS.accent} digits={1} />
          </View>

          {/* Trend */}
          {trend ? (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <SectionHeader title={trend.groupBy === 'week' ? 'Theo tuần' : 'Theo ngày'} icon="stats-chart" style={styles.flex1} />
                <Segmented options={TREND_OPTIONS} value={trendMetric} onChange={setTrendMetric} style={styles.miniToggle} />
              </View>
              <BarChart
                data={trendData}
                color={trendMetric === 'calories' ? METRIC_COLORS.calories : METRIC_COLORS.activeMinutes}
                formatTop={(v) => `${fmt(v)} ${trendMetric === 'calories' ? 'kcal' : 'phút'}`}
              />
            </View>
          ) : null}

          {/* Muscle groups */}
          {breakdown && breakdown.muscleGroups.length > 0 ? (
            <View style={styles.card}>
              <SectionHeader title="Nhóm cơ được tập" icon="body" />
              {breakdown.muscleGroups.slice(0, 6).map((g) => (
                <HBar
                  key={g.name}
                  label={g.name}
                  percent={g.percent}
                  right={`${g.percent}% • ${g.count} lần`}
                  color={COLORS.primary}
                />
              ))}
              {breakdown.intensity.length > 0 ? (
                <View style={styles.intensityRow}>
                  {breakdown.intensity.map((i) => (
                    <View key={i.name} style={styles.intensityPill}>
                      <Text style={styles.intensityName}>{INTENSITY_VI[i.name] ?? i.name}</Text>
                      <Text style={styles.intensityPct}>{i.percent}%</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Exercise progress */}
          {breakdown && breakdown.topExercises.length > 0 ? (
            <View style={styles.card}>
              <SectionHeader title="Tiến bộ từng bài" icon="trophy" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {breakdown.topExercises.map((e) => (
                  <Chip
                    key={e.exerciseId}
                    label={e.name}
                    selected={e.exerciseId === exerciseId}
                    onPress={() => setExerciseId(e.exerciseId)}
                  />
                ))}
              </ScrollView>
              {progressLoading ? (
                <LoadingState message="Đang tải..." />
              ) : progress && progress.points.length > 0 ? (
                <>
                  <BarChart
                    data={progress.points.map((p) => ({ label: shortDate(p.date), value: p.reps }))}
                    color={METRIC_COLORS.performance}
                    formatTop={(v) => `${fmt(v)} reps`}
                  />
                  {progress.change ? (
                    <View style={styles.changeWrap}>
                      <Text style={styles.chartHint}>Buổi đầu → buổi gần nhất</Text>
                      <View style={styles.changeGrid}>
                        <ChangeItem label="Số reps" metric={progress.change.reps} />
                        <ChangeItem label="Hiệu suất" metric={progress.change.performance} />
                        <ChangeItem label="Độ khó" metric={progress.change.difficulty} />
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.chartHint}>Cần ít nhất 2 buổi để so sánh tiến bộ.</Text>
                  )}
                </>
              ) : (
                <Text style={styles.chartHint}>Chưa có dữ liệu cho bài này.</Text>
              )}
            </View>
          ) : null}

          {/* Plan adherence */}
          {adherence && adherence.weeks.length > 0 ? (
            <View style={styles.card}>
              <SectionHeader title="Tuân thủ kế hoạch" icon="checkmark-done" />
              <Text style={styles.bigNumber}>
                {adherence.averageCompletionRate}%
                <Text style={styles.bigNumberSub}>  hoàn thành trung bình {adherence.weeks.length} tuần</Text>
              </Text>
              <BarChart
                data={adherence.weeks.map((w) => ({ label: `Tuần ${w.week}`, value: w.completionRate }))}
                color={COLORS.success}
                max={100}
                formatTop={(v) => `${v}%`}
              />
            </View>
          ) : null}

          {/* Body state */}
          {state && state.points.length > 0 ? <StateCard state={state} /> : null}
        </>
      )}
    </ScrollView>
  );
}

function StreakCards({ overview }: { overview: WorkoutOverview }) {
  const day = overview.streak;
  const week = overview.weeklyStreak;
  return (
    <View style={styles.streakWrap}>
      <View style={styles.streakRow}>
        <View style={[styles.streakTile, { backgroundColor: COLORS.accentSoft }]}>
          <Ionicons name="flame" size={24} color={METRIC_COLORS.calories} />
          <Text style={styles.streakValue}>
            {day.current}
            <Text style={styles.streakUnit}> ngày</Text>
          </Text>
          <Text style={styles.streakLabel}>Chuỗi ngày tập</Text>
          <Text style={styles.streakSub}>Dài nhất: {day.longest} ngày</Text>
        </View>
        <View style={[styles.streakTile, { backgroundColor: COLORS.primarySoft }]}>
          <Ionicons name="calendar" size={24} color={COLORS.primary} />
          <Text style={styles.streakValue}>
            {week ? week.current : 0}
            <Text style={styles.streakUnit}> tuần</Text>
          </Text>
          <Text style={styles.streakLabel}>Chuỗi tuần</Text>
          <Text style={styles.streakSub}>
            {week ? `Dài nhất: ${week.longest} tuần` : 'Chưa có dữ liệu'}
          </Text>
        </View>
      </View>
      <Text style={styles.streakNote}>
        Ngày nghỉ theo kế hoạch không làm đứt chuỗi.
        {week ? ` Một tuần được tính khi hoàn thành từ ${week.minRate}% buổi tập.` : ''}
        {overview.bestDay
          ? ` Ngày đốt nhiều nhất: ${shortDate(overview.bestDay.date)} (${fmt(overview.bestDay.calories)} kcal).`
          : ''}
      </Text>
    </View>
  );
}

function ChangeItem({ label, metric }: { label: string; metric: StatsMetric }) {
  return (
    <View style={styles.changeItem}>
      <Text style={styles.changeItemLabel}>{label}</Text>
      <Text style={styles.changeItemValue}>
        {fmt(metric.previous, 1)} → {fmt(metric.value, 1)}
      </Text>
      <ChangeLabel metric={metric} />
    </View>
  );
}

function StateCard({ state }: { state: StateHistory }) {
  const last = state.points[state.points.length - 1];
  return (
    <View style={styles.card}>
      <SectionHeader title="Trạng thái cơ thể" icon="pulse" />
      <Text style={styles.chartHint}>Cập nhật {shortDate(last.date)}</Text>
      <ScoreBar label="Sẵn sàng" value={last.readiness} color={METRIC_COLORS.readiness} />
      <ScoreBar label="Mệt mỏi" value={last.fatigue} color={METRIC_COLORS.fatigue} style={styles.gapTop} />
      <ScoreBar label="Phục hồi" value={last.recovery} color={METRIC_COLORS.recovery} style={styles.gapTop} />
      {state.points.length > 1 ? (
        <View style={styles.gapTop}>
          <Text style={styles.chartHint}>Độ sẵn sàng theo thời gian</Text>
          <BarChart
            data={state.points.map((p) => ({ label: shortDate(p.date), value: p.readiness ?? 0 }))}
            color={METRIC_COLORS.readiness}
            height={80}
            max={10}
            formatTop={(v) => `${v}/10`}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex1: { flex: 1, minWidth: 0 },
  content: { paddingBottom: BOTTOM_SPACER, gap: SPACING.sm + 4 },
  rangeToggle: { marginBottom: SPACING.xs },
  gapTop: { marginTop: SPACING.sm + 2 },

  streakWrap: { gap: SPACING.xs + 2 },
  streakRow: { flexDirection: 'row', gap: SPACING.sm + 2 },
  streakTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.xxs,
  },
  streakValue: { ...TYPOGRAPHY.h1, color: COLORS.text },
  streakUnit: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  streakLabel: { ...TYPOGRAPHY.bodyStrong, color: COLORS.text },
  streakSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  streakNote: { ...TYPOGRAPHY.small, color: COLORS.textMuted },
  compareNote: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },

  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm + 2 },
  kpi: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md - 2,
    ...SHADOWS.sm,
  },
  kpiIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: SPACING.sm },
  kpiValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.xs },
  kpiValue: { ...TYPOGRAPHY.h2, color: COLORS.text, flexShrink: 1 },
  kpiUnit: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs, marginTop: SPACING.xxs },
  changeText: { ...TYPOGRAPHY.small },

  card: {
    backgroundColor: COLORS.surface,
    borderRadius: BORDER_RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm + 2,
    ...SHADOWS.sm,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  miniToggle: { width: 130 },

  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  barCol: { flex: 1, justifyContent: 'flex-end', alignItems: 'stretch' },
  bar: { borderRadius: 3 },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACING.xs },
  axisText: { ...TYPOGRAPHY.small, color: COLORS.textMuted },
  chartHint: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: SPACING.xs },

  hbarRow: { gap: SPACING.xs },
  hbarHead: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm },
  hbarLabel: { ...TYPOGRAPHY.captionStrong, color: COLORS.text, flex: 1 },
  hbarRight: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  hbarTrack: { height: 8, borderRadius: 4, backgroundColor: COLORS.surfaceMuted, overflow: 'hidden' },
  hbarFill: { height: 8, borderRadius: 4 },

  intensityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.xs },
  intensityPill: {
    flexDirection: 'row',
    gap: SPACING.xs + 2,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: BORDER_RADIUS.full,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.xs + 1,
  },
  intensityName: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary },
  intensityPct: { ...TYPOGRAPHY.captionStrong, color: COLORS.text },

  chipRow: { gap: SPACING.sm, paddingVertical: SPACING.xs },
  changeWrap: { gap: SPACING.xs },
  changeGrid: { flexDirection: 'row', gap: SPACING.sm },
  changeItem: {
    flex: 1,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: BORDER_RADIUS.sm,
    padding: SPACING.sm,
    alignItems: 'center',
  },
  changeItemLabel: { ...TYPOGRAPHY.small, color: COLORS.textSecondary },
  changeItemValue: { ...TYPOGRAPHY.captionStrong, color: COLORS.text, marginTop: SPACING.xxs },

  bigNumber: { ...TYPOGRAPHY.h1, color: COLORS.text },
  bigNumberSub: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, fontWeight: '400' },
});
