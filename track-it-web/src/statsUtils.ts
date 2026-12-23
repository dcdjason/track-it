import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase";

export type ResetPeriod = "none" | "daily" | "weekly" | "monthly" | "yearly";
export type ChartPeriod = "week" | "month" | "year" | "all";

export interface Counter {
  id: string;
  title: string;
  icon: string;
  color: string;
  step: number;
  goal: number | null;
  resetPeriod: ResetPeriod;
  group?: string | null;
  order?: number | null;
  currentCount: number;
  lastResetAt?: Timestamp | null;
  lastEventAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

export interface CounterEvent {
  id: string;
  counterId: string;
  delta: number;
  timestamp: Date;
  note?: string | null;
}

export interface CounterNote {
  id: string;
  counterId: string;
  text: string;
  date?: string | null;
  timestamp: Date | null;
}

export interface ChartBar {
  key: string;
  label: string;
  showLabel: boolean;
  value: number;
  tooltipLabel: string;
}

export interface ChartComparison {
  label: string;
  valueText: string;
  deltaText?: string;
  trend?: "up" | "down" | "flat";
  title?: string;
}

export interface ChartSeries {
  bars: ChartBar[];
  total: number;
  average: number;
  averageLabel?: string;
  yMax: number;
  periodLabel: string;
  comparisons: ChartComparison[];
}

export const COLOR_SWATCHES = [
  "#16A34A",
  "#0D9488",
  "#0891B2",
  "#2563EB",
  "#4F46E5",
  "#7C3AED",
  "#BE185D",
  "#DC2626",
  "#EA580C",
  "#D97706",
  "#CA8A04",
  "#475569",
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatSelectedDayHeading(date: Date): string {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (isSameDay(date, today)) return "TODAY";
  if (isSameDay(date, yesterday)) return "YESTERDAY";
  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`.toUpperCase();
}

export function getActivePeriodStart(period: ResetPeriod, reference: Date): Date | null {
  if (period === "none") return null;
  if (period === "daily") {
    return new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  }
  if (period === "weekly") {
    const start = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
    start.setDate(start.getDate() - start.getDay());
    return start;
  }
  if (period === "monthly") {
    return new Date(reference.getFullYear(), reference.getMonth(), 1);
  }
  if (period === "yearly") {
    return new Date(reference.getFullYear(), 0, 1);
  }
  return null;
}

export function needsReset(period: ResetPeriod, lastReset?: Timestamp | null): boolean {
  if (period === "none" || !lastReset) return false;
  const last = lastReset.toDate();
  const now = new Date();

  if (period === "daily") {
    return last.toDateString() !== now.toDateString();
  }
  if (period === "weekly") {
    const startOfWeek = (d: Date) => {
      const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      copy.setDate(copy.getDate() - copy.getDay());
      return copy.getTime();
    };
    return startOfWeek(last) !== startOfWeek(now);
  }
  if (period === "monthly") {
    return last.getFullYear() !== now.getFullYear() || last.getMonth() !== now.getMonth();
  }
  if (period === "yearly") {
    return last.getFullYear() !== now.getFullYear();
  }
  return false;
}

export function isDateInCurrentResetPeriod(period: ResetPeriod, targetDate: Date): boolean {
  if (period === "none") return true;
  const now = new Date();
  const start = getActivePeriodStart(period, now);
  if (!start) return true;
  const nextStart = new Date(start);
  if (period === "daily") nextStart.setDate(nextStart.getDate() + 1);
  else if (period === "weekly") nextStart.setDate(nextStart.getDate() + 7);
  else if (period === "monthly") nextStart.setMonth(nextStart.getMonth() + 1);
  else if (period === "yearly") nextStart.setFullYear(nextStart.getFullYear() + 1);
  return targetDate >= start && targetDate < nextStart;
}

export function getPeriodBounds(
  period: ChartPeriod,
  anchor: Date
): { start: Date; end: Date; label: string; cacheKey: string } {
  if (period === "week") {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    const lastDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const label = `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()} - ${SHORT_MONTHS[lastDay.getMonth()]} ${lastDay.getDate()}, ${lastDay.getFullYear()}`;
    return { start, end, label, cacheKey: `week:${toDateKey(start)}` };
  }

  if (period === "month") {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
    const label = `${MONTH_NAMES[start.getMonth()]}, ${start.getFullYear()}`;
    return { start, end, label, cacheKey: `month:${start.getFullYear()}-${start.getMonth() + 1}` };
  }

  if (period === "year") {
    const start = new Date(anchor.getFullYear(), 0, 1);
    const end = new Date(anchor.getFullYear() + 1, 0, 1);
    const label = String(start.getFullYear());
    return { start, end, label, cacheKey: `year:${start.getFullYear()}` };
  }

  const start = new Date(2000, 0, 1);
  const end = new Date(anchor.getFullYear() + 1, 0, 1);
  return { start, end, label: "All Years", cacheKey: "all" };
}

export function shiftPeriod(period: ChartPeriod, anchor: Date, direction: -1 | 1): Date {
  if (period === "week") {
    return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + direction * 7);
  }
  if (period === "month") {
    return new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
  }
  if (period === "year") {
    return new Date(anchor.getFullYear() + direction, 0, 1);
  }
  return anchor;
}

function niceYMax(maxVal: number): number {
  if (maxVal <= 10) return 10;
  if (maxVal <= 20) return 20;
  if (maxVal <= 30) return 30;
  if (maxVal <= 50) return 50;
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const normalized = maxVal / magnitude;
  const nice = normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

function sumEventsInRange(events: CounterEvent[], start: Date, end: Date): number {
  let total = 0;
  for (const evt of events) {
    if (evt.timestamp >= start && evt.timestamp < end) {
      total += evt.delta;
    }
  }
  return Math.max(0, total);
}

function formatDeltaBadge(current: number, baseline: number): {
  deltaText: string;
  trend: "up" | "down" | "flat";
} {
  const diff = current - baseline;
  if (Math.abs(diff) < 0.005) {
    return { deltaText: "same", trend: "flat" };
  }
  const sign = diff > 0 ? "+" : "";
  const diffStr = Number.isInteger(diff) ? `${sign}${diff}` : `${sign}${diff.toFixed(1)}`;
  if (baseline > 0) {
    const pct = Math.round((diff / baseline) * 100);
    return {
      deltaText: `${diffStr} (${sign}${pct}%)`,
      trend: diff > 0 ? "up" : "down",
    };
  }
  return {
    deltaText: diffStr,
    trend: diff > 0 ? "up" : "down",
  };
}

function shortMonthYear(d: Date): string {
  return `${SHORT_MONTHS[d.getMonth()]} '${String(d.getFullYear()).slice(-2)}`;
}

function getMonthMetrics(events: CounterEvent[], year: number, month: number, today: Date) {
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 1);
  const total = sumEventsInRange(events, start, end);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const isCurrent = year === today.getFullYear() && month === today.getMonth();
  const isFuture =
    year > today.getFullYear() || (year === today.getFullYear() && month > today.getMonth());
  const elapsedDays = isFuture ? daysInMonth : isCurrent ? today.getDate() : daysInMonth;
  const dailyAvg = elapsedDays > 0 ? total / elapsedDays : 0;
  return { start, total, dailyAvg, label: shortMonthYear(start) };
}

