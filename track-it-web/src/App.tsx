import { useEffect, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { LogOut, Minus, Plus, RotateCcw, Trash2 } from "lucide-react";
import { auth, db, googleProvider } from "./firebase";

type ResetPeriod = "none" | "daily" | "weekly" | "monthly";

interface Counter {
  id: string;
  title: string;
  icon: string;
  color: string;
  step: number;
  goal: number | null;
  resetPeriod: ResetPeriod;
  currentCount: number;
  lastResetAt?: Timestamp | null;
}

const COLORS = ["#2563EB", "#0D9488", "#D97706", "#DC2626", "#7C3AED", "#16A34A"];

function needsReset(period: ResetPeriod, lastReset?: Timestamp | null): boolean {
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
  return false;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  // New counter form state
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("🫖");
  const [color, setColor] = useState(COLORS[0]);
  const [step, setStep] = useState(1);
  const [goal, setGoal] = useState("");
  const [resetPeriod, setResetPeriod] = useState<ResetPeriod>("daily");

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!user) {
      setCounters([]);
      return;
    }

    const q = query(
      collection(db, "users", user.uid, "counters"),
      orderBy("createdAt", "asc")
    );

    return onSnapshot(q, (snapshot) => {
      const items: Counter[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const item: Counter = {
          id: docSnap.id,
          title: data.title ?? "Untitled",
          icon: data.icon ?? "✅",
          color: data.color ?? COLORS[0],
          step: data.step ?? 1,
          goal: data.goal ?? null,
          resetPeriod: data.resetPeriod ?? "none",
          currentCount: data.currentCount ?? 0,
          lastResetAt: data.lastResetAt ?? null,
        };

        if (needsReset(item.resetPeriod, item.lastResetAt)) {
          updateDoc(doc(db, "users", user.uid, "counters", item.id), {
            currentCount: 0,
            lastResetAt: serverTimestamp(),
          });
        }
        items.push(item);
      });
      setCounters(items);
    });
  }, [user]);

  const handleAddCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;

    await addDoc(collection(db, "users", user.uid, "counters"), {
      title: title.trim(),
      icon: icon.trim() || "✅",
      color,
      step: Number(step) || 1,
      goal: goal ? Number(goal) : null,
      resetPeriod,
      currentCount: 0,
      lastResetAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });

    setTitle("");
    setGoal("");
    setShowAdd(false);
  };

  const handleTap = async (counter: Counter, direction: 1 | -1) => {
    if (!user) return;
    const delta = counter.step * direction;
    const counterRef = doc(db, "users", user.uid, "counters", counter.id);

    await updateDoc(counterRef, {
      currentCount: increment(delta),
    });

    await addDoc(collection(db, "users", user.uid, "counters", counter.id, "events"), {
      delta,
      timestamp: serverTimestamp(),
    });
  };

  const handleManualReset = async (counter: Counter) => {
    if (!user) return;
    await updateDoc(doc(db, "users", user.uid, "counters", counter.id), {
      currentCount: 0,
      lastResetAt: serverTimestamp(),
    });
  };

  const handleDelete = async (counter: Counter) => {
    if (!user || !window.confirm(`Delete "${counter.title}"?`)) return;
    await deleteDoc(doc(db, "users", user.uid, "counters", counter.id));
  };

  if (!authReady) {
    return <div style={{ padding: 40, fontFamily: "system-ui" }}>Loading...</div>;
  }

  if (!user) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#0F172A",
          color: "#F8FAFC",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ textAlign: "center", padding: 32 }}>
          <h1 style={{ fontSize: 36, marginBottom: 8 }}>Track It</h1>
          <p style={{ color: "#94A3B8", marginBottom: 24 }}>
            One-tap daily counters synced across Web & iOS
          </p>
          <button
            onClick={() => signInWithPopup(auth, googleProvider)}
            style={{
              background: "#2563EB",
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
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0F172A",
        color: "#F8FAFC",
        fontFamily: "system-ui, sans-serif",
        padding: "24px 16px 64px",
      }}
    >
      <div style={{ maxWidth: 820, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 24,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 28 }}>Track It</h1>
            <span style={{ fontSize: 13, color: "#94A3B8" }}>{user.email}</span>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={() => setShowAdd((v) => !v)}
              style={{
                background: "#2563EB",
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
              onClick={() => signOut(auth)}
              title="Sign out"
              style={{
                background: "#1E293B",
                color: "#CBD5E1",
                border: "1px solid #334155",
                borderRadius: 10,
                padding: "10px 12px",
                cursor: "pointer",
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
              background: "#1E293B",
              borderRadius: 16,
              padding: 20,
              marginBottom: 24,
              display: "grid",
              gap: 14,
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10 }}>
              <input
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                placeholder="🫖"
                style={inputStyle}
              />
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tracker name (e.g., Earl Grey Tea)"
                required
                style={inputStyle}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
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
                Auto-Reset
                <select
                  value={resetPeriod}
                  onChange={(e) => setResetPeriod(e.target.value as ResetPeriod)}
                  style={inputStyle}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="none">Never</option>
                </select>
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", gap: 8 }}>
                {COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => setColor(c)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: c,
                      border: color === c ? "3px solid #fff" : "2px solid transparent",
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

        {counters.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: 48,
              background: "#1E293B",
              borderRadius: 16,
              color: "#94A3B8",
            }}
          >
            No trackers yet. Click <strong>New Tracker</strong> to add your first button.
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
              gap: 16,
            }}
          >
            {counters.map((c) => (
              <div
                key={c.id}
                onClick={() => handleTap(c, 1)}
                style={{
                  background: c.color,
                  borderRadius: 20,
                  padding: 20,
                  cursor: "pointer",
                  userSelect: "none",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  minHeight: 170,
                  boxShadow: "0 10px 20px rgba(0,0,0,0.25)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
                  <span style={{ fontSize: 30 }}>{c.icon}</span>
                  <div
                    style={{ display: "flex", gap: 6 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleTap(c, -1)}
                      title="Undo / subtract"
                      style={tileBtnStyle}
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      onClick={() => handleManualReset(c)}
                      title="Reset to 0"
                      style={tileBtnStyle}
                    >
                      <RotateCcw size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(c)}
                      title="Delete tracker"
                      style={tileBtnStyle}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div style={{ margin: "12px 0" }}>
                  <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1 }}>
                    {c.currentCount}
                    {c.goal ? (
                      <span style={{ fontSize: 18, fontWeight: 500, opacity: 0.8 }}>
                        {" "}
                        / {c.goal}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 600, fontSize: 16 }}>{c.title}</span>
                  {c.resetPeriod !== "none" && (
                    <span
                      style={{
                        fontSize: 11,
                        textTransform: "uppercase",
                        background: "rgba(0,0,0,0.25)",
                        padding: "3px 8px",
                        borderRadius: 99,
                      }}
                    >
                      {c.resetPeriod}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid #334155",
  background: "#0F172A",
  color: "#F8FAFC",
  fontSize: 15,
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  fontSize: 12,
  color: "#94A3B8",
};

const tileBtnStyle: React.CSSProperties = {
  background: "rgba(0,0,0,0.25)",
  border: "none",
  color: "#fff",
  borderRadius: 8,
  padding: 6,
  cursor: "pointer",
  display: "grid",
  placeItems: "center",
};