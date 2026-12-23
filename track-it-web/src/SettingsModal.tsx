import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Loader2,
  Moon,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { saveCounterOrders, type Counter } from "./statsUtils";
import type { ThemeMode, ThemePalette } from "./theme";

interface SettingsModalProps {
  uid: string;
  counters: Counter[];
  theme: ThemePalette;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onClose: () => void;
}

interface ActiveDrag {
  id: string;
  pointerId: number;
  anchorClientY: number;
  startClientY: number;
  lastScrollTop: number;
  started: boolean;
  initialOrderIds: string[];
}

export function SettingsModal({
  uid,
  counters,
  theme,
  themeMode,
  onToggleTheme,
  onClose,
}: SettingsModalProps) {
  const [orderedCounters, setOrderedCounters] = useState<Counter[]>(counters);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const orderedRef = useRef<Counter[]>(counters);
  const dragRef = useRef<ActiveDrag | null>(null);
  const currentOffsetRef = useRef(0);
  const awaitingLayoutRef = useRef(false);
  const savingRef = useRef(false);
  const savedTimerRef = useRef<number | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    awaitingLayoutRef.current = false;
  }, [orderedCounters]);

  useEffect(() => {
    orderedRef.current = orderedCounters;
  }, [orderedCounters]);

  useEffect(() => {
    if (dragRef.current || savingRef.current) return;
    setOrderedCounters(counters);
    orderedRef.current = counters;
  }, [counters]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, [onClose]);

  const persistOrder = useCallback(
    async (nextList: Counter[]) => {
      savingRef.current = true;
      setSaveState("saving");
      setErrorMessage(null);
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
        savedTimerRef.current = null;
      }

      try {
        await saveCounterOrders(
          uid,
          nextList.map((c) => c.id)
        );
        setSaveState("saved");
        savedTimerRef.current = window.setTimeout(() => {
          setSaveState("idle");
        }, 2000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSaveState("error");
        setErrorMessage(`Could not save card order: ${msg}`);
      } finally {
        savingRef.current = false;
      }
    },
    [uid]
  );

  // Attach window-level pointer listeners so DOM reordering (insertBefore)
  // never interrupts touch/mouse dragging on iOS Safari or desktop browsers.
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      if (!drag.started) {
        if (Math.abs(e.clientY - drag.startClientY) < 4) return;
        drag.started = true;
        drag.anchorClientY = e.clientY;
        currentOffsetRef.current = 0;
        setDraggingId(drag.id);
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const scrollContainer = scrollContainerRef.current;
      if (scrollContainer) {
        const rect = scrollContainer.getBoundingClientRect();
        const edgeThreshold = 48;
        if (e.clientY < rect.top + edgeThreshold && scrollContainer.scrollTop > 0) {
          scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - 8);
        } else if (
          e.clientY > rect.bottom - edgeThreshold &&
          scrollContainer.scrollTop < scrollContainer.scrollHeight - scrollContainer.clientHeight
        ) {
          scrollContainer.scrollTop += 8;
        }

        const newScrollTop = scrollContainer.scrollTop;
        const scrollDelta = newScrollTop - drag.lastScrollTop;
        if (scrollDelta !== 0) {
          drag.anchorClientY -= scrollDelta;
          drag.lastScrollTop = newScrollTop;
        }
      }

      let offsetY = e.clientY - drag.anchorClientY;
      const currentList = orderedRef.current;
      const currentIdx = currentList.findIndex((c) => c.id === drag.id);
      const draggedEl = rowRefs.current[drag.id];

      if (!awaitingLayoutRef.current && currentIdx !== -1 && draggedEl) {
        const draggedRect = draggedEl.getBoundingClientRect();
        const baseCenterY = draggedRect.top + draggedRect.height / 2 - currentOffsetRef.current;
        const visualCenterY = baseCenterY + offsetY;

        if (offsetY < 0 && currentIdx > 0) {
          const prevItem = currentList[currentIdx - 1];
          const prevEl = rowRefs.current[prevItem.id];
          if (prevEl) {
            const prevRect = prevEl.getBoundingClientRect();
            const prevMid = prevRect.top + prevRect.height / 2;
            if (prevMid < baseCenterY && visualCenterY < prevMid) {
              const slotShift = baseCenterY - prevMid;
              const next = [...currentList];
              next[currentIdx - 1] = currentList[currentIdx];
              next[currentIdx] = prevItem;
              orderedRef.current = next;
              awaitingLayoutRef.current = true;
              setOrderedCounters(next);
              drag.anchorClientY -= slotShift;
              offsetY = e.clientY - drag.anchorClientY;
            }
          }
        } else if (offsetY > 0 && currentIdx < currentList.length - 1) {
          const nextItem = currentList[currentIdx + 1];
          const nextEl = rowRefs.current[nextItem.id];
          if (nextEl) {
            const nextRect = nextEl.getBoundingClientRect();
            const nextMid = nextRect.top + nextRect.height / 2;
            if (nextMid > baseCenterY && visualCenterY > nextMid) {
              const slotShift = nextMid - baseCenterY;
              const next = [...currentList];
              next[currentIdx + 1] = currentList[currentIdx];
              next[currentIdx] = nextItem;
              orderedRef.current = next;
              awaitingLayoutRef.current = true;
              setOrderedCounters(next);
              drag.anchorClientY += slotShift;
              offsetY = e.clientY - drag.anchorClientY;
            }
          }
        }
      }

      currentOffsetRef.current = offsetY;
      setDragOffsetY(offsetY);
    };

    const handleWindowPointerEnd = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      const wasStarted = drag.started;
      const initialIds = drag.initialOrderIds;
      dragRef.current = null;
      currentOffsetRef.current = 0;
      awaitingLayoutRef.current = false;
      setDraggingId(null);
      setDragOffsetY(0);

      if (!wasStarted) return;

      const finalIds = orderedRef.current.map((c) => c.id);
      const changed =
        finalIds.length === initialIds.length &&
        finalIds.some((id, idx) => id !== initialIds[idx]);

      if (changed) {
        void persistOrder(orderedRef.current);
      }
    };

    window.addEventListener("pointermove", handleWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", handleWindowPointerEnd);
    window.addEventListener("pointercancel", handleWindowPointerEnd);

    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerEnd);
      window.removeEventListener("pointercancel", handleWindowPointerEnd);
    };
  }, [persistOrder]);

  const moveByDelta = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= orderedRef.current.length) return;
    const next = [...orderedRef.current];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    orderedRef.current = next;
    setOrderedCounters(next);
    void persistOrder(next);
  };

  const startDrag = (
    e: React.PointerEvent<HTMLElement>,
    counterId: string,
    immediate: boolean
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (dragRef.current) return;

    if (immediate) {
      e.preventDefault();
    }

    const scrollTop = scrollContainerRef.current?.scrollTop ?? 0;
    dragRef.current = {
      id: counterId,
      pointerId: e.pointerId,
      anchorClientY: e.clientY,
      startClientY: e.clientY,
      lastScrollTop: scrollTop,
      started: immediate,
      initialOrderIds: orderedRef.current.map((c) => c.id),
    };

    if (immediate) {
      currentOffsetRef.current = 0;
      setDraggingId(counterId);
      setDragOffsetY(0);
    }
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
        zIndex: 55,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 500,
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          background: theme.surface,
          border: `1px solid ${theme.border}`,
          borderRadius: 20,
          color: theme.text,
          boxShadow: "0 24px 60px rgba(0,0,0,0.4)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "18px 20px 14px",
            borderBottom: `1px solid ${theme.border}`,
            flexShrink: 0,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 20, display: "flex", alignItems: "center", gap: 8 }}>
            <Settings size={20} color={theme.accent} /> Settings
          </h2>
          <button
            onClick={onClose}
            title="Close settings"
            style={{
              background: theme.surfaceAlt,
              color: theme.textMuted,
              border: `1px solid ${theme.border}`,
              borderRadius: 10,
              padding: 8,
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          ref={scrollContainerRef}
          style={{
            overflowY: "auto",
            padding: "16px 20px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {/* Appearance */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              background: theme.surfaceAlt,
              border: `1px solid ${theme.border}`,
              borderRadius: 14,
              padding: "12px 14px",
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>Appearance</div>
              <div style={{ fontSize: 12, color: theme.textMuted }}>
                {themeMode === "dark" ? "Dark mode" : "Light mode"}
              </div>
            </div>
            <button
              onClick={onToggleTheme}
              style={{
                background: theme.surface,
                color: theme.text,
                border: `1px solid ${theme.border}`,
                borderRadius: 10,
                padding: "8px 12px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {themeMode === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              {themeMode === "dark" ? "Light" : "Dark"}
            </button>
          </div>

          {/* Card Order Section */}
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                marginBottom: 6,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Card Order</h3>
              <div style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}>
                {saveState === "saving" && (
                  <span
                    style={{
                      color: theme.textMuted,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                    Saving...
                  </span>
                )}
                {saveState === "saved" && (
                  <span
                    style={{
                      color: "#16A34A",
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Check size={14} /> Order saved
                  </span>
                )}
              </div>
            </div>
            <p style={{ margin: "0 0 12px", fontSize: 13, color: theme.textMuted }}>
              Drag cards up or down by the grip handle to set the order tiles appear on your main
              screen.
            </p>

            {errorMessage && (
              <div
                style={{
                  background: "rgba(220, 38, 38, 0.14)",
                  border: "1px solid rgba(220, 38, 38, 0.45)",
                  color: "#EF4444",
                  borderRadius: 10,
                  padding: "9px 12px",
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {errorMessage}
              </div>
            )}

            {orderedCounters.length === 0 ? (
              <div
                style={{
                  background: theme.surfaceAlt,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 14,
                  padding: 20,
                  textAlign: "center",
                  fontSize: 13,
                  color: theme.textMuted,
                }}
              >
                No trackers yet. Add a tracker first to manage card order.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {orderedCounters.map((counter, idx) => {
                  const isDragging = draggingId === counter.id;
                  return (
                    <div
                      key={counter.id}
                      ref={(el) => {
                        rowRefs.current[counter.id] = el;
                      }}
                      onPointerDown={(e) => {
                        if (e.pointerType !== "mouse") return;
                        if ((e.target as HTMLElement).closest("button")) return;
                        startDrag(e, counter.id, false);
                      }}
                      style={{
                        position: "relative",
                        zIndex: isDragging ? 20 : 1,
                        transform: isDragging
                          ? `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)`
                          : "translate3d(0, 0, 0)",
                        transition: isDragging ? "none" : "box-shadow 120ms ease",
                        background: counter.color,
                        color: "#FFFFFF",
                        borderRadius: 14,
                        padding: "8px 10px 8px 6px",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        userSelect: "none",
                        cursor: isDragging ? "grabbing" : "grab",
                        boxShadow: isDragging
                          ? "0 14px 32px rgba(0, 0, 0, 0.38)"
                          : "0 4px 10px rgba(0, 0, 0, 0.16)",
                      }}
                    >
                      {/* Drag handle (works with touch and mouse) */}
                      <div
                        role="button"
                        tabIndex={-1}
                        aria-label={`Drag ${counter.title} to reorder`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          startDrag(e, counter.id, true);
                        }}
                        style={{
                          touchAction: "none",
                          display: "grid",
                          placeItems: "center",
                          width: 36,
                          height: 36,
                          borderRadius: 9,
                          background: "rgba(0, 0, 0, 0.18)",
                          cursor: isDragging ? "grabbing" : "grab",
                          flexShrink: 0,
                        }}
                      >
                        <GripVertical size={18} />
                      </div>

                      {/* Icon & Title */}
                      <span style={{ fontSize: 21, lineHeight: 1, flexShrink: 0 }}>
                        {counter.icon}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 15,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {counter.title}
                        </div>
                        {counter.group && (
                          <span
                            style={{
                              display: "inline-block",
                              marginTop: 2,
                              fontSize: 10,
                              fontWeight: 600,
                              textTransform: "uppercase",
                              background: "rgba(0, 0, 0, 0.22)",
                              padding: "1px 6px",
                              borderRadius: 99,
                            }}
                          >
                            {counter.group}
                          </span>
                        )}
                      </div>

                      {/* Up / Down quick buttons */}
                      <div
                        style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveByDelta(idx, -1)}
                          title="Move up"
                          aria-label={`Move ${counter.title} up`}
                          style={{
                            background: "rgba(0, 0, 0, 0.22)",
                            border: "none",
                            color: "#FFFFFF",
                            borderRadius: 8,
                            width: 30,
                            height: 30,
                            display: "grid",
                            placeItems: "center",
                            cursor: idx === 0 ? "not-allowed" : "pointer",
                            opacity: idx === 0 ? 0.35 : 1,
                          }}
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedCounters.length - 1}
                          onClick={() => moveByDelta(idx, 1)}
                          title="Move down"
                          aria-label={`Move ${counter.title} down`}
                          style={{
                            background: "rgba(0, 0, 0, 0.22)",
                            border: "none",
                            color: "#FFFFFF",
                            borderRadius: 8,
                            width: 30,
                            height: 30,
                            display: "grid",
                            placeItems: "center",
                            cursor:
                              idx === orderedCounters.length - 1 ? "not-allowed" : "pointer",
                            opacity: idx === orderedCounters.length - 1 ? 0.35 : 1,
                          }}
                        >
                          <ChevronDown size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            padding: "12px 20px",
            borderTop: `1px solid ${theme.border}`,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              background: theme.accent,
              color: "#FFFFFF",
              border: "none",
              borderRadius: 10,
              padding: "9px 20px",
              fontSize: 14,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