export function buildChartSeries(
  period: ChartPeriod,
  anchor: Date,
  events: CounterEvent[],
  allYearsRange?: { startYear: number; endYear: number }
): ChartSeries {
  const { start, end, label } = getPeriodBounds(period, anchor);
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const prevMonthDate = new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1);
  const prevMonth = getMonthMetrics(
    events,
    prevMonthDate.getFullYear(),
    prevMonthDate.getMonth(),
    today
  );
  const sameMonthLastYr = getMonthMetrics(
    events,
    anchor.getFullYear() - 1,
    anchor.getMonth(),
    today
  );

  const bars: ChartBar[] = [];

  if (period === "week") {
    const totalsByDay = new Map<string, number>();
    for (const evt of events) {
      if (evt.timestamp >= start && evt.timestamp < end) {
        const key = toDateKey(evt.timestamp);
        totalsByDay.set(key, (totalsByDay.get(key) ?? 0) + evt.delta);
      }
    }

    let elapsedDays = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = toDateKey(d);
      const val = Math.max(0, totalsByDay.get(key) ?? 0);
      if (d <= todayStart) elapsedDays++;
      bars.push({
        key,
        label: WEEKDAYS[i],
        showLabel: true,
        value: val,
        tooltipLabel: `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
      });
    }

    const total = bars.reduce((sum, b) => sum + b.value, 0);
    const divisor = elapsedDays > 0 ? elapsedDays : 7;
    const average = total / divisor;
    const maxVal = Math.max(0, ...bars.map((b) => b.value));

    const prevWkStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7);
    const prevWkTotal = sumEventsInRange(events, prevWkStart, start);
    const prevWkDelta = formatDeltaBadge(total, prevWkTotal);
    const prevMoAvgDelta = formatDeltaBadge(
      Number(average.toFixed(2)),
      Number(prevMonth.dailyAvg.toFixed(2))
    );
    const lastYrMoAvgDelta = formatDeltaBadge(
      Number(average.toFixed(2)),
      Number(sameMonthLastYr.dailyAvg.toFixed(2))
    );

    return {
      bars,
      total,
      average,
      yMax: niceYMax(maxVal),
      periodLabel: label,
      comparisons: [
        {
          label: "Prev Wk",
          valueText: String(prevWkTotal),
          deltaText: prevWkDelta.deltaText,
          trend: prevWkDelta.trend,
          title: `Previous week total: ${prevWkTotal}`,
        },
        {
          label: `Prev Mo (${prevMonth.label})`,
          valueText: `${prevMonth.total} (${prevMonth.dailyAvg.toFixed(1)}/d)`,
          deltaText: prevMoAvgDelta.deltaText,
          trend: prevMoAvgDelta.trend,
          title: `Previous month total: ${prevMonth.total}, daily avg: ${prevMonth.dailyAvg.toFixed(2)}`,
        },
        {
          label: `1 Yr Ago (${sameMonthLastYr.label})`,
          valueText: `${sameMonthLastYr.total} (${sameMonthLastYr.dailyAvg.toFixed(1)}/d)`,
          deltaText: lastYrMoAvgDelta.deltaText,
          trend: lastYrMoAvgDelta.trend,
          title: `${sameMonthLastYr.label} total: ${sameMonthLastYr.total}, daily avg: ${sameMonthLastYr.dailyAvg.toFixed(2)}`,
        },
      ],
    };
  }

  if (period === "month") {
    const totalsByDay = new Map<string, number>();
    for (const evt of events) {
      if (evt.timestamp >= start && evt.timestamp < end) {
        const key = toDateKey(evt.timestamp);
        totalsByDay.set(key, (totalsByDay.get(key) ?? 0) + evt.delta);
      }
    }

    const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    let elapsedDays = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(start.getFullYear(), start.getMonth(), day);
      const key = toDateKey(d);
      const val = Math.max(0, totalsByDay.get(key) ?? 0);
      if (d <= todayStart) elapsedDays++;
      bars.push({
        key,
        label: String(day),
        showLabel: day % 3 === 0,
        value: val,
        tooltipLabel: `${SHORT_MONTHS[d.getMonth()]} ${day}, ${d.getFullYear()}`,
      });
    }

    const total = bars.reduce((sum, b) => sum + b.value, 0);
    const divisor = elapsedDays > 0 ? elapsedDays : daysInMonth;
    const maxVal = Math.max(0, ...bars.map((b) => b.value));

    const prevMoDelta = formatDeltaBadge(total, prevMonth.total);
    const lastYrDelta = formatDeltaBadge(total, sameMonthLastYr.total);

    return {
      bars,
      total,
      average: total / divisor,
      yMax: niceYMax(maxVal),
      periodLabel: label,
      comparisons: [
        {
          label: `Prev Mo (${prevMonth.label})`,
          valueText: String(prevMonth.total),
          deltaText: prevMoDelta.deltaText,
          trend: prevMoDelta.trend,
          title: `Previous month (${prevMonth.label}): ${prevMonth.total}`,
        },
        {
          label: `1 Yr Ago (${sameMonthLastYr.label})`,
          valueText: String(sameMonthLastYr.total),
          deltaText: lastYrDelta.deltaText,
          trend: lastYrDelta.trend,
          title: `Same month last year (${sameMonthLastYr.label}): ${sameMonthLastYr.total}`,
        },
      ],
    };
  }

  if (period === "year") {
    const totalsByMonth = new Array<number>(12).fill(0);
    for (const evt of events) {
      if (evt.timestamp >= start && evt.timestamp < end) {
        totalsByMonth[evt.timestamp.getMonth()] += evt.delta;
      }
    }

    const currentYear = today.getFullYear();
    const targetYear = start.getFullYear();
    const elapsedMonths =
      targetYear < currentYear ? 12 : targetYear === currentYear ? today.getMonth() + 1 : 0;

    for (let m = 0; m < 12; m++) {
      const val = Math.max(0, totalsByMonth[m]);
      bars.push({
        key: `${targetYear}-${String(m + 1).padStart(2, "0")}`,
        label: MONTH_INITIALS[m],
        showLabel: true,
        value: val,
        tooltipLabel: `${MONTH_NAMES[m]} ${targetYear}`,
      });
    }

    const total = bars.reduce((sum, b) => sum + b.value, 0);
    const divisor = elapsedMonths > 0 ? elapsedMonths : 12;
    const maxVal = Math.max(0, ...bars.map((b) => b.value));

    const prevYrStart = new Date(targetYear - 1, 0, 1);
    const prevYrTotal = sumEventsInRange(events, prevYrStart, start);
    const prevYrDelta = formatDeltaBadge(total, prevYrTotal);

    const refMonthIdx = targetYear === currentYear ? today.getMonth() : 11;
    const refMonthTotal = Math.max(0, totalsByMonth[refMonthIdx]);
    const yearPrevMonthDate = new Date(targetYear, refMonthIdx - 1, 1);
    const yearPrevMonth = getMonthMetrics(
      events,
      yearPrevMonthDate.getFullYear(),
      yearPrevMonthDate.getMonth(),
      today
    );
    const yearSameMonthLastYr = getMonthMetrics(events, targetYear - 1, refMonthIdx, today);
    const refMonthLabel = shortMonthYear(new Date(targetYear, refMonthIdx, 1));
    const refVsPrevMo = formatDeltaBadge(refMonthTotal, yearPrevMonth.total);
    const refVsLastYrMo = formatDeltaBadge(refMonthTotal, yearSameMonthLastYr.total);

    return {
      bars,
      total,
      average: total / divisor,
      averageLabel: "AVG/MO",
      yMax: niceYMax(maxVal),
      periodLabel: label,
      comparisons: [
        {
          label: `Prev Yr (${targetYear - 1})`,
          valueText: String(prevYrTotal),
          deltaText: prevYrDelta.deltaText,
          trend: prevYrDelta.trend,
          title: `${targetYear} (${total}) vs ${targetYear - 1} (${prevYrTotal})`,
        },
        {
          label: `Prev Mo (${yearPrevMonth.label})`,
          valueText: String(yearPrevMonth.total),
          deltaText: refVsPrevMo.deltaText,
          trend: refVsPrevMo.trend,
          title: `${refMonthLabel} (${refMonthTotal}) vs ${yearPrevMonth.label} (${yearPrevMonth.total})`,
        },
        {
          label: `1 Yr Ago (${yearSameMonthLastYr.label})`,
          valueText: String(yearSameMonthLastYr.total),
          deltaText: refVsLastYrMo.deltaText,
          trend: refVsLastYrMo.trend,
          title: `${refMonthLabel} (${refMonthTotal}) vs ${yearSameMonthLastYr.label} (${yearSameMonthLastYr.total})`,
        },
      ],
    };
  }

  // All Years view: one bar per year
  const totalsByYear = new Map<number, number>();
  let minEvtYear = today.getFullYear();
  let maxEvtYear = today.getFullYear();
  for (const evt of events) {
    const y = evt.timestamp.getFullYear();
    totalsByYear.set(y, (totalsByYear.get(y) ?? 0) + evt.delta);
    if (y < minEvtYear) minEvtYear = y;
    if (y > maxEvtYear) maxEvtYear = y;
  }

  const startYear = allYearsRange?.startYear ?? minEvtYear;
  const endYear = allYearsRange?.endYear ?? Math.max(maxEvtYear, today.getFullYear());
  const useShortYear = endYear - startYear + 1 > 5;

  let bestYear = startYear;
  let bestVal = -1;
  for (let y = startYear; y <= endYear; y++) {
    const val = Math.max(0, totalsByYear.get(y) ?? 0);
    if (val > bestVal) {
      bestVal = val;
      bestYear = y;
    }
    bars.push({
      key: String(y),
      label: useShortYear ? `'${String(y).slice(-2)}` : String(y),
      showLabel: true,
      value: val,
      tooltipLabel: `${y}`,
    });
  }

  const total = bars.reduce((sum, b) => sum + b.value, 0);
  const activeYears = bars.filter((b) => b.value > 0).length;
  const divisor = activeYears > 0 ? activeYears : Math.max(1, bars.length);
  const maxVal = Math.max(0, ...bars.map((b) => b.value));

  const latestVal = Math.max(0, totalsByYear.get(endYear) ?? 0);
  const prevEndVal = Math.max(0, totalsByYear.get(endYear - 1) ?? 0);
  const latestVsPrev = formatDeltaBadge(latestVal, prevEndVal);

  const comparisons: ChartComparison[] = [];
  if (bestVal > 0) {
    comparisons.push({
      label: `Best Year (${bestYear})`,
      valueText: String(bestVal),
    });
  }
  if (endYear > startYear) {
    comparisons.push({
      label: `${endYear} vs ${endYear - 1}`,
      valueText: `${latestVal} vs ${prevEndVal}`,
      deltaText: latestVsPrev.deltaText,
      trend: latestVsPrev.trend,
    });
  }

  return {
    bars,
    total,
    average: total / divisor,
    averageLabel: "AVG/YR",
    yMax: niceYMax(maxVal),
    periodLabel: startYear === endYear ? String(endYear) : `${startYear} – ${endYear}`,
    comparisons,
  };
}

