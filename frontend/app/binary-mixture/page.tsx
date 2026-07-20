"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, FlaskConical } from "lucide-react"
import StructureModal from "@/components/StructureModal"
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts"

interface Prediction {
  ratio_1: number
  ratio_2: number
  pred_log10_cmc_microM: number
  pred_cmc_microM: number
}

interface PredictionResponse {
  smiles_1: string
  smiles_1_canonical: string
  smiles_2: string
  smiles_2_canonical: string
  temp_C: number
  surf_type_1: string
  surf_type_2: string
  ratio_step: number
  n_predictions: number
  predictions: Prediction[]
}

// Structure image cache
const structureImageCache = new Map<string, string>();

export default function BinaryMixturePage() {
  const [smiles1, setSmiles1] = useState("")
  const [smiles2, setSmiles2] = useState("")
  const [tempC, setTempC] = useState("25")
  const [ratioStep, setRatioStep] = useState("0.1")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<PredictionResponse | null>(null)
  const [selectedSmiles, setSelectedSmiles] = useState<string | null>(null)
  const [structure1Image, setStructure1Image] = useState<string | null>(null)
  const [structure2Image, setStructure2Image] = useState<string | null>(null)
  const [structure1Loading, setStructure1Loading] = useState(false)
  const [structure2Loading, setStructure2Loading] = useState(false)

  // Fetch structure images when data changes
  useEffect(() => {
    if (data) {
      // Fetch structure 1
      const smiles1Canon = data.smiles_1_canonical;
      if (structureImageCache.has(smiles1Canon)) {
        setStructure1Image(structureImageCache.get(smiles1Canon) || null);
      } else {
        setStructure1Loading(true);
        fetch('/api/generate-structure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ smiles: smiles1Canon, size: 300 }),
        })
          .then(res => res.json())
          .then(result => {
            if (result.results?.success && result.results?.image_base64) {
              structureImageCache.set(smiles1Canon, result.results.image_base64);
              setStructure1Image(result.results.image_base64);
            }
          })
          .catch(() => {})
          .finally(() => setStructure1Loading(false));
      }

      // Fetch structure 2
      const smiles2Canon = data.smiles_2_canonical;
      if (structureImageCache.has(smiles2Canon)) {
        setStructure2Image(structureImageCache.get(smiles2Canon) || null);
      } else {
        setStructure2Loading(true);
        fetch('/api/generate-structure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ smiles: smiles2Canon, size: 300 }),
        })
          .then(res => res.json())
          .then(result => {
            if (result.results?.success && result.results?.image_base64) {
              structureImageCache.set(smiles2Canon, result.results.image_base64);
              setStructure2Image(result.results.image_base64);
            }
          })
          .catch(() => {})
          .finally(() => setStructure2Loading(false));
      }
    }
  }, [data])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError(null)
    setData(null)

    try {
      // Use Next.js API route to proxy to FastAPI backend
      const response = await fetch(`/api/predict/binary/single`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smiles_1: smiles1,
          smiles_2: smiles2,
          temp_C: parseFloat(tempC),
          ratio_step: parseFloat(ratioStep),
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.detail || "Prediction failed")
      }

      const result = await response.json()
      setData(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-accent/10 py-8 px-4 text-foreground">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <FlaskConical className="w-8 h-8 text-primary" />
            Binary Mixture Prediction
          </h1>
          <p className="text-muted-foreground mt-2">
            Predict CMC for binary surfactant mixtures across different ratio combinations
          </p>
        </div>

        {/* Input Form */}
        <Card className="mb-8 border-primary/10 shadow-lg shadow-primary/5">
          <CardHeader>
            <CardTitle>Input Parameters</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="smiles1">SMILES 1 (Surfactant 1)</Label>
                  <Input
                    id="smiles1"
                    placeholder="e.g., CCCCCCCCCCCCCCCC[N+](C)(C)C.[Br-]"
                    value={smiles1}
                    onChange={(e) => setSmiles1(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="smiles2">SMILES 2 (Surfactant 2)</Label>
                  <Input
                    id="smiles2"
                    placeholder="e.g., CCCCCCCCCCCCOCCOCCOCCOCCOCCOCCOCCOCCO"
                    value={smiles2}
                    onChange={(e) => setSmiles2(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tempC">Temperature (°C)</Label>
                  <Input
                    id="tempC"
                    type="number"
                    value={tempC}
                    onChange={(e) => setTempC(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ratioStep">Ratio Step</Label>
                  <Input
                    id="ratioStep"
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="0.5"
                    value={ratioStep}
                    onChange={(e) => setRatioStep(e.target.value)}
                    required
                  />
                </div>
              </div>

              <Button type="submit" disabled={isLoading} className="w-full md:w-auto">
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Predicting...
                  </>
                ) : (
                  "Predict CMC"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Error Display */}
        {error && (
          <div className="mb-8 rounded-lg border-2 border-destructive/20 bg-destructive/10 p-6 text-center">
            <p className="text-lg text-destructive">{error}</p>
          </div>
        )}

        {/* Results */}
        {data && (
          <>
            {/* Info Cards - Surfactant 1 and 2 with structures */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
              <Card className="border-primary/10 shadow-lg shadow-primary/5">
                <CardContent className="pt-6">
                  <p className="text-sm text-muted-foreground mb-2">Surfactant 1</p>
                  <p className="text-lg font-semibold capitalize mb-4">{data.surf_type_1}</p>
                  {structure1Loading ? (
                    <div className="flex items-center justify-center h-48 bg-muted/40 rounded-lg">
                      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : structure1Image ? (
                    <div
                      className="flex items-center justify-center bg-card rounded-lg p-2 cursor-pointer hover:bg-accent/60 transition-colors border border-border"
                      onClick={() => setSelectedSmiles(data.smiles_1_canonical)}
                    >
                      <img
                        src={`data:image/png;base64,${structure1Image}`}
                        alt="Surfactant 1 Structure"
                        className="max-w-full h-auto max-h-48"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-center h-48 bg-muted/60 rounded-lg">
                      <span className="text-xs text-muted-foreground">Structure unavailable</span>
                    </div>
                  )}
                </CardContent>
              </Card>
              <Card className="border-primary/10 shadow-lg shadow-primary/5">
                <CardContent className="pt-6">
                  <p className="text-sm text-muted-foreground mb-2">Surfactant 2</p>
                  <p className="text-lg font-semibold capitalize mb-4">{data.surf_type_2}</p>
                  {structure2Loading ? (
                    <div className="flex items-center justify-center h-48 bg-muted/40 rounded-lg">
                      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : structure2Image ? (
                    <div
                      className="flex items-center justify-center bg-card rounded-lg p-2 cursor-pointer hover:bg-accent/60 transition-colors border border-border"
                      onClick={() => setSelectedSmiles(data.smiles_2_canonical)}
                    >
                      <img
                        src={`data:image/png;base64,${structure2Image}`}
                        alt="Surfactant 2 Structure"
                        className="max-w-full h-auto max-h-48"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center justify-center h-48 bg-muted/60 rounded-lg">
                      <span className="text-xs text-muted-foreground">Structure unavailable</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Chart */}
            <Card className="mb-8 border-primary/10 shadow-lg shadow-primary/5">
              <CardHeader>
                <CardTitle>Predicted log₁₀(CMC) vs Ratio of Surfactant 1</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[400px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart
                      data={data.predictions}
                      margin={{ top: 20, right: 30, left: 20, bottom: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="ratio_1"
                        type="number"
                        domain={[0, 1]}
                        label={{
                          value: "Ratio of Surfactant 1",
                          position: "insideBottom",
                          offset: -10,
                        }}
                        tickFormatter={(value) => value.toFixed(1)}
                      />
                      <YAxis
                        dataKey="pred_log10_cmc_microM"
                        type="number"
                        label={{
                          value: `Predicted log₁₀(CMC/µM) at ${data.temp_C}°C`,
                          angle: -90,
                          position: "insideLeft",
                          style: { textAnchor: 'middle' }
                        }}
                        tickFormatter={(value) => value.toFixed(2)}
                      />
                      <Tooltip
                        formatter={(value) => [Number(value).toFixed(4), "log₁₀(CMC/µM)"]}
                        labelFormatter={(label) => `Ratio 1: ${label}`}
                      />
                      <Legend />
                      <Scatter
                        dataKey="pred_log10_cmc_microM"
                        name={`Predicted log₁₀(CMC/µM) at ${data.temp_C}°C`}
                        fill="var(--primary)"
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Data Table */}
            <Card className="border-primary/10 shadow-lg shadow-primary/5">
              <CardHeader>
                <CardTitle>Prediction Data</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-2 px-4">Ratio 1</th>
                        <th className="text-left py-2 px-4">Ratio 2</th>
                        <th className="text-left py-2 px-4">log₁₀(CMC/µM)</th>
                        <th className="text-left py-2 px-4">CMC (µM)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.predictions.map((pred, idx) => (
                        <tr key={idx} className="border-b border-border hover:bg-muted/40">
                          <td className="py-2 px-4">{pred.ratio_1.toFixed(2)}</td>
                          <td className="py-2 px-4">{pred.ratio_2.toFixed(2)}</td>
                          <td className="py-2 px-4">{pred.pred_log10_cmc_microM.toFixed(4)}</td>
                          <td className="py-2 px-4">{pred.pred_cmc_microM.toFixed(6)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {/* Structure Modal for enlarged view */}
        {selectedSmiles && (
          <StructureModal
            isOpen={!!selectedSmiles}
            onClose={() => setSelectedSmiles(null)}
            smiles={selectedSmiles}
          />
        )}
      </div>
    </div>
  )
}
