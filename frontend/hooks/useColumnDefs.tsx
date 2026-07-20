import { useMemo } from "react"
import type { ColDef, ICellRendererParams, CellStyle, ITooltipParams } from "ag-grid-community"

function DoATooltip(props: ITooltipParams) {
  return (
    <div className="w-72 rounded-xl border border-border bg-muted p-5 text-xs font-semibold text-foreground shadow-lg leading-relaxed normal-case text-left whitespace-normal select-none pointer-events-none max-w-sm">
      Domain of Applicability (DoA) helps assess prediction reliability by measuring how similar a surfactant is to molecules in the model's training data. Similarity is quantified using the Tanimoto coefficient (0–1), where higher values indicate greater structural resemblance. The current DoA threshold is 0.7, determined empirically from validation studies. Exact similarity scores are provided in the downloadable results table.
    </div>
  )
}
import { Button } from "@/components/ui/button"
import { Eye, Info } from "lucide-react"
import { StructureThumbnail } from "@/components/results/StructureThumbnail"
import { SmilesCellRenderer } from "@/components/results/SmilesCellRenderer"
import {
  titleCase,
  UI_COLUMN_FIELDS,
  type PredictionResult,
} from "@/utils/prediction"

const centeredCellStyle: CellStyle = {
  textAlign: "center",
  justifyContent: "center",
  display: "flex",
}

const leftAlignedCellStyle: CellStyle = {
  textAlign: "left",
  justifyContent: "flex-start",
  display: "flex",
}

const mediumWeightCellStyle: CellStyle = {
  fontWeight: 500,
}

const centeredMediumWeightCellStyle: CellStyle = {
  ...centeredCellStyle,
  fontWeight: 500,
}

const centeredStrongCellStyle: CellStyle = {
  ...centeredCellStyle,
  fontWeight: 600,
}

const centeredStructureCellStyle: CellStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px 8px",
}

const centeredActionCellStyle: CellStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "8px",
}

