"use client"

import { Button } from "@/components/ui/button"
import { Download } from "lucide-react"

interface SampleInputProps {
  mode: "csv" | "single"
  selectedMethod: string
  selectedModelType: string
  isSampleLoaded?: boolean
  uploadedFile?: File | null
  isSingleSampleLoaded?: boolean
  onTrySample: () => void
  onClearSample: () => void
  onDownloadSampleCsv?: () => void
}

export function SampleInput({
  mode,
  selectedMethod,
  selectedModelType,
  isSampleLoaded = false,
  uploadedFile = null,
  isSingleSampleLoaded = false,
  onTrySample,
  onClearSample,
  onDownloadSampleCsv,
}: SampleInputProps) {
  const isLoaded = mode === "csv" ? (isSampleLoaded && uploadedFile) : isSingleSampleLoaded
  
  return (
    <div className={mode === "csv" ? "grid grid-cols-2 gap-2 mt-3 pt-1 flex-shrink-0" : "pt-2 mt-1 flex justify-center relative flex-shrink-0"}>
      {isLoaded ? (
        <Button
          type="button"
          onClick={onClearSample}
          variant="outline"
          size="sm"
          className={mode === "csv" 
            ? "h-8 text-xs text-destructive border-destructive/20 hover:bg-destructive/10 bg-transparent"
            : "w-3/4 h-8 text-xs text-destructive border-destructive/20 hover:bg-destructive/10 bg-transparent"
          }
        >
          Clear Sample
        </Button>
      ) : (
        <div className={mode === "csv" ? "relative group flex-1" : "relative group w-3/4"}>
          <Button
            type="button"
            onClick={onTrySample}
            variant={mode === "csv" ? "secondary" : "outline"}
            size="sm"
            className={mode === "csv" ? "h-8 text-xs w-full" : "w-full h-8 text-xs text-primary border-primary/20 hover:bg-primary/10 bg-transparent"}
            disabled={!selectedMethod || !selectedModelType}
          >
            Try Sample
          </Button>
          {(!selectedMethod || !selectedModelType) && (
            <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-2 bg-popover text-popover-foreground text-xs rounded-lg shadow-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 border border-border">
              {!selectedMethod
                ? "Please select a method first"
                : "Please select a model type first"}
              <div className="absolute top-full left-1/2 transform -translate-x-1/2 border-4 border-transparent border-t-popover"></div>
            </div>
          )}
        </div>
      )}

      {mode === "csv" && onDownloadSampleCsv && (
        <Button
          variant="outline"
          size="sm"
          onClick={onDownloadSampleCsv}
          className="h-8 text-xs text-muted-foreground border-border hover:bg-muted flex items-center gap-1.5"
          disabled={!selectedMethod}
        >
          <Download className="h-3.5 w-3.5" />
          Download Sample
        </Button>
      )}
    </div>
  )
}
