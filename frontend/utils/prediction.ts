export interface PredictionResult {
  [key: string]: any
  formulation_id?: string
  surfactant_mixture_type?: string
  surfactant_class_1?: string
  surfactant_class_2?: string | null
  surfactant_class?: string
  SMILES_1?: string
  SMILES_1_canon?: string
  SMILES_2?: string | null
  SMILES?: string
  SMILES_canon?: string
  temp_C?: number
  ratio_1?: number
  ratio_2?: number | null
  pred_log10_cmc_M?: number
  pred_log10_cmc_microM?: number
  true_log10_cmc_M?: number | null
  true_log10_cmc_microM?: number | null
  domain_of_applicability?: string
  fold_0_prediction?: number | null
  fold_1_prediction?: number | null
  fold_2_prediction?: number | null
  fold_3_prediction?: number | null
  fold_4_prediction?: number | null
  error?: string
}

export type SummaryFilter =
  | { kind: "none" }
  | { kind: "category"; value: string }
  | { kind: "point"; value: string }

export type EnrichedPredictionResult = PredictionResult & {
  __key: string
  __index: number
  __category: string
  __domain: string
  __formulationId: string
  __formulationOrder: number
  __predicted: number | null
  __experimental: number | null
}

export const structureImageCache = new Map<string, { data: string | null; loading: boolean; error: boolean }>()

export const UI_COLUMN_FIELDS = new Set([
  "formulation_id",
  "SMILES_1", "SMILES_2", "SMILES_3", "SMILES_4", "SMILES_5",
  "temp_C",
  "ratio_1", "ratio_2", "ratio_3", "ratio_4", "ratio_5",
  "surf_type_1", "surf_type_2", "surf_type_3", "surf_type_4", "surf_type_5",
  "true_log10_cmc_microM",
  "pred_log10_cmc_microM",
  "domain_of_applicability",
])

export const CHART_COLORS = [
  "#eab308", // Yellow
  "#ef4444", // Red
  "#ec4899", // Pink
  "#f97316", // Orange
  "#a855f7", // Purple
  "#0ea5e9", // Sky Blue
  "#10b981", // Emerald Green
  "#f43f5e", // Rose
]

export function getFormulationId(row: PredictionResult, index: number): string {
  const value = row.formulation_id || row.Formulation_ID || row["Formulation ID"]
  if (typeof value === "string" && value.trim() !== "") {
    return value.trim()
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value)
  }

  return String(index)
}

export async function prefetchStructureImage(smiles: string): Promise<void> {
  if (structureImageCache.has(smiles)) {
    return
  }

  structureImageCache.set(smiles, { data: null, loading: true, error: false })

  try {
    const response = await fetch("/api/generate-structure", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        smiles,
        size: 150,
      }),
    })

    if (!response.ok) {
      throw new Error("Failed")
    }

    const data = await response.json()
    if (data.results.success && data.results.image_base64) {
      structureImageCache.set(smiles, { data: data.results.image_base64, loading: false, error: false })
    } else {
      structureImageCache.set(smiles, { data: null, loading: false, error: true })
    }
  } catch {
    structureImageCache.set(smiles, { data: null, loading: false, error: true })
  }
}

export function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return null
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) {
    return "-"
  }

  return value.toFixed(digits)
}

export function formatTooltipValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((entry) => formatNumber(toNumber(entry))).join(", ")
  }

  return formatNumber(toNumber(value))
}

export function titleCase(label: string): string {
  return label
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function getRowSmiles(row: PredictionResult): string[] {
  const smiles: string[] = []

  for (let i = 1; i <= 5; i += 1) {
    const value = row[`SMILES_${i}`] || row[`SMILES_${i}_canon`]
    if (typeof value === "string" && value.trim() !== "") {
      smiles.push(value)
    }
  }

  if (smiles.length === 0) {
    const pureValue = row.SMILES_1 || row.SMILES_1_canon || row.SMILES || row.SMILES_canon
    if (typeof pureValue === "string" && pureValue.trim() !== "") {
      smiles.push(pureValue)
    }
  }

  return Array.from(new Set(smiles))
}

export function getPrimarySmiles(row: PredictionResult): string | null {
  return getRowSmiles(row)[0] || null
}

export function getSurfactantClasses(row: PredictionResult): string[] {
  const labels: string[] = []
  const smilesCount = getRowSmiles(row).length

  for (let i = 1; i <= Math.max(smilesCount, 1); i += 1) {
    const value =
      row[`surf_type_${i}`] ||
      row[`surfactant_class_${i}`] ||
      (i === 1 ? row.surfactant_class : null)

    if (typeof value === "string" && value.trim() !== "" && value.trim().toLowerCase() !== "unknown") {
      labels.push(value.trim().toLowerCase())
    }
  }

  return labels
}

export function getCategoryLabel(row: PredictionResult): string {
  const labels = getSurfactantClasses(row)
  if (labels.length > 0) {
    return labels.join("-")
  }

  return row.SMILES_2 ? "Mixed surfactant" : "Single surfactant"
}

export function getDomainLabel(row: PredictionResult): string {
  if (typeof row.domain_of_applicability === "string" && row.domain_of_applicability.trim() !== "") {
    return row.domain_of_applicability.trim()
  }

  return "Not specified"
}

export function getRowKey(row: PredictionResult, index: number): string {
  return [
    getFormulationId(row, index),
    index,
    row.SMILES_1 || row.SMILES || "",
    row.SMILES_2 || "",
    row.pred_log10_cmc_microM ?? "",
    row.true_log10_cmc_microM ?? "",
    row.temp_C ?? "",
  ].join("::")
}
