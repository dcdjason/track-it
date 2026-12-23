import { useEffect, useMemo, useRef, useState } from "react";
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import {
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  LogOut,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
  UserPlus,
} from "lucide-react";
import { CounterDetailModal } from "./CounterDetailModal";
import { auth, db, googleProvider } from "./firebase";
import { InvitesModal } from "./InvitesModal";
import { SettingsModal } from "./SettingsModal";
import { StatisticsView } from "./StatisticsView";
import {
  ADMIN_EMAIL,
  COLOR_SWATCHES,
  deleteCounterWithSubcollections,
  fetchCounterEventsInRange,
  formatTimeSince,
  isSameDay,
  loadAndSyncUserProfile,
  needsReset,
  recordCounterDayDelta,
  saveUserThemePreference,
  STARTER_TEMPLATES,
  syncLatestEventTimestamp,
  toDateKey,
  type Counter,
  type ResetPeriod,
  type StarterTemplate,
} from "./statsUtils";
import { THEMES, type ThemeMode } from "./theme";

type AppView = "trackers" | "statistics";

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem("track-it-theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return "dark";
}

function formatDateBarLabel(date: Date, today: Date): string {
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const formatted = date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
  if (isSameDay(date, today)) return `Today · ${formatted}`;
  if (isSameDay(date, yesterday)) return `Yesterday · ${formatted}`;
  return formatted;
}

function formatShortDayBadge(date: Date): string {
  return date
    .toLocaleDateString(undefined, { month: "short", day: "numeric" })
    .toUpperCase();
}

