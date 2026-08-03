"use client"

import { useState } from "react"
import { Eye, Check, Copy } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import {
  toNumber,
  formatNumber,
  getRowSmiles,
  getPrimarySmiles,
  getSurfactantClasses,
  type EnrichedPredictionResult,
} from "@/utils/prediction"
import { StructureThumbnail } from "./results/StructureThumbnail"

interface ResultCardProps {
  row: EnrichedPredictionResult
  isMixture: boolean
  modelType?: "handcrafted" | "transformer"
  selected: boolean
  onPointFocus: (key: string) => void
  onViewStructure: (smiles: string) => void
  onViewCounterfactuals: (smiles: string, tempC: number) => void
}

export function ResultCard({
  row,
  isMixture,
  modelType,
  selected,
  onPointFocus,
  onViewStructure,
  onViewCounterfactuals,
}: ResultCardProps) {
  const [copiedSmiles, setCopiedSmiles] = useState<string | null>(null)

  const handleCopySmiles = (smilesText: string) => {
    navigator.clipboard.writeText(smilesText)
    setCopiedSmiles(smilesText)
    setTimeout(() => setCopiedSmiles(null), 2000)
  }

  const classes = getSurfactantClasses(row)
  const smilesList = getRowSmiles(row)
  const ratios = [1, 2, 3, 4, 5]
    .map((index) => ({ index, value: toNumber(row[`ratio_${index}`]) }))
    .filter((entry) => entry.value != null)

  const primarySmiles = getPrimarySmiles(row)
  const predicted = row.__predicted
  const experimental = row.__experimental

  return (
    <Card
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all duration-200 hover:border-primary/40 hover:shadow-md",
        selected && "border-primary shadow-md ring-1 ring-primary/30"
      )}
    >
      <CardContent className="p-4 sm:p-5 flex flex-col gap-4">
        {/* Card Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-bold text-foreground">
              {/^[xX]\d=/.test(row.__formulationId) ? row.__formulationId : `ID ${row.__formulationId}`}
            </h3>
            <span className="rounded-full bg-primary/10 px-3 py-0.5 text-[11px] font-semibold text-primary capitalize">
              {row.__category}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              className="flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-primary"
              onClick={() => onPointFocus(row.__key)}
            >
              <Eye className="h-3.5 w-3.5" />
              Focus
            </button>
          </div>
        </div>

        {/* Card Body Grid / Flex */}
        <div className="flex flex-col lg:flex-row gap-5 items-stretch">
          {/* Column 1 & 2: Metrics block */}
          <div className="flex flex-col gap-3 shrink-0 w-full lg:w-[350px]">
            {/* Side-by-side row containing CMC block and Temp block */}
            <div className="flex gap-3 items-stretch h-[148px]">
              {/* CMC block */}
              <div className="flex-1 rounded-2xl bg-primary/5 p-4 text-center flex flex-col justify-center">
                <p className="mb-2.5 text-[11px] font-semibold uppercase text-foreground/80 tracking-wide">log₁₀(CMC/<span className="normal-case">μM</span>)</p>
                <div className="flex items-end justify-center gap-6">
                  <div>
                    <p className="text-[10px] text-foreground/60 font-medium">Predicted</p>
                    <p className="text-3xl font-bold leading-none text-primary mt-1.5">{formatNumber(predicted)}</p>
                  </div>
                  {experimental != null && (
                    <div>
                      <p className="text-[10px] text-foreground/60 font-medium">Experimental</p>
                      <p className="text-3xl font-bold leading-none text-accent-foreground mt-1.5">{formatNumber(experimental)}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Temp block */}
              <div className="w-[100px] shrink-0 rounded-2xl bg-accent p-4 text-center flex flex-col justify-center">
                <p className="text-[10px] font-semibold uppercase text-accent-foreground tracking-wide">Temp</p>
                <p className="mt-2 text-xl font-bold text-accent-foreground">{row.temp_C != null ? `${row.temp_C} K` : "-"}</p>
              </div>
            </div>

            {/* View Analogs Button (spanning full-width of left column) */}
            {!isMixture && primarySmiles && (
              <button
                type="button"
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-3 text-xs font-bold shadow-sm transition-all hover:shadow-md active:scale-[0.99] shrink-0 uppercase tracking-wider"
                onClick={() => onViewCounterfactuals(primarySmiles, row.temp_C || 25)}
              >
                View Analogs
              </button>
            )}
          </div>

          {/* Column 3: Paired Structures & SMILES Grid */}
          <div className={cn("grid gap-4 flex-1 min-w-0 w-full", {
            "grid-cols-1": smilesList.length === 1,
            "grid-cols-2": smilesList.length === 2,
            "grid-cols-3": smilesList.length >= 3,
          })}>
            {smilesList.map((smiles, index) => {
              const ratioVal = toNumber(row[`ratio_${index + 1}`])
              const ratioStr = ratioVal != null ? ` | x${index + 1} = ${formatNumber(ratioVal, 2)}` : ""
              return (
                <div key={`smiles-${index}`} className="flex flex-col gap-2 min-w-0 h-full justify-between">
                  <StructureThumbnail
                    smiles={smiles}
                    onClick={() => onViewStructure(smiles)}
                    className="w-full h-[148px] rounded-2xl border border-border bg-card p-3 shrink-0"
                  />
                  <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-muted/20 px-3.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="mb-0.5 text-[9px] font-bold uppercase text-muted-foreground truncate tracking-wide">
                        SMILES{smilesList.length > 1 ? ` ${index + 1}` : ""}{ratioStr}
                      </p>
                      <p className="truncate font-mono text-[10px] text-foreground/95" title={smiles}>
                        {smiles}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                      onClick={() => handleCopySmiles(smiles)}
                      title="Copy SMILES"
                    >
                      {copiedSmiles === smiles ? (
                        <Check className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
