"use client"

import { useState, useMemo, useEffect } from "react"
import { ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ResultCard } from "../ResultCard"
import {
  type EnrichedPredictionResult,
  type SummaryFilter,
  UI_COLUMN_FIELDS,
  titleCase,
  toNumber,
} from "@/utils/prediction"

type CardSortDirection = "asc" | "desc"

interface ResultsCardsViewProps {
  filteredResults: EnrichedPredictionResult[]
  isMixture: boolean
  modelType?: "handcrafted" | "transformer"
  summaryFilter: SummaryFilter
  handlePointFilter: (value?: string) => void
  handleViewStructure: (smiles: string) => void
  handleViewCounterfactuals: (smiles: string, tempC: number) => void
  columnDefs: any[]
}

export function ResultsCardsView({
  filteredResults,
  isMixture,
  modelType,
  summaryFilter,
  handlePointFilter,
  handleViewStructure,
  handleViewCounterfactuals,
  columnDefs,
}: ResultsCardsViewProps) {
  const [cardsPage, setCardsPage] = useState(1)
  const [cardsPageSize, setCardsPageSize] = useState(20)
  const [cardsSortField, setCardsSortField] = useState("__formulationOrder")
  const [cardsSortDirection, setCardsSortDirection] = useState<CardSortDirection>("asc")

  // Generate sort options dynamically based on UI column definitions
  const cardSortOptions = useMemo(() => {
    const gridOptions = columnDefs
      .filter((col) => col.field && col.sortable !== false && typeof col.field === "string" && UI_COLUMN_FIELDS.has(col.field))
      .map((col) => ({
        field: col.field as string,
        label: col.headerName || titleCase(col.field as string),
        numeric: col.type === "numericColumn" || col.filter === "agNumberColumnFilter",
      }))

    return [
      { field: "__formulationOrder", label: "Original order", numeric: true },
      ...gridOptions,
    ]
  }, [columnDefs])

  const activeCardSortOption = useMemo(() => {
    return cardSortOptions.find((option) => option.field === cardsSortField) ?? cardSortOptions[0]
  }, [cardSortOptions, cardsSortField])

  // Sync / Reset sorting parameters
  useEffect(() => {
    if (cardSortOptions.length > 0 && !cardSortOptions.some((option) => option.field === cardsSortField)) {
      setCardsSortField(cardSortOptions[0].field)
    }
  }, [cardSortOptions, cardsSortField])

  const sortedCardsData = useMemo(() => {
    if (!activeCardSortOption) {
      return filteredResults
    }

    const directionFactor = cardsSortDirection === "asc" ? 1 : -1

    return [...filteredResults].sort((a, b) => {
      const aValue = a[activeCardSortOption.field]
      const bValue = b[activeCardSortOption.field]
      const aMissing = aValue == null || aValue === ""
      const bMissing = bValue == null || bValue === ""

      if (aMissing && bMissing) {
        return a.__formulationOrder - b.__formulationOrder
      }

      if (aMissing) {
        return 1
      }

      if (bMissing) {
        return -1
      }

      if (activeCardSortOption.numeric) {
        const aNumber = toNumber(aValue)
        const bNumber = toNumber(bValue)

        if (aNumber != null && bNumber != null && aNumber !== bNumber) {
          return (aNumber - bNumber) * directionFactor
        }
      }

      const compared = String(aValue).localeCompare(String(bValue), undefined, { numeric: true, sensitivity: "base" })

      if (compared !== 0) {
        return compared * directionFactor
      }

      return a.__formulationOrder - b.__formulationOrder
    })
  }, [activeCardSortOption, filteredResults, cardsSortDirection])

  useEffect(() => {
    setCardsPage(1)
  }, [sortedCardsData.length, cardsSortField, cardsSortDirection])

  const totalCardsPages = Math.ceil(sortedCardsData.length / cardsPageSize) || 1
  const safeCardsPage = Math.max(1, Math.min(cardsPage, totalCardsPages))

  const paginatedCards = useMemo(() => {
    const startIndex = (safeCardsPage - 1) * cardsPageSize
    return sortedCardsData.slice(startIndex, startIndex + cardsPageSize)
  }, [sortedCardsData, safeCardsPage, cardsPageSize])

  return (
    <div className="flex flex-col gap-4">
      {/* Dynamic Sorting Selection Bar */}
      <div className="flex items-center justify-between rounded-2xl bg-muted/30 px-4 py-2 border border-border/40">
        <div className="flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 shadow-sm">
          <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
          <select
            className="h-8 min-w-[180px] rounded-full border-0 bg-transparent px-2 text-sm font-medium text-foreground outline-none cursor-pointer"
            value={cardsSortField}
            onChange={(event) => setCardsSortField(event.target.value)}
            aria-label="Sort cards by"
          >
            {cardSortOptions.map((option) => (
              <option key={option.field} value={option.field}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setCardsSortDirection((current) => current === "asc" ? "desc" : "asc")}
            className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={`Sort ${cardsSortDirection === "asc" ? "descending" : "ascending"}`}
          >
            {cardsSortDirection === "asc" ? "Asc" : "Desc"}
          </button>
        </div>

        <div className="text-xs text-muted-foreground font-semibold">
          Showing {sortedCardsData.length} cards
        </div>
      </div>

      {/* Render Cards Grid */}
      <div className="flex flex-col gap-4">
        {paginatedCards.map((row) => (
          <ResultCard
            key={row.__key}
            row={row}
            isMixture={isMixture}
            modelType={modelType}
            selected={summaryFilter.kind === "point" && summaryFilter.value === row.__key}
            onPointFocus={handlePointFilter}
            onViewStructure={handleViewStructure}
            onViewCounterfactuals={handleViewCounterfactuals}
          />
        ))}
      </div>

      {/* Pagination Controls */}
      {sortedCardsData.length > 0 && (
        <div className="mt-2 flex flex-col items-center justify-between gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row shadow-sm">
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              Showing <span className="font-medium text-foreground">{(safeCardsPage - 1) * cardsPageSize + 1}</span> to <span className="font-medium text-foreground">{Math.min(safeCardsPage * cardsPageSize, sortedCardsData.length)}</span> of <span className="font-medium text-foreground">{sortedCardsData.length}</span> results
            </span>
            <select
              className="rounded-md border border-border bg-background px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              value={cardsPageSize}
              onChange={(e) => {
                setCardsPageSize(Number(e.target.value))
                setCardsPage(1)
              }}
            >
              {[10, 20, 50, 100].map(size => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-muted-foreground">
              Page <span className="text-foreground">{safeCardsPage}</span> of <span className="text-foreground">{totalCardsPages}</span>
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCardsPage(p => Math.max(1, p - 1))}
                disabled={safeCardsPage === 1}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCardsPage(p => Math.min(totalCardsPages, p + 1))}
                disabled={safeCardsPage === totalCardsPages}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
