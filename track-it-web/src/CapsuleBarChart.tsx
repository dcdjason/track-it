import { useState } from "react";
import { formatStatNumber, type ChartPeriod, type ChartSeries } from "./statsUtils";

interface CapsuleBarChartProps {
  title: string;
  icon?: string;
  group?: string | null;
  color: string;
  period: ChartPeriod;
  series: ChartSeries;
  onClick?: () => void;
  height?: number;
}

export function CapsuleBarChart({
  title,
  icon,
  group,
  color,
  period,
  series,
  onClick,
  height = 175,
}: CapsuleBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const periodWord = period === "all" ? "ALL YEARS" : period.toUpperCase();
  const avgLabel = series.averageLabel ?? "AVERAGE";
  const isDense = series.bars.length > 14;
  const showTopValues = period === "all" && series.bars.length <= 12;
  const hoveredBar = hoveredIdx !== null ? series.bars[hoveredIdx] : null;

  return (
    <div
      onClick={onClick}
      style={{
        background: color,
        borderRadius: 22,
        padding: "20px 20px 16px",
        color: "#FFFFFF",
        cursor: onClick ? "pointer" : "default",
        boxShadow: "0 10px 24px rgba(0, 0, 0, 0.16)",
        position: "relative",
        transition: "transform 140ms ease, box-shadow 140ms ease",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 10,
          marginBottom: 4,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          {icon && <span style={{ fontSize: 20, lineHeight: 1 }}>{icon}</span>}
          <h3
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "-0.01em",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {title}
          </h3>
        </div>
        {group && (
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              background: "rgba(0, 0, 0, 0.22)",
              padding: "3px 8px",
              borderRadius: 99,
              flexShrink: 0,
            }}
          >
            {group}
          </span>
        )}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          marginBottom: 14,
          minHeight: 20,
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: "0.05em",
            opacity: 0.92,
          }}
        >
          {periodWord} TOTAL: {formatStatNumber(series.total)} | {avgLabel}:{" "}
          {formatStatNumber(series.average)}
        </div>
        {hoveredBar && (
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              background: "rgba(15, 23, 42, 0.35)",
              padding: "2px 8px",
              borderRadius: 99,
              whiteSpace: "nowrap",
            }}
          >
            {hoveredBar.tooltipLabel}: {hoveredBar.value}
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
        {/* Y-Axis labels */}
        <div
          style={{
            width: 28,
            height,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            alignItems: "flex-end",
            fontSize: 11,
            fontWeight: 600,
            opacity: 0.8,
            paddingTop: showTopValues ? 16 : 0,
            paddingBottom: 2,
            flexShrink: 0,
          }}
        >
          <span>{series.yMax}</span>
          <span>{Math.round(series.yMax / 2)}</span>
          <span style={{ opacity: 0 }}>0</span>
        </div>

        {/* Bars + X-Axis */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {showTopValues && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${series.bars.length}, minmax(0, 1fr))`,
                gap: 8,
                marginBottom: 4,
              }}
            >
              {series.bars.map((bar) => (
                <div
                  key={`val-${bar.key}`}
                  style={{
                    textAlign: "center",
                    fontSize: 10,
                    fontWeight: 700,
                    opacity: bar.value > 0 ? 0.95 : 0.45,
                    lineHeight: 1,
                  }}
                >
                  {bar.value}
                </div>
              ))}
            </div>
          )}

          <div
            style={{
              height: showTopValues ? height - 16 : height,
              display: "grid",
              gridTemplateColumns: `repeat(${series.bars.length}, minmax(0, 1fr))`,
              gap: isDense ? 3 : 8,
              alignItems: "stretch",
            }}
          >
            {series.bars.map((bar, idx) => {
              const pct =
                series.yMax > 0 && bar.value > 0
                  ? Math.max(8, Math.min(100, (bar.value / series.yMax) * 100))
                  : 0;
              const isHovered = hoveredIdx === idx;
              return (
                <div
                  key={bar.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  title={`${bar.tooltipLabel}: ${bar.value}`}
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "stretch",
                    height: "100%",
                  }}
                >
                  <div
                    style={{
                      width: isDense ? "78%" : "54%",
                      maxWidth: isDense ? 8 : 22,
                      minWidth: isDense ? 3 : 10,
                      height: "100%",
                      borderRadius: 999,
                      background: isHovered
                        ? "rgba(0, 0, 0, 0.28)"
                        : "rgba(0, 0, 0, 0.16)",
                      display: "flex",
                      alignItems: "flex-end",
                      overflow: "hidden",
                      transition: "background 120ms ease",
                    }}
                  >
                    {pct > 0 && (
                      <div
                        style={{
                          width: "100%",
                          height: `${pct}%`,
                          borderRadius: 999,
                          background: "#FFFFFF",
                          transition: "height 220ms ease",
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${series.bars.length}, minmax(0, 1fr))`,
              gap: isDense ? 3 : 8,
              marginTop: 8,
            }}
          >
            {series.bars.map((bar) => (
              <div
                key={bar.key}
                style={{
                  textAlign: "center",
                  fontSize: isDense ? 10 : 12,
                  fontWeight: 600,
                  opacity: bar.showLabel ? 0.9 : 0,
                  lineHeight: 1.1,
                  userSelect: "none",
                }}
              >
                {bar.showLabel ? bar.label : ""}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Period Comparison Chips */}
      {series.comparisons.length > 0 && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid rgba(255, 255, 255, 0.2)",
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          {series.comparisons.map((cmp) => (
            <div
              key={cmp.label}
              title={cmp.title}
              style={{
                flex: "1 1 135px",
                background: "rgba(0, 0, 0, 0.2)",
                borderRadius: 10,
                padding: "7px 10px",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  opacity: 0.8,
                }}
              >
                {cmp.label}
              </span>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: 6,
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 700 }}>{cmp.valueText}</span>
                {cmp.deltaText && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      opacity: cmp.trend === "flat" ? 0.78 : 0.96,
                    }}
                  >
                    {cmp.trend === "up" ? "▲ " : cmp.trend === "down" ? "▼ " : ""}
                    {cmp.deltaText}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
