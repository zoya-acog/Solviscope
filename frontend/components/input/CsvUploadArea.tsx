"use client"

import type React from "react"
import { Label } from "@/components/ui/label"
import { Upload, Info } from "lucide-react"
import { SampleInput } from "../SampleInput"

interface CsvUploadAreaProps {
  selectedMethod: string
  selectedModelType: string
  uploadedFile: File | null
  isSampleLoaded: boolean
  handleFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  handleTrySample: () => void
  handleClearSample: () => void
  handleDownloadSampleCsv: () => void
}

export function CsvUploadArea({
  selectedMethod,
  selectedModelType,
  uploadedFile,
  isSampleLoaded,
  handleFileInputChange,
  handleTrySample,
  handleClearSample,
  handleDownloadSampleCsv,
}: CsvUploadAreaProps) {
  return (
    <div className="space-y-2 pr-1">
      <div className="flex items-center gap-2 mb-1">
        <Label className="text-sm font-medium">Upload CSV File</Label>
        <div className="group relative inline-block">
          <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
          <div className="fixed hidden group-hover:block bg-popover text-popover-foreground text-xs rounded p-3 w-72 shadow-xl z-[9999] translate-x-6 -translate-y-1">
            CSV file for inference. Required columns: Solute_SMILES, Solvent1_SMILES, Solvent2_SMILES, 
            comp_1, comp_2, &quot;Temperature, K&quot;, Solute_name, Solvent1, Solvent2, EXP_solubility_mg_mL.
            Also accepts legacy column names (SMILES_0, SMILES_1, SMILES_2).
          </div>
        </div>
      </div>

      <div className={`border-2 border-dashed rounded-lg p-4 text-center transition-colors ${!selectedMethod || !selectedModelType
        ? 'border-border bg-muted/50 opacity-60'
        : 'border-primary/20 bg-accent/20'
      }`}>
        <input
          type="file"
          accept=".csv"
          onChange={handleFileInputChange}
          className="hidden"
          id="file-upload"
          disabled={!selectedMethod || !selectedModelType}
        />

        <div className="flex flex-col items-center gap-2">
          <div className="p-2 bg-accent rounded-full shadow-sm border border-primary/10">
            <Upload className={`w-5 h-5 ${uploadedFile ? 'text-primary' : 'text-muted-foreground'}`} />
          </div>
          {uploadedFile ? (
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-primary">
                {isSampleLoaded ? 'Sample Loaded' : 'File Selected'}
              </p>
              <p className="text-[10px] text-muted-foreground break-all max-w-[200px]">{uploadedFile.name}</p>
            </div>
          ) : (
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-foreground">Click to upload CSV</p>
              <p className="text-[10px] text-muted-foreground">or drag and drop</p>
              <button
                type="button"
                onClick={() => document.getElementById('file-upload')?.click()}
                disabled={!selectedMethod || !selectedModelType}
                className="mt-2 px-4 py-1.5 text-xs font-medium text-primary bg-primary/10 border border-primary/20 rounded-md hover:bg-primary/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Choose File
              </button>
            </div>
          )}
        </div>
      </div>

      <SampleInput
        mode="csv"
        selectedMethod={selectedMethod}
        selectedModelType={selectedModelType}
        isSampleLoaded={isSampleLoaded}
        uploadedFile={uploadedFile}
        onTrySample={handleTrySample}
        onClearSample={handleClearSample}
        onDownloadSampleCsv={handleDownloadSampleCsv}
      />
    </div>
  )
}
