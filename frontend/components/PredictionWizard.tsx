"use client";

import { useState, useRef, useEffect, memo, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight, ChevronLeft, ChevronDown, CheckCircle2, UploadCloud, Info, Plus, Minus, Loader2, Copy, Check, Download } from "lucide-react";
import { PredictionResultsLoader } from "./PredictionResultsLoader";
import { MultiSelectDropdown } from "./MultiSelectDropdown";
import type { PredictionResult } from "./ResultsTable";
import StructureModal from "./StructureModal";
import dynamic from 'next/dynamic';

import JsmeEditor from "./JsmeEditor";

export const PURE_SOLVENTS = [
  { id: "hexane", label: "n-hexane", smiles: "CCCCCC" },
  { id: "dioxane", label: "1,4-dioxane", smiles: "C1COCCO1" },
  { id: "toluene", label: "Toluene", smiles: "Cc1ccccc1" },
  { id: "butyl_acetate", label: "n-butyl acetate", smiles: "CCCCOC(=O)C" },
  { id: "ethyl_acetate", label: "Ethyl Acetate", smiles: "CCOC(=O)C" },
  { id: "methyl_acetate", label: "Methyl acetate", smiles: "COC(=O)C" },
  { id: "thf", label: "THF", smiles: "C1CCOC1" },
  { id: "pentanol", label: "n-pentanol", smiles: "CCCCCO" },
  { id: "sec_butanol", label: "sec-butanol", smiles: "CCC(C)O" },
  { id: "butanol", label: "n-butanol", smiles: "CCCCO" },
  { id: "isobutanol", label: "Isobutanol", smiles: "CC(C)CO" },
  { id: "isopropanol", label: "Isopropanol", smiles: "CC(C)O" },
  { id: "butanone", label: "2-butanone", smiles: "CCC(=O)C" },
  { id: "propanol", label: "n-propanol", smiles: "CCCO" },
  { id: "acetone", label: "Acetone", smiles: "CC(=O)C" },
  { id: "ethanol", label: "Ethanol", smiles: "CCO" },
  { id: "methanol", label: "Methanol", smiles: "CO" },
  { id: "dmf", label: "DMF", smiles: "CN(C)C=O" },
  { id: "acetonitrile", label: "Acetonitrile", smiles: "CC#N" },
  { id: "water", label: "Water", smiles: "O" },
];

export const SOLVENTS = [
  ...PURE_SOLVENTS,
  { id: "heptane", label: "Heptane", smiles: "CCCCCCC" },
  { id: "isopropyl_acetate", label: "Isopropyl Acetate", smiles: "CC(C)OC(=O)C" },
  { id: "dmso", label: "DMSO", smiles: "CS(=O)C" },
];

const SOLVENT_PAIRS = [
  { id: "ethanol_water", label: "Ethanol / Water", s1: "CCO", s2: "O" },
  { id: "ethyl_acetate_heptane", label: "Ethyl Acetate / Heptane", s1: "CC(=O)OCC", s2: "CCCCCCC" },
  { id: "isopropyl_acetate_heptane", label: "Isopropyl Acetate / Heptane", s1: "CC(C)OC(=O)C", s2: "CCCCCCC" },
  { id: "acetone_water", label: "Acetone / Water", s1: "CC(=O)C", s2: "O" },
  { id: "thf_heptane", label: "THF / Heptane", s1: "C1CCOC1", s2: "CCCCCCC" },
  { id: "dmso_ethanol", label: "DMSO / Ethanol", s1: "CS(=O)C", s2: "CCO" },
  { id: "custom", label: "Custom (Enter SMILES manually)", s1: "", s2: "" }
];

/* ── Step definitions ── */
const STEPS = [
  { id: 1, label: "Solute", sub: "Define solute & mixture type" },
  { id: 2, label: "Solvent", sub: "Upload your solvents" },
  { id: 3, label: "Validate", sub: "Review and validate input" },
  { id: 4, label: "Rank", sub: "Explore ranked solvent systems" },
];

/* ── Mixture options ── */
const MIXTURES = [
  { value: "pure", label: "Pure", desc: "Single component only" },
  { value: "binary", label: "Binary Mixture", desc: "Mixture of two components" },
  { value: "unified", label: "Unified", desc: "Simultaneous analysis of pure components and multi-component mixtures" },
];

/* ── Model options ── */
const MODELS = [
  { value: "transformer", label: "Model A (Recommended)", desc: "Transformer-based foundational model" },
  { value: "handcrafted", label: "Model B", desc: "1D, 2D and 3D cheminformatics features-based model" },
];

interface UnifiedComponent {
  id: string;
  smiles: string;
  ratio: string;
}

interface ParsedCsvRow {
  formulationId: string;
  mixtureId?: string;
  pairId?: string;
  smiles: string[];
  temp_C: string;
  ratios: string[];
}

interface ValidatedRow {
  formulationId: string;
  mixtureId?: string;
  pairId?: string;
  smilesList: string[];
  temp_C: string;
  ratios: string[];
  validity: "Valid" | "Invalid" | "Validating";
}

interface CounterfactualVariant {
  smiles: string;
  pred_log10_cmc_M: number;
  change_description?: string;
  delta_y?: number;
  direction?: string;
  confidence_score?: number;
  mol_weight?: number;
  tanimoto_similarity?: number;
  head_group_similarity?: number;
}

interface CounterfactualData {
  reference: CounterfactualVariant;
  lower_cmc: CounterfactualVariant[];
  higher_cmc: CounterfactualVariant[];
}

// Structure cache for quick drawing
const structureImageCache = new Map<string, string>();

