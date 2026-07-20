"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Plus, Minus } from "lucide-react"
import { SampleInput } from "../SampleInput"

interface UnifiedComponent {
  id: string
  smiles: string
  ratio: string
}

interface SingleFormulationFormProps {
  selectedMethod: string
  selectedModelType: string
  singleSMILES1: string
  setSingleSMILES1: (val: string) => void
  singleSMILES2: string
  setSingleSMILES2: (val: string) => void
  singleTemp: string
  setSingleTemp: (val: string) => void
  unifiedComponents: UnifiedComponent[]
  addUnifiedComponent: () => void
  removeUnifiedComponent: (id: string) => void
  updateUnifiedSMILES: (id: string, smiles: string) => void
  updateUnifiedRatio: (id: string, ratio: string) => void
  clearPredictionState: () => void
  isSingleSampleLoaded: boolean
  handleTrySampleSingle: () => void
  handleClearSampleSingle: () => void
}

export function SingleFormulationForm({
  selectedMethod,
  selectedModelType,
  singleSMILES1,
  setSingleSMILES1,
  singleSMILES2,
  setSingleSMILES2,
  singleTemp,
  setSingleTemp,
  unifiedComponents,
  addUnifiedComponent,
  removeUnifiedComponent,
  updateUnifiedSMILES,
  updateUnifiedRatio,
  clearPredictionState,
  isSingleSampleLoaded,
  handleTrySampleSingle,
  handleClearSampleSingle,
}: SingleFormulationFormProps) {
  return (
    <div className="flex-1 overflow-y-auto space-y-2 p-1 pr-1 scrollbar-thin pb-2">
      {/* Pure method inputs */}
      {selectedMethod === "pure" && (
        <>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-muted-foreground">SMILES String</Label>
            <Input
              value={singleSMILES1}
              onChange={(e) => {
                clearPredictionState()
                setSingleSMILES1(e.target.value)
              }}
              placeholder="e.g. CCCCCCCCCCCC[N+](C)(C)C"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-muted-foreground">Temperature (°C)</Label>
            <Input
              type="number"
              value={singleTemp}
              onChange={(e) => {
                clearPredictionState()
                setSingleTemp(e.target.value)
              }}
              placeholder="25"
              className="h-8 text-xs"
            />
          </div>
        </>
      )}

      {/* Binary method inputs */}
      {selectedMethod === "binary" && (
        <>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-muted-foreground">SMILES 1</Label>
            <Input
              value={singleSMILES1}
              onChange={(e) => {
                clearPredictionState()
                setSingleSMILES1(e.target.value)
              }}
              placeholder="First surfactant"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-muted-foreground">SMILES 2</Label>
            <Input
              value={singleSMILES2}
              onChange={(e) => {
                clearPredictionState()
                setSingleSMILES2(e.target.value)
              }}
              placeholder="Second surfactant"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-muted-foreground">Temperature (°C)</Label>
            <Input
              type="number"
              value={singleTemp}
              onChange={(e) => {
                clearPredictionState()
                setSingleTemp(e.target.value)
              }}
              placeholder="25"
              className="h-8 text-xs"
            />
          </div>
        </>
      )}

      {/* Unified multicomponent inputs */}
      {selectedMethod === "unified" && (
        <div className="space-y-3">
          <div className="space-y-2 pr-1">
            {unifiedComponents.map((component, index) => (
              <div key={component.id} className="space-y-2 p-2 bg-accent/30 rounded-md border border-primary/10">
                <div className="flex items-center justify-between">
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    SMILES {index + 1}
                  </Label>
                  <div className="flex items-center gap-1">
                    {unifiedComponents.length < 5 && (
                      <button
                        onClick={addUnifiedComponent}
                        className="text-xs text-primary hover:text-primary p-1 hover:bg-primary/10 rounded transition-colors"
                        title="Add another SMILES"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {index > 0 && (
                      <button
                        onClick={() => removeUnifiedComponent(component.id)}
                        className="text-xs text-destructive hover:text-destructive p-1 hover:bg-primary/10 rounded transition-colors"
                        title="Remove SMILES"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <Input
                    value={component.smiles}
                    onChange={(e) => {
                      clearPredictionState()
                      updateUnifiedSMILES(component.id, e.target.value)
                    }}
                    placeholder={`Enter SMILES ${index + 1}`}
                    className="h-8 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <Label className="text-[10px] text-muted-foreground whitespace-nowrap">Mole Fraction:</Label>
                    <Input
                      type="number"
                      value={parseFloat(component.ratio) || 0}
                      onChange={(e) => {
                        clearPredictionState()
                        updateUnifiedRatio(component.id, e.target.value)
                      }}
                      placeholder="0.0"
                      className="h-6 text-xs w-20"
                      step="0.01"
                      min="0"
                      max="1"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Mole Fraction sum indicator */}
          {(() => {
            const validComponents = unifiedComponents.filter((c) => c.smiles.trim() !== "")
            if (validComponents.length < 2) return null
            const ratioSum = validComponents.reduce((sum, c) => sum + (parseFloat(c.ratio) || 0), 0)
            const isValid = Math.abs(ratioSum - 1.0) <= 0.001
            return (
              <div
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] font-medium ${
                  isValid
                    ? "bg-primary/10 text-primary border border-primary/20"
                    : "bg-destructive/10 text-destructive border border-destructive/20"
                }`}
              >
                <span className="flex-1">
                  {isValid
                    ? `✓ Sum = ${ratioSum.toFixed(2)}`
                    : `Sum of mole fractions should be 1. Current sum: ${ratioSum.toFixed(4)}`}
                </span>
              </div>
            )
          })()}

          {/* Temperature */}
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-muted-foreground">Temperature (°C)</Label>
            <Input
              type="number"
              value={singleTemp}
              onChange={(e) => {
                clearPredictionState()
                setSingleTemp(e.target.value)
              }}
              placeholder="25"
              className="h-8 text-xs"
            />
          </div>
        </div>
      )}

      <SampleInput
        mode="single"
        selectedMethod={selectedMethod}
        selectedModelType={selectedModelType}
        isSingleSampleLoaded={isSingleSampleLoaded}
        onTrySample={handleTrySampleSingle}
        onClearSample={handleClearSampleSingle}
      />
    </div>
  )
}