export function formatStatNumber(n: number): string {
  if (Number.isInteger(n)) return `${n}.0`;
  return n.toFixed(2).replace(/0$/, "");
}

export function formatTimeSince(lastEvent: Date | null | undefined, now: Date): string {
  if (!lastEvent) return "No entries yet";
  const diffMs = Math.max(0, now.getTime() - lastEvent.getTime());
  const totalMins = Math.floor(diffMs / 60_000);

  if (totalMins < 1) return "Just now";
  if (totalMins < 60) {
    return `${totalMins} ${totalMins === 1 ? "min" : "mins"} ago`;
  }
  if (totalMins < 1440) {
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    const hrLabel = `${hrs} ${hrs === 1 ? "hr" : "hrs"}`;
    if (mins === 0) return `${hrLabel} ago`;
    const minLabel = `${mins} ${mins === 1 ? "min" : "mins"}`;
    return `${hrLabel}, ${minLabel} ago`;
  }

  // Once >= 24 hours have elapsed, count local calendar days so Friday -> Sunday is "2 days ago"
  // even if < 48 exact hours have passed.
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEvent = new Date(
    lastEvent.getFullYear(),
    lastEvent.getMonth(),
    lastEvent.getDate()
  ).getTime();
  const calendarDays = Math.max(1, Math.round((startOfNow - startOfEvent) / 86_400_000));
  return `${calendarDays} ${calendarDays === 1 ? "day" : "days"} ago`;
}

