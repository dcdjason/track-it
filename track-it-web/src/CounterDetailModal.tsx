import { useEffect, useMemo, useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import {
  BarChart3,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Hash,
  Loader2,
  Minus,
  NotebookPen,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { CapsuleBarChart } from "./CapsuleBarChart";
import { db } from "./firebase";
import {
  addCounterNote,
  buildChartSeries,
  COLOR_SWATCHES,
  deleteCounterNote,
  fetchAllCounterEvents,
  fetchCounterNotes,
  formatSelectedDayHeading,
  getPeriodBounds,
  isSameDay,
  recordCounterDayDelta,
  shiftPeriod,
  toDateKey,
  type ChartPeriod,
  type Counter,
  type CounterEvent,
  type CounterNote,
  type ResetPeriod,
} from "./statsUtils";
import type { ThemePalette } from "./theme";

interface CounterDetailModalProps {
  uid: string;
  counter: Counter;
  theme: ThemePalette;
  initialDate?: Date;
  onDataChanged?: () => void;
  onClose: () => void;
}

type DetailTab = "calendar" | "stats" | "notes" | "edit";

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
const CALENDAR_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CounterDetailModal({
  uid,
  counter,
  theme,
  initialDate,
  onDataChanged,
  onClose,
}: CounterDetailModalProps) {
  const [tab, setTab] = useState<DetailTab>("calendar");
  const [today] = useState<Date>(() => new Date());
  const [events, setEvents] = useState<CounterEvent[]>([]);
  const [notes, setNotes] = useState<CounterNote[]>([]);
  const [loadedCounterId, setLoadedCounterId] = useState<string | null>(null);
  const [savingDay, setSavingDay] = useState(false);

  const loading = loadedCounterId !== counter.id;

  // Selected date & calendar viewing month
  const [selectedDate, setSelectedDate] = useState<Date>(() => initialDate ?? new Date());
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const base = initialDate ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  // Exact number (#) inline input
  const [showExactInput, setShowExactInput] = useState(false);
  const [exactValue, setExactValue] = useState("");

  // Stats tab controls
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>("week");
  const [chartAnchor, setChartAnchor] = useState<Date>(() => initialDate ?? new Date());

  // Notes tab controls
  const [newNoteText, setNewNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Edit tab form
  const [editTitle, setEditTitle] = useState(counter.title);
  const [editIcon, setEditIcon] = useState(counter.icon);
  const [editColor, setEditColor] = useState(counter.color);
  const [editStep, setEditStep] = useState(counter.step);
  const [editGoal, setEditGoal] = useState(counter.goal ? String(counter.goal) : "");
  const [editGroup, setEditGroup] = useState(counter.group ?? "");
  const [editReset, setEditReset] = useState<ResetPeriod>(counter.resetPeriod);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editSaved, setEditSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchAllCounterEvents(uid, counter.id),
      fetchCounterNotes(uid, counter.id),
    ])
      .then(([evts, nts]) => {
        if (cancelled) return;
        setEvents(evts);
        setNotes(nts);
        setLoadedCounterId(counter.id);
      })
      .catch(() => {
        if (!cancelled) setLoadedCounterId(counter.id);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, counter.id]);

  // Daily totals map across all loaded events
  const totalsByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const evt of events) {
      const key = toDateKey(evt.timestamp);
      map.set(key, (map.get(key) ?? 0) + evt.delta);
    }
    return map;
  }, [events]);

  const selectedDateKey = toDateKey(selectedDate);
  const selectedDayCount = Math.max(0, totalsByDay.get(selectedDateKey) ?? 0);

  const selectedDayEvents = useMemo(() => {
    return events
      .filter((evt) => toDateKey(evt.timestamp) === selectedDateKey)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  }, [events, selectedDateKey]);

  const selectedDayLatestTime = useMemo(() => {
    const positives = selectedDayEvents.filter((e) => e.delta > 0);
    const list = positives.length > 0 ? positives : selectedDayEvents;
    if (list.length === 0) return null;
    const latest = list[list.length - 1];
    return {
      count: list.length,
      timeStr: latest.timestamp.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      }),
    };
  }, [selectedDayEvents]);

  const handleAdjustDay = async (delta: number) => {
    if (savingDay || delta === 0) return;
    setSavingDay(true);
    try {
      const created = await recordCounterDayDelta(uid, counter, selectedDate, delta);
      if (created) {
        setEvents((prev) => [...prev, created]);
        onDataChanged?.();
      }
    } finally {
      setSavingDay(false);
    }
  };

  const handleSetExactCount = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(exactValue);
    if (!Number.isFinite(target) || target < 0) return;
    const delta = target - selectedDayCount;
    setShowExactInput(false);
    setExactValue("");
    await handleAdjustDay(delta);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim() || savingNote) return;
    setSavingNote(true);
    try {
      const created = await addCounterNote(uid, counter.id, newNoteText, selectedDate);
      setNotes((prev) => [created, ...prev]);
      setNewNoteText("");
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    await deleteCounterNote(uid, counter.id, noteId);
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim() || savingEdit) return;
    setSavingEdit(true);
    setEditSaved(false);
    try {
      await updateDoc(doc(db, "users", uid, "counters", counter.id), {
        title: editTitle.trim(),
        icon: editIcon.trim() || "✅",
        color: editColor,
        step: Number(editStep) || 1,
        goal: editGoal ? Number(editGoal) : null,
        group: editGroup.trim() || null,
        resetPeriod: editReset,
      });
      setEditSaved(true);
      setTimeout(() => setEditSaved(false), 2000);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportCsv = () => {
    const header = "timestamp,date,delta,note\n";
    const rows = events
      .map((evt) => {
        const noteEscaped = evt.note ? `"${evt.note.replace(/"/g, '""')}"` : "";
        return `${evt.timestamp.toISOString()},${toDateKey(evt.timestamp)},${evt.delta},${noteEscaped}`;
      })
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${counter.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-history.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Calendar days grid for calendarMonth
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<Date | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(new Date(year, month, day));
    }
    return cells;
  }, [calendarMonth]);

  const chartSeries = useMemo(
    () => buildChartSeries(chartPeriod, chartAnchor, events),
    [chartPeriod, chartAnchor, events]
  );

  const isCurrentChartPeriod = useMemo(() => {
    return (
      getPeriodBounds(chartPeriod, chartAnchor).cacheKey ===
      getPeriodBounds(chartPeriod, today).cacheKey
    );
  }, [chartPeriod, chartAnchor, today]);

  const isCurrentCalMonth =
    calendarMonth.getFullYear() === today.getFullYear() &&
    calendarMonth.getMonth() === today.getMonth();

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 10,
    border: `1px solid ${theme.border}`,
    background: theme.surfaceAlt,
    color: theme.text,
    fontSize: 14,
    boxSizing: "border-box",
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: theme.overlayBg,
        display: "grid",
        placeItems: "center",
        padding: 16,
        zIndex: 50,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 480,
          maxHeight: "92vh",
          borderRadius: 26,
          overflow: "hidden",
          background: theme.surface,
          boxShadow: "0 28px 64px rgba(0, 0, 0, 0.4)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Top Colored Hero Banner */}
        <div
          style={{
            background: counter.color,
            color: "#FFFFFF",
            padding: "20px 22px 26px",
            position: "relative",
            textAlign: "center",
          }}
        >
          <button
            onClick={onClose}
            title="Close"
            style={{
              position: "absolute",
              top: 16,
              right: 16,
              width: 34,
              height: 34,
              borderRadius: "50%",
              border: "none",
              background: "rgba(255, 255, 255, 0.24)",
              color: "#FFFFFF",
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
          >
            <X size={18} />
          </button>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              fontSize: 22,
              fontWeight: 700,
              marginTop: 8,
              paddingInline: 32,
            }}
          >
            <span>{counter.icon}</span>
            <span>{counter.title}</span>
          </div>

          <div
            style={{
              marginTop: 6,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.08em",
              opacity: 0.92,
            }}
          >
            {formatSelectedDayHeading(selectedDate)}
            {selectedDayLatestTime
              ? ` · ${
                  selectedDayLatestTime.count > 1 ? "LAST AT " : ""
                }${selectedDayLatestTime.timeStr}`
              : ""}
          </div>

          {/* Count + flanking backfill buttons */}
          <div
            style={{
              marginTop: 22,
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", justifyContent: "flex-start", gap: 8 }}>
              <button
                onClick={() => handleAdjustDay(-selectedDayCount)}
                disabled={savingDay || selectedDayCount === 0}
                title="Reset selected day to 0"
                style={{
                  ...heroActionBtn,
                  opacity: savingDay || selectedDayCount === 0 ? 0.45 : 1,
                }}
              >
                <RotateCcw size={16} />
              </button>
              <button
                onClick={() => handleAdjustDay(-Math.min(counter.step, selectedDayCount))}
                disabled={savingDay || selectedDayCount === 0}
                title={`Subtract ${counter.step}`}
                style={{
                  ...heroActionBtn,
                  opacity: savingDay || selectedDayCount === 0 ? 0.45 : 1,
                }}
              >
                <Minus size={16} />
              </button>
            </div>

            <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1 }}>
              {loading ? "…" : selectedDayCount}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                onClick={() => handleAdjustDay(counter.step)}
                disabled={savingDay}
                title={`Add ${counter.step} to ${formatSelectedDayHeading(selectedDate)}`}
                style={heroActionBtn}
              >
                <Plus size={18} />
              </button>
              <button
                onClick={() => {
                  setExactValue(String(selectedDayCount));
                  setShowExactInput((v) => !v);
                }}
                disabled={savingDay}
                title="Set exact count for selected day"
                style={{
                  ...heroActionBtn,
                  background: showExactInput
                    ? "rgba(255, 255, 255, 0.4)"
                    : "rgba(255, 255, 255, 0.22)",
                }}
              >
                <Hash size={16} />
              </button>
            </div>
          </div>

          {showExactInput && (
            <form
              onSubmit={handleSetExactCount}
              style={{
                marginTop: 14,
                display: "flex",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <input
                type="number"
                min={0}
                step="any"
                autoFocus
                value={exactValue}
                onChange={(e) => setExactValue(e.target.value)}
                placeholder="Exact count"
                style={{
                  width: 120,
                  padding: "7px 10px",
                  borderRadius: 10,
                  border: "none",
                  background: "rgba(255,255,255,0.92)",
                  color: "#0F172A",
                  fontWeight: 700,
                  fontSize: 15,
                  textAlign: "center",
                }}
              />
              <button
                type="submit"
                style={{
                  padding: "7px 14px",
                  borderRadius: 10,
                  border: "none",
                  background: "#0F172A",
                  color: "#FFFFFF",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Set
              </button>
            </form>
          )}
        </div>

        {/* Main Content Area */}
        <div style={{ flex: 1, overflowY: "auto", padding: "18px 20px" }}>
          {loading ? (
            <div
              style={{
                padding: 40,
                textAlign: "center",
                color: theme.textMuted,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Loader2 size={22} style={{ animation: "spin 1s linear infinite" }} />
              <span style={{ fontSize: 13 }}>Loading history...</span>
            </div>
          ) : tab === "calendar" ? (
            <div>
              {/* Month Navigation */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                }}
              >
                <button
                  onClick={() =>
                    setCalendarMonth(
                      (m) => new Date(m.getFullYear(), m.getMonth() - 1, 1)
                    )
                  }
                  style={{
                    background: "transparent",
                    border: "none",
                    color: theme.accent,
                    cursor: "pointer",
                    padding: 6,
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <ChevronLeft size={20} />
                </button>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 16, color: theme.text }}>
                    {MONTH_NAMES[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}
                  </span>
                  {!isCurrentCalMonth && (
                    <button
                      onClick={() => {
                        const now = new Date();
                        setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                        setSelectedDate(now);
                      }}
                      style={{
                        background: theme.accentSoft,
                        color: theme.accent,
                        border: "none",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Today
                    </button>
                  )}
                </div>

                <button
                  onClick={() =>
                    setCalendarMonth(
                      (m) => new Date(m.getFullYear(), m.getMonth() + 1, 1)
                    )
                  }
                  style={{
                    background: "transparent",
                    border: "none",
                    color: theme.accent,
                    cursor: "pointer",
                    padding: 6,
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <ChevronRight size={20} />
                </button>
              </div>

              {/* Weekday headings */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  textAlign: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  color: theme.textMuted,
                  marginBottom: 8,
                }}
              >
                {CALENDAR_WEEKDAYS.map((wd) => (
                  <div key={wd}>{wd}</div>
                ))}
              </div>

              {/* Calendar days */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  rowGap: 8,
                  textAlign: "center",
                }}
              >
                {calendarCells.map((dateObj, idx) => {
                  if (!dateObj) return <div key={`empty-${idx}`} />;
                  const key = toDateKey(dateObj);
                  const count = Math.max(0, totalsByDay.get(key) ?? 0);
                  const isToday = isSameDay(dateObj, today);
                  const isSelected = isSameDay(dateObj, selectedDate);

                  return (
                    <button
                      key={key}
                      onClick={() => setSelectedDate(dateObj)}
                      title={
                        count > 0
                          ? `${MONTH_NAMES[dateObj.getMonth()]} ${dateObj.getDate()}: ${count}`
                          : `${MONTH_NAMES[dateObj.getMonth()]} ${dateObj.getDate()}`
                      }
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: "2px 0",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 3,
                      }}
                    >
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 13,
                          fontWeight: isToday || isSelected ? 700 : 500,
                          background: isToday
                            ? counter.color
                            : isSelected
                            ? theme.surfaceHover
                            : "transparent",
                          color: isToday ? "#FFFFFF" : theme.text,
                          boxShadow:
                            isSelected && isToday
                              ? `0 0 0 2px ${theme.surface}, 0 0 0 4px ${counter.color}`
                              : isSelected
                              ? `0 0 0 2px ${counter.color}`
                              : "none",
                        }}
                      >
                        {dateObj.getDate()}
                      </span>
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: count > 0 ? counter.color : "transparent",
                        }}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Selected Day Entry Times */}
              <div
                style={{
                  marginTop: 16,
                  paddingTop: 14,
                  borderTop: `1px solid ${theme.border}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    color: theme.textMuted,
                    marginBottom: 8,
                  }}
                >
                  <Clock size={13} />
                  <span>
                    {selectedDate.toLocaleDateString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                </div>

                {selectedDayEvents.length === 0 ? (
                  <div style={{ fontSize: 13, color: theme.textSubtle }}>
                    No entries logged on this day.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 6 }}>
                    {selectedDayEvents.map((evt) => (
                      <div
                        key={evt.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          background: theme.surfaceAlt,
                          border: `1px solid ${theme.border}`,
                          borderRadius: 10,
                          padding: "7px 10px",
                          fontSize: 13,
                        }}
                      >
                        <span style={{ color: theme.text, fontWeight: 500 }}>
                          {evt.timestamp.toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}{" "}
                          <span style={{ color: theme.textMuted }}>at</span>{" "}
                          <strong>
                            {evt.timestamp.toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </strong>
                        </span>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 12,
                            color: evt.delta >= 0 ? "#16A34A" : "#DC2626",
                          }}
                        >
                          {evt.delta > 0 ? `+${evt.delta}` : evt.delta}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : tab === "stats" ? (
            <div>
              {/* WEEK / MONTH / YEAR / ALL YEARS toggle */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: 6,
                  marginBottom: 12,
                }}
              >
                {(
                  [
                    { id: "week", label: "Week" },
                    { id: "month", label: "Month" },
                    { id: "year", label: "Year" },
                    { id: "all", label: "All Yrs" },
                  ] as Array<{ id: ChartPeriod; label: string }>
                ).map((opt) => {
                  const active = chartPeriod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setChartPeriod(opt.id)}
                      style={{
                        background: active ? theme.pillActiveBg : theme.pillBg,
                        color: active ? theme.pillActiveText : theme.textMuted,
                        border: `1px solid ${active ? theme.pillActiveBg : theme.border}`,
                        borderRadius: 10,
                        padding: "8px 6px",
                        fontSize: 11,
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

              {/* Prev / Next period navigation */}
              {chartPeriod !== "all" && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 12,
                  }}
                >
                  <button
                    onClick={() => setChartAnchor((a) => shiftPeriod(chartPeriod, a, -1))}
                    style={{
                      background: theme.surfaceAlt,
                      color: theme.text,
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      padding: "5px 8px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <ChevronLeft size={16} /> Prev
                  </button>
                  {!isCurrentChartPeriod ? (
                    <button
                      onClick={() => setChartAnchor(today)}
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
                      Jump to Current
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: theme.textMuted }}>
                      {events.length.toLocaleString()} total logged events
                    </span>
                  )}
                  <button
                    onClick={() => setChartAnchor((a) => shiftPeriod(chartPeriod, a, 1))}
                    style={{
                      background: theme.surfaceAlt,
                      color: theme.text,
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      padding: "5px 8px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    Next <ChevronRight size={16} />
                  </button>
                </div>
              )}

              <CapsuleBarChart
                title={chartSeries.periodLabel}
                color={counter.color}
                period={chartPeriod}
                series={chartSeries}
                height={185}
              />
            </div>
          ) : tab === "notes" ? (
            <div>
              <form onSubmit={handleAddNote} style={{ marginBottom: 16 }}>
                <textarea
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  rows={2}
                  placeholder={`Add a note for ${formatSelectedDayHeading(selectedDate).toLowerCase()}...`}
                  style={{
                    ...inputStyle,
                    resize: "vertical",
                    fontFamily: "inherit",
                    marginBottom: 8,
                  }}
                />
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="submit"
                    disabled={!newNoteText.trim() || savingNote}
                    style={{
                      background: !newNoteText.trim() ? theme.border : counter.color,
                      color: "#FFFFFF",
                      border: "none",
                      borderRadius: 10,
                      padding: "8px 16px",
                      fontWeight: 600,
                      fontSize: 13,
                      cursor: !newNoteText.trim() ? "not-allowed" : "pointer",
                    }}
                  >
                    {savingNote ? "Saving..." : "Add Note"}
                  </button>
                </div>
              </form>

              {notes.length === 0 ? (
                <div style={{ textAlign: "center", padding: 24, color: theme.textMuted, fontSize: 14 }}>
                  No notes for this tracker yet.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {notes.map((n) => (
                    <div
                      key={n.id}
                      style={{
                        background: theme.surfaceAlt,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 12,
                        padding: "10px 12px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 4,
                        }}
                      >
                        <span style={{ fontSize: 11, fontWeight: 700, color: theme.textMuted }}>
                          {n.timestamp
                            ? n.timestamp.toLocaleString(undefined, {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              })
                            : n.date ?? "Undated"}
                        </span>
                        <button
                          onClick={() => handleDeleteNote(n.id)}
                          title="Delete note"
                          style={{
                            background: "transparent",
                            border: "none",
                            color: theme.textMuted,
                            cursor: "pointer",
                            padding: 4,
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div
                        style={{
                          fontSize: 14,
                          color: theme.text,
                          whiteSpace: "pre-wrap",
                          lineHeight: 1.45,
                        }}
                      >
                        {n.text}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveEdit} style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10 }}>
                <input
                  value={editIcon}
                  onChange={(e) => setEditIcon(e.target.value)}
                  style={{ ...inputStyle, textAlign: "center", fontSize: 18 }}
                />
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  style={inputStyle}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: theme.textMuted }}>
                  Step
                  <input
                    type="number"
                    value={editStep}
                    onChange={(e) => setEditStep(Number(e.target.value))}
                    style={inputStyle}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: theme.textMuted }}>
                  Goal (optional)
                  <input
                    type="number"
                    value={editGoal}
                    onChange={(e) => setEditGoal(e.target.value)}
                    placeholder="None"
                    style={inputStyle}
                  />
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: theme.textMuted }}>
                  Group (optional)
                  <input
                    value={editGroup}
                    onChange={(e) => setEditGroup(e.target.value)}
                    placeholder="e.g. FOOD"
                    style={inputStyle}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: theme.textMuted }}>
                  Auto-Reset
                  <select
                    value={editReset}
                    onChange={(e) => setEditReset(e.target.value as ResetPeriod)}
                    style={inputStyle}
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="none">Never</option>
                  </select>
                </label>
              </div>

              <div>
                <div style={{ fontSize: 12, color: theme.textMuted, marginBottom: 6 }}>Color</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setEditColor(c)}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: c,
                        border:
                          editColor === c
                            ? `3px solid ${theme.text}`
                            : "2px solid transparent",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 4 }}>
                {editSaved && (
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#16A34A" }}>Saved!</span>
                )}
                <button
                  type="submit"
                  disabled={savingEdit}
                  style={{
                    background: editColor,
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: 10,
                    padding: "10px 18px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Bottom Toolbar (matching Tally screenshots) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            borderTop: `1px solid ${theme.border}`,
            background: theme.surface,
            padding: "8px 6px",
          }}
        >
          <ToolbarButton
            active={tab === "edit"}
            color={counter.color}
            theme={theme}
            title="Edit tracker"
            onClick={() => setTab("edit")}
          >
            <Pencil size={20} />
          </ToolbarButton>
          <ToolbarButton
            active={false}
            color={counter.color}
            theme={theme}
            title="Export tracker history CSV"
            onClick={handleExportCsv}
          >
            <Download size={20} />
          </ToolbarButton>
          <ToolbarButton
            active={tab === "notes"}
            color={counter.color}
            theme={theme}
            title="Notes"
            badge={notes.length > 0 ? notes.length : undefined}
            onClick={() => setTab("notes")}
          >
            <NotebookPen size={20} />
          </ToolbarButton>
          <ToolbarButton
            active={tab === "calendar"}
            color={counter.color}
            theme={theme}
            title="Calendar"
            onClick={() => setTab("calendar")}
          >
            <CalendarIcon size={20} />
          </ToolbarButton>
          <ToolbarButton
            active={tab === "stats"}
            color={counter.color}
            theme={theme}
            title="Statistics"
            onClick={() => setTab("stats")}
          >
            <BarChart3 size={20} />
          </ToolbarButton>
        </div>
      </div>
    </div>
  );
}

function ToolbarButton({
  active,
  color,
  theme,
  title,
  badge,
  onClick,
  children,
}: {
  active: boolean;
  color: string;
  theme: ThemePalette;
  title: string;
  badge?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        background: "transparent",
        border: "none",
        color: active ? color : theme.textMuted,
        padding: "8px 0",
        cursor: "pointer",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        position: "relative",
      }}
    >
      <div style={{ position: "relative", display: "grid", placeItems: "center" }}>
        {children}
        {badge !== undefined && (
          <span
            style={{
              position: "absolute",
              top: -5,
              right: -9,
              minWidth: 16,
              height: 16,
              borderRadius: 99,
              background: color,
              color: "#FFFFFF",
              fontSize: 10,
              fontWeight: 700,
              display: "grid",
              placeItems: "center",
              paddingInline: 4,
            }}
          >
            {badge}
          </span>
        )}
      </div>
      <span
        style={{
          width: 5,
          height: 5,
          borderRadius: "50%",
          background: active ? color : "transparent",
        }}
      />
    </button>
  );
}

const heroActionBtn: React.CSSProperties = {
  width: 36,
  height: 36,
  borderRadius: "50%",
  border: "none",
  background: "rgba(255, 255, 255, 0.22)",
  color: "#FFFFFF",
  display: "grid",
  placeItems: "center",
  cursor: "pointer",
};