/* ─── Step indicator ─────────────────────────────────────── */
function StepBar({ current, onStepClick }: { current: number; onStepClick?: (step: number) => void }) {
  return (
    <div className="flex items-start border-b border-primary/10 bg-card/95 px-8 py-5 shadow-sm">
      {STEPS.map((step, idx) => {
        const done = step.id < current;
        const active = step.id === current;
        const clickable = onStepClick && step.id < current;
        return (
          <div
            key={step.id}
            className={`flex flex-1 flex-col items-center relative ${clickable ? "cursor-pointer hover:opacity-80 transition-opacity" : ""}`}
            onClick={() => { if (clickable) onStepClick(step.id); }}
          >
            {/* Connector line */}
            {idx > 0 && (
              <div className="absolute left-0 top-4 h-px w-1/2 border-t-2 border-dashed border-border -translate-x-0" />
            )}
            {idx < STEPS.length - 1 && (
              <div className="absolute right-0 top-4 h-px w-1/2 border-t-2 border-dashed border-border" />
            )}

            {/* Circle */}
            <div
              className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold transition-colors
                ${active ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
                  : done ? "bg-accent text-accent-foreground"
                    : "border-2 border-border bg-background text-muted-foreground"}`}
            >
              {step.id}
            </div>

            {/* Label */}
            <div className="mt-2 text-center">
              <p className={`flex items-center justify-center gap-1 text-xs font-semibold
                ${active ? "text-foreground" : "text-muted-foreground"}`}>
                <CheckCircle2 className="h-3 w-3 opacity-50" />
                {step.label}
              </p>
              <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{step.sub}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ─── Structure Drawing Helper Component ─────────────────── */
const StructureImage = memo(function StructureImage({
  smiles,
  referenceSmiles,
  className,
}: {
  smiles: string;
  referenceSmiles?: string | null;
  className?: string;
}) {
  const [imageData, setImageData] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  const defaultClasses = "flex items-center justify-center rounded-lg border border-border bg-card p-1.5 h-28";
  const containerClasses = className || defaultClasses;

  useEffect(() => {
    const cacheKey = `${referenceSmiles || ""}::${smiles}`;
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
            size: 400,
            reference_smiles: referenceSmiles,
            align_to_reference: Boolean(referenceSmiles),
          }),
        });
        if (!response.ok) throw new Error('Failed');
        const data = await response.json();
        if (data.results.success) {
          let imgSrc = "";
          if (data.results.svg) {
            imgSrc = `data:image/svg+xml;utf8,${encodeURIComponent(data.results.svg)}`;
          } else if (data.results.image_base64) {
            imgSrc = `data:image/png;base64,${data.results.image_base64}`;
          }
          setImageData(imgSrc);
          structureImageCache.set(cacheKey, imgSrc);
        } else {
          setError(true);
        }
      } catch {
        setError(true);
      } finally {
        setIsLoading(false);
      }
    };
    fetchStructure();
  }, [smiles, referenceSmiles]);

  if (isLoading) {
    return (
      <div className={containerClasses}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !imageData) {
    return (
      <div className={containerClasses}>
        <span className="text-[10px] text-muted-foreground">Invalid</span>
      </div>
    );
  }

  return (
    <div className={containerClasses}>
      <img
        src={imageData}
        alt="Structure representation"
        className="max-h-full max-w-full object-contain"
      />
    </div>
  );
});

/* ─── Main wizard ────────────────────────────────────────── */
export default function PredictionWizard() {
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState("pure");
  const [modelType, setModelType] = useState("transformer");

  const [inputType, setInputType] = useState<"default" | "csv" | "custom" | "single">("default");
  const [solventSystem, setSolventSystem] = useState<"pure" | "binary">("binary");

  // Custom Input State
  const [soluteSmiles, setSoluteSmiles] = useState("");
  const [activeInputMode, setActiveInputMode] = useState<"manual" | "drawn" | null>(null);
  const [soluteName, setSoluteName] = useState("");
  const [solventPairId, setSolventPairId] = useState("ethyl_acetate_heptane");
  const [solvent1Smiles, setSolvent1Smiles] = useState<string[]>([]);
  const [solvent2Smiles, setSolvent2Smiles] = useState<string[]>([]);
  const [comp1, setComp1] = useState("");
  const [temperature, setTemperature] = useState("");

  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isSampleLoaded, setIsSampleLoaded] = useState(false);
  const [previewRows, setPreviewRows] = useState<ParsedCsvRow[]>([]);

  // Dummy variables to prevent existing code from breaking
  const [singleSMILES1, setSingleSMILES1] = useState("");
  const [singleSMILES2, setSingleSMILES2] = useState("");
  const [singleTemp, setSingleTemp] = useState("25");
  const [unifiedComponents, setUnifiedComponents] = useState([{ id: '1', smiles: '', ratio: '1.0' }]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Step 3 Validation State
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const [pageSize, setPageSize] = useState(6);
  const [currentPage, setCurrentPage] = useState(1);

  // Inline Analogs (Step 5 detail view) State
  const [activeAnalogsInput, setActiveAnalogsInput] = useState<{ smiles: string; temp: number } | null>(null);
  const [analogsData, setAnalogsData] = useState<CounterfactualData | null>(null);
  const [isAnalogsLoading, setIsAnalogsLoading] = useState(false);
  const [analogsError, setAnalogsError] = useState<string | null>(null);
  const [copiedSmiles, setCopiedSmiles] = useState<string | null>(null);
  const [predictionResults, setPredictionResults] = useState<PredictionResult[]>([]);

  // Compare Analogs States
  const [isComparing, setIsComparing] = useState(false);
  const [selectedCompareCards, setSelectedCompareCards] = useState<string[]>([]);
  const [showCompareView, setShowCompareView] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [modalSmiles, setModalSmiles] = useState<string | null>(null);

  const searchParams = useSearchParams();

  useEffect(() => {
    const urlMethod = searchParams?.get('method');
    if (urlMethod) {
      setMethod(urlMethod);
      setModelType(searchParams?.get('model') || 'handcrafted');
      setInputType('single');
      setSingleSMILES1(searchParams?.get('smiles1') || '');
      setSingleSMILES2(searchParams?.get('smiles2') || '');
      setSingleTemp(searchParams?.get('temp') || '25');
      const comps = searchParams?.get('components');
      if (comps) {
        try {
          const parsed = JSON.parse(decodeURIComponent(comps));
          if (Array.isArray(parsed) && parsed.length > 0) {
            setUnifiedComponents(parsed);
          }
        } catch (e) { }
      }
      setStep(3);
    }
  }, [searchParams]);

  const clearPredictionState = () => {
    setPredictionResults([]);
    setActiveAnalogsInput(null);
    setAnalogsData(null);
  };

  const handleMethodSelect = (value: string) => {
    setMethod(value);
    clearPredictionState();
    setUploadedFile(null);
    setIsSampleLoaded(false);
    setPreviewRows([]);
    setValidatedRows([]);
    setSingleSMILES1("");
    setSingleSMILES2("");
    setSingleTemp("25");
    setUnifiedComponents([{ id: '1', smiles: '', ratio: '1.0' }]);
  };

  const handleModelTypeSelect = (value: string) => {
    setModelType(value);
    clearPredictionState();
  };

  useEffect(() => {
    // Reset compare states whenever activeAnalogsInput changes
    setIsComparing(false);
    setSelectedCompareCards([]);
    setShowCompareView(false);
    setCompareError(null);
  }, [activeAnalogsInput]);

  /* ── CSV Parsing Helpers ── */
  const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, "");

  const parseCsvLine = (line: string) => {
    const values: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }
      if (char === "," && !inQuotes) {
        values.push(current);
        current = "";
        continue;
      }
      current += char;
    }
    values.push(current);
    return values.map((val) => val.trim());
  };

  const parseFullCsv = async (file: File, currentMethod: string): Promise<ParsedCsvRow[]> => {
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) return [];

    const headers = parseCsvLine(lines[0]);
    // The new format: SMILES_0,SMILES_1,SMILES_2,comp_1,comp_2,solute_comp,"Temperature, K",Solute_name,Solvent1,Solvent2,EXP_solubility_mg_mL
    const sm0Idx = headers.findIndex((h) => h.toLowerCase() === "smiles_0");
    const sm1Idx = headers.findIndex((h) => h.toLowerCase() === "smiles_1");
    const sm2Idx = headers.findIndex((h) => h.toLowerCase() === "smiles_2");

    const comp1Idx = headers.findIndex((h) => h.toLowerCase() === "comp_1");
    const comp2Idx = headers.findIndex((h) => h.toLowerCase() === "comp_2");
    const tempIdx = headers.findIndex((h) => h.toLowerCase().includes("temperature") || h.toLowerCase().includes("temp"));

    return lines.slice(1).map((line, i) => {
      const cols = parseCsvLine(line);
      const get = (idx: number) => (idx >= 0 ? (cols[idx] ?? "").replace(/^"|"$/g, "").trim() : "");

      const s0 = get(sm0Idx);
      const s1 = get(sm1Idx);
      const s2 = get(sm2Idx);

      const smiles = [s0, s1, s2].filter(Boolean);

      const c1 = get(comp1Idx);
      const c2 = get(comp2Idx);
      const ratios = ["1.0"]; // solute fraction
      if (c1) ratios.push(c1);
      if (c2) ratios.push(c2);

      return {
        formulationId: String(i + 1),
        smiles,
        temp_C: get(tempIdx) || "298.15",
        ratios,
      };
    });
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setUploadedFile(file);
    setIsSampleLoaded(false);
    clearPredictionState();
    if (file) {
      const rows = await parseFullCsv(file, method);
      setPreviewRows(rows);
    } else {
      setPreviewRows([]);
    }
  };

  const loadSampleFile = async (filePath: string) => {
    try {
      const response = await fetch(filePath);
      if (response.ok) {
        const csvContent = await response.text();
        const fileName = filePath.split('/').pop() || 'sample.csv';
        const file = new File([csvContent], fileName, { type: 'text/csv' });
        setUploadedFile(file);
        setIsSampleLoaded(true);
        clearPredictionState();
        const rows = await parseFullCsv(file, method);
        setPreviewRows(rows);
      } else {
        alert(`Sample file not found. Please ensure ${filePath} is in public directory.`);
      }
    } catch {
      alert('Error loading sample file.');
    }
  };

  const handleTrySample = () => {
    loadSampleFile('/input.csv');
  };

  const handleDownloadSampleCsv = () => {
    const link = document.createElement('a');
    link.href = '/input.csv';
    link.download = 'input.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleTrySampleSingle = () => {
    clearPredictionState();
  };

  /* ── Dynamic Unified component management ── */
  const addUnifiedComponent = () => {
    if (unifiedComponents.length >= 5) return;
    const newId = String(unifiedComponents.length + 1);
    setUnifiedComponents(prev => [...prev, { id: newId, smiles: '', ratio: '0.0' }]);
  };

  const removeUnifiedComponent = (id: string) => {
    if (unifiedComponents.length <= 1) return;
    setUnifiedComponents(prev => prev.filter(c => c.id !== id));
  };

  /* ── Step 2 RDKit Validation Trigger ── */
  useEffect(() => {
    if (step !== 2) return;

    let rowsToValidate: ValidatedRow[] = [];

    if (inputType === "csv") {
      rowsToValidate = previewRows.map((r) => ({
        formulationId: r.formulationId,
        mixtureId: r.mixtureId,
        pairId: r.pairId,
        smilesList: r.smiles,
        temp_C: r.temp_C || "298.15",
        ratios: r.ratios,
        validity: "Validating" as const,
      }));
    } else if (inputType === "custom") {
      const rows = [];
      let counter = 1;

      if (solventSystem === "pure") {
        if (singleSMILES1.trim() !== "") {
          rows.push({
            formulationId: `Pure-01`,
            smilesList: [soluteSmiles, singleSMILES1.trim()],
            temp_C: temperature || "298.15",
            ratios: ["1.0", "1.0"],
            validity: "Validating" as const,
          });
        }
      } else {
        if (solventSystem === "binary") {
          const c1 = parseFloat(comp1);
          const c2 = (1.0 - c1).toFixed(4);
          const c1Str = c1.toFixed(4);

          for (let i = 0; i < solvent1Smiles.length; i++) {
            for (let j = i + 1; j < solvent1Smiles.length; j++) {
              const s1 = solvent1Smiles[i];
              const s2 = solvent1Smiles[j];
              rows.push({
                formulationId: `Custom-${String(counter++).padStart(2, '0')}`,
                smilesList: [soluteSmiles, s1, s2],
                temp_C: temperature || "298.15",
                ratios: ["1.0", c1Str, String(c2)],
                validity: "Validating" as const,
              });
            }
          }
        }
      }
      rowsToValidate = rows;
    } else {
      // Default Matrix Sweep Mode
      rowsToValidate = [{
        formulationId: "Sweep-01",
        smilesList: [soluteSmiles].filter(Boolean),
        temp_C: "298.15",
        ratios: ["1.0"],
        validity: "Validating",
      }];
    }

    setValidatedRows(rowsToValidate);
    setIsValidating(true);
    setCurrentPage(1);

    const allSmiles = Array.from(new Set(rowsToValidate.flatMap((r) => r.smilesList)));
    if (allSmiles.length === 0) {
      setIsValidating(false);
      return;
    }

    // Call FastAPI batch SMILES validation endpoint
    fetch("/api/validate-smiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smiles_list: allSmiles }),
    })
      .then((res) => res.json())
      .then((data) => {
        const results = data.results || {};
        setValidatedRows((prev) =>
          prev.map((r) => {
            const allValid = r.smilesList.every((smi) => results[smi] === true);
            return {
              ...r,
              validity: allValid ? "Valid" : "Invalid",
            };
          })
        );
      })
      .catch(() => {
        setValidatedRows((prev) =>
          prev.map((r) => ({ ...r, validity: "Invalid" }))
        );
      })
      .finally(() => {
        setIsValidating(false);
      });
  }, [step, inputType, previewRows, soluteSmiles, solvent1Smiles, solvent2Smiles, comp1, temperature]);

  /* ── RDKit Analogs Generator Fetcher Effect ── */
  useEffect(() => {
    if (!activeAnalogsInput) return;

    setIsAnalogsLoading(true);
    setAnalogsError(null);
    setAnalogsData(null);

    // Counterfactuals API not available - show not supported message
    setAnalogsError("Analogs generation is not available in this deployment.");
    setIsAnalogsLoading(false);
  }, [activeAnalogsInput, modelType]);

  const handleCopySmiles = useCallback(async (smilesText: string) => {
    try {
      await navigator.clipboard.writeText(smilesText);
      setCopiedSmiles(smilesText);
      setTimeout(() => setCopiedSmiles(null), 2000);
    } catch {
      // ignore
    }
  }, []);

  const handleExportAnalogs = () => {
    if (!analogsData) return;
    const all = [
      { name: "Reference (User Input)", ...analogsData.reference },
      ...analogsData.lower_cmc.map((x, i) => ({ name: `Variant ${i + 1} (Lower)`, ...x })),
      ...analogsData.higher_cmc.map((x, i) => ({ name: `Variant ${analogsData.lower_cmc.length + i + 1} (Higher)`, ...x })),
    ];
    const csvContent = "data:text/csv;charset=utf-8,"
      + ["Name,SMILES,Log10_CMC,Tanimoto,HeadGroup,MolWeight,Description"]
        .concat(all.map(x => `"${x.name}","${x.smiles}",${(x.pred_log10_cmc_M + 6).toFixed(2)},${x.tanimoto_similarity?.toFixed(2) || ""},${x.head_group_similarity?.toFixed(2) || ""},${x.mol_weight?.toFixed(2) || ""},"${x.change_description || ""}"`))
        .join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `analogs_${activeAnalogsInput?.smiles.slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  /* ─── Render Analogs View Inline ─── */
  if (activeAnalogsInput !== null) {
    return (
      <div className="flex h-full flex-col overflow-auto bg-accent/20">
        <StepBar current={4} onStepClick={(s) => { setActiveAnalogsInput(null); setAnalogsData(null); setStep(s); }} />

        <div className="mx-auto w-full max-w-5xl px-6 py-8 space-y-6">
          {/* Breadcrumb back */}
          <button
            onClick={() => {
              setActiveAnalogsInput(null);
              setAnalogsData(null);
            }}
            className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to results
          </button>

          {/* Section Header */}
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-foreground tracking-tight">Analogs</h2>
              <p className="text-xs text-muted-foreground font-medium">Explore AI generated analogs for selected formulation.</p>
            </div>

            {/* Compare and Export Actions */}
            <div className="flex items-center gap-2">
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
                  Card view
                </button>
              ) : (
                <button
                  type="button"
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
                      setSelectedCompareCards([analogsData?.reference.smiles].filter(Boolean) as string[]);
                      setCompareError(null);
                    }
                  }}
                  className="rounded-lg border border-primary bg-primary text-primary-foreground px-4 py-2 text-xs font-bold shadow-sm transition-all hover:opacity-90"
                >
                  {isComparing ? "Done" : "Compare"}
                </button>
              )}
              <button
                type="button"
                disabled={!analogsData}
                onClick={handleExportAnalogs}
                className="rounded-lg bg-secondary hover:bg-muted px-4 py-2 text-xs font-bold text-secondary-foreground disabled:opacity-40 transition-all shadow-sm"
              >
                Export Analogs
              </button>
            </div>
          </div>

          {/* Compare Error Message Banner */}
          {compareError && (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-center text-xs font-bold text-destructive flex items-center justify-between shadow-sm">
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

          {/* Loader */}
          {isAnalogsLoading && (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <p className="text-sm font-semibold text-muted-foreground">Generating analog variants...</p>
              <p className="text-[11px] text-muted-foreground">This explores near chemical space using Exmol</p>
            </div>
          )}

          {/* Error */}
          {analogsError && (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center">
              <p className="text-sm font-semibold text-destructive mb-3">{analogsError}</p>
              <button
                type="button"
                onClick={() => setActiveAnalogsInput({ ...activeAnalogsInput })}
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground"
              >
                Retry Generation
              </button>
            </div>
          )}

          {/* View Mode Switching: Cards vs Side-by-side Table */}
          {analogsData && !isAnalogsLoading && (
            showCompareView ? (
              (() => {
                const ref = analogsData.reference;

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
                  confidence: string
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
                    confidence: "~50%",
                    change_description: "—",
                    isRef: true,
                  });
                }

                const variants = [
                  ...analogsData.lower_cmc.map((v, i) => ({ variantNum: i + 1, type: "lower" as const, ...v })),
                  ...analogsData.higher_cmc.map((v, i) => ({ variantNum: analogsData.lower_cmc.length + i + 1, type: "higher" as const, ...v })),
                ];

                variants.forEach((v) => {
                  if (selectedCompareCards.includes(v.smiles)) {
                    compareColumns.push({
                      name: `Variant ${v.variantNum}`,
                      badge: v.type === "lower" ? "Lower" : "Higher",
                      badgeClass: v.type === "lower"
                        ? "bg-primary/10 text-primary border-primary/30"
                        : "bg-destructive/10 text-destructive border-destructive/30",
                      smiles: v.smiles,
                      pred_log10_cmc_M: v.pred_log10_cmc_M,
                      mol_weight: v.mol_weight || 296.56,
                      tanimoto_similarity: v.tanimoto_similarity || 0.57,
                      head_group_similarity: v.head_group_similarity || 1.00,
                      confidence: "~50%",
                      change_description: v.change_description || "—",
                      isRef: false,
                      type: v.type,
                    });
                  }
                });

                return (
                  <div className="w-full overflow-x-auto rounded-2xl border border-border bg-card shadow-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-primary/10 bg-accent/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          <th className="px-4 py-3.5 w-16">ID</th>
                          <th className="px-4 py-3.5">Solute</th>
                          <th className="px-4 py-3.5 w-24">Structure</th>
                          <th className="px-4 py-3.5">Solvents</th>
                          <th className="px-4 py-3.5 w-48">Structures</th>
                          <th className="px-4 py-3.5 w-20">Temp</th>
                          <th className="px-4 py-3.5 w-24">Validity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-sm">
                        {compareColumns.map((col) => (
                          <tr key={col.name} className="hover:bg-accent/40 transition-colors">
                            <td className="px-4 py-4 font-mono font-medium text-foreground">
                              {col.name}
                            </td>

                            {/* Solute (Text) */}
                            <td className="px-4 py-4">
                              <div className="text-xs">
                                <span className="font-semibold text-primary underline break-all inline-block max-w-[200px]">
                                  {col.smiles}
                                </span>
                              </div>
                            </td>

                            {/* Solute Structure */}
                            <td className="px-4 py-4">
                              <div className="w-16 h-16 bg-white border border-border rounded-md overflow-hidden flex items-center justify-center p-1 cursor-pointer hover:border-primary hover:shadow-sm transition-all" onClick={() => setModalSmiles(col.smiles)}>
                                <StructureImage smiles={col.smiles} />
                              </div>
                            </td>

                            {/* Info */}
                            <td className="px-4 py-4">
                              <div className="text-xs space-y-1">
                                <span className="text-muted-foreground">Tanimoto: {col.tanimoto_similarity?.toFixed(2)}</span>
                                <br />
                                <span className="text-muted-foreground">Score: {col.pred_log10_cmc_M?.toFixed(3)}</span>
                              </div>
                            </td>

                            {/* Description */}
                            <td className="px-4 py-4">
                              <span className="text-xs text-muted-foreground">{col.change_description}</span>
                            </td>

                            <td className="px-4 py-4 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                              —
                            </td>

                            <td className="px-4 py-4">
                              <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold border shadow-sm ${col.badgeClass}`}>
                                {col.badge}
                              </span>
                            </td>
                          </tr>
                        ))}

                        {validatedRows.length === 0 && (
                          <tr>
                            <td colSpan={7} className="text-center py-8 text-xs text-muted-foreground">
                              No rows available. Please define a ternary system in Step 1.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )
              })()
            ) : (
              <div className="space-y-4">
                {/* 1. Reference Card */}
                {(() => {
                  const ref = analogsData.reference;
                  return (
                    <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
                      <div className="flex items-center gap-2">
                        {isComparing && (
                          <input
                            type="checkbox"
                            checked={selectedCompareCards.includes(ref.smiles)}
                            onChange={() => {
                              setCompareError(null);
                              setSelectedCompareCards(prev =>
                                prev.includes(ref.smiles)
                                  ? prev.filter(s => s !== ref.smiles)
                                  : [...prev, ref.smiles]
                              );
                            }}
                            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer accent-teal-600 mr-1"
                          />
                        )}
                        <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/60" />
                        <span className="text-sm font-bold text-foreground">User Input</span>
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground border border-border">
                          Reference
                        </span>
                      </div>

                      <div className="flex flex-col md:flex-row gap-5 items-start">
                        {/* Left structure */}
                        <div className="w-full md:w-44 flex-shrink-0">
                          <StructureImage smiles={ref.smiles} />
                        </div>

                        {/* Right stats */}
                        <div className="flex-1 w-full space-y-3">
                          <div className="flex flex-wrap gap-x-8 gap-y-4 border-b border-border pb-3.5">
                            <div>
                              <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Prediction</p>
                              <p className="text-xl font-extrabold text-foreground">
                                {ref.pred_log10_cmc_M.toFixed(2)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Confidence</p>
                              <p className="text-sm font-bold text-foreground mt-1">~50%</p>
                            </div>
                            <div>
                              <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Tanimoto</p>
                              <p className="text-sm font-bold text-foreground mt-1">0.57</p>
                            </div>
                            <div>
                              <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Head Group</p>
                              <p className="text-sm font-bold text-foreground mt-1">1.00</p>
                            </div>
                            <div>
                              <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Mol Weight</p>
                              <p className="text-sm font-bold text-foreground mt-1">
                                {ref.mol_weight ? `${ref.mol_weight.toFixed(2)} g/mol` : "296.56 g/mol"}
                              </p>
                            </div>
                          </div>

                          {/* SMILES box */}
                          <div className="rounded-lg bg-muted/30 p-2.5 flex items-center justify-between gap-3 border border-border/50">
                            <span className="font-mono text-xs text-muted-foreground break-all leading-normal">
                              {ref.smiles}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopySmiles(ref.smiles)}
                              className="p-1 hover:bg-muted rounded shrink-0"
                            >
                              {copiedSmiles === ref.smiles ? (
                                <Check className="h-4 w-4 text-primary" />
                              ) : (
                                <Copy className="h-4 w-4 text-muted-foreground" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 2. Variant Cards */}
                {(() => {
                  const variants = [
                    ...analogsData.lower_cmc.map((v, i) => ({ variantNum: i + 1, type: "lower" as const, ...v })),
                    ...analogsData.higher_cmc.map((v, i) => ({ variantNum: analogsData.lower_cmc.length + i + 1, type: "higher" as const, ...v })),
                  ];

                  return variants.map((v) => {
                    const isLower = v.type === "lower";
                    const badgeColor = isLower
                      ? "bg-primary/10 text-primary border-primary/30"
                      : "bg-destructive/10 text-destructive border-destructive/30";

                    const dotColor = isLower ? "bg-primary" : "bg-destructive";
                    const valColor = isLower ? "text-primary" : "text-destructive";

                    return (
                      <div key={`v-${v.variantNum}`} className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
                        <div className="flex items-center gap-2">
                          {isComparing && (
                            <input
                              type="checkbox"
                              checked={selectedCompareCards.includes(v.smiles)}
                              onChange={() => {
                                setCompareError(null);
                                setSelectedCompareCards(prev =>
                                  prev.includes(v.smiles)
                                    ? prev.filter(s => s !== v.smiles)
                                    : [...prev, v.smiles]
                                );
                              }}
                              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer accent-teal-600 mr-1"
                            />
                          )}
                          <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
                          <span className="text-sm font-bold text-foreground">Variant {v.variantNum}</span>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${badgeColor}`}>
                            {isLower ? "Lower" : "Higher"}
                          </span>
                        </div>

                        <div className="flex flex-col md:flex-row gap-5 items-start">
                          {/* Left structure */}
                          <div className="w-full md:w-44 flex-shrink-0">
                            <StructureImage smiles={v.smiles} referenceSmiles={analogsData.reference.smiles} />
                          </div>

                          {/* Right stats */}
                          <div className="flex-1 w-full space-y-3">
                            <div className="flex flex-wrap gap-x-8 gap-y-4 border-b border-border pb-3.5">
                              <div>
                                <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Prediction</p>
                                <p className={`text-xl font-extrabold ${valColor}`}>
                                  {v.pred_log10_cmc_M.toFixed(2)}
                                </p>
                              </div>
                              <div>
                                <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Confidence</p>
                                <p className="text-sm font-bold text-foreground mt-1">~50%</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Tanimoto</p>
                                <p className="text-sm font-bold text-foreground mt-1">0.57</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Head Group</p>
                                <p className="text-sm font-bold text-foreground mt-1">1.00</p>
                              </div>
                              <div>
                                <p className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground mb-1">Mol Weight</p>
                                <p className="text-sm font-bold text-foreground mt-1">
                                  {v.mol_weight ? `${v.mol_weight.toFixed(2)} g/mol` : "296.56 g/mol"}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-col md:flex-row gap-3">
                              {/* Structural change box */}
                              {v.change_description && (
                                <div className="rounded-lg bg-muted/40 p-2.5 border border-border flex-1 flex flex-col justify-center">
                                  <span className="text-[9px] font-bold text-muted-foreground uppercase mb-0.5">Structural Change</span>
                                  <span className="text-xs font-semibold text-foreground">
                                    {v.change_description}
                                  </span>
                                </div>
                              )}

                              {/* SMILES box */}
                              <div className="rounded-lg bg-muted/30 p-2.5 flex items-center justify-between gap-3 border border-border/50 flex-[2]">
                                <div className="flex flex-col">
                                  <span className="text-[9px] font-bold text-muted-foreground uppercase mb-0.5">SMILES</span>
                                  <span className="font-mono text-[11px] text-muted-foreground break-all leading-normal">
                                    {v.smiles}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopySmiles(v.smiles)}
                                  className="p-1 hover:bg-muted rounded shrink-0 self-center"
                                >
                                  {copiedSmiles === v.smiles ? (
                                    <Check className="h-4 w-4 text-primary" />
                                  ) : (
                                    <Copy className="h-4 w-4 text-muted-foreground" />
                                  )}
                                </button>
                              </div>
                            </div>

                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )
          )}

          {/* Structure Modal for View Details */}
          <StructureModal
            isOpen={modalSmiles !== null}
            onClose={() => setModalSmiles(null)}
            smiles={modalSmiles || ""}
          />

        </div>
      </div>
    );
  }

  /* ── Step 1: Solute Setup ── */
  if (step === 1) {
    return (
      <div className="flex h-full flex-col overflow-auto bg-accent/20">
        <StepBar current={1} onStepClick={setStep} />
        <div className="mx-auto w-full max-w-5xl px-6 py-4 space-y-6">
          <div className="space-y-1">
            <h2 className="text-2xl font-extrabold tracking-tight text-foreground">Solute Setup</h2>
            <p className="text-sm font-medium text-muted-foreground">
              Define your solute and choose your solvent system.
            </p>
          </div>

          <div className="flex flex-col gap-8 max-w-2xl mx-auto mt-6">

            {/* Top: SMILES Input */}
            <div className={`flex flex-col space-y-3 transition-all ${activeInputMode === "drawn" ? "opacity-40 pointer-events-none blur-[1px]" : ""}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">Enter SMILES String</h3>
                {activeInputMode === "manual" && soluteSmiles ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSoluteSmiles("");
                      setActiveInputMode(null);
                    }}
                    className="text-[11px] font-bold text-destructive hover:text-destructive/80 transition-colors uppercase tracking-wider"
                  >
                    Clear Input
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSoluteSmiles("CC(=O)Nc1ccc(O)cc1");
                      setActiveInputMode("manual");
                    }}
                    className="text-[11px] font-bold text-primary hover:text-primary/80 transition-colors uppercase tracking-wider"
                  >
                    Try Sample
                  </button>
                )}
              </div>
              <input
                type="text"
                value={activeInputMode === "drawn" ? "" : soluteSmiles}
                onChange={(e) => {
                  setSoluteSmiles(e.target.value);
                  if (e.target.value) setActiveInputMode("manual");
                  else setActiveInputMode(null);
                }}
                disabled={activeInputMode === "drawn"}
                placeholder="e.g. CC(=O)Nc1ccc(O)cc1"
                className="w-full rounded-xl border border-border/80 bg-card px-4 py-3 text-sm focus:border-primary/60 focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm font-mono placeholder:font-sans"
              />
            </div>

            {/* Divider */}
            <div className="relative flex items-center py-2">
              <div className="flex-grow border-t border-border/60"></div>
              <span className="shrink-0 mx-4 text-[10px] font-extrabold text-muted-foreground uppercase bg-accent/40 px-3 py-1 rounded-full border border-border/50 shadow-sm tracking-widest">
                OR
              </span>
              <div className="flex-grow border-t border-border/60"></div>
            </div>

            {/* Bottom: JSME Editor */}
            <div className={`flex flex-col space-y-3 transition-all ${activeInputMode === "manual" ? "opacity-40 pointer-events-none blur-[1px]" : ""}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">Draw Molecular Structure</h3>
                {activeInputMode === "drawn" && soluteSmiles ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSoluteSmiles("");
                      setActiveInputMode(null);
                    }}
                    className="text-[11px] font-bold text-destructive hover:text-destructive/80 transition-colors uppercase tracking-wider"
                  >
                    Clear Structure
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSoluteSmiles("CC(=O)Nc1ccc(O)cc1");
                      setActiveInputMode("drawn");
                    }}
                    className="text-[11px] font-bold text-primary hover:text-primary/80 transition-colors uppercase tracking-wider"
                  >
                    Try Sample
                  </button>
                )}
              </div>
              <div className="bg-white border border-border/80 rounded-xl overflow-hidden p-1.5 shadow-sm min-h-[300px] flex">
                <JsmeEditor
                  height="300px"
                  width="100%"
                  onChange={(smiles) => {
                    setSoluteSmiles(smiles);
                    if (smiles) setActiveInputMode("drawn");
                    else setActiveInputMode(null);
                  }}
                  smiles={activeInputMode === "manual" ? "" : soluteSmiles}
                />
              </div>
            </div>
          </div>


          <div className="flex items-center justify-end pt-2 pb-4">
            <button
              type="button"
              disabled={soluteSmiles.trim() === ""}
              onClick={() => setStep(2)}
              className="flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next Step
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }


  /* ── Step 2: Input Method ── */
  if (step === 2) {

    return (
      <div className="flex h-full flex-col overflow-auto bg-accent/20">
        <StepBar current={2} onStepClick={setStep} />

        <div className="mx-auto w-full max-w-4xl px-6 py-4 space-y-3">
          <div className="rounded-xl border border-primary/10 bg-card p-6 shadow-lg shadow-primary/5 space-y-6">
            
            {/* Solvent System Selection */}
            <div className="space-y-3 border-b border-border pb-6">
              <h3 className="text-sm font-bold text-foreground">Select Solvent system</h3>
              <div className="flex bg-background border border-foreground/60 rounded-lg w-fit overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setSolventSystem("pure");
                    if (inputType === "csv") setInputType("default");
                  }}
                  className={`px-12 py-2 text-sm font-bold transition-all border-r border-foreground/60 ${solventSystem === "pure"
                    ? "bg-accent text-foreground"
                    : "bg-background text-foreground hover:bg-accent/50"
                    }`}
                >
                  pure
                </button>
                <button
                  type="button"
                  onClick={() => setSolventSystem("binary")}
                  className={`px-12 py-2 text-sm font-bold transition-all ${solventSystem === "binary"
                    ? "bg-accent text-foreground"
                    : "bg-background text-foreground hover:bg-accent/50"
                    }`}
                >
                  binary
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">Compound Input</h2>
                <p className="text-xs text-muted-foreground mt-1">Enter your compound to predict the rank {solventSystem === 'pure' ? 'pure' : 'binary'} solvent systems.</p>
              </div>

              {/* SEGMENTED TAB TOGGLE */}
              <div className="flex items-center justify-between">
                <div className="flex w-fit rounded-lg bg-accent/40 p-1 border border-primary/10">
                  <button
                    type="button"
                    onClick={() => setInputType("default")}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all
                      ${inputType === "default"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"}`}
                  >
                    Default Input
                  </button>
                  {solventSystem === "binary" && (
                    <button
                      type="button"
                      onClick={() => setInputType("csv")}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all
                        ${inputType === "csv"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"}`}
                    >
                      Input CSV
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInputType("custom")}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all
                      ${inputType === "custom"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"}`}
                  >
                    Custom Input
                  </button>
                </div>
                {inputType === "default" && (
                  <div className="flex shrink-0">
                    {soluteSmiles !== "" ? (
                      <button
                        type="button"
                        onClick={() => { setSoluteSmiles(""); setSoluteName(""); setIsSampleLoaded(false); }}
                        className="rounded-lg border border-destructive/20 bg-background px-4 py-1.5 text-xs font-bold text-destructive hover:bg-destructive/5 transition-colors"
                      >
                        Clear Input
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setSoluteSmiles("CC(=O)Nc1ccc(O)cc1"); setSoluteName("Paracetamol"); setIsSampleLoaded(true); }}
                        className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        Try Sample
                      </button>
                    )}
                  </div>
                )}
                {inputType === "csv" && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadSampleCsv}
                      className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-4 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-accent/60 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Sample
                    </button>
                    {isSampleLoaded || uploadedFile ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedFile(null);
                          setIsSampleLoaded(false);
                          setPreviewRows([]);
                          clearPredictionState();
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="rounded-lg border border-destructive/20 bg-background px-4 py-1.5 text-xs font-bold text-destructive hover:bg-destructive/5 transition-colors"
                      >
                        Clear Sample
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleTrySample}
                        className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        Try Sample
                      </button>
                    )}
                  </div>
                )}
                {inputType === "custom" && solventSystem === "binary" && (
                  <div className="flex shrink-0">
                    {soluteSmiles !== "" || solvent1Smiles.length > 0 || solvent2Smiles.length > 0 || temperature !== "" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSoluteSmiles("");
                          setSoluteName("");
                          setSolvent1Smiles([]);
                          setSolvent2Smiles([]);
                          setComp1("");
                          setTemperature("");
                        }}
                        className="rounded-lg border border-destructive/20 bg-background px-4 py-1.5 text-xs font-bold text-destructive hover:bg-destructive/5 transition-colors"
                      >
                        Clear Input
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSoluteSmiles("Cc1ccc(cc1)S(=O)(=O)N");
                          setSoluteName("Sample Compound");
                          setSolvent1Smiles(["CC(=O)OCC", "CCCCCCC"]);
                          setSolvent2Smiles([]);
                          setComp1("0.6");
                          setTemperature("310.0");
                        }}
                        className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        Try Sample
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Try Sample (Only for Pure Custom) */}
              {inputType === "custom" && solventSystem === "pure" && (
                <div className="flex items-center justify-end">
                  <div className="flex shrink-0">
                    {singleSMILES1 !== "" || temperature !== "" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSingleSMILES1("");
                          setTemperature("");
                        }}
                        className="rounded-lg border border-destructive/20 bg-background px-4 py-1.5 text-xs font-bold text-destructive hover:bg-destructive/5 transition-colors"
                      >
                        Clear Sample
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSingleSMILES1("CCO");
                          setTemperature("298.15");
                        }}
                        className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition-colors"
                      >
                        Try Sample
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── DEFAULT INPUT VIEW (Matrix Sweep) ── */}
            {inputType === "default" && (
              <div className="space-y-4 border border-primary/10 rounded-xl p-5 bg-accent/20">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                </div>

                <details className="group border border-border rounded-lg bg-background overflow-hidden">
                  <summary className="flex items-center justify-between cursor-pointer px-4 py-3 text-sm font-semibold text-foreground hover:bg-accent/50 transition-colors">
                    View Default {solventSystem === 'pure' ? 'Solvents' : 'Solvent-Antisolvent Pairs'}
                    <span className="transition-transform duration-200 group-open:rotate-180">
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    </span>
                  </summary>
                  <div className="border-t border-border">
                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {solventSystem === 'pure' ? (
                        PURE_SOLVENTS.map((s, idx) => (
                          <div key={idx} className="flex items-center justify-between p-2 rounded-md bg-accent/40 border border-border">
                            <span className="text-xs font-medium text-foreground">{s.label}</span>
                            <span className="text-[10px] text-muted-foreground font-mono bg-background px-1.5 py-0.5 rounded">{s.smiles}</span>
                          </div>
                        ))
                      ) : (
                        SOLVENT_PAIRS.filter(p => p.id !== "custom").map((pair, idx) => {
                          const [s1, s2] = pair.label.split(' / ');
                          return (
                            <div key={idx} className="flex flex-col gap-1.5 p-2 rounded-md bg-accent/40 border border-border">
                              <span className="text-xs font-medium text-foreground">{pair.label}</span>
                              <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono">
                                <span className="bg-background px-1.5 py-0.5 rounded">{pair.s1}</span>
                                <span>+</span>
                                <span className="bg-background px-1.5 py-0.5 rounded">{pair.s2}</span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </details>
              </div>
            )}

            {/* ── CSV INPUT VIEW ── */}
            {inputType === "csv" && solventSystem === "binary" && (
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`group relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-all
                  ${uploadedFile || isSampleLoaded
                    ? "border-primary/40 bg-primary/5"
                    : "border-border hover:border-primary/40 hover:bg-primary/5"}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleFileInputChange}
                />
                {uploadedFile || isSampleLoaded ? (
                  <>
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                      <CheckCircle2 className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {uploadedFile?.name ?? "input.csv"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {previewRows.length} row{previewRows.length !== 1 ? "s" : ""} loaded · click to replace
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent border border-border group-hover:border-primary/30 transition-colors">
                      <UploadCloud className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Click to upload or drag &amp; drop
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">CSV files only</p>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ── CUSTOM (MANUAL) INPUT VIEW ── */}
            {solventSystem === "pure" && (
              <div className="space-y-4 border border-primary/10 rounded-xl p-5 bg-accent/20">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Solvent SMILES <span className="text-destructive">*</span></label>
                    <input
                      type="text"
                      value={singleSMILES1}
                      onChange={(e) => setSingleSMILES1(e.target.value)}
                      placeholder="e.g. CCO"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Temperature (K) <span className="text-destructive">*</span></label>
                    <input
                      type="number"
                      step="0.1"
                      value={temperature}
                      onChange={(e) => setTemperature(e.target.value)}
                      placeholder="e.g. 298.15"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              </div>
            )}

            {inputType === "custom" && solventSystem === "binary" && (
              <div className="space-y-4 border border-primary/10 rounded-xl p-5 bg-accent/20">
                <div className="grid grid-cols-1 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Solvents (Multi-select) <span className="text-destructive">*</span></label>
                    <MultiSelectDropdown
                      options={SOLVENTS.map(s => ({ label: s.label, value: s.smiles }))}
                      selectedValues={solvent1Smiles}
                      onChange={setSolvent1Smiles}
                      placeholder="Select 2 or more solvents..."
                    />
                    <p className="text-[10px] text-muted-foreground">Select multiple solvents to evaluate all unique binary pairs.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Comp 1 (Solvent 1 Fraction) <span className="text-destructive">*</span></label>
                    <input
                      type="text"
                      value={comp1}
                      onChange={(e) => setComp1(e.target.value)}
                      placeholder="e.g. 0.5"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors"
                    />
                    <p className="text-[10px] text-muted-foreground">Fraction of Solvent 1 in the mixture.</p>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-foreground">Temperature (K) <span className="text-destructive">*</span></label>
                    <input
                      type="number"
                      step="0.1"
                      value={temperature}
                      onChange={(e) => setTemperature(e.target.value)}
                      placeholder="e.g. 298.15"
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Wizard Controls */}
          <div className="flex items-center justify-end pt-2 pb-4">
            <button
              type="button"
              disabled={
                solventSystem === "pure"
                  ? inputType === "custom"
                    ? (singleSMILES1.trim() === "" || temperature.trim() === "")
                    : (soluteSmiles.trim() === "")
                  : inputType === "csv"
                    ? (!uploadedFile && !isSampleLoaded)
                    : inputType === "custom"
                      ? (solvent1Smiles.length < 2 || comp1.trim() === "" || temperature.trim() === "")
                      : false
              }
              onClick={() => setStep(3)}
              className="flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Validate
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

        </div>
      </div>
    );
  }

  /* ── Step 3: Validate ── */
  if (step === 3) {
    const totalResults = validatedRows.length;
    const validCount = validatedRows.filter(r => r.validity === "Valid").length;
    const invalidCount = validatedRows.filter(r => r.validity === "Invalid").length;
    const totalPages = Math.ceil(totalResults / pageSize) || 1;
    const startIndex = (currentPage - 1) * pageSize;
    const paginatedRows = validatedRows.slice(startIndex, startIndex + pageSize);

    const renderComponentsList = (row: ValidatedRow) => {
      if (row.smilesList.length === 0) return <span className="text-muted-foreground text-xs">No SMILES</span>;
      return (
        <div className="flex flex-col gap-1 py-1">
          {row.smilesList.map((smi, idx) => {
            const ratio = row.ratios[idx] || "1.0";
            return (
              <div key={idx} className="text-xs flex items-center gap-1.5">
                <span className="font-semibold text-primary underline break-all max-w-[400px] inline-block">
                  {smi}
                </span>
                <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded font-mono">
                  x = {ratio}
                </span>
              </div>
            );
          })}
        </div>
      );
    };

    return (
      <div className="flex h-full flex-col overflow-auto bg-accent/20">
        <StepBar current={3} onStepClick={setStep} />

        <div className="mx-auto w-full max-w-6xl px-6 py-8 space-y-6">

          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-foreground">Validate Input</h2>
              <p className="text-sm text-muted-foreground">
                Review the SMILES structures and validity below before proceeding.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-muted/50 text-xs font-semibold uppercase text-muted-foreground">
                  <tr>
                    {inputType === "default" && solventSystem === "binary" ? (
                      <>
                        <th className="px-6 py-3.5 w-32">Job ID</th>
                        <th className="px-6 py-3.5">Solute</th>
                        <th className="px-6 py-3.5 w-48">Solute Structure</th>
                        <th className="px-6 py-3.5">Solvent Matrix</th>
                        <th className="px-6 py-3.5 w-32">Temp</th>
                        <th className="px-6 py-3.5 w-32">Validity</th>
                      </>
                    ) : (
                      <>
                        {method === "binary" ? (
                          <th className="px-6 py-3.5 w-32">Mixture ID</th>
                        ) : method === "unified" ? (
                          <th className="px-6 py-3.5 w-32">Mixture IDs</th>
                        ) : (
                          <th className="px-6 py-3.5 w-32">ID</th>
                        )}
                        <th className="px-6 py-3.5">Solute</th>
                        <th className="px-6 py-3.5 w-24">Solute Structure</th>
                        <th className="px-6 py-3.5">Solvents & Mole Fractions</th>
                        <th className="px-6 py-3.5 w-48">Solvent Structures</th>
                        <th className="px-6 py-3.5 w-32">Temp</th>
                        <th className="px-6 py-3.5 w-32">Validity</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {paginatedRows.map((row) => (
                    <tr key={row.formulationId} className="hover:bg-accent/40 transition-colors">
                      {inputType === "default" ? (
                        <>
                          <td className="px-6 py-4 font-mono font-medium text-foreground">
                            Sweep-01
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              {soluteName && <span className="font-bold text-sm text-foreground">{soluteName}</span>}
                              <span className="text-xs font-semibold text-primary underline break-all inline-block max-w-[200px]">
                                {row.smilesList[0]}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <div
                              className="w-24 h-24 flex-shrink-0 bg-white border border-border rounded-md overflow-hidden flex items-center justify-center p-0.5 cursor-pointer hover:border-primary hover:shadow-sm transition-all"
                              onClick={() => setModalSmiles(row.smilesList[0])}
                            >
                              <StructureImage smiles={row.smilesList[0]} className="w-full h-full flex items-center justify-center" />
                            </div>
                          </td>
                          <td className="px-6 py-4" colSpan={2}>
                            <div className="flex flex-col gap-3 max-h-[320px] overflow-y-auto pr-2 border border-border/50 rounded-lg p-2 bg-accent/10">
                              {solventSystem === 'pure' ? (
                                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                                  {PURE_SOLVENTS.map((s, idx) => (
                                    <div key={idx} className="flex flex-col gap-2 p-2.5 border border-border rounded-md bg-background shadow-sm hover:border-primary/30 transition-colors">
                                      <div className="flex items-center justify-between gap-3">
                                        <div className="flex flex-col items-center gap-1.5 w-full">
                                          <span className="text-xs font-bold text-foreground text-center truncate w-full" title={s.label}>{s.label}</span>
                                          <div
                                            className="w-16 h-16 bg-white border border-border rounded-md flex items-center justify-center p-0.5 cursor-pointer hover:border-primary transition-colors"
                                            onClick={() => setModalSmiles(s.smiles)}
                                          >
                                            <StructureImage smiles={s.smiles} className="w-full h-full flex items-center justify-center" />
                                          </div>
                                          <span className="text-[9px] font-mono text-muted-foreground text-center break-all w-full leading-tight" title={s.smiles}>{s.smiles}</span>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                SOLVENT_PAIRS.filter(p => p.id !== "custom").map((pair, idx) => {
                                  const [s1Name, s2Name] = pair.label.split(' / ');
                                  return (
                                    <div key={idx} className="flex flex-col gap-2 p-2.5 border border-border rounded-md bg-background shadow-sm hover:border-primary/30 transition-colors">
                                      <div className="flex items-center justify-center gap-3">
                                        <div className="flex flex-col items-center gap-1.5 w-[110px]">
                                          <span className="text-xs font-bold text-foreground text-center truncate w-full" title={s1Name}>{s1Name}</span>
                                          <div
                                            className="w-20 h-20 bg-white border border-border rounded-md flex items-center justify-center p-0.5 cursor-pointer hover:border-primary transition-colors"
                                            onClick={() => setModalSmiles(pair.s1)}
                                          >
                                            <StructureImage smiles={pair.s1} className="w-full h-full flex items-center justify-center" />
                                          </div>
                                          <span className="text-[9px] font-mono text-muted-foreground text-center break-all w-full leading-tight" title={pair.s1}>{pair.s1}</span>
                                        </div>
                                        <Plus className="h-4 w-4 text-muted-foreground shrink-0" />
                                        <div className="flex flex-col items-center gap-1.5 w-[110px]">
                                          <span className="text-xs font-bold text-foreground text-center truncate w-full" title={s2Name}>{s2Name}</span>
                                          <div
                                            className="w-20 h-20 bg-white border border-border rounded-md flex items-center justify-center p-0.5 cursor-pointer hover:border-primary transition-colors"
                                            onClick={() => setModalSmiles(pair.s2)}
                                          >
                                            <StructureImage smiles={pair.s2} className="w-full h-full flex items-center justify-center" />
                                          </div>
                                          <span className="text-[9px] font-mono text-muted-foreground text-center break-all w-full leading-tight" title={pair.s2}>{pair.s2}</span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                            298.15 K
                          </td>
                          <td className="px-6 py-4">
                            {row.validity === "Validating" ? (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground font-medium">
                                <Loader2 className="h-3 w-3 animate-spin text-primary" />
                                Validating
                              </span>
                            ) : row.validity === "Valid" ? (
                              <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary border border-primary/30 shadow-sm">
                                Valid
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive border border-destructive/30 shadow-sm">
                                Invalid
                              </span>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          {method === "binary" ? (
                            <td className="px-6 py-4 font-mono font-medium text-foreground">
                              {row.pairId && row.mixtureId ? `${row.pairId}${row.mixtureId}` : row.formulationId}
                            </td>
                          ) : (
                            <td className="px-6 py-4 font-mono font-medium text-foreground">
                              {row.formulationId}
                            </td>
                          )}

                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1">
                              {row.smilesList[0] ? (
                                <span className="text-xs font-semibold text-primary underline break-all inline-block max-w-[200px]">
                                  {row.smilesList[0]}
                                </span>
                              ) : <span className="text-muted-foreground text-xs italic">N/A</span>}
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            {row.smilesList[0] ? (
                              <div
                                className="w-20 h-20 flex-shrink-0 bg-white border border-border rounded-md overflow-hidden flex items-center justify-center p-0.5 cursor-pointer hover:border-primary hover:shadow-sm transition-all"
                                onClick={() => setModalSmiles(row.smilesList[0])}
                              >
                                <StructureImage smiles={row.smilesList[0]} className="w-full h-full flex items-center justify-center" />
                              </div>
                            ) : null}
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex flex-col gap-1 py-1">
                              {row.smilesList.slice(1).map((smi, idx) => {
                                const ratio = row.ratios[idx + 1] || "1.0";
                                return (
                                  <div key={idx} className="text-xs flex items-center gap-1.5">
                                    <span className="font-semibold text-primary underline break-all max-w-[250px] inline-block">
                                      {smi}
                                    </span>
                                    <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded font-mono">
                                      x = {ratio}
                                    </span>
                                  </div>
                                );
                              })}
                              {row.smilesList.length <= 1 && <span className="text-muted-foreground text-xs italic">No solvents</span>}
                            </div>
                          </td>

                          <td className="px-6 py-4">
                            <div className="flex gap-2 overflow-x-auto items-center">
                              {row.smilesList.slice(1).map((smi, idx) => (
                                <div
                                  key={idx}
                                  className="w-16 h-16 flex-shrink-0 bg-white border border-border rounded-md overflow-hidden flex items-center justify-center p-0.5 cursor-pointer hover:border-primary hover:shadow-sm transition-all"
                                  onClick={() => setModalSmiles(smi)}
                                >
                                  <StructureImage smiles={smi} className="w-full h-full flex items-center justify-center" />
                                </div>
                              ))}
                              {row.smilesList.length <= 1 && <span className="text-muted-foreground text-xs italic">N/A</span>}
                            </div>
                          </td>

                          <td className="px-6 py-4 text-xs font-semibold text-muted-foreground whitespace-nowrap">
                            {row.temp_C} °C
                          </td>

                          <td className="px-6 py-4">
                            {row.validity === "Validating" ? (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground font-medium">
                                <Loader2 className="h-3 w-3 animate-spin text-primary" />
                                Validating
                              </span>
                            ) : row.validity === "Valid" ? (
                              <span className="inline-flex items-center rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary border border-primary/30 shadow-sm">
                                Valid
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive border border-destructive/30 shadow-sm">
                                Invalid
                              </span>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}

                  {validatedRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                        No rows available. Please provide input data in Step 1.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination / Size selector Footer */}
            <div className="flex items-center justify-between border-t border-primary/10 px-6 py-4 bg-accent/20">

              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Show</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-md border border-primary/20 bg-card px-2.5 py-1 text-xs font-semibold text-foreground focus:border-primary"
                >
                  <option value={4}>4</option>
                  <option value={6}>6</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                </select>
                <span className="text-xs text-muted-foreground">Row</span>
              </div>

              <div className="text-xs text-muted-foreground font-medium">
                Showing {Math.min(startIndex + 1, totalResults)} to {Math.min(startIndex + pageSize, totalResults)} of {totalResults} results
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  className="p-1.5 rounded border border-primary/20 bg-card hover:bg-accent/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="h-4.5 w-4.5" />
                </button>

                {Array.from({ length: totalPages }).map((_, idx) => {
                  const pNum = idx + 1;
                  return (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => setCurrentPage(pNum)}
                      className={`h-7 w-7 rounded text-xs font-bold transition-all
                        ${currentPage === pNum
                          ? "bg-primary text-primary-foreground shadow"
                          : "border border-primary/20 bg-card text-muted-foreground hover:bg-accent/60"}`}
                    >
                      {pNum}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  className="p-1.5 rounded border border-primary/20 bg-card hover:bg-accent/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronRight className="h-4.5 w-4.5" />
                </button>
              </div>

            </div>

          </div>

          {/* Bottom wizard buttons */}
          <div className="flex items-center justify-between pt-4 pb-12">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="flex items-center gap-1.5 rounded-lg border border-primary/20 bg-card px-5 py-2.5 text-sm font-semibold text-primary shadow-sm hover:bg-accent/60"
            >
              <ChevronLeft className="h-4 w-4" />
              Go Back
            </button>

            <button
              type="button"
              disabled={isValidating || validatedRows.some(r => r.validity === "Invalid")}
              onClick={() => {
                clearPredictionState();
                setStep(4);
              }}
              className="flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Rank
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Structure Modal for View Details */}
          <StructureModal
            isOpen={modalSmiles !== null}
            onClose={() => setModalSmiles(null)}
            smiles={modalSmiles || ""}
          />

        </div>
      </div>
    );
  }

  /* ── Step 3: AG-Grid Results ── */
  if (step === 4) {
    return (
      <div className="flex h-full flex-col overflow-hidden bg-accent/20">
        <StepBar current={4} onStepClick={setStep} />
        <div className="flex-1 min-h-0 mx-auto w-full px-6 py-4">
          <PredictionResultsLoader inputType={inputType} solventSystem={solventSystem} soluteSmiles={soluteSmiles} solvent1Smiles={solvent1Smiles} solvent2Smiles={solvent2Smiles} comp1={comp1} temperature={temperature} validatedRows={validatedRows} />
        </div>
      </div>
    );
  }

  return null;

}