export default function App() {
  const [today] = useState<Date>(() => new Date());
  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [dayCounts, setDayCounts] = useState<Record<string, number>>({});
  const [loadedDayKey, setLoadedDayKey] = useState<string | null>(null);
  const [dayRefreshTick, setDayRefreshTick] = useState(0);
  const dayCacheRef = useRef<Map<string, Record<string, number>>>(new Map());
  const syncedLastEventRef = useRef<Set<string>>(new Set());
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deniedUid, setDeniedUid] = useState<string | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [view, setView] = useState<AppView>("trackers");
  const [themeMode, setThemeMode] = useState<ThemeMode>(getInitialTheme);
  const [showAdd, setShowAdd] = useState(false);
  const [showInvites, setShowInvites] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string>("ALL");
  const [activeCounterId, setActiveCounterId] = useState<string | null>(null);
  const [addingStarter, setAddingStarter] = useState<string | null>(null);

  // New counter form state
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("🫖");
  const [color, setColor] = useState(COLOR_SWATCHES[3]);
  const [step, setStep] = useState(1);
  const [goal, setGoal] = useState("");
  const [group, setGroup] = useState("");
  const [resetPeriod, setResetPeriod] = useState<ResetPeriod>("daily");

  const theme = THEMES[themeMode];

  useEffect(() => {
    document.body.style.backgroundColor = theme.pageBg;
    document.body.style.color = theme.text;
    try {
      window.localStorage.setItem("track-it-theme", themeMode);
    } catch {
      // ignore storage errors
    }
  }, [themeMode, theme.pageBg, theme.text]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg) setAuthError(msg);
    });
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    loadAndSyncUserProfile(user.uid, {
      email: user.email,
      displayName: user.displayName,
    })
      .then((prefs) => {
        if (cancelled) return;
        setDeniedUid(null);
        if (prefs.theme) {
          setThemeMode(prefs.theme);
        }
      })
      .catch((err: { code?: string }) => {
        if (cancelled) return;
        if (err?.code === "permission-denied") {
          setDeniedUid(user.uid);
        }
      });

    const q = query(
      collection(db, "users", user.uid, "counters"),
      orderBy("createdAt", "asc")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setDeniedUid(null);
        const items: Counter[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const item: Counter = {
            id: docSnap.id,
            title: data.title ?? "Untitled",
            icon: data.icon ?? "✅",
            color: data.color ?? COLOR_SWATCHES[3],
            step: data.step ?? 1,
            goal: data.goal ?? null,
            resetPeriod: data.resetPeriod ?? "none",
            group: data.group ?? null,
            order: typeof data.order === "number" ? data.order : null,
            currentCount: data.currentCount ?? 0,
            lastResetAt: data.lastResetAt ?? null,
            lastEventAt: data.lastEventAt ?? null,
            createdAt: data.createdAt ?? null,
          };

          if (
            (data.lastEventAt === undefined || !data.lastEventSyncV2) &&
            !syncedLastEventRef.current.has(item.id)
          ) {
            syncedLastEventRef.current.add(item.id);
            void syncLatestEventTimestamp(user.uid, item.id);
          }

          if (needsReset(item.resetPeriod, item.lastResetAt)) {
            updateDoc(doc(db, "users", user.uid, "counters", item.id), {
              currentCount: 0,
              lastResetAt: serverTimestamp(),
            });
          }
          items.push(item);
        });
        items.sort((a, b) => {
          const aHasOrder = typeof a.order === "number";
          const bHasOrder = typeof b.order === "number";
          if (aHasOrder && bHasOrder) return (a.order as number) - (b.order as number);
          if (aHasOrder) return -1;
          if (bHasOrder) return 1;
          return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
        });
        setCounters(items);
      },
      (err) => {
        if (err.code === "permission-denied") {
          setDeniedUid(user.uid);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user]);

  const isAdmin = (user?.email ?? "").toLowerCase() === ADMIN_EMAIL;
  const accessDenied = Boolean(user && deniedUid === user.uid);
  const userCounters = useMemo(
    () => (user && !accessDenied ? counters : []),
    [user, accessDenied, counters]
  );

  const selectedDateKey = useMemo(() => toDateKey(selectedDate), [selectedDate]);
  const todayKey = useMemo(() => toDateKey(today), [today]);
  const isViewingToday = selectedDateKey === todayKey;
  const counterIdsKey = useMemo(() => userCounters.map((c) => c.id).join(","), [userCounters]);
  const activeDayCacheKey = `${selectedDateKey}::${counterIdsKey}::${dayRefreshTick}`;
  const loadingSelectedDay = !isViewingToday && loadedDayKey !== activeDayCacheKey;

  useEffect(() => {
    if (!user || accessDenied || isViewingToday || userCounters.length === 0) return;

    const cached = dayCacheRef.current.get(activeDayCacheKey);
    if (cached) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (cancelled) return;
        setDayCounts(cached);
        setLoadedDayKey(activeDayCacheKey);
      });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    const dayStart = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate()
    );
    const dayEnd = new Date(
      selectedDate.getFullYear(),
      selectedDate.getMonth(),
      selectedDate.getDate() + 1
    );

    Promise.all(
      userCounters.map(async (c) => {
        const evts = await fetchCounterEventsInRange(user.uid, c.id, dayStart, dayEnd);
        const sum = evts.reduce((acc, e) => acc + e.delta, 0);
        return [c.id, Math.max(0, sum)] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, number> = {};
      for (const [id, total] of entries) {
        map[id] = total;
      }
      dayCacheRef.current.set(activeDayCacheKey, map);
      setDayCounts(map);
      setLoadedDayKey(activeDayCacheKey);
    });

    return () => {
      cancelled = true;
    };
  }, [user, accessDenied, isViewingToday, userCounters, selectedDate, activeDayCacheKey]);

  const groups = useMemo(() => {
    const names = new Set<string>();
    for (const c of userCounters) {
      if (c.group) names.add(c.group);
    }
    return Array.from(names).sort();
  }, [userCounters]);

  const visibleCounters = useMemo(() => {
    if (selectedGroup === "ALL") return userCounters;
    if (selectedGroup === "UNGROUPED") return userCounters.filter((c) => !c.group);
    return userCounters.filter((c) => c.group === selectedGroup);
  }, [userCounters, selectedGroup]);

  const activeCounter = useMemo(
    () => userCounters.find((c) => c.id === activeCounterId) ?? null,
    [userCounters, activeCounterId]
  );

  const handleAddCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;

    const maxOrder = userCounters.reduce(
      (max, c) => (typeof c.order === "number" && c.order > max ? c.order : max),
      -1
    );
    const nextOrder = maxOrder >= 0 ? maxOrder + 1 : userCounters.length;

    await addDoc(collection(db, "users", user.uid, "counters"), {
      title: title.trim(),
      icon: icon.trim() || "✅",
      color,
      step: Number(step) || 1,
      goal: goal ? Number(goal) : null,
      group: group.trim() || null,
      order: nextOrder,
      resetPeriod,
      currentCount: 0,
      lastResetAt: serverTimestamp(),
      lastEventAt: null,
      createdAt: serverTimestamp(),
    });

    setTitle("");
    setGoal("");
    setGroup("");
    setShowAdd(false);
  };

  const handleTap = async (counter: Counter, direction: 1 | -1) => {
    if (!user) return;

    if (!isViewingToday) {
      const currentDayVal = dayCounts[counter.id] ?? 0;
      const delta =
        direction === 1
          ? counter.step
          : -Math.min(counter.step, currentDayVal);
      if (delta === 0) return;

      const nextVal = Math.max(0, currentDayVal + delta);
      setDayCounts((prev) => {
        const updated = { ...prev, [counter.id]: nextVal };
        dayCacheRef.current.set(activeDayCacheKey, updated);
        return updated;
      });
      await recordCounterDayDelta(user.uid, counter, selectedDate, delta);
      return;
    }

    const delta = counter.step * direction;
    const counterRef = doc(db, "users", user.uid, "counters", counter.id);

    await updateDoc(counterRef, {
      currentCount: increment(delta),
      ...(delta > 0 ? { lastEventAt: serverTimestamp() } : {}),
    });

    await addDoc(collection(db, "users", user.uid, "counters", counter.id, "events"), {
      delta,
      timestamp: serverTimestamp(),
    });
    if (delta < 0) {
      await syncLatestEventTimestamp(user.uid, counter.id);
    }
    setNow(new Date());
  };

  const handleManualReset = async (counter: Counter) => {
    if (!user) return;

    if (!isViewingToday) {
      const currentDayVal = dayCounts[counter.id] ?? 0;
      if (currentDayVal === 0) return;
      setDayCounts((prev) => {
        const updated = { ...prev, [counter.id]: 0 };
        dayCacheRef.current.set(activeDayCacheKey, updated);
        return updated;
      });
      await recordCounterDayDelta(user.uid, counter, selectedDate, -currentDayVal);
      return;
    }

    await updateDoc(doc(db, "users", user.uid, "counters", counter.id), {
      currentCount: 0,
      lastResetAt: serverTimestamp(),
    });
  };

  const shiftSelectedDay = (deltaDays: number) => {
    setSelectedDate((prev) => {
      const next = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + deltaDays);
      if (toDateKey(next) > todayKey) return today;
      return next;
    });
  };

  const handleDateInputChange = (val: string) => {
    if (!val) return;
    const [y, m, d] = val.split("-").map(Number);
    if (!y || !m || !d) return;
    const picked = new Date(y, m - 1, d);
    setSelectedDate(toDateKey(picked) > todayKey ? today : picked);
  };

  const handleDelete = async (counter: Counter) => {
    if (
      !user ||
      !window.confirm(`Delete "${counter.title}" and all of its logged history?`)
    ) {
      return;
    }
    await deleteCounterWithSubcollections(user.uid, counter.id);
  };

  const handleAddStarter = async (tpl: StarterTemplate) => {
    if (!user || addingStarter) return;
    setAddingStarter(tpl.title);
    try {
      const maxOrder = userCounters.reduce(
        (max, c) => (typeof c.order === "number" && c.order > max ? c.order : max),
        -1
      );
      const nextOrder = maxOrder >= 0 ? maxOrder + 1 : userCounters.length;

      await addDoc(collection(db, "users", user.uid, "counters"), {
        title: tpl.title,
        icon: tpl.icon,
        color: tpl.color,
        step: tpl.step,
        goal: tpl.goal,
        group: tpl.group,
        order: nextOrder,
        resetPeriod: tpl.resetPeriod,
        currentCount: 0,
        lastResetAt: serverTimestamp(),
        lastEventAt: null,
        createdAt: serverTimestamp(),
      });
    } finally {
      setAddingStarter(null);
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/popup-blocked") {
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("popup-closed-by-user")) {
        setAuthError(msg);
      }
    }
  };

  const toggleTheme = () => {
    const next: ThemeMode = themeMode === "dark" ? "light" : "dark";
    setThemeMode(next);
    if (user && !accessDenied) {
      void saveUserThemePreference(user.uid, next);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 10,
    border: `1px solid ${theme.border}`,
    background: theme.surfaceAlt,
    color: theme.text,
    fontSize: 15,
    boxSizing: "border-box",
  };

  const labelStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    fontSize: 12,
    color: theme.textMuted,
  };

  if (!authReady) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: theme.pageBg,
          color: theme.text,
          padding: 40,
          fontFamily: "system-ui",
        }}
      >
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: theme.pageBg,
          color: theme.text,
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ textAlign: "center", padding: 32 }}>
          <h1 style={{ fontSize: 36, marginBottom: 8 }}>Track It</h1>
          <p style={{ color: theme.textMuted, marginBottom: 24 }}>
            One-tap daily counters synced across Web & iOS
          </p>
          <button
            onClick={handleSignIn}
            style={{
              background: theme.accent,
              color: "#fff",
              border: "none",
              padding: "12px 24px",
              borderRadius: 12,
              fontSize: 16,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Sign in with Google
          </button>
          {authError && (
            <p style={{ color: "#EF4444", fontSize: 13, marginTop: 14, maxWidth: 340 }}>
              {authError}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: theme.pageBg,
          color: theme.text,
          fontFamily: "system-ui, sans-serif",
          padding: 20,
        }}
      >
        <div
          style={{
            maxWidth: 420,
            textAlign: "center",
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 20,
            padding: 32,
            boxShadow: theme.shadow,
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: theme.accentSoft,
              color: theme.accent,
              display: "grid",
              placeItems: "center",
              margin: "0 auto 14px",
            }}
          >
            <Lock size={24} />
          </div>
          <h2 style={{ margin: "0 0 8px", fontSize: 22 }}>Invite-Only Access</h2>
          <p style={{ color: theme.textMuted, fontSize: 14, lineHeight: 1.5, margin: "0 0 20px" }}>
            <strong>{user.email}</strong> isn&apos;t on the approved list yet. Ask Jason to add your
            email, or sign in with an invited Google account.
          </p>
          <button
            onClick={() => signOut(auth)}
            style={{
              background: theme.accent,
              color: "#FFFFFF",
              border: "none",
              borderRadius: 10,
              padding: "10px 20px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Sign Out / Switch Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="app-shell"
      style={{
        minHeight: "100vh",
        background: theme.pageBg,
        color: theme.text,
        fontFamily: "system-ui, sans-serif",
        transition: "background 150ms ease, color 150ms ease",
      }}
    >
      {view === "statistics" ? (
        <StatisticsView
          uid={user.uid}
          counters={userCounters}
          groups={groups}
          theme={theme}
          onClose={() => setView("trackers")}
          onSelectCounter={(counter) => setActiveCounterId(counter.id)}
        />
      ) : (
        <div style={{ maxWidth: 960, margin: "0 auto" }}>
          <header
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 24,
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: 28 }}>Track It</h1>
              <span style={{ fontSize: 13, color: theme.textMuted }}>
                {user.displayName ? `${user.displayName} • ${user.email}` : user.email}
              </span>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              {isAdmin && (
                <button
                  onClick={() => setShowInvites(true)}
                  style={{
                    background: theme.surface,
                    color: theme.text,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 10,
                    padding: "10px 14px",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <UserPlus size={17} /> Invites
                </button>
              )}
              <button
                onClick={() => setView("statistics")}
                style={{
                  background: theme.surface,
                  color: theme.text,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 10,
                  padding: "10px 14px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <BarChart3 size={17} /> Statistics
              </button>
              <button
                onClick={() => setShowSettings(true)}
                title="Settings & card order"
                style={{
                  background: theme.surface,
                  color: theme.text,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 10,
                  padding: "10px 14px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Settings size={17} /> Settings
              </button>
              <button
                onClick={() => setShowAdd((v) => !v)}
                style={{
                  background: theme.accent,
                  color: "#fff",
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 16px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Plus size={18} /> New Tracker
              </button>
              <button
                onClick={toggleTheme}
                title={themeMode === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                style={{
                  background: theme.surface,
                  color: theme.textMuted,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 10,
                  padding: "10px 12px",
                  cursor: "pointer",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {themeMode === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              <button
                onClick={() => signOut(auth)}
                title="Sign out"
                style={{
                  background: theme.surface,
                  color: theme.textMuted,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 10,
                  padding: "10px 12px",
                  cursor: "pointer",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <LogOut size={18} />
              </button>
            </div>
          </header>

          {showAdd && (
            <form
              onSubmit={handleAddCounter}
              style={{
                background: theme.surface,
                border: `1px solid ${theme.border}`,
                borderRadius: 16,
                padding: 20,
                marginBottom: 24,
                display: "grid",
                gap: 14,
                boxShadow: theme.shadow,
              }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10 }}>
                <input
                  value={icon}
                  onChange={(e) => setIcon(e.target.value)}
                  placeholder="🫖"
                  style={{ ...inputStyle, textAlign: "center", fontSize: 18 }}
                />
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Tracker name (e.g., Earl Grey Tea)"
                  required
                  style={inputStyle}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: 10,
                }}
              >
                <label style={labelStyle}>
                  Step
                  <input
                    type="number"
                    value={step}
                    onChange={(e) => setStep(Number(e.target.value))}
                    style={inputStyle}
                  />
                </label>
                <label style={labelStyle}>
                  Goal (optional)
                  <input
                    type="number"
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="e.g. 2"
                    style={inputStyle}
                  />
                </label>
                <label style={labelStyle}>
                  Group (optional)
                  <input
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    placeholder="e.g. FOOD"
                    style={inputStyle}
                  />
                </label>
                <label style={labelStyle}>
                  Auto-Reset
                  <select
                    value={resetPeriod}
                    onChange={(e) => setResetPeriod(e.target.value as ResetPeriod)}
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

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setColor(c)}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: c,
                        border:
                          color === c
                            ? `3px solid ${theme.text}`
                            : "2px solid transparent",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  style={{
                    background: "#16A34A",
                    color: "#fff",
                    border: "none",
                    borderRadius: 10,
                    padding: "10px 20px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Save Tracker
                </button>
              </div>
            </form>
          )}

          {/* Main-screen Day Switcher Bar */}
          {userCounters.length > 0 && (
            <div
              className="day-switcher-bar"
              style={{
                background: theme.surface,
                border: `1px solid ${isViewingToday ? theme.border : theme.accent}`,
              }}
            >
              <div className="day-switcher-controls">
                <button
                  onClick={() => shiftSelectedDay(-1)}
                  title="Previous day"
                  className="day-switcher-nav-btn"
                  style={{
                    background: theme.surfaceAlt,
                    color: theme.text,
                    border: `1px solid ${theme.border}`,
                  }}
                >
                  <ChevronLeft size={18} />
                </button>

                <label
                  title="Pick any date"
                  className="day-switcher-date"
                  onClick={() => {
                    try {
                      dateInputRef.current?.showPicker?.();
                    } catch {
                      // fallback to native input focus
                    }
                  }}
                  style={{
                    background: isViewingToday ? theme.surfaceAlt : theme.accentSoft,
                    color: isViewingToday ? theme.text : theme.accent,
                    border: `1px solid ${isViewingToday ? theme.border : theme.accent}`,
                  }}
                >
                  <Calendar size={15} style={{ flexShrink: 0 }} />
                  <span className="day-switcher-date-text">
                    {formatDateBarLabel(selectedDate, today)}
                  </span>
                  <input
                    ref={dateInputRef}
                    type="date"
                    value={selectedDateKey}
                    max={todayKey}
                    onChange={(e) => handleDateInputChange(e.target.value)}
                    aria-label="Choose date"
                    style={{
                      position: "absolute",
                      inset: 0,
                      opacity: 0,
                      cursor: "pointer",
                      width: "100%",
                      height: "100%",
                    }}
                  />
                </label>

                <button
                  onClick={() => shiftSelectedDay(1)}
                  disabled={isViewingToday}
                  title="Next day"
                  className="day-switcher-nav-btn"
                  style={{
                    background: theme.surfaceAlt,
                    color: theme.text,
                    border: `1px solid ${theme.border}`,
                    cursor: isViewingToday ? "not-allowed" : "pointer",
                    opacity: isViewingToday ? 0.4 : 1,
                  }}
                >
                  <ChevronRight size={18} />
                </button>

                {loadingSelectedDay && (
                  <Loader2
                    size={16}
                    color={theme.accent}
                    style={{ animation: "spin 1s linear infinite", marginLeft: 2, flexShrink: 0 }}
                  />
                )}
              </div>

              <div className="day-switcher-action">
                {isViewingToday ? (
                  <button
                    onClick={() => shiftSelectedDay(-1)}
                    className="day-switcher-action-btn"
                    style={{
                      background: theme.surfaceAlt,
                      color: theme.textMuted,
                      border: `1px solid ${theme.border}`,
                      fontWeight: 600,
                    }}
                  >
                    Yesterday
                  </button>
                ) : (
                  <button
                    onClick={() => setSelectedDate(today)}
                    className="day-switcher-action-btn"
                    style={{
                      background: theme.accent,
                      color: "#FFFFFF",
                      border: "none",
                      fontWeight: 700,
                    }}
                  >
                    Back to Today
                  </button>
                )}
              </div>
            </div>
          )}

          {groups.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
              {["ALL", ...groups, "UNGROUPED"].map((g) => {
                const active = selectedGroup === g;
                const label =
                  g === "ALL" ? `All (${userCounters.length})` : g === "UNGROUPED" ? "Other" : g;
                return (
                  <button
                    key={g}
                    onClick={() => setSelectedGroup(g)}
                    style={{
                      background: active ? theme.accent : theme.surface,
                      color: active ? "#fff" : theme.textMuted,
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

          {userCounters.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: 36,
                background: theme.surface,
                border: `1px solid ${theme.border}`,
                borderRadius: 18,
                color: theme.textMuted,
              }}
            >
              <h3 style={{ margin: "0 0 8px", color: theme.text, fontSize: 18 }}>
                Welcome to Track It!
              </h3>
              <p style={{ margin: "0 0 20px", fontSize: 14 }}>
                Click <strong>New Tracker</strong> above to create your own, or add a quick starter
                below:
              </p>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: 10,
                }}
              >
                {STARTER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.title}
                    disabled={addingStarter !== null}
                    onClick={() => handleAddStarter(tpl)}
                    style={{
                      background: tpl.color,
                      color: "#FFFFFF",
                      border: "none",
                      borderRadius: 12,
                      padding: "10px 16px",
                      fontWeight: 600,
                      fontSize: 14,
                      cursor: addingStarter ? "wait" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span>{tpl.icon}</span>
                    <span>+ {tpl.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="tracker-grid">
              {visibleCounters.map((c) => (
                <div
                  key={c.id}
                  onClick={() => handleTap(c, 1)}
                  className="tracker-card"
                  style={{
                    background: c.color,
                    color: "#FFFFFF",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "start",
                      gap: 4,
                    }}
                  >
                    <span className="tracker-card-icon">{c.icon}</span>
                    <div
                      className="tracker-card-actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => setActiveCounterId(c.id)}
                        title="Open details, calendar & stats"
                        className="tile-btn"
                      >
                        <BarChart3 size={14} />
                      </button>
                      <button
                        onClick={() => handleTap(c, -1)}
                        title="Undo / subtract"
                        className="tile-btn"
                      >
                        <Minus size={14} />
                      </button>
                      <button
                        onClick={() => handleManualReset(c)}
                        title="Reset to 0"
                        className="tile-btn"
                      >
                        <RotateCcw size={14} />
                      </button>
                      <button
                        onClick={() => handleDelete(c)}
                        title="Delete tracker"
                        className="tile-btn"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div style={{ margin: "6px 0" }}>
                    <div className="tracker-card-count">
                      {isViewingToday ? (
                        <>
                          {c.currentCount}
                          {c.goal ? (
                            <span className="tracker-card-goal"> / {c.goal}</span>
                          ) : null}
                        </>
                      ) : loadingSelectedDay ? (
                        "…"
                      ) : (
                        <>
                          {dayCounts[c.id] ?? 0}
                          {c.resetPeriod === "daily" && c.goal ? (
                            <span className="tracker-card-goal"> / {c.goal}</span>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="tracker-card-footer">
                    <span className="tracker-card-title">{c.title}</span>
                    <div className="tracker-card-badges">
                      {c.group && (
                        <span
                          style={{
                            fontSize: 10,
                            textTransform: "uppercase",
                            background: "rgba(0,0,0,0.25)",
                            padding: "2px 6px",
                            borderRadius: 99,
                          }}
                        >
                          {c.group}
                        </span>
                      )}
                      {!isViewingToday ? (
                        <span
                          style={{
                            fontSize: 10,
                            textTransform: "uppercase",
                            background: "rgba(0,0,0,0.25)",
                            padding: "2px 7px",
                            borderRadius: 99,
                          }}
                        >
                          {formatShortDayBadge(selectedDate)}
                        </span>
                      ) : (
                        c.resetPeriod !== "none" && (
                          <span
                            style={{
                              fontSize: 10,
                              textTransform: "uppercase",
                              background: "rgba(0,0,0,0.25)",
                              padding: "2px 7px",
                              borderRadius: 99,
                            }}
                          >
                            {c.resetPeriod}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                  <div className="tracker-card-last-added">
                    {formatTimeSince(c.lastEventAt?.toDate(), now)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeCounter && (
        <CounterDetailModal
          uid={user.uid}
          counter={activeCounter}
          theme={theme}
          initialDate={selectedDate}
          onDataChanged={() => {
            dayCacheRef.current.clear();
            setDayRefreshTick((t) => t + 1);
          }}
          onClose={() => setActiveCounterId(null)}
        />
      )}

      {showInvites && isAdmin && user.email && (
        <InvitesModal
          adminEmail={user.email}
          theme={theme}
          onClose={() => setShowInvites(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          uid={user.uid}
          counters={userCounters}
          theme={theme}
          themeMode={themeMode}
          onToggleTheme={toggleTheme}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
