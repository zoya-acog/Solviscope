"use client"

import { useMemo, useState, useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from "react"
import { GridApi, ColDef } from "ag-grid-community"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import {
  Loader2,
  FileSpreadsheet,
  FilterX,
  LayoutGrid,
  Table2,
  Download,
} from "lucide-react"

// Standalone children & hooks
import { ResultsChart, useResultsChartDownload } from "./ResultsChart"
import { ResultsCardsView } from "./results/ResultsCardsView"
import { ResultsTableView } from "./results/ResultsTableView"
import { ExcelDownload } from "./ExcelDownload"
import StructureModal from "./StructureModal"
import { useColumnDefs } from "@/hooks/useColumnDefs"

// Core types & utilities
import {
  toNumber,
  prefetchStructureImage,
  getCategoryLabel,
  getDomainLabel,
  getRowKey,
  getFormulationId,
  getRowSmiles,
  CHART_COLORS,
  type PredictionResult,
  type EnrichedPredictionResult,
  type SummaryFilter,
} from "@/utils/prediction"

export type {
  PredictionResult,
  EnrichedPredictionResult,
  SummaryFilter,
}

interface ResultsTableProps {
  results: PredictionResult[]
  isLoading: boolean
  modelType?: "handcrafted" | "transformer"
  chartXAxisMode?: "auto" | "moleFraction"
}


export const ResultsTable = forwardRef<{ downloadPlot: () => void }, ResultsTableProps>(
  function ResultsTable({
    results,
    isLoading,
    modelType,
    chartXAxisMode = "auto",
  }, ref) {
    const hasActualMixtures = useMemo(() => {
      return results.length > 0 && results.some((row) => row.SMILES_2 && row.SMILES_2.trim() !== "")
    }, [results])

    const isMixture = hasActualMixtures

    // Shared container states
    const [viewMode, setViewMode] = useState<"cards" | "table">("cards")
    const [summaryFilter, setSummaryFilter] = useState<SummaryFilter>({ kind: "none" })
    const [hiddenCategories, setHiddenCategories] = useState<Set<string>>(new Set())
    const [cmcRange, setCmcRange] = useState<{ min: string; max: string }>({ min: "", max: "" })
    const [selectedSmiles, setSelectedSmiles] = useState<string | null>(null)

    // Grid API reference to allow toolbar features like clearing grid filters
    const gridApiRef = useRef<GridApi | null>(null)
    const resultsSectionRef = useRef<HTMLDivElement>(null)

    const { chartRef, download } = useResultsChartDownload()

    // 1. Prefetch base64 chemical structure images automatically when raw data arrives
    useEffect(() => {
      if (results.length > 0) {
        const smilesSet = new Set<string>()
        results.forEach((row) => {
          getRowSmiles(row).forEach((smiles) => smilesSet.add(smiles))
        })

        Promise.all(Array.from(smilesSet).map((smiles) => prefetchStructureImage(smiles))).catch((error) => {
          console.error("Error prefetching structure images:", error)
        })
      }
    }, [results])

    // 2. High-performance prediction results enrichment (memoized)
    const enrichedResults = useMemo<EnrichedPredictionResult[]>(() => {
      return results.map((row, index) => ({
        ...row,
        __key: getRowKey(row, index),
        __index: index,
        __category: getCategoryLabel(row),
        __domain: getDomainLabel(row),
        __formulationId: getFormulationId(row, index),
        __formulationOrder: index,
        __tempC: toNumber(row.temp_C),
        __predicted: toNumber(row.pred_log10_cmc_microM ?? row.pred_log10_cmc_M),
        __experimental: toNumber(row.true_log10_cmc_microM ?? row.true_log10_cmc_M),
      }))
    }, [results])

    // 3. Apply min/max predicted range filter logic
    const rangeFilteredResults = useMemo(() => {
      const minValue = cmcRange.min.trim() === "" ? null : Number(cmcRange.min)
      const maxValue = cmcRange.max.trim() === "" ? null : Number(cmcRange.max)

      return enrichedResults.filter((row) => {
        if (row.__predicted == null) {
          return false
        }
        if (minValue != null && !Number.isNaN(minValue) && row.__predicted < minValue) {
          return false
        }
        if (maxValue != null && !Number.isNaN(maxValue) && row.__predicted > maxValue) {
          return false
        }
        return true
      })
    }, [cmcRange.max, cmcRange.min, enrichedResults])

    // 4. Apply point/category highlighted selection filters
    const filteredResults = useMemo(() => {
      if (summaryFilter.kind === "none") {
        return rangeFilteredResults
      }
      if (summaryFilter.kind === "category") {
        return rangeFilteredResults.filter((row) => row.__category === summaryFilter.value)
      }
      return rangeFilteredResults.filter((row) => row.__key === summaryFilter.value)
    }, [rangeFilteredResults, summaryFilter])

    // 5. Categorize and count visible entries for color mapping
    const categoryCounts = useMemo(() => {
      const counts = new Map<string, number>()
      rangeFilteredResults.forEach((row) => {
        counts.set(row.__category, (counts.get(row.__category) || 0) + 1)
      })

      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([category, count], index) => ({
          category,
          count,
          color: CHART_COLORS[index % CHART_COLORS.length],
          active: summaryFilter.kind === "category" && summaryFilter.value === category,
          hidden: hiddenCategories.has(category),
        }))
    }, [rangeFilteredResults, summaryFilter, hiddenCategories])

    const categoryColorMap = useMemo(() => {
      return categoryCounts.reduce<Record<string, string>>((accumulator, entry) => {
        accumulator[entry.category] = entry.color
        return accumulator
      }, {})
    }, [categoryCounts])

    // 6. Build X/Y Scatter coordinates based on mixture model configuration
    const scatterSource = useMemo(() => {
      const rows = filteredResults.filter((row) => row.__predicted != null)
      const scanSignature = (row: typeof rows[number]) =>
        Object.entries(row)
          .filter(([key, value]) => {
            if (key.startsWith("__")) return false
            if (key === "temp_C" || key === "formulation_id" || key === "Formulation ID" || key === "Formulation_ID") return false
            if (key.startsWith("pred_") || key.startsWith("true_") || key.startsWith("fold_")) return false
            return value != null && value !== ""
          })
          .map(([key, value]) => `${key}:${String(value)}`)
          .sort()
          .join("|")

      const uniqueTemps = new Set(rows.map((row) => row.__tempC).filter((value) => value != null))
      const uniqueRatios = new Set(rows.map((row) => toNumber(row.ratio_1)).filter((value) => value != null))
      const uniqueSignatures = new Set(rows.map(scanSignature))
      const useMoleFractionAxis = chartXAxisMode === "moleFraction" && uniqueRatios.size > 1
      const useTemperatureAxis = !useMoleFractionAxis && uniqueTemps.size > 1 && uniqueSignatures.size === 1
      const ratioTicks = Array.from(uniqueRatios).sort((a, b) => a - b)
      const temperatureTicks = Array.from(uniqueTemps).sort((a, b) => a - b)

      return {
        rows,
        xLabel: useMoleFractionAxis ? "Mole Fraction of Surfactant 1" : useTemperatureAxis ? "Temperature (°C)" : (isMixture ? "Mixture ID" : "Surfactant ID"),
        yLabel: "Predicted log₁₀(CMC/μM)",
        useMoleFractionAxis,
        useTemperatureAxis,
        ratioTicks,
        temperatureTicks,
      }
    }, [chartXAxisMode, filteredResults])

    const scatterSeries = useMemo(() => {
      const series: any[] = []

      categoryCounts.forEach((entry) => {
        const categoryRows = scatterSource.rows.filter((row) => row.__category === entry.category)

        // Predicted coordinate collection
        series.push({
          category: entry.category,
          color: categoryColorMap[entry.category],
          hidden: entry.hidden,
          isExperimental: false,
          data: categoryRows
            .map((row) => ({
              ...row,
              x: scatterSource.useMoleFractionAxis ? toNumber(row.ratio_1) : scatterSource.useTemperatureAxis ? row.__tempC : row.__formulationOrder,
              y: row.__predicted,
              __isExperimental: false,
            }))
            .filter((point) => point.x != null && point.y != null),
        })

        // Experimental coordinate collection
        const experimentalPoints = categoryRows
          .map((row) => ({
            ...row,
            x: scatterSource.useMoleFractionAxis ? toNumber(row.ratio_1) : scatterSource.useTemperatureAxis ? row.__tempC : row.__formulationOrder,
            y: row.__experimental,
            __isExperimental: true,
          }))
          .filter((point) => point.x != null && point.y != null)

        if (experimentalPoints.length > 0) {
          series.push({
            category: `${entry.category} (Experimental)`,
            color: categoryColorMap[entry.category],
            hidden: entry.hidden,
            isExperimental: true,
            data: experimentalPoints,
          })
        }
      })

      return series
    }, [categoryColorMap, categoryCounts, scatterSource])

    const stats = useMemo(() => {
      const total = enrichedResults.length
      const visible = filteredResults.length
      return { total, visible }
    }, [enrichedResults, filteredResults])

    useImperativeHandle(ref, () => ({
      downloadPlot: () => {
        download({
          filename: "cmc_predictions_plot.png",
          totalCount: stats.total,
          categories: categoryCounts.map((c) => ({
            category: c.category,
            color: c.color,
            count: c.count,
          })),
          activeCategory: summaryFilter.kind === "category" ? summaryFilter.value : undefined,
        })
      }
    }), [download, stats.total, categoryCounts, summaryFilter])

    // Callbacks & view state updates
    const scrollToResults = useCallback(() => {
      requestAnimationFrame(() => {
        resultsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
      })
    }, [])

    const handleViewCounterfactuals = useCallback((smiles: string, tempC: number) => {
      const modelTypeParam = modelType ? `&model=${modelType}` : ""
      const url = `/counterfactuals?smiles=${encodeURIComponent(smiles)}&temp=${tempC}${modelTypeParam}`
      window.open(url, "_blank")
    }, [modelType])

    const handleViewStructure = useCallback((smiles: string) => {
      setSelectedSmiles(smiles)
    }, [])

    const handleCategoryFilter = useCallback((value?: string) => {
      if (!value) return
      setSummaryFilter((current) =>
        current.kind === "category" && current.value === value ? { kind: "none" } : { kind: "category", value }
      )
    }, [])

    const handlePointFilter = useCallback((value?: string) => {
      if (!value) return
      setViewMode("cards")
      setSummaryFilter((current) =>
        current.kind === "point" && current.value === value ? { kind: "none" } : { kind: "point", value }
      )
      scrollToResults()
    }, [scrollToResults])

    const clearGridFilters = () => {
      if (gridApiRef.current) {
        gridApiRef.current.setFilterModel(null)
      }
    }

    const clearAllFilters = () => {
      setSummaryFilter({ kind: "none" })
      clearGridFilters()
    }

    // Call custom AG-grid dynamic headers generator hook
    const columnDefs = useColumnDefs(
      results,
      isMixture,
      handleViewStructure,
      handleViewCounterfactuals
    )

    if (isLoading) {
      return (
        <div className="flex h-full flex-col items-center justify-center space-y-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Predicting...</p>
        </div>
      )
    }

    if (results.length === 0) {
      return (
        <div className="flex h-full flex-col items-center justify-center space-y-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
            <FileSpreadsheet className="h-8 w-8 text-muted-foreground" />
          </div>
          <div className="space-y-2 text-center">
            <h3 className="text-lg font-semibold text-foreground/90">No Results Yet</h3>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              Submit a prediction request to see results here. Your predictions will appear as interactive plots with default cards view with optional table view.
            </p>
          </div>
        </div>
      )
    }

    return (
      <div className="flex h-full w-full flex-col gap-5 overflow-y-auto pb-1">
        {/* ── Visual Filter Controls & Analytics section ── */}
        <section className="p-0">
          <div className="mb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card/95 px-3 py-2 shadow-sm">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Predicted range
              </span>
              <Input
                type="number"
                inputMode="decimal"
                value={cmcRange.min}
                onChange={(event) => setCmcRange((current) => ({ ...current, min: event.target.value }))}
                placeholder="Min"
                className="h-8 w-20 rounded-xl border-0 bg-muted/60 px-3 text-sm shadow-none focus-visible:ring-1"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="number"
                inputMode="decimal"
                value={cmcRange.max}
                onChange={(event) => setCmcRange((current) => ({ ...current, max: event.target.value }))}
                placeholder="Max"
                className="h-8 w-20 rounded-xl border-0 bg-muted/60 px-3 text-sm shadow-none focus-visible:ring-1"
              />
              {(cmcRange.min || cmcRange.max) && (
                <button
                  type="button"
                  onClick={() => setCmcRange({ min: "", max: "" })}
                  className="text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <div className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Total results</p>
                <p className="text-sm font-semibold text-primary">{String(stats.total)}</p>
              </div>
              <div className="rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Visible now</p>
                <p className="text-sm font-semibold text-blue-500">{String(stats.visible)}</p>
              </div>
            </div>
          </div>

          {/* ── High-Fidelity Interactive Charts ── */}
          <div className="w-full">
            <ResultsChart
              containerRef={chartRef}
              scatterSource={scatterSource}
              scatterSeries={scatterSeries}
              summaryFilter={summaryFilter}
              handlePointFilter={handlePointFilter}
              categoryCounts={categoryCounts}
              handleCategoryFilter={handleCategoryFilter}
              onShowAll={() => setSummaryFilter({ kind: "none" })}
              onCategorySelect={handleCategoryFilter}
              totalCount={stats.total}
              showDownloadButton={false}
            />
          </div>
        </section>

        {/* ── Layout & Action Toolbar ── */}
        <div ref={resultsSectionRef} className="flex scroll-mt-4 flex-col gap-3 rounded-3xl border border-border bg-card/95 p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-full border border-border bg-muted/50 p-1">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors",
                  viewMode === "cards" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                )}
              >
                <LayoutGrid className="h-4 w-4" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors",
                  viewMode === "table" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                )}
              >
                <Table2 className="h-4 w-4" />
                Table
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={clearAllFilters} variant="outline" size="sm" className="gap-2 rounded-full">
              <FilterX className="h-4 w-4" />
              Clear Filters
            </Button>



            <ExcelDownload
              results={filteredResults}
              columnDefs={columnDefs}
              columnVisibility={{}}
              isMixture={isMixture}
            />
          </div>
        </div>

        {/* ── Subcomponent Routing: Cards vs Spreadsheet grid ── */}
        {viewMode === "cards" ? (
          <ResultsCardsView
            filteredResults={filteredResults}
            isMixture={isMixture}
            modelType={modelType}
            summaryFilter={summaryFilter}
            handlePointFilter={handlePointFilter}
            handleViewStructure={handleViewStructure}
            handleViewCounterfactuals={handleViewCounterfactuals}
            columnDefs={columnDefs}
          />
        ) : (
          <ResultsTableView
            filteredResults={filteredResults}
            columnDefs={columnDefs}
            gridApiRef={gridApiRef}
          />
        )}

        {filteredResults.length === 0 && (
          <div className="rounded-3xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
            <p className="text-lg font-semibold text-foreground">No results match the current filters.</p>
            <p className="mt-2 text-sm text-muted-foreground">Clear the filters or select a different point or bar in the summary charts.</p>
          </div>
        )}

        {/* Structural Modal Details */}
        {selectedSmiles && (
          <StructureModal
            isOpen={!!selectedSmiles}
            onClose={() => setSelectedSmiles(null)}
            smiles={selectedSmiles}
          />
        )}
      </div>
    )
  })