export async function syncLatestEventTimestamp(
  uid: string,
  counterId: string
): Promise<Date | null> {
  const q = query(
    collection(db, "users", uid, "counters", counterId, "events"),
    orderBy("timestamp", "desc"),
    limit(60)
  );
  const snap = await getDocs(q);

  // Track net total per calendar day so undone (+1 / -1) days don't count as logged
  const dayStats = new Map<string, { net: number; latestPositive: Date | null }>();
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const delta = typeof data.delta === "number" ? data.delta : 1;
    const ts = data.timestamp instanceof Timestamp ? data.timestamp.toDate() : null;
    if (!ts) return;
    const key = toDateKey(ts);
    const entry = dayStats.get(key) ?? { net: 0, latestPositive: null };
    entry.net += delta;
    if (delta > 0 && (!entry.latestPositive || ts > entry.latestPositive)) {
      entry.latestPositive = ts;
    }
    dayStats.set(key, entry);
  });

  // Find the most recent calendar day with net > 0
  let latestActive: Date | null = null;
  const sortedDays = Array.from(dayStats.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [, stat] of sortedDays) {
    if (stat.net > 0 && stat.latestPositive) {
      latestActive = stat.latestPositive;
      break;
    }
  }

  // Fallback if all 60 recent events netted to 0: check full history
  if (!latestActive && snap.size === 60) {
    const allEvents = await fetchAllCounterEvents(uid, counterId);
    const fullDayStats = new Map<string, { net: number; latestPositive: Date | null }>();
    for (const evt of allEvents) {
      const key = toDateKey(evt.timestamp);
      const entry = fullDayStats.get(key) ?? { net: 0, latestPositive: null };
      entry.net += evt.delta;
      if (evt.delta > 0 && (!entry.latestPositive || evt.timestamp > entry.latestPositive)) {
        entry.latestPositive = evt.timestamp;
      }
      fullDayStats.set(key, entry);
    }
    const sortedFull = Array.from(fullDayStats.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
    for (const [, stat] of sortedFull) {
      if (stat.net > 0 && stat.latestPositive) {
        latestActive = stat.latestPositive;
        break;
      }
    }
  }

  await updateDoc(doc(db, "users", uid, "counters", counterId), {
    lastEventAt: latestActive ? Timestamp.fromDate(latestActive) : null,
    lastEventSyncV2: true,
  });

  return latestActive;
}