export function useColumnDefs(
  results: PredictionResult[],
  isMixture: boolean,
  handleViewStructure: (smiles: string) => void,
  handleViewCounterfactuals: (smiles: string, tempC: number) => void
): ColDef<PredictionResult>[] {
  return useMemo(() => {
    if (results.length === 0) {
      return []
    }

    const allColumns = Object.keys(results[0])
    if (!isMixture && !allColumns.includes("ratio_1")) {
      allColumns.push("ratio_1")
    }

    const priorityColumns = [
      "formulation_id",
      "pred_log10_cmc_M",
      "pred_log10_cmc_microM",
      "pred_cmc_microM",
      "true_log10_cmc_M",
      "true_log10_cmc_microM",
      "true_cmc_microM",
      "surfactant_class_1",
      "surfactant_class_2",
      "surfactant_class_3",
      "surfactant_1",
      "surfactant_2",
      "surfactant_3",
      "SMILES_1",
      "SMILES_1_canon",
      "SMILES_2",
      "SMILES_2_canon",
      "SMILES_3",
      "SMILES_3_canon",
      "SMILES_4",
      "SMILES_4_canon",
      "SMILES_5",
      "SMILES_5_canon",
      "temp_C",
      "ratio_1",
      "ratio_2",
      "ratio_3",
      "ratio_4",
      "ratio_5",
    ]

    const sortedColumns = allColumns
      .filter((col) => {
        if (!isMixture && col === "surfactant_mixture_type") {
          return false
        }

        if (!isMixture && col === "SMILES") {
          return false
        }

        return true
      })
      .sort((a, b) => {
        const aIndex = priorityColumns.indexOf(a)
        const bIndex = priorityColumns.indexOf(b)

        if (aIndex !== -1 && bIndex !== -1) {
          return aIndex - bIndex
        }

        if (aIndex !== -1) {
          return -1
        }

        if (bIndex !== -1) {
          return 1
        }

        const aIsFold = a.startsWith("fold_")
        const bIsFold = b.startsWith("fold_")
        if (aIsFold && !bIsFold) {
          return 1
        }

        if (!aIsFold && bIsFold) {
          return -1
        }

        const numA = parseInt(a.match(/(\d+)$/)?.[1] ?? "", 10)
        const numB = parseInt(b.match(/(\d+)$/)?.[1] ?? "", 10)
        if (!Number.isNaN(numA) && !Number.isNaN(numB) && a.replace(/\d+$/, "") === b.replace(/\d+$/, "")) {
          return numA - numB
        }

        return a.localeCompare(b)
      })

    const visibleByDefault = UI_COLUMN_FIELDS

    const columns: ColDef<PredictionResult>[] = sortedColumns.map((field) => {
      const sampleValue = results[0][field]
      const isNumeric = typeof sampleValue === "number" || field === "ratio_1"
      const hide = field === "ratio_1" ? false : !visibleByDefault.has(field)

      if (field === "surfactant_class_1") {
        return {
          headerName: isMixture ? "Surfactant 1 Class" : "Surfactant Class",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 140,
          hide,
          cellStyle: mediumWeightCellStyle,
        }
      }

      if (field === "formulation_id" || field === "Formulation ID" || field === "Formulation_ID") {
        return {
          headerName: isMixture ? "Mixture ID" : "Surfactant ID",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 110,
          maxWidth: 140,
          hide: false,
          pinned: "left",
          cellStyle: centeredStrongCellStyle,
          valueFormatter: (params) => params.value || "-",
        }
      }

      if (field === "surfactant_class_2" && isMixture) {
        return {
          headerName: "Surfactant 2 Class",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 140,
          hide,
          cellStyle: mediumWeightCellStyle,
          valueFormatter: (params) => params.value || "-",
        }
      }

      if (field === "surfactant_1") {
        return {
          headerName: isMixture ? "Surfactant 1 Name" : "Surfactant Name",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 180,
          hide,
          cellStyle: leftAlignedCellStyle,
          valueFormatter: (params) => params.value || "-",
        }
      }

      if (field === "surfactant_2" && isMixture) {
        return {
          headerName: "Surfactant 2 Name",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 180,
          hide,
          cellStyle: leftAlignedCellStyle,
          valueFormatter: (params) => params.value || "-",
        }
      }

      if (field.toLowerCase() === "smiles_1") {
        return {
          headerName: isMixture ? "Input SMILES 1" : "Input SMILES",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 200,
          hide: false,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field.toLowerCase() === "smiles_1_canon") {
        return {
          headerName: isMixture ? "SMILES 1 (Canonical)" : "SMILES (Canonical)",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 150,
          hide: true,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field.toLowerCase() === "smiles_2") {
        return {
          headerName: "Input SMILES 2",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 150,
          hide: false,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field.toLowerCase() === "smiles_2_canon") {
        return {
          headerName: "SMILES 2 (Canonical)",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 150,
          hide: true,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field.toLowerCase() === "smiles_3" || field.toLowerCase() === "smiles_4" || field.toLowerCase() === "smiles_5") {
        const num = field.replace(/smiles_/i, "")
        return {
          headerName: `Input SMILES ${num}`,
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 200,
          hide: false,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field.toLowerCase() === "smiles_3_canon" || field.toLowerCase() === "smiles_4_canon" || field.toLowerCase() === "smiles_5_canon") {
        const num = field.replace(/smiles_(\d+)_canon/i, "$1")
        return {
          headerName: `SMILES ${num} (Canonical)`,
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 150,
          hide: true,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field === "SMILES") {
        return {
          headerName: "Input SMILES",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 200,
          hide: false,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field === "SMILES_canon") {
        return {
          headerName: "SMILES (Canonical)",
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 150,
          hide: true,
          wrapText: true,
          autoHeight: true,
          cellRenderer: SmilesCellRenderer,
        }
      }

      if (field === "temp_C") {
        return {
          headerName: "Temp (°C)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 100,
          hide: false,
          cellStyle: centeredCellStyle,
          type: "numericColumn",
        }
      }

      if (field === "ratio_1") {
        return {
          headerName: isMixture ? "Mole Fraction 1" : "Mole Fraction",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 100,
          hide: false,
          cellStyle: centeredCellStyle,
          type: "numericColumn",
          valueGetter: (params) => isMixture ? params.data?.ratio_1 : 1,
        }
      }

      if (field === "ratio_2") {
        return {
          headerName: "Mole Fraction 2",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 100,
          hide: false,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value : "-"),
        }
      }

      if (/^ratio_[3-9]$/.test(field)) {
        const num = field.replace("ratio_", "")
        return {
          headerName: `Mole Fraction ${num}`,
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 100,
          hide: false,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value : "-"),
        }
      }

      if (field.startsWith("surf_type_")) {
        const num = field.replace("surf_type_", "")
        const headerNames: Record<string, string> = {
          "1": "Surfactant 1 Class",
          "2": "Surfactant 2 Class",
          "3": "Surfactant 3 Class",
          "4": "Surfactant 4 Class",
          "5": "Surfactant 5 Class",
        }
        return {
          headerName: headerNames[num] || `Surfactant ${num} Class`,
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 140,
          hide: false,
          cellStyle: centeredMediumWeightCellStyle,
        }
      }

      if (field === "pred_log10_cmc_M") {
        return {
          headerName: "Predicted log₁₀(CMC/μM)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 180,
          hide,
          type: "numericColumn",
          cellStyle: centeredStrongCellStyle,
          valueFormatter: (params) => {
            if (params.data?.error) {
              return params.data.error
            }

            return params.value != null ? params.value.toFixed(2) : "-"
          },
          cellClass: (params) => (params.data?.error ? "text-red-500" : ""),
        }
      }

      if (field === "pred_log10_cmc_microM") {
        return {
          headerName: "Predicted log₁₀(CMC/μM)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 200,
          hide: false,
          type: "numericColumn",
          cellStyle: centeredStrongCellStyle,
          valueFormatter: (params) => {
            if (params.data?.error) {
              return params.data.error
            }

            return params.value != null ? params.value.toFixed(2) : "-"
          },
          cellClass: (params) => (params.data?.error ? "text-red-500" : ""),
        }
      }

      if (field === "pred_cmc_microM") {
        return {
          headerName: "Predicted CMC (μM)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 160,
          hide: true,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value.toFixed(4) : "-"),
        }
      }

      if (field === "true_log10_cmc_M") {
        return {
          headerName: "True log₁₀(CMC/μM)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 160,
          hide,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value.toFixed(2) : "-"),
        }
      }

      if (field === "true_log10_cmc_microM") {
        return {
          headerName: "True log₁₀(CMC/μM)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 180,
          hide: false,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value.toFixed(2) : "-"),
        }
      }

      if (field === "true_cmc_microM") {
        return {
          headerName: "True CMC (μM)",
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 140,
          hide: true,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value.toFixed(4) : "-"),
        }
      }

      if (field.startsWith("fold_") && field.includes("prediction")) {
        const foldNum = field.match(/fold_(\d+)_prediction/)?.[1] || ""
        return {
          headerName: `Fold ${foldNum}`,
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 120,
          hide,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value.toFixed(4) : "-"),
        }
      }

      if (field === "domain_of_applicability") {
        return {
          headerComponent: () => (
            <div className="flex items-center gap-1.5 justify-center w-full">
              <span>Domain of Applicability</span>
              <Info className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground transition-colors cursor-help shrink-0" />
            </div>
          ),
          field,
          filter: "agTextColumnFilter",
          sortable: true,
          minWidth: 200,
          hide: false,
          cellStyle: centeredMediumWeightCellStyle,
          valueFormatter: (params) => params.value || "-",
          tooltipComponent: DoATooltip,
          tooltipValueGetter: () => "",
          headerTooltip: "Domain of Applicability",
        }
      }

      if (isNumeric) {
        return {
          headerName: titleCase(field),
          field,
          filter: "agNumberColumnFilter",
          sortable: true,
          minWidth: 120,
          hide,
          type: "numericColumn",
          cellStyle: centeredCellStyle,
          valueFormatter: (params) => (params.value != null ? params.value.toFixed(4) : "-"),
        }
      }

      return {
        headerName: titleCase(field),
        field,
        filter: "agTextColumnFilter",
        sortable: true,
        minWidth: 120,
        hide,
        cellStyle: centeredCellStyle,
        valueFormatter: (params) => params.value || "-",
      }
    })

    const structure1Col: ColDef<PredictionResult> = {
      headerName: isMixture ? "Structure 1" : "Structure",
      field: "structure_1",
      sortable: false,
      filter: false,
      minWidth: 150,
      cellRenderer: (params: ICellRendererParams<PredictionResult>) => {
        const smiles = params.data?.SMILES_1 || params.data?.SMILES_1_canon || params.data?.SMILES || params.data?.SMILES_canon
        if (!smiles) {
          return null
        }

        return (
          <StructureThumbnail
            smiles={smiles}
            onClick={() => handleViewStructure(smiles)}
            className="h-44 w-44 p-2"
          />
        )
      },
      cellStyle: centeredStructureCellStyle,
    }

    const structure2Col: ColDef<PredictionResult> = {
      headerName: "Structure 2",
      field: "structure_2",
      sortable: false,
      filter: false,
      minWidth: 150,
      cellRenderer: (params: ICellRendererParams<PredictionResult>) => {
        const smiles = params.data?.SMILES_2 || params.data?.SMILES_2_canon
        if (!smiles) {
          return <div className="text-xs text-gray-400">-</div>
        }

        return (
          <StructureThumbnail
            smiles={smiles}
            onClick={() => handleViewStructure(smiles)}
            className="h-44 w-44 p-2"
          />
        )
      },
      cellStyle: centeredStructureCellStyle,
    }

    let smiles1Index = columns.findIndex((col) => col.field?.toLowerCase() === "smiles_1")
    if (smiles1Index === -1) {
      smiles1Index = columns.findIndex((col) => col.field === "SMILES")
    }

    if (smiles1Index !== -1) {
      columns.splice(smiles1Index + 1, 0, structure1Col)
    } else {
      columns.push(structure1Col)
    }

    if (isMixture) {
      const smiles2Index = columns.findIndex((col) => col.field?.toLowerCase() === "smiles_2")
      if (smiles2Index !== -1) {
        columns.splice(smiles2Index + 1, 0, structure2Col)
      } else {
        columns.push(structure2Col)
      }

      for (let i = 3; i <= 5; i += 1) {
        const smilesField = `SMILES_${i}`
        const smilesIndex = columns.findIndex((col) => col.field?.toLowerCase() === smilesField.toLowerCase())
        if (smilesIndex !== -1) {
          const structureCol: ColDef<PredictionResult> = {
            headerName: `Structure ${i}`,
            field: `structure_${i}`,
            sortable: false,
            filter: false,
            minWidth: 150,
            cellRenderer: (params: ICellRendererParams<PredictionResult>) => {
              const smiles = params.data?.[smilesField] || params.data?.[`${smilesField}_canon`]
              if (!smiles) {
                return <div className="text-xs text-gray-400">-</div>
              }

              return (
                <StructureThumbnail
                  smiles={smiles}
                  onClick={() => handleViewStructure(smiles)}
                  className="h-44 w-44 p-2"
                />
              )
            },
            cellStyle: centeredStructureCellStyle,
          }
          columns.splice(smilesIndex + 1, 0, structureCol)
        }
      }
    }

    if (!isMixture) {
      columns.push({
        headerName: "Analogs",
        field: "counterfactuals",
        sortable: false,
        filter: false,
        minWidth: 150,
        cellRenderer: (params: ICellRendererParams<PredictionResult>) => {
          const smiles = params.data?.SMILES_1 || params.data?.SMILES_1_canon || params.data?.SMILES || params.data?.SMILES_canon
          const tempC = params.data?.temp_C || 25

          if (!smiles) {
            return null
          }

          return (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-2 text-xs"
              onClick={() => handleViewCounterfactuals(smiles, tempC)}
            >
              <Eye className="h-3 w-3" />
              View Analogs
            </Button>
          )
        },
        cellStyle: centeredActionCellStyle,
      } as ColDef<PredictionResult>)
    }

    return columns
  }, [results, isMixture, handleViewStructure, handleViewCounterfactuals])
}
