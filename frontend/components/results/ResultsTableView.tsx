"use client"

import { useState, useMemo, useRef, useEffect, useCallback } from "react"
import { AgGridReact } from "ag-grid-react"
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community"
import type { GridApi, ColDef } from "ag-grid-community"
import { Button } from "@/components/ui/button"
import { Columns, ChevronDown, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { type EnrichedPredictionResult, type PredictionResult, UI_COLUMN_FIELDS } from "@/utils/prediction"
import "ag-grid-community/styles/ag-grid.css"
import "ag-grid-community/styles/ag-theme-alpine.css"

ModuleRegistry.registerModules([AllCommunityModule])

interface ResultsTableViewProps {
  filteredResults: EnrichedPredictionResult[]
  columnDefs: ColDef<PredictionResult>[]
  gridApiRef: React.MutableRefObject<GridApi | null>
}

export function ResultsTableView({
  filteredResults,
  columnDefs,
  gridApiRef,
}: ResultsTableViewProps) {
  const [gridApi, setGridApi] = useState<GridApi | null>(null)
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false)
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({})
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Sync internal grid ready API callbacks
  const onGridReady = useCallback((params: any) => {
    setGridApi(params.api)
    gridApiRef.current = params.api
  }, [gridApiRef])

  // Initialize visibility state based on default definition
  useEffect(() => {
    if (filteredResults.length > 0) {
      const initialVisibility: Record<string, boolean> = {}
      columnDefs.forEach((col) => {
        if (col.field) {
          initialVisibility[col.field] = !col.hide
        }
      })
      setColumnVisibility(initialVisibility)
    }
  }, [filteredResults, columnDefs])

  // Outer click detection to close columns selection dropdown menu
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsColumnMenuOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const defaultColDef: ColDef = useMemo(() => ({
    resizable: true,
    sortable: true,
    filter: true,
  }), [])

  const toggleColumn = (field: string) => {
    if (!gridApi) {
      return
    }

    const currentVisibility = columnVisibility[field] !== false // default to true if undefined
    const newVisibility = !currentVisibility

    gridApi.setColumnsVisible([field], newVisibility)
    setColumnVisibility((prev) => ({
      ...prev,
      [field]: newVisibility,
    }))
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Table Toolbar controls */}
      <div className="flex items-center justify-end px-1 gap-2">
        <div className="relative" ref={dropdownRef}>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 rounded-full shadow-sm bg-background border-border/80"
            onClick={() => setIsColumnMenuOpen(!isColumnMenuOpen)}
          >
            <Columns className="h-4 w-4 text-muted-foreground" />
            Columns
            <ChevronDown className="h-3 w-3 opacity-60" />
          </Button>

          {isColumnMenuOpen && (
            <div className="absolute right-0 z-50 mt-2 max-h-96 w-56 overflow-y-auto rounded-xl border border-border bg-popover py-1 shadow-lg">
              <div className="mb-1 border-b border-border bg-muted/30 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Toggle Columns
              </div>
              {columnDefs
                .filter((col: any) => col.field && UI_COLUMN_FIELDS.has(col.field))
                .map((col: any) => (
                  <div
                    key={col.field}
                    onClick={() => toggleColumn(col.field!)}
                    className="flex cursor-pointer items-center px-3 py-2 text-sm text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                  >
                    <div className={cn("mr-2.5 flex h-4 w-4 items-center justify-center rounded border transition-all", columnVisibility[col.field!] !== false ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background")}>
                      {columnVisibility[col.field!] !== false && <Check className="h-3 w-3 stroke-[3]" />}
                    </div>
                    <span className="truncate text-xs font-semibold">{col.headerName}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* AG Grid element wrapper */}
      <div className="min-h-[720px] overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="ag-theme-alpine h-[720px] w-full">
          <AgGridReact<PredictionResult>
            onGridReady={onGridReady}
            rowData={filteredResults}
            columnDefs={columnDefs}
            defaultColDef={defaultColDef}
            pagination={true}
            paginationPageSize={20}
            paginationPageSizeSelector={[10, 20, 50, 100]}
            domLayout="normal"
            suppressRowHoverHighlight={false}
            animateRows={true}
            theme="legacy"
            rowHeight={110}
            tooltipShowDelay={0}
          />
        </div>
      </div>
    </div>
  )
}