export async function fetchCounterEventsInRange(
  uid: string,
  counterId: string,
  start: Date,
  end: Date
): Promise<CounterEvent[]> {
  const q = query(
    collection(db, "users", uid, "counters", counterId, "events"),
    where("timestamp", ">=", Timestamp.fromDate(start)),
    where("timestamp", "<", Timestamp.fromDate(end)),
    orderBy("timestamp", "asc")
  );
  const snap = await getDocs(q);
  const list: CounterEvent[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const ts = data.timestamp instanceof Timestamp ? data.timestamp.toDate() : null;
    if (!ts) return;
    list.push({
      id: docSnap.id,
      counterId,
      delta: typeof data.delta === "number" ? data.delta : 1,
      timestamp: ts,
      note: data.note ?? null,
    });
  });
  return list;
}

export async function fetchAllCounterEvents(
  uid: string,
  counterId: string
): Promise<CounterEvent[]> {
  const q = query(
    collection(db, "users", uid, "counters", counterId, "events"),
    orderBy("timestamp", "asc")
  );
  const snap = await getDocs(q);
  const list: CounterEvent[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const ts = data.timestamp instanceof Timestamp ? data.timestamp.toDate() : null;
    if (!ts) return;
    list.push({
      id: docSnap.id,
      counterId,
      delta: typeof data.delta === "number" ? data.delta : 1,
      timestamp: ts,
      note: data.note ?? null,
    });
  });
  return list;
}

