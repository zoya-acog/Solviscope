"use client"

import { useEffect, useState, Suspense, useCallback, memo } from "react"
import { useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2, Beaker, Copy, Check, Info, ChevronDown, PanelRightClose, FlaskConical, Sliders, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import StructureModal from "@/components/StructureModal"
import Header from "@/components/Header"

// Cache for structure images
const structureImageCache = new Map<string, string>();

interface CounterfactualVariant {
  smiles: string
  pred_log10_cmc_M: number
  change_description?: string  // Human-readable structural change description
  delta_y?: number
  tier?: string
  edit_description?: string
  direction?: string
  confidence_score?: number
  mol_weight?: number
  tanimoto_similarity?: number
  head_group_similarity?: number
  surfactant_class?: string
  net_charge?: number
}

interface CounterfactualData {
  reference: CounterfactualVariant
  lower_cmc: CounterfactualVariant[]
  higher_cmc: CounterfactualVariant[]
}

export default function CounterfactualsPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center space-y-4">
          <Loader2 className="w-16 h-16 animate-spin text-primary" />
          <p className="text-lg text-muted-foreground">Loading...</p>
        </div>
      </div>
    }>
      <CounterfactualsContent />
    </Suspense>
  )
}

function CounterfactualsContent() {
  const searchParams = useSearchParams()
  const smiles = searchParams.get('smiles')
  const tempC = searchParams.get('temp') || '25'
  const modelType = searchParams.get('model') || 'handcrafted' // Default to handcrafted

  const [isLoading, setIsLoading] = useState(true)
  const [data, setData] = useState<CounterfactualData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedSmiles, setSelectedSmiles] = useState<string | null>(null)
  const [selectedImageData, setSelectedImageData] = useState<string | null>(null)
  const [copiedSmiles, setCopiedSmiles] = useState<string | null>(null)
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true)

  // Share state
  const [linkCopied, setLinkCopied] = useState(false)

  // Comparison mode states
  const [isComparing, setIsComparing] = useState(false)
  const [selectedCompareCards, setSelectedCompareCards] = useState<string[]>([])
  const [showCompareView, setShowCompareView] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)

  const formatSurfactantClass = (value?: string) => {
    if (!value) return null

    const normalized = value.trim().toLowerCase()
    if (!normalized) return null

    return normalized.charAt(0).toUpperCase() + normalized.slice(1)
  }

  const mapCounterfactualVariant = (variant: any, fallbackDirection?: string): CounterfactualVariant => {
    const rawClass = variant.surfactant_class || variant.class

    return {
      smiles: variant.smiles,
      pred_log10_cmc_M: variant.pred_log10_cmc_M,
      delta_y: variant.delta_y,
      tier: variant.tier,
      edit_description: variant.edit_description,
      change_description: variant.change_description,
      direction: variant.direction || fallbackDirection,
      confidence_score: variant.confidence_score,
      mol_weight: variant.mol_weight,
      tanimoto_similarity: variant.tanimoto_similarity,
      head_group_similarity: variant.head_group_similarity,
      surfactant_class: typeof rawClass === 'string' ? rawClass.trim().toLowerCase() : undefined,
      net_charge: typeof variant.net_charge === 'number' ? variant.net_charge : undefined,
    }
  }

  const handleCopySmiles = useCallback(async (smilesText: string) => {
    try {
      await navigator.clipboard.writeText(smilesText)
      setCopiedSmiles(smilesText)
      setTimeout(() => setCopiedSmiles(null), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }, [])

  const handleImageClick = useCallback((smiles: string, imageData: string) => {
    setSelectedSmiles(smiles);
    setSelectedImageData(imageData);
  }, [])

  useEffect(() => {
    if (smiles) {
      setIsComparing(false)
      setSelectedCompareCards([])
      setShowCompareView(false)
      setCompareError(null)
      generateCounterfactuals()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smiles, tempC, modelType])

  const generateCounterfactuals = async (overrideSmiles?: string) => {
    const activeSmiles = overrideSmiles || smiles
    if (!activeSmiles) return
    setIsLoading(true)
    setError(null)

    try {
      // Send JSON request instead of CSV file
      const response = await fetch('/api/counterfactuals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          smiles: activeSmiles,
          temp_C: parseFloat(tempC) || 25.0,
          model_type: modelType,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to generate counterfactuals');
      }

      const responseData = await response.json();

      // Parse the response - backend now returns { reference, lower_cmc, higher_cmc }
      setData({
        reference: mapCounterfactualVariant(responseData.reference || {}, 'none'),
        lower_cmc: (responseData.lower_cmc || []).map((v: any) => mapCounterfactualVariant(v, 'lower')),
        higher_cmc: (responseData.higher_cmc || []).map((v: any) => mapCounterfactualVariant(v, 'higher')),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate counterfactuals")
    } finally {
      setIsLoading(false)
    }
  }

  const StructureImage = memo(function StructureImage({
    smiles,
    referenceSmiles,
    onImageClick,
  }: {
    smiles: string;
    referenceSmiles?: string | null;
    onImageClick: (imageData: string) => void;
  }) {
    const [imageData, setImageData] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState(false)

    useEffect(() => {
      const cacheKey = `${referenceSmiles || ""}::${smiles}`;
      // Check cache first
      const cached = structureImageCache.get(cacheKey);
      if (cached) {
        setImageData(cached);
        setIsLoading(false);
        return;
      }

      const fetchStructure = async () => {
        try {
          const response = await fetch('/api/generate-structure', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              smiles,
              size: 500,
              reference_smiles: referenceSmiles,
              align_to_reference: Boolean(referenceSmiles),
            }),
          })
          if (!response.ok) throw new Error('Failed')
          const data = await response.json()
          if (data.results.success && data.results.image_base64) {
            const imgData = data.results.image_base64;
            setImageData(imgData)
            // Cache the image data
            structureImageCache.set(cacheKey, imgData);
          } else {
            setError(true)
          }
        } catch {
          setError(true)
        } finally {
          setIsLoading(false)
        }
      }
      fetchStructure()
    }, [smiles, referenceSmiles])

    if (isLoading) {
      return (
        <div className="flex h-36 items-center justify-center rounded-lg bg-muted/40">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )
    }

    if (error || !imageData) {
      return (
        <div className="flex h-36 items-center justify-center rounded-lg bg-muted/60">
          <span className="text-xs text-muted-foreground">Invalid structure</span>
        </div>
      )
    }

    return (
      <div
        className="flex cursor-pointer items-center justify-center rounded-lg border border-border bg-card p-2 transition-colors hover:bg-accent/60"
        onClick={() => imageData && onImageClick(imageData)}
      >
        <img
          src={`data:image/png;base64,${imageData}`}
          alt="Structure"
          className="h-auto max-w-full"
        />
      </div>
    )
  }, (prevProps, nextProps) => {
    return prevProps.smiles === nextProps.smiles && prevProps.referenceSmiles === nextProps.referenceSmiles;
  })

  const VariantCard = memo(function VariantCard({
    variant,
    index,
    type,
    variantNumber,
    onImageClick,
    onCopySmiles,
    isCopied,
    isComparing,
    isSelectedCompare,
    onToggleCompare
  }: {
    variant: CounterfactualVariant;
    index: number;
    type: "original" | "lower" | "higher";
    variantNumber?: number;
    onImageClick: (smiles: string, imageData: string) => void;
    onCopySmiles: (smiles: string) => void;
    isCopied: boolean;
    isComparing?: boolean;
    isSelectedCompare?: boolean;
    onToggleCompare?: () => void;
  }) {
    const isOriginal = type === "original"
    const isLower = type === "lower"

    const badgeBg = isOriginal
      ? "bg-muted text-muted-foreground"
      : isLower
        ? "bg-primary/10 text-primary"
        : "bg-destructive/10 text-destructive"

    const dotColor = isOriginal ? "bg-muted-foreground/60" : isLower ? "bg-primary" : "bg-destructive"

    const themeColor = isOriginal ? "text-muted-foreground" : isLower ? "text-primary" : "text-destructive"
    const valueColor = isOriginal ? "text-foreground" : isLower ? "text-primary" : "text-destructive"
    const themeBg = isOriginal ? "bg-muted/40 border-border" : isLower ? "bg-primary/10 border-emerald-500/20" : "bg-destructive/10 border-rose-500/20"

    return (
      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="p-4">
          {/* Header */}
          <div className="mb-3 flex items-center gap-2">
            {isComparing && (
              <input
                type="checkbox"
                checked={isSelectedCompare}
                onChange={onToggleCompare}
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer accent-teal-600 mr-1"
              />
            )}
            <span className={`h-2 w-2 flex-shrink-0 rounded-full ${dotColor}`} />
            <span className="text-sm font-semibold text-foreground">
              {isOriginal ? "User Input" : `Variant ${variantNumber}`}
            </span>
            <span className={`ml-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badgeBg}`}>
              {isOriginal ? "Reference" : isLower ? "Lower CMC" : "Higher CMC"}
            </span>
          </div>

          {/* Body */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
            {/* Structure image */}
            <div className="w-full flex-shrink-0 lg:w-44">
              <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
                <StructureImage
                  smiles={variant.smiles}
                  referenceSmiles={data?.reference.smiles || null}
                  onImageClick={(imageData) => onImageClick(variant.smiles, imageData)}
                />
              </div>
            </div>

            {/* Right info */}
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                {/* logCMC Focus */}
                <div className={`flex-shrink-0 rounded-xl border p-3 ${themeBg}`}>
                  <p className={`mb-1 text-[10px] font-bold uppercase tracking-widest ${themeColor}`}>Predicted log₁₀(CMC/<span className="normal-case">μM</span>)</p>
                  <div className="flex items-baseline gap-2">
                    <span className={`text-2xl font-black leading-none ${valueColor}`}>
                      {(variant.pred_log10_cmc_M + 6).toFixed(2)}
                    </span>
                    {!isOriginal && variant.delta_y !== undefined && (
                      <span className={`text-xs font-bold ${themeColor} opacity-80`}>
                        {variant.delta_y > 0 ? "+" : ""}{variant.delta_y.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Structural change */}
                {!isOriginal && variant.change_description && (
                  <div className={`flex-1 rounded-lg p-3 text-xs flex items-center ${isLower ? "bg-primary/10 text-emerald-700 dark:text-emerald-300" : "bg-destructive/10 text-rose-700 dark:text-rose-300"}`}>
                    <p className="font-medium leading-relaxed">{variant.change_description}</p>
                  </div>
                )}
              </div>

              {/* SMILES */}
              <div className="rounded-lg bg-muted/40 p-2.5">
                <div className="flex items-start gap-2">
                  <p className="flex-1 break-all font-mono text-[11px] leading-relaxed text-muted-foreground">
                    {variant.smiles}
                  </p>
                  <button
                    onClick={() => onCopySmiles(variant.smiles)}
                    className="flex-shrink-0 rounded-md p-1.5 transition-colors hover:bg-muted"
                    title="Copy SMILES"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5 text-primary" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </button>
                </div>
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-2 sm:grid-cols-4">

                {!isOriginal && variant.confidence_score !== undefined && (
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Confidence</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      ~{Math.round(variant.confidence_score / 10) * 10}%
                    </p>
                  </div>
                )}

                {formatSurfactantClass(variant.surfactant_class) && (
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Class</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatSurfactantClass(variant.surfactant_class)}
                    </p>
                  </div>
                )}

                {variant.net_charge !== undefined && variant.net_charge !== null && (
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Charge</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">{variant.net_charge}</p>
                  </div>
                )}

                {variant.tanimoto_similarity !== undefined && variant.tanimoto_similarity !== null && (
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Tanimoto</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">{variant.tanimoto_similarity.toFixed(2)}</p>
                  </div>
                )}

                {variant.head_group_similarity !== undefined && variant.head_group_similarity !== null && (
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Head Group</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      {(Math.floor(variant.head_group_similarity * 100) / 100).toFixed(2)}
                    </p>
                  </div>
                )}

                {variant.mol_weight !== undefined && variant.mol_weight !== null && (
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">Mol. Weight</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">{variant.mol_weight.toFixed(2)} g/mol</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }, (prevProps, nextProps) => {
    return (
      prevProps.variant.smiles === nextProps.variant.smiles &&
      prevProps.variant.pred_log10_cmc_M === nextProps.variant.pred_log10_cmc_M &&
      prevProps.variant.mol_weight === nextProps.variant.mol_weight &&
      prevProps.variant.tanimoto_similarity === nextProps.variant.tanimoto_similarity &&
      prevProps.variant.head_group_similarity === nextProps.variant.head_group_similarity &&
      prevProps.type === nextProps.type &&
      prevProps.isCopied === nextProps.isCopied
    );
  })

  if (!smiles) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <p className="text-lg text-muted-foreground">No SMILES provided</p>
        </div>
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-accent/10">
      <Header alwaysVisible />
      <div className="mx-auto max-w-[1440px] px-4 py-8 pt-[92px] text-foreground">
        {/* Content Layout Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-6 items-stretch">
          {/* Left Column: Cards list */}
          <div className="flex-1 min-w-0 w-full space-y-4">
            {/* Title Header with Compare Actions */}
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
              <div className="flex items-baseline gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  Analogs
                </h1>
                <span className="text-sm font-medium text-muted-foreground">
                  ({modelType === 'transformer' ? 'MoLFormer' : 'Handcrafted'} Model)
                </span>
              </div>

              {/* Compare actions */}
              <div className="flex items-center gap-2">
                {/* Share button */}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(window.location.href);
                      setLinkCopied(true);
                      setTimeout(() => setLinkCopied(false), 2000);
                    } catch {
                      /* clipboard not available */
                    }
                  }}
                  title="Copy link to this page"
                  className="flex items-center gap-1.5 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-bold text-muted-foreground shadow-sm transition-all hover:bg-muted/70 hover:text-foreground"
                >
                  {linkCopied ? (
                    <><Check className="h-3.5 w-3.5 text-primary" /><span className="text-primary">Copied!</span></>
                  ) : (
                    <><Share2 className="h-3.5 w-3.5" /><span>Share</span></>
                  )}
                </button>
                {showCompareView ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCompareView(false);
                      setIsComparing(false);
                      setSelectedCompareCards([]);
                      setCompareError(null);
                    }}
                    className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-2 text-xs font-bold text-primary hover:bg-primary/20 shadow-sm transition-all"
                  >
                    Go Back
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!data}
                      onClick={() => {
                        if (isComparing) {
                          // Clicked "Done"
                          if (selectedCompareCards.length >= 2) {
                            setShowCompareView(true);
                            setCompareError(null);
                          } else {
                            setCompareError("Please select minimum 2 cards to compare");
                          }
                        } else {
                          // Clicked "Compare"
                          setIsComparing(true);
                          setSelectedCompareCards([data?.reference.smiles].filter(Boolean) as string[]);
                          setCompareError(null);
                        }
                      }}
                      className="rounded-lg border border-primary bg-primary text-primary-foreground px-4 py-2 text-xs font-bold shadow-sm transition-all hover:opacity-90 disabled:opacity-50"
                    >
                      {isComparing ? "Done" : "Compare"}
                    </button>
                    {isComparing && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsComparing(false);
                          setSelectedCompareCards([]);
                          setCompareError(null);
                        }}
                        className="rounded-lg border border-border bg-muted text-muted-foreground px-4 py-2 text-xs font-bold shadow-sm transition-all hover:bg-muted/70"
                      >
                        Cancel
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Compare Error Message Banner */}
            {compareError && (
              <div className="mb-4 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-center text-xs font-bold text-destructive flex items-center justify-between shadow-sm">
                <span className="flex-1">{compareError}</span>
                <button
                  type="button"
                  onClick={() => setCompareError(null)}
                  className="text-[10px] underline ml-2 hover:opacity-80 font-normal"
                >
                  Dismiss
                </button>
              </div>
            )}

            {isLoading && (
              <div className="flex flex-col items-center justify-center py-20 space-y-4">
                <Loader2 className="w-16 h-16 animate-spin text-primary" />
                <p className="text-lg text-muted-foreground">Generating analogs...</p>
                <p className="text-sm text-muted-foreground">This may take a moment</p>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-6 text-center">
                <p className="mb-4 text-lg text-destructive">{error}</p>
                <Button onClick={() => generateCounterfactuals()}>
                  Retry
                </Button>
              </div>
            )}

            {/* View Mode Switching: Cards vs Side-by-side Table */}
            {data && !isLoading && (
              showCompareView ? (
                (() => {
                  const ref = data.reference;

                  // Build selected columns
                  const compareColumns: Array<{
                    name: string
                    badge: string
                    badgeClass: string
                    smiles: string
                    pred_log10_cmc_M: number
                    mol_weight: number
                    tanimoto_similarity: number
                    head_group_similarity: number
                    confidence_score: number
                    change_description: string
                    isRef: boolean
                    type?: "lower" | "higher"
                  }> = [];

                  if (selectedCompareCards.includes(ref.smiles)) {
                    compareColumns.push({
                      name: "Original (User Input)",
                      badge: "Reference",
                      badgeClass: "bg-muted text-muted-foreground border-border",
                      smiles: ref.smiles,
                      pred_log10_cmc_M: ref.pred_log10_cmc_M,
                      mol_weight: ref.mol_weight || 296.56,
                      tanimoto_similarity: 1.00,
                      head_group_similarity: 1.00,
                      confidence_score: ref.confidence_score || 50,
                      change_description: "—",
                      isRef: true,
                    });
                  }

                  const variants = [
                    ...data.lower_cmc.map((v, i) => ({ variantNum: i + 1, type: "lower" as const, ...v })),
                    ...data.higher_cmc.map((v, i) => ({ variantNum: data.lower_cmc.length + i + 1, type: "higher" as const, ...v })),
                  ];

                  variants.forEach((v) => {
                    if (selectedCompareCards.includes(v.smiles)) {
                      compareColumns.push({
                        name: `Variant ${v.variantNum}`,
                        badge: v.type === "lower" ? "Lower CMC" : "Higher CMC",
                        badgeClass: v.type === "lower"
                          ? "bg-primary/10 text-primary border-primary/30"
                          : "bg-destructive/10 text-destructive border-destructive/30",
                        smiles: v.smiles,
                        pred_log10_cmc_M: v.pred_log10_cmc_M,
                        mol_weight: v.mol_weight || 296.56,
                        tanimoto_similarity: v.tanimoto_similarity || 0.57,
                        head_group_similarity: v.head_group_similarity || 1.00,
                        confidence_score: v.confidence_score || 50,
                        change_description: v.change_description || "—",
                        isRef: false,
                        type: v.type,
                      });
                    }
                  });

                  return (
                    <div className="w-full overflow-x-auto rounded-2xl border border-border bg-card shadow-lg">
                      <table className="w-full min-w-[800px] border-collapse text-left text-xs font-semibold leading-relaxed">
                        <thead>
                          <tr className="border-b border-border bg-muted/40">
                            <th className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground w-44">PROPERTY</th>
                            {compareColumns.map((col, idx) => (
                              <th key={idx} className="p-4 border-l border-border w-56">
                                <div className="space-y-1">
                                  <p className="text-sm font-extrabold text-foreground">{col.name}</p>
                                  <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold border ${col.badgeClass}`}>
                                    {col.badge}
                                  </span>
                                </div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {/* STRUCTURE */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">STRUCTURE</td>
                            {compareColumns.map((col, idx) => (
                              <td key={idx} className="p-4 border-l border-border">
                                <div className="w-44 bg-card rounded-lg overflow-hidden border border-border/50">
                                  <StructureImage
                                    smiles={col.smiles}
                                    referenceSmiles={!col.isRef ? ref.smiles : undefined}
                                    onImageClick={(imageData) => handleImageClick(col.smiles, imageData)}
                                  />
                                </div>
                              </td>
                            ))}
                          </tr>

                          {/* SMILES */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">SMILES</td>
                            {compareColumns.map((col, idx) => (
                              <td key={idx} className="p-4 border-l border-border">
                                <div className="rounded-lg bg-muted/30 p-2 flex items-center justify-between gap-2 border border-border/50 max-w-[220px]">
                                  <span className="font-mono text-[10px] text-muted-foreground truncate leading-normal">
                                    {col.smiles}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopySmiles(col.smiles)}
                                    className="p-1 hover:bg-muted rounded shrink-0"
                                  >
                                    {copiedSmiles === col.smiles ? (
                                      <Check className="h-3.5 w-3.5 text-primary" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                                    )}
                                  </button>
                                </div>
                              </td>
                            ))}
                          </tr>

                          {/* Section: PREDICTION RESULTS */}
                          <tr className="bg-muted/40 font-extrabold text-[10px] uppercase tracking-wider text-muted-foreground">
                            <td className="p-2.5 pl-4" colSpan={compareColumns.length + 1}>PREDICTION RESULTS</td>
                          </tr>

                          {/* LOG10(CMC) */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">LOG₁₀(CMC)</td>
                            {compareColumns.map((col, idx) => {
                              const isRed = !col.isRef && col.type === "higher";
                              const colorClass = isRed ? "text-destructive" : "text-primary";
                              return (
                                <td key={idx} className={`p-4 border-l border-border text-base font-extrabold ${colorClass}`}>
                                  {(col.pred_log10_cmc_M + 6).toFixed(2)}
                                </td>
                              );
                            })}
                          </tr>

                          {/* CMC (mM) */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">CMC (mM)</td>
                            {compareColumns.map((col, idx) => {
                              const cmcVal = Math.pow(10, col.pred_log10_cmc_M) * 1000;
                              return (
                                <td key={idx} className="p-4 border-l border-border text-sm font-bold text-foreground">
                                  {cmcVal.toFixed(5)}
                                </td>
                              );
                            })}
                          </tr>

                          {/* CONFIDENCE */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">CONFIDENCE</td>
                            {compareColumns.map((col, idx) => (
                              <td key={idx} className="p-4 border-l border-border text-sm font-bold text-foreground">
                                ~{Math.round(col.confidence_score / 10) * 10}%
                              </td>
                            ))}
                          </tr>

                          {/* TANIMOTO */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">TANIMOTO</td>
                            {compareColumns.map((col, idx) => (
                              <td key={idx} className="p-4 border-l border-border text-sm font-bold text-foreground">
                                {col.tanimoto_similarity.toFixed(2)}
                              </td>
                            ))}
                          </tr>

                          {/* HEAD GROUP */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">HEAD GROUP</td>
                            {compareColumns.map((col, idx) => (
                              <td key={idx} className="p-4 border-l border-border text-sm font-bold text-foreground">
                                {col.head_group_similarity.toFixed(2)}
                              </td>
                            ))}
                          </tr>

                          {/* MOL. WEIGHT */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">MOL. WEIGHT (g/mol)</td>
                            {compareColumns.map((col, idx) => (
                              <td key={idx} className="p-4 border-l border-border text-sm font-bold text-foreground">
                                {col.mol_weight.toFixed(2)}
                              </td>
                            ))}
                          </tr>

                          {/* Section: STRUCTURAL CHANGE */}
                          <tr className="bg-muted/40 font-extrabold text-[10px] uppercase tracking-wider text-muted-foreground">
                            <td className="p-2.5 pl-4" colSpan={compareColumns.length + 1}>STRUCTURAL CHANGE</td>
                          </tr>

                          {/* CHANGE VS ORIGINAL */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">CHANGE VS ORIGINAL</td>
                            {compareColumns.map((col, idx) => {
                              const isRed = !col.isRef && col.type === "higher";
                              const textClass = col.isRef ? "text-muted-foreground font-normal" : isRed ? "text-destructive font-bold" : "text-primary font-bold";
                              return (
                                <td key={idx} className={`p-4 border-l border-border text-xs ${textClass}`}>
                                  {col.change_description}
                                </td>
                              );
                            })}
                          </tr>

                          {/* Section: RELATIVE CHANGE */}
                          <tr className="bg-muted/40 font-extrabold text-[10px] uppercase tracking-wider text-muted-foreground">
                            <td className="p-2.5 pl-4" colSpan={compareColumns.length + 1}>RELATIVE CHANGE (vs Original)</td>
                          </tr>

                          {/* Δ LOG10(CMC) */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">Δ LOG₁₀(CMC)</td>
                            {compareColumns.map((col, idx) => {
                              if (col.isRef) return <td key={idx} className="p-4 border-l border-border text-sm font-normal text-muted-foreground">—</td>;
                              const diff = col.pred_log10_cmc_M - ref.pred_log10_cmc_M;
                              const isRed = col.type === "higher";
                              const colorClass = isRed ? "text-destructive" : "text-primary";
                              const sign = diff >= 0 ? "+" : "";
                              const typeLabel = isRed ? "Higher CMC" : "Lower CMC";
                              return (
                                <td key={idx} className={`p-4 border-l border-border text-sm font-bold ${colorClass}`}>
                                  {sign}{diff.toFixed(2)} ({typeLabel})
                                </td>
                              );
                            })}
                          </tr>

                          {/* Δ MOL. WEIGHT */}
                          <tr>
                            <td className="p-4 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground bg-muted/10">Δ MOL. WEIGHT</td>
                            {compareColumns.map((col, idx) => {
                              if (col.isRef) return <td key={idx} className="p-4 border-l border-border text-sm font-normal text-muted-foreground">—</td>;
                              const diffMw = col.mol_weight - (ref.mol_weight || 296.56);
                              const percent = (diffMw / (ref.mol_weight || 296.56)) * 100;
                              const sign = diffMw >= 0 ? "+" : "";
                              const colorClass = diffMw < 0 ? "text-destructive" : "text-primary";
                              return (
                                <td key={idx} className={`p-4 border-l border-border text-sm font-bold ${colorClass}`}>
                                  {sign}{diffMw.toFixed(2)} ({sign}{percent.toFixed(2)}%)
                                </td>
                              );
                            })}
                          </tr>

                        </tbody>
                      </table>
                    </div>
                  )
                })()
              ) : (
                <div className="space-y-4">
                  {isComparing && (
                    <div className="flex items-center gap-2 mb-1">
                      <button
                        type="button"
                        onClick={() => {
                          const allSmiles = [
                            data.reference.smiles,
                            ...data.lower_cmc.map(v => v.smiles),
                            ...data.higher_cmc.map(v => v.smiles),
                          ];
                          setSelectedCompareCards(allSmiles);
                          setCompareError(null);
                        }}
                        className="rounded-lg border border-border bg-background hover:bg-muted text-foreground px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-all"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCompareCards([]);
                          setCompareError(null);
                        }}
                        className="rounded-lg border border-border bg-background hover:bg-muted text-foreground px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-all"
                      >
                        Clear All
                      </button>
                    </div>
                  )}
                  {/* Original Card */}
                  <VariantCard
                    variant={data.reference}
                    index={0}
                    type="original"
                    onImageClick={handleImageClick}
                    onCopySmiles={handleCopySmiles}
                    isCopied={copiedSmiles === data.reference.smiles}
                    isComparing={isComparing}
                    isSelectedCompare={selectedCompareCards.includes(data.reference.smiles)}
                    onToggleCompare={() => {
                      setCompareError(null);
                      setSelectedCompareCards(prev =>
                        prev.includes(data.reference.smiles)
                          ? prev.filter(s => s !== data.reference.smiles)
                          : [...prev, data.reference.smiles]
                      );
                    }}
                  />

                  {/* All Variants in sequence */}
                  {data.lower_cmc.map((variant, idx) => (
                    <VariantCard
                      key={`lower-${idx}`}
                      variant={variant}
                      index={idx}
                      type="lower"
                      variantNumber={idx + 1}
                      onImageClick={handleImageClick}
                      onCopySmiles={handleCopySmiles}
                      isCopied={copiedSmiles === variant.smiles}
                      isComparing={isComparing}
                      isSelectedCompare={selectedCompareCards.includes(variant.smiles)}
                      onToggleCompare={() => {
                        setCompareError(null);
                        setSelectedCompareCards(prev =>
                          prev.includes(variant.smiles)
                            ? prev.filter(s => s !== variant.smiles)
                            : [...prev, variant.smiles]
                        );
                      }}
                    />
                  ))}
                  {data.higher_cmc.map((variant, idx) => (
                    <VariantCard
                      key={`higher-${idx}`}
                      variant={variant}
                      index={idx}
                      type="higher"
                      variantNumber={data.lower_cmc.length + idx + 1}
                      onImageClick={handleImageClick}
                      onCopySmiles={handleCopySmiles}
                      isCopied={copiedSmiles === variant.smiles}
                      isComparing={isComparing}
                      isSelectedCompare={selectedCompareCards.includes(variant.smiles)}
                      onToggleCompare={() => {
                        setCompareError(null);
                        setSelectedCompareCards(prev =>
                          prev.includes(variant.smiles)
                            ? prev.filter(s => s !== variant.smiles)
                            : [...prev, variant.smiles]
                        );
                      }}
                    />
                  ))}

                  {data.lower_cmc.length === 0 && data.higher_cmc.length === 0 && (
                    <div className="col-span-full py-12 text-center text-muted-foreground">
                      <p className="text-lg">No valid analog variants found.</p>
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          {/* Right Column: Collapsible Sidebar */}
          <div className={`transition-all duration-300 ease-in-out lg:sticky lg:top-[108px] lg:self-start ${isSidebarExpanded ? 'w-full lg:w-[480px] lg:h-fit' : 'w-full lg:w-[60px] h-[calc(100vh-140px)]'}`}>
            {isSidebarExpanded ? (
              <div className="relative rounded-xl border border-primary/10 bg-card p-6 shadow-lg shadow-primary/5">
                {/* Header with Close Button */}
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-5 w-5 text-primary" />
                    <h2 className="text-base font-bold text-foreground">About this model</h2>
                  </div>
                  <button
                    onClick={() => setIsSidebarExpanded(false)}
                    className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    title="Collapse sidebar"
                  >
                    <PanelRightClose className="h-5 w-5" />
                  </button>
                </div>

                {/* Description */}
                <div className="border-l-2 border-muted-foreground/20 pl-4 text-xs leading-relaxed text-muted-foreground mb-8">
                  Analog molecules are generated by systematically perturbing the original SMILES using{" "}
                  <a
                    href="https://ur-whitelab.github.io/exmol/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-primary underline underline-offset-2 hover:opacity-80 transition-opacity"
                  >
                    Exmol
                  </a>
                  , which explores nearby chemical space while enforcing chemical validity. The method prioritizes minimal, interpretable structural changes that lead to the desired shift in predicted CMC.
                </div>

                {/* How to Read the Results section */}
                <div className="mb-4 flex items-center gap-2">
                  <Sliders className="h-5 w-5 text-primary" />
                  <h2 className="text-base font-bold text-foreground">How to read the results</h2>
                </div>

                {/* Metric Guides */}
                <div className="space-y-4">
                  {/* Row 1 */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3 border-b border-border/50 pb-3 last:border-0 last:pb-0">
                    <div className="w-[140px] flex-shrink-0">
                      <span className="inline-block bg-primary/10 text-emerald-700 dark:text-primary border border-emerald-500/10 rounded px-2 py-0.5 text-[10px] font-semibold font-mono whitespace-nowrap">
                        log₁₀(CMC/μM)
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Model predicted base-10 logarithm of the Critical Micelle Concentration (in μM units).
                    </p>
                  </div>

                  {/* Row 2 */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3 border-b border-border/50 pb-3 last:border-0 last:pb-0">
                    <div className="w-[140px] flex-shrink-0">
                      <span className="inline-block bg-primary/10 text-emerald-700 dark:text-primary border border-emerald-500/10 rounded px-2 py-0.5 text-[10px] font-semibold font-mono whitespace-nowrap">
                        Confidence
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Higher scores mean predictions are more reliable; lower scores indicate greater uncertainty.
                    </p>
                  </div>

                  {/* Row 3 */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3 border-b border-border/50 pb-3 last:border-0 last:pb-0">
                    <div className="w-[140px] flex-shrink-0">
                      <span className="inline-block bg-primary/10 text-emerald-700 dark:text-primary border border-emerald-500/10 rounded px-2 py-0.5 text-[10px] font-semibold font-mono whitespace-nowrap">
                        Tanimoto Similarity
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Fingerprint-based similarity between the original molecule and the variant (0–1); higher values indicate closer structural resemblance.
                    </p>
                  </div>

                  {/* Row 4 */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3 border-b border-border/50 pb-3 last:border-0 last:pb-0">
                    <div className="w-[140px] flex-shrink-0">
                      <span className="inline-block bg-primary/10 text-emerald-700 dark:text-primary border border-emerald-500/10 rounded px-2 py-0.5 text-[10px] font-semibold font-mono whitespace-nowrap">
                        Head Group Similarity
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Tanimoto similarity computed on the hydrophilic head groups after removing the hydrophobic tail; higher values indicate functional group preservation.
                    </p>
                  </div>

                  {/* Row 5 */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3 border-b border-border/50 pb-3 last:border-0 last:pb-0">
                    <div className="w-[140px] flex-shrink-0">
                      <span className="inline-block bg-primary/10 text-emerald-700 dark:text-primary border border-emerald-500/10 rounded px-2 py-0.5 text-[10px] font-semibold font-mono whitespace-nowrap">
                        Molecular Weight (g/mol)
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Molecular weight of the sample or generated analog variant.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full w-full flex-col items-center rounded-xl border border-primary/10 bg-card py-6 px-2 shadow-lg shadow-primary/5">
                <button
                  onClick={() => setIsSidebarExpanded(true)}
                  className="rounded-lg p-2 text-muted-foreground transition-all duration-200 hover:bg-muted hover:text-foreground"
                  title="Expand sidebar"
                >
                  <Info className="h-6 w-6" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Structure Modal */}
      {selectedSmiles && (
        <StructureModal
          isOpen={!!selectedSmiles}
          onClose={() => {
            setSelectedSmiles(null);
            setSelectedImageData(null);
          }}
          smiles={selectedSmiles}
          imageData={selectedImageData}
        />
      )}
    </main>
  )
}
