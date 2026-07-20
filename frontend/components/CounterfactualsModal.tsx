"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2, TrendingDown, TrendingUp, Beaker } from "lucide-react"
import { Button } from "@/components/ui/button"

export interface CounterfactualVariant {
  smiles: string
  pred_log10_cmc_M: number
  change_description?: string  
  delta_y?: number
  tier?: string
  edit_description?: string
  direction?: string
  confidence_score?: number
  fold_0_prediction?: number
  fold_1_prediction?: number
  fold_2_prediction?: number
  fold_3_prediction?: number
  fold_4_prediction?: number
  surfactant_class?: string
  net_charge?: number
}

export interface CounterfactualData {
  reference: CounterfactualVariant
  lower_cmc: CounterfactualVariant[]
  higher_cmc: CounterfactualVariant[]
}

interface CounterfactualsModalProps {
  isOpen: boolean
  onClose: () => void
  smiles: string
  tempC: number
  onGenerate: (smiles: string, tempC: number) => Promise<CounterfactualData>
}

export default function CounterfactualsModal({
  isOpen,
  onClose,
  smiles,
  tempC,
  onGenerate,
}: CounterfactualsModalProps) {
  const [isLoading, setIsLoading] = useState(true) // Start with loading true
  const [data, setData] = useState<CounterfactualData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const formatSurfactantClass = (value?: string) => {
    if (!value) return null
    const normalized = value.trim().toLowerCase()
    return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : null
  }

  // Generate counterfactuals
  const handleGenerate = async () => {
    setIsLoading(true)
    setError(null)
    setData(null)

    try {
      const result = await onGenerate(smiles, tempC)
      setData(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate counterfactuals")
    } finally {
      setIsLoading(false)
    }
  }

  // Auto-generate when modal opens
  useEffect(() => {
    if (isOpen) {
      handleGenerate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, smiles, tempC])

  const renderVariantCard = (variant: CounterfactualVariant, index: number, type: "lower" | "higher") => {
    const isLower = type === "lower"
    const Icon = isLower ? TrendingDown : TrendingUp
    const colorClass = isLower ? "text-primary" : "text-destructive"
    const bgClass = isLower ? "bg-primary/10" : "bg-destructive/10"
    const borderClass = isLower ? "border-primary/20" : "border-destructive/20"

    return (
      <Card key={index} className={`${borderClass} border-2`}>
        <CardHeader className={`${bgClass} pb-3`}>
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className={`w-5 h-5 ${colorClass}`} />
            <span className={colorClass}>
              {isLower ? "Lower" : "Higher"} CMC Variant {index + 1}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4 space-y-3">
          {/* Change Description - shown at the top */}
          {variant.change_description && (
            <div className={`rounded-lg p-3 ${bgClass} border ${borderClass}`}>
              <span className="text-xs font-semibold text-muted-foreground">Structural Change:</span>
              <p className="text-sm font-medium text-foreground mt-1">{variant.change_description}</p>
            </div>
          )}
          
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="font-medium text-muted-foreground">SMILES:</span>
              <span className="text-foreground font-mono text-xs break-all max-w-[60%] text-right">
                {variant.smiles}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="font-medium text-muted-foreground">Predicted log₁₀(CMC/μM):</span>
              <span className="text-foreground font-semibold">
                {variant.pred_log10_cmc_M.toFixed(4)}
              </span>
            </div>
            {variant.delta_y !== undefined && (
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Change (Δy):</span>
                <span className={`font-semibold ${colorClass}`}>
                  {variant.delta_y > 0 ? "+" : ""}{variant.delta_y.toFixed(4)}
                </span>
              </div>
            )}
            {variant.tier && (
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Tier:</span>
                <span className="text-foreground font-medium">{variant.tier}</span>
              </div>
            )}
            {variant.confidence_score !== undefined && (
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Confidence:</span>
                <span className="text-foreground font-medium">
                  {variant.confidence_score.toFixed(1)}%
                </span>
              </div>
            )}
            {formatSurfactantClass(variant.surfactant_class) && (
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Class:</span>
                <span className="text-foreground font-medium">{formatSurfactantClass(variant.surfactant_class)}</span>
              </div>
            )}
            {variant.net_charge !== undefined && variant.net_charge !== null && (
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Charge:</span>
                <span className="text-foreground font-medium">{variant.net_charge}</span>
              </div>
            )}
            {variant.edit_description && (
              <div className="pt-2 border-t border-border">
                <span className="text-xs font-medium text-muted-foreground">Edit Type:</span>
                <p className="text-xs text-foreground mt-1">{variant.edit_description}</p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto border-border bg-background text-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Beaker className="w-6 h-6 text-primary" />
            Counterfactuals
          </DialogTitle>
        </DialogHeader>

        {isLoading && (
          <div className="flex flex-col items-center justify-center py-12 space-y-4">
            <Loader2 className="w-12 h-12 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Generating counterfactuals...</p>
            <p className="text-xs text-muted-foreground/60">This may take a moment</p>
          </div>
        )}

        {error && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button onClick={handleGenerate} variant="outline" className="mt-3" size="sm">
              Retry
            </Button>
          </div>
        )}

        {data && !isLoading && (
          <div className="space-y-6">
            {/* Reference Card */}
            <Card className="border-2 border-primary/20 bg-primary/5">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-primary">
                  <Beaker className="w-5 h-5" />
                  Reference (Original)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-muted-foreground">SMILES:</span>
                  <span className="text-foreground font-mono text-xs break-all max-w-[60%] text-right">
                    {data.reference.smiles}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-muted-foreground">Predicted log₁₀(CMC/μM):</span>
                  <span className="text-foreground font-semibold">
                    {data.reference.pred_log10_cmc_M.toFixed(4)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-muted-foreground">Temperature:</span>
                  <span className="text-foreground">{tempC}°C</span>
                </div>
              </CardContent>
            </Card>

            {/* Lower CMC Variants */}
            {data.lower_cmc.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold text-primary flex items-center gap-2">
                  <TrendingDown className="w-5 h-5" />
                  Lower CMC Variants ({data.lower_cmc.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.lower_cmc.map((variant, idx) => renderVariantCard(variant, idx, "lower"))}
                </div>
              </div>
            )}

            {/* Higher CMC Variants */}
            {data.higher_cmc.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold text-destructive flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  Higher CMC Variants ({data.higher_cmc.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.higher_cmc.map((variant, idx) => renderVariantCard(variant, idx, "higher"))}
                </div>
              </div>
            )}

            {data.lower_cmc.length === 0 && data.higher_cmc.length === 0 && (
              <div className="py-8 text-center text-muted-foreground">
                <p>No valid counterfactuals found.</p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
