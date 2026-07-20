"use client"

import { useRef, useCallback } from "react"
import { Download } from "lucide-react"

import {
  ResponsiveContainer,
  ScatterChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  Scatter,
} from "recharts"
import type { NameType, Payload, ValueType } from "recharts/types/component/DefaultTooltipContent"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import {
  formatTooltipValue,
  type EnrichedPredictionResult,
  type SummaryFilter,
} from "@/utils/prediction"
import { downloadChartAsPng } from "@/utils/export"

export function useResultsChartDownload() {
  const chartRef = useRef<HTMLDivElement>(null)

  const download = useCallback(async (options: {
    filename?: string
    totalCount: number
    categories: Array<{
      category: string
      color: string
      count: number
    }>
    activeCategory?: string
  }) => {
    if (!chartRef.current) return

    await downloadChartAsPng(chartRef.current, {
      filename: options.filename ?? "cmc_predictions_plot.png",
      legend: {
        totalCount: options.totalCount,
        categories: options.categories.map((c) => ({
          label: c.category,
          color: c.color,
          count: c.count,
        })),
        activeCategory: options.activeCategory,
      },
    })
  }, [])

  return { chartRef, download }
}

function titleCase(label: string) {
  return label
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function InteractivePoint(props: any) {
  const { cx, cy, fill, payload, activeKey, onSelect } = props
  const isActive = activeKey === payload.__key
  const isExperimental = payload.__isExperimental

  if (isExperimental) {
    const size = isActive ? 9 : 7
    return (
      <g
        className="cursor-pointer transition-all duration-200"
        onClick={(e) => {
          e.stopPropagation()
          onSelect(payload.__key)
        }}
      >
        <line
          x1={cx - size / 2}
          y1={cy}
          x2={cx + size / 2}
          y2={cy}
          stroke={fill}
          strokeWidth={isActive ? 3 : 2.5}
          strokeLinecap="round"
        />
        <line
          x1={cx}
          y1={cy - size / 2}
          x2={cx}
          y2={cy + size / 2}
          stroke={fill}
          strokeWidth={isActive ? 3 : 2.5}
          strokeLinecap="round"
        />
      </g>
    )
  }

  return (
    <circle
      cx={cx}
      cy={cy}
      r={isActive ? 5.5 : 3.5}
      fill={fill}
      stroke={isActive ? "var(--background)" : "none"}
      strokeWidth={1.5}
      className="cursor-pointer transition-all duration-200"
      onClick={(e) => {
        e.stopPropagation()
        onSelect(payload.__key)
      }}
    />
  )
}

function ScatterValueTooltip({ active, payload }: { active?: boolean; payload?: Array<Payload<ValueType, NameType>> }) {
  if (!active || !payload || payload.length === 0) {
    return null
  }

  const hoveredEntry = payload.find((entry) => entry?.payload?.__key) ?? payload[0]
  const point = hoveredEntry?.payload as { __isExperimental?: boolean; y?: number } | undefined

  if (!point || point.y == null) {
    return null
  }

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <span className="font-medium">
        {point.__isExperimental ? "True" : "Predicted"} log₁₀(CMC/μM)= {formatTooltipValue(point.y)}
      </span>
    </div>
  )
}

function ScatterShapeLegend() {
  return (
    <div className="flex items-center justify-end gap-5 px-2 pb-1 pt-2 text-[11px] text-muted-foreground">
      <div className="flex items-center gap-2">
        <span className="block h-2.5 w-2.5 rounded-full bg-muted-foreground" />
        <span>Predicted values</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="flex h-3 w-3 items-center justify-center text-sm font-bold leading-none text-muted-foreground">+</span>
        <span>True values</span>
      </div>
    </div>
  )
}

interface ResultsChartProps {
  scatterSource: {
    xLabel: string
    useMoleFractionAxis: boolean
    useTemperatureAxis: boolean
    ratioTicks: number[]
    temperatureTicks: number[]
    rows: EnrichedPredictionResult[]
    yLabel: string
  }
  scatterSeries: Array<{
    category: string
    hidden: boolean
    data: any[]
    color: string
  }>
  summaryFilter: SummaryFilter
  handlePointFilter: (key: string) => void
  categoryCounts: Array<{
    category: string
    active: boolean
    color: string
    count: number
  }>
  handleCategoryFilter: (category: string) => void
  onShowAll?: () => void
  onCategorySelect?: (category: string) => void
  totalCount?: number
  showDownloadButton?: boolean
  containerRef?: React.RefObject<HTMLDivElement>
}

