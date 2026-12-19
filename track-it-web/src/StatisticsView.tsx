import { useEffect, useMemo, useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight, Clock, Loader2, X } from "lucide-react";
import { CapsuleBarChart } from "./CapsuleBarChart";
import {
  buildChartSeries,
  fetchAllCounterEvents,
  getPeriodBounds,
  shiftPeriod,
  type ChartPeriod,
  type Counter,
  type CounterEvent,
} from "./statsUtils";
import type { ThemePalette } from "./theme";

interface StatisticsViewProps {
  uid: string;
  counters: Counter[];
  groups: string[];
  theme: ThemePalette;
  onClose: () => void;
  onSelectCounter: (counter: Counter) => void;
}

type StatsSubTab = "charts" | "activity";

const PERIOD_OPTIONS: Array<{ id: ChartPeriod; label: string }> = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
  { id: "all", label: "All Years" },
];

export function StatisticsView({
  uid,
  counters,
  groups,
  theme,
  onClose,
  onSelectCounter,
}: StatisticsViewProps) {
  const [period, setPeriod] = useState<ChartPeriod>("month");
  const [today] = useState<Date>(() => new Date());
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  const [selectedGroup, setSelectedGroup] = useState<string>("ALL");
  const [subTab, setSubTab] = useState<StatsSubTab>("charts");
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [eventsByCounter, setEventsByCounter] = useState<Record<string, CounterEvent[]>>({});

  const bounds = useMemo(() => getPeriodBounds(period, anchor), [period, anchor]);
  const counterIdsKey = useMemo(() => counters.map((c) => c.id).join(","), [counters]);
  const fetchKey = `${uid}::${counterIdsKey}`;
  const loading = counters.length > 0 && loadedKey !== fetchKey;

  // Fetch full event history once for the Statistics session so Week/Month/Year/All Years
  // and Previous Month / Year-Ago comparisons switch instantaneously with zero extra reads.
  useEffect(() => {
    if (counters.length === 0) return;

    let cancelled = false;
    Promise.all(
      counters.map(async (c) => {
        const evts = await fetchAllCounterEvents(uid, c.id);
        return [c.id, evts] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        const map: Record<string, CounterEvent[]> = {};
        for (const [id, evts] of entries) {
          map[id] = evts;
        }
        setEventsByCounter(map);
        setLoadedKey(fetchKey);
      })
      .catch(() => {
        if (!cancelled) setLoadedKey(fetchKey);
      });

    return () => {
      cancelled = true;
    };
  }, [uid, counters, fetchKey]);

  const visibleCounters = useMemo(() => {
    if (selectedGroup === "ALL") return counters;
    if (selectedGroup === "UNGROUPED") return counters.filter((c) => !c.group);
    return counters.filter((c) => c.group === selectedGroup);
  }, [counters, selectedGroup]);

  const counterById = useMemo(() => {
    const map = new Map<string, Counter>();
    for (const c of counters) map.set(c.id, c);
    return map;
  }, [counters]);

  const allYearsRange = useMemo(() => {
    let startYear = today.getFullYear();
    let endYear = today.getFullYear();
    for (const list of Object.values(eventsByCounter)) {
      for (const evt of list) {
        const y = evt.timestamp.getFullYear();
        if (y < startYear) startYear = y;
        if (y > endYear) endYear = y;
      }
    }
    return { startYear, endYear };
  }, [eventsByCounter, today]);

  const activityFeed = useMemo(() => {
    const visibleIds = new Set(visibleCounters.map((c) => c.id));
    const all: CounterEvent[] = [];
    for (const [id, list] of Object.entries(eventsByCounter)) {
      if (!visibleIds.has(id)) continue;
      for (const evt of list) {
        if (period === "all" || (evt.timestamp >= bounds.start && evt.timestamp < bounds.end)) {
          all.push(evt);
        }
      }
    }
    all.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    return all;
  }, [eventsByCounter, visibleCounters, period, bounds.start, bounds.end]);

  const isCurrentPeriod = useMemo(() => {
    if (period === "all") return true;
    const nowBounds = getPeriodBounds(period, today);
    return nowBounds.cacheKey === bounds.cacheKey;
  }, [period, today, bounds.cacheKey]);

  const headingLabel =
    period === "all"
      ? `${allYearsRange.startYear} – ${allYearsRange.endYear} (All Years)`
      : bounds.label;

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", paddingBottom: 72 }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 28,
            fontWeight: 800,
            letterSpacing: "0.04em",
            color: theme.text,
          }}
        >
          STATISTICS
        </h1>
        <button
          onClick={onClose}
          title="Back to Trackers"
          style={{
            width: 38,
            height: 38,
            borderRadius: "50%",
            border: `1px solid ${theme.border}`,
            background: theme.surface,
            color: theme.textMuted,
            display: "grid",
            placeItems: "center",
            cursor: "pointer",
          }}
        >
          <X size={18} />
        </button>
      </div>

      {/* Period navigation */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {period !== "all" && (
            <button
              onClick={() => setAnchor((a) => shiftPeriod(period, a, -1))}
              title={`Previous ${period}`}
              style={{
                background: theme.surface,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: 10,
                padding: "6px 8px",
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
              }}
            >
              <ChevronLeft size={18} />
            </button>
          )}
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: theme.text }}>
            {headingLabel}
          </h2>
          {period !== "all" && (
            <button
              onClick={() => setAnchor((a) => shiftPeriod(period, a, 1))}
              title={`Next ${period}`}
              style={{
                background: theme.surface,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: 10,
                padding: "6px 8px",
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
              }}
            >
              <ChevronRight size={18} />
            </button>
          )}
          {!isCurrentPeriod && (
            <button
              onClick={() => setAnchor(today)}
              style={{
                background: theme.accentSoft,
                color: theme.accent,
                border: "none",
                borderRadius: 8,
                padding: "5px 10px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Today
            </button>
          )}
        </div>

        {/* Sub-view switch (Charts vs Activity) */}
        <div
          style={{
            display: "inline-flex",
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 12,
            padding: 3,
            gap: 4,
          }}
        >
          <button
            onClick={() => setSubTab("charts")}
            style={{
              background: subTab === "charts" ? theme.pillActiveBg : "transparent",
              color: subTab === "charts" ? theme.pillActiveText : theme.textMuted,
              border: "none",
              borderRadius: 9,
              padding: "6px 12px",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <BarChart3 size={15} /> Charts
          </button>
          <button
            onClick={() => setSubTab("activity")}
            style={{
              background: subTab === "activity" ? theme.pillActiveBg : "transparent",
              color: subTab === "activity" ? theme.pillActiveText : theme.textMuted,
              border: "none",
              borderRadius: 9,
              padding: "6px 12px",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Clock size={15} /> Activity
          </button>
        </div>
      </div>

      {/* WEEK / MONTH / YEAR / ALL YEARS segmented toggle */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 8,
          marginBottom: 16,
        }}
      >
        {PERIOD_OPTIONS.map((opt) => {
          const active = period === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => setPeriod(opt.id)}
              style={{
                background: active ? theme.pillActiveBg : theme.pillBg,
                color: active ? theme.pillActiveText : theme.textMuted,
                border: `1px solid ${active ? theme.pillActiveBg : theme.border}`,
                borderRadius: 10,
                padding: "9px 8px",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Group filter pills */}
      {groups.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
          {["ALL", ...groups, "UNGROUPED"].map((g) => {
            const active = selectedGroup === g;
            const label = g === "ALL" ? `All (${counters.length})` : g === "UNGROUPED" ? "Other" : g;
            return (
              <button
                key={g}
                onClick={() => setSelectedGroup(g)}
                style={{
                  background: active ? theme.accent : theme.surface,
                  color: active ? "#FFFFFF" : theme.textMuted,
                  border: `1px solid ${active ? theme.accent : theme.border}`,
                  borderRadius: 99,
                  padding: "6px 14px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div
          style={{
            padding: 48,
            textAlign: "center",
            color: theme.textMuted,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Loader2 size={24} style={{ animation: "spin 1s linear infinite" }} />
          <span>Loading history & comparisons...</span>
        </div>
      ) : subTab === "charts" ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))",
            gap: 16,
          }}
        >
          {visibleCounters.map((counter) => {
            const series = buildChartSeries(
              period,
              anchor,
              eventsByCounter[counter.id] ?? [],
              allYearsRange
            );
            return (
              <CapsuleBarChart
                key={counter.id}
                title={counter.title}
                icon={counter.icon}
                group={counter.group}
                color={counter.color}
                period={period}
                series={series}
                onClick={() => onSelectCounter(counter)}
              />
            );
          })}
        </div>
      ) : (
        <div
          style={{
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 18,
            overflow: "hidden",
          }}
        >
          {activityFeed.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: theme.textMuted }}>
              No logged activity in {headingLabel}.
            </div>
          ) : (
            <div style={{ display: "grid" }}>
              {activityFeed.slice(0, 200).map((evt, idx) => {
                const counter = counterById.get(evt.counterId);
                if (!counter) return null;
                return (
                  <div
                    key={`${evt.counterId}-${evt.id}`}
                    onClick={() => onSelectCounter(counter)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      padding: "12px 16px",
                      borderTop: idx > 0 ? `1px solid ${theme.border}` : "none",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <span
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 10,
                          background: counter.color,
                          display: "grid",
                          placeItems: "center",
                          fontSize: 17,
                          flexShrink: 0,
                        }}
                      >
                        {counter.icon}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, color: theme.text }}>
                          {counter.title}
                        </div>
                        <div style={{ fontSize: 12, color: theme.textMuted }}>
                          {evt.timestamp.toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: 14,
                        color: evt.delta >= 0 ? "#16A34A" : "#DC2626",
                        flexShrink: 0,
                      }}
                    >
                      {evt.delta > 0 ? `+${evt.delta}` : evt.delta}
                    </span>
                  </div>
                );
              })}
              {activityFeed.length > 200 && (
                <div
                  style={{
                    padding: 12,
                    textAlign: "center",
                    fontSize: 12,
                    color: theme.textMuted,
                    borderTop: `1px solid ${theme.border}`,
                  }}
                >
                  Showing latest 200 of {activityFeed.length.toLocaleString()} events in {headingLabel}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