export async function recordCounterDayDelta(
  uid: string,
  counter: Counter,
  targetDate: Date,
  delta: number
): Promise<CounterEvent | null> {
  if (delta === 0) return null;

  const now = new Date();
  const eventDate = isSameDay(targetDate, now)
    ? now
    : new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 12, 0, 0);

  const eventRef = await addDoc(
    collection(db, "users", uid, "counters", counter.id, "events"),
    {
      delta,
      timestamp: Timestamp.fromDate(eventDate),
    }
  );

  const updates: Record<string, unknown> = {};
  if (isDateInCurrentResetPeriod(counter.resetPeriod, eventDate)) {
    updates.currentCount = increment(delta);
  }
  if (delta > 0) {
    const existingMs = counter.lastEventAt?.toMillis() ?? 0;
    if (eventDate.getTime() >= existingMs) {
      updates.lastEventAt = Timestamp.fromDate(eventDate);
    }
  }
  if (Object.keys(updates).length > 0) {
    await updateDoc(doc(db, "users", uid, "counters", counter.id), updates);
  }
  if (delta < 0) {
    await syncLatestEventTimestamp(uid, counter.id);
  }

  return {
    id: eventRef.id,
    counterId: counter.id,
    delta,
    timestamp: eventDate,
  };
}

export async function fetchCounterNotes(
  uid: string,
  counterId: string
): Promise<CounterNote[]> {
  const snap = await getDocs(collection(db, "users", uid, "counters", counterId, "notes"));
  const notes: CounterNote[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const ts = data.timestamp instanceof Timestamp ? data.timestamp.toDate() : null;
    notes.push({
      id: docSnap.id,
      counterId,
      text: String(data.text ?? ""),
      date: data.date ?? null,
      timestamp: ts,
    });
  });
  notes.sort((a, b) => (b.timestamp?.getTime() ?? 0) - (a.timestamp?.getTime() ?? 0));
  return notes;
}