export function ResultsChart({
  scatterSource,
  scatterSeries,
  summaryFilter,
  handlePointFilter,
  categoryCounts,
  handleCategoryFilter,
  onShowAll,
  onCategorySelect,
  totalCount = 0,
  showDownloadButton = true,
  containerRef,
}: ResultsChartProps) {
  const fallbackRef = useRef<HTMLDivElement>(null)
  const activeRef = containerRef || fallbackRef

  return (
    <Card className="overflow-hidden border-border bg-card/90 shadow-sm">
      <CardContent className="p-0">
        <div ref={activeRef}>
          {/* ── Merged filter tab bar (replaces old "Prediction overview" heading) ── */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-border bg-muted/10 px-3 py-2">
            <button
              type="button"
              onClick={onShowAll}
              className={cn(
                "flex-shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all",
                summaryFilter.kind === "none"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              Show All
              <span className="ml-1.5 rounded-full bg-muted-foreground/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                {totalCount}
              </span>
            </button>

            {categoryCounts.map(({ category, count, color }) => (
              <button
                key={category}
                type="button"
                onClick={() => onCategorySelect?.(category)}
                className={cn(
                  "flex-shrink-0 flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-all",
                  summaryFilter.kind === "category" && summaryFilter.value === category
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                {category}
                <span className="rounded-full bg-muted-foreground/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                  {count}
                </span>
              </button>
            ))}

            {showDownloadButton && (
              <div className="ml-auto flex items-center pr-1">
                <button
                  type="button"
                  onClick={() => {
                    downloadChartAsPng(activeRef.current, {
                      filename: "cmc_predictions_plot.png",
                      legend: {
                        totalCount,
                        categories: categoryCounts.map((c) => ({
                          label: c.category,
                          color: c.color,
                          count: c.count,
                        })),
                        activeCategory: summaryFilter.kind === "category" ? summaryFilter.value : undefined,
                      },
                    })
                  }}
                  className="flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground shadow-sm"
                  title="Download Plot as PNG"
                >
                  <Download className="h-3 w-3" />
                  Download Plot
                </button>
              </div>
            )}
          </div>
          <div className="h-[300px] p-2.5 sm:h-[320px]" tabIndex={-1} style={{ outline: "none" }}>
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart accessibilityLayer={false} margin={{ top: 8, right: 8, bottom: 24, left: 0 }} style={{ outline: "none" }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" opacity={0.5} />
                <XAxis
                  type="number"
                  dataKey="x"
                  name={scatterSource.xLabel}
                  tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                  axisLine={{ stroke: "var(--border)" }}
                  tickLine={{ stroke: "var(--border)" }}
                  ticks={scatterSource.useMoleFractionAxis
                    ? scatterSource.ratioTicks
                    : scatterSource.useTemperatureAxis
                      ? scatterSource.temperatureTicks
                      : scatterSource.rows.map((row) => row.__formulationOrder)}
                  tickFormatter={(value) => {
                    if (scatterSource.useMoleFractionAxis) {
                      return Number(value).toFixed(1)
                    }
                    if (scatterSource.useTemperatureAxis) {
                      return String(value)
                    }
                    const row = scatterSource.rows.find((entry) => entry.__formulationOrder === value)
                    return row ? row.__formulationId : String(value)
                  }}
                  label={{ value: scatterSource.xLabel, position: "insideBottom", offset: -14, style: { fontSize: 10, fill: "var(--muted-foreground)" } }}
                />
                <YAxis
                type="number"
                dataKey="y"
                name={scatterSource.yLabel}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={{ stroke: "var(--border)" }}
                label={{ value: "log₁₀(CMC/μM)", angle: -90, position: "insideLeft", offset: 8, style: { textAnchor: "middle", fontSize: 10, fill: "var(--muted-foreground)" } }}
              />
              <Tooltip
                cursor={false}
                shared={false}
                content={<ScatterValueTooltip />}
                wrapperStyle={{ outline: "none" }}
              />
              <Legend
                content={<ScatterShapeLegend />}
                verticalAlign="top"
                align="right"
              />

              {scatterSeries.map((series) => (
                <Scatter
                  key={series.category}
                  legendType="none"
                  data={series.hidden ? [] : series.data}
                  fill={series.color}
                  shape={(props: any) => (
                    <InteractivePoint
                      {...props}
                      activeKey={summaryFilter.kind === "point" ? summaryFilter.value : null}
                      onSelect={handlePointFilter}
                    />
                  )}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        </div>
      </CardContent>
    </Card>
  )
}