export async function addCounterNote(
  uid: string,
  counterId: string,
  text: string,
  date?: Date
): Promise<CounterNote> {
  const now = date ?? new Date();
  const dateStr = toDateKey(now);
  const ref = await addDoc(collection(db, "users", uid, "counters", counterId, "notes"), {
    text: text.trim(),
    date: dateStr,
    timestamp: serverTimestamp(),
  });
  return {
    id: ref.id,
    counterId,
    text: text.trim(),
    date: dateStr,
    timestamp: now,
  };
}

export async function deleteCounterNote(
  uid: string,
  counterId: string,
  noteId: string
): Promise<void> {
  await deleteDoc(doc(db, "users", uid, "counters", counterId, "notes", noteId));
}

export async function deleteCounterWithSubcollections(
  uid: string,
  counterId: string
): Promise<void> {
  const [eventsSnap, notesSnap] = await Promise.all([
    getDocs(collection(db, "users", uid, "counters", counterId, "events")),
    getDocs(collection(db, "users", uid, "counters", counterId, "notes")),
  ]);

  const refsToDelete = [
    ...eventsSnap.docs.map((d) => d.ref),
    ...notesSnap.docs.map((d) => d.ref),
    doc(db, "users", uid, "counters", counterId),
  ];

  const BATCH_SIZE = 400;
  for (let i = 0; i < refsToDelete.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const ref of refsToDelete.slice(i, i + BATCH_SIZE)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export interface UserProfilePrefs {
  theme?: "light" | "dark";
}

export async function loadAndSyncUserProfile(
  uid: string,
  info: { email: string | null; displayName: string | null }
): Promise<UserProfilePrefs> {
  const userRef = doc(db, "users", uid);
  const snap = await getDoc(userRef);
  const existing = snap.exists() ? (snap.data() as UserProfilePrefs) : {};

  await setDoc(
    userRef,
    {
      email: info.email,
      displayName: info.displayName,
      lastSeenAt: serverTimestamp(),
    },
    { merge: true }
  );

  return {
    theme: existing.theme === "light" || existing.theme === "dark" ? existing.theme : undefined,
  };
}

export async function saveUserThemePreference(
  uid: string,
  theme: "light" | "dark"
): Promise<void> {
  await setDoc(doc(db, "users", uid), { theme }, { merge: true });
}

export async function saveCounterOrders(
  uid: string,
  orderedCounterIds: string[]
): Promise<void> {
  const BATCH_SIZE = 400;
  for (let i = 0; i < orderedCounterIds.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    const slice = orderedCounterIds.slice(i, i + BATCH_SIZE);
    slice.forEach((counterId, idx) => {
      batch.update(doc(db, "users", uid, "counters", counterId), {
        order: i + idx,
      });
    });
    await batch.commit();
  }
}

export interface StarterTemplate {
  title: string;
  icon: string;
  color: string;
  step: number;
  goal: number | null;
  group: string | null;
  resetPeriod: ResetPeriod;
}

export const ADMIN_EMAIL = "dcdjason@gmail.com";
export const APP_PUBLIC_URL = "https://track-it-79d95.web.app";

export interface AllowedUserInvite {
  email: string;
  name: string | null;
  invitedBy: string | null;
  invitedAt: Date | null;
}

export async function fetchAllowedUsers(): Promise<AllowedUserInvite[]> {
  const snap = await getDocs(collection(db, "allowedUsers"));
  const list: AllowedUserInvite[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const ts = data.invitedAt instanceof Timestamp ? data.invitedAt.toDate() : null;
    list.push({
      email: (data.email ?? docSnap.id).toLowerCase(),
      name: data.name ?? null,
      invitedBy: data.invitedBy ?? null,
      invitedAt: ts,
    });
  });
  list.sort((a, b) => (b.invitedAt?.getTime() ?? 0) - (a.invitedAt?.getTime() ?? 0));
  return list;
}

export async function addAllowedUser(
  rawEmail: string,
  name: string | null,
  invitedBy: string | null
): Promise<AllowedUserInvite> {
  const email = rawEmail.trim().toLowerCase();
  const cleanName = name?.trim() || null;
  await setDoc(
    doc(db, "allowedUsers", email),
    {
      email,
      name: cleanName,
      invitedBy,
      invitedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return {
    email,
    name: cleanName,
    invitedBy,
    invitedAt: new Date(),
  };
}

export async function revokeAllowedUser(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  await deleteDoc(doc(db, "allowedUsers", email));
}

export function buildInviteMessage(email: string, name?: string | null): string {
  const greeting = name ? `Hi ${name},` : "Hi,";
  return `${greeting}\n\nYou've been invited to Track It!\n\nOpen ${APP_PUBLIC_URL} and sign in with your Google account (${email}) to set up your own private trackers, calendar history, and statistics.\n\nTip: On iPhone or Android, you can also tap Share → "Add to Home Screen" to use it like an app!`;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    title: "Water",
    icon: "💧",
    color: "#0891B2",
    step: 1,
    goal: 8,
    group: "HEALTH",
    resetPeriod: "daily",
  },
  {
    title: "Fruits & Veggies",
    icon: "🥗",
    color: "#16A34A",
    step: 1,
    goal: 5,
    group: "HEALTH",
    resetPeriod: "daily",
  },
  {
    title: "Workouts",
    icon: "🏋️",
    color: "#2563EB",
    step: 1,
    goal: 12,
    group: "HEALTH",
    resetPeriod: "monthly",
  },
  {
    title: "Reading",
    icon: "📚",
    color: "#7C3AED",
    step: 1,
    goal: null,
    group: null,
    resetPeriod: "weekly",
  },
];
