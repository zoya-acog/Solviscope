"use client";

import type React from "react";
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Upload, Info, Play, Loader2, AlertCircle, RefreshCw, Plus, Minus, PanelLeftClose, PanelLeftOpen, Share2, Check, Download } from "lucide-react";
import { ResultsTable, type PredictionResult } from "./ResultsTable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useRouter, usePathname } from "next/navigation";
import { SampleInput } from "./SampleInput";
import { CsvUploadArea } from "./input/CsvUploadArea";
import { SingleFormulationForm } from "./input/SingleFormulationForm";

// Parsed CSV row used for preview cards before inference
interface ParsedCsvRow {
  formulationId: string;
  mixtureId?: string;
  pairId?: string;
  smiles: string[]; // SMILES_1 … SMILES_N
  temp_C: string;
  ratios: string[]; // ratio_1 … ratio_N (empty for pure)
}

interface UnifiedComponent {
  id: string;
  smiles: string;
  ratio: string;
}

interface InputBarProps {
  initialMethod?: string;
  initialModelType?: string;
  initialUploadedFile?: File | null;
  initialPreviewRows?: ParsedCsvRow[];
  initialActiveTab?: string;
  initialSingleSMILES1?: string;
  initialSingleSMILES2?: string;
  initialSingleTemp?: string;
  initialUnifiedComponents?: UnifiedComponent[];
  initialStep?: number;
  initialResults?: PredictionResult[];
  onResultsChange?: (results: PredictionResult[]) => void;
  onStepChange?: (step: number) => void;
  autoSubmit?: boolean;
  hideSidebar?: boolean;
}

export function InputBar({
  initialMethod = "",
  initialModelType = "",
  initialUploadedFile = null,
  initialPreviewRows = [],
  initialActiveTab = "multiple",
  initialSingleSMILES1 = "",
  initialSingleSMILES2 = "",
  initialSingleTemp = "25",
  initialUnifiedComponents = [{ id: '1', smiles: '', ratio: '1.0' }],
  initialStep = 1,
  initialResults = [],
  onResultsChange,
  onStepChange,
  autoSubmit = false,
  hideSidebar = false,
}: InputBarProps = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const resultsTableRef = useRef<{ downloadPlot: () => void }>(null);
  const [selectedMethod, setSelectedMethod] = useState(initialMethod);
  const [selectedModelType, setSelectedModelType] = useState(initialModelType);
  const [isInputCollapsed, setIsInputCollapsed] = useState(true); // default true for clean wizard experience
  const [uploadedFile, setUploadedFile] = useState<File | null>(initialUploadedFile);
  const [results, setInternalResults] = useState<PredictionResult[]>(initialResults);
  const setResults = (newResults: PredictionResult[]) => {
    setInternalResults(newResults);
    onResultsChange?.(newResults);
  };
  const [resultChartXAxisMode, setResultChartXAxisMode] = useState<"auto" | "moleFraction">("auto");
  const [previewRows, setPreviewRows] = useState<ParsedCsvRow[]>(initialPreviewRows);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(initialResults.length > 0);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSampleLoaded, setIsSampleLoaded] = useState(initialUploadedFile !== null);
  const [selectedSample, setSelectedSample] = useState("");

  // Single Input State
  const [singleSMILES1, setSingleSMILES1] = useState(initialSingleSMILES1);
  const [singleSMILES2, setSingleSMILES2] = useState(initialSingleSMILES2);
  const [singleTemp, setSingleTemp] = useState(initialSingleTemp);
  const [activeTab, setActiveTab] = useState(initialActiveTab);
  const [isSingleSampleLoaded, setIsSingleSampleLoaded] = useState(initialSingleSMILES1 !== "");

  const [unifiedComponents, setUnifiedComponents] = useState<UnifiedComponent[]>(initialUnifiedComponents);

  // Sharing state
  const [shareId, setShareId] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  const clearPredictionState = () => {
    setResults([]);
    setHasSubmitted(false);
    setErrorMessage("");
    setResultChartXAxisMode("auto");
    setShareId(null);
  };

  /** Store results server-side and update URL to the shareable link */
  const shareResults = async (
    predictions: PredictionResult[],
    method: string,
    model: string,
    inputType: string,
    csvText?: string | null
  ) => {
    try {
      setIsSharing(true);
      const response = await fetch("/api/shared-results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method,
          model,
          inputType,
          csvContent: csvText || null,
          results: predictions,
        }),
      });
      if (!response.ok) throw new Error("Failed to share");
      const data = await response.json();
      setShareId(data.id);
      // Push the shareable URL without a full page reload
      window.history.replaceState(null, "", `/results/${data.id}`);
    } catch (error) {
      console.error("Failed to share results:", error);
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyShareLink = async () => {
    const url = shareId
      ? `${window.location.origin}/results/${shareId}`
      : window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  // Unified Component Management Functions
  const addUnifiedComponent = () => {
    if (unifiedComponents.length >= 5) return; // Max 5 components
    const newId = String(unifiedComponents.length + 1);
    setUnifiedComponents(prev => [...prev, { id: newId, smiles: '', ratio: '0.0' }]);
  };

  const removeUnifiedComponent = (id: string) => {
    if (unifiedComponents.length <= 1) return; // Keep at least 1
    setUnifiedComponents(prev => {
      const filtered = prev.filter(c => c.id !== id);
      // Recalculate ratios
      const count = filtered.length;
      const baseRatio = Math.floor(100 / count) / 100;
      const remainder = 1 - baseRatio * count;
      return filtered.map((c, i) => ({
        ...c,
        ratio: i === 0 ? (baseRatio + remainder).toFixed(2) : baseRatio.toFixed(2)
      }));
    });
  };

  const updateUnifiedSMILES = (id: string, smiles: string) => {
    setUnifiedComponents(prev => prev.map(c => c.id === id ? { ...c, smiles } : c));
  };

  const updateUnifiedRatio = (id: string, ratio: string) => {
    setUnifiedComponents(prev => prev.map(c => c.id === id ? { ...c, ratio } : c));
  };

  const autoCalculateRatios = () => {
    const count = unifiedComponents.length;
    if (count === 0) return;
    const baseRatio = Math.floor(100 / count) / 100;
    const remainder = 1 - baseRatio * count;
    setUnifiedComponents(prev => prev.map((c, i) => ({
      ...c,
      ratio: i === 0 ? (baseRatio + remainder).toFixed(2) : baseRatio.toFixed(2)
    })));
  };

  useEffect(() => {
    if (isLoading) {
      onStepChange?.(4); // Step 4: Predict
    } else if (hasSubmitted && errorMessage) {
      onStepChange?.(3); // Bring back to Step 3: Validate on error
    }
  }, [isLoading, hasSubmitted, errorMessage, onStepChange]);

  useEffect(() => {
    if (autoSubmit && !hasSubmitted && !isLoading) {
      handleSubmit();
    }
  }, [autoSubmit, hasSubmitted, isLoading]);

  const methodOptions = [
    { value: "pure", label: "Pure" },
    { value: "binary", label: "Binary" },
    { value: "unified", label: "Unified" },
  ];

  const modelOptions = [
    { value: "transformer", label: "MF-ANN" },
    { value: "handcrafted", label: "Handcrafted" },
  ];

  const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, "");

  const parseCsvLine = (line: string) => {
    const values: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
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
    return values.map((value) => value.trim());
  };

  // ── CSV preview parser ────────────────────────────────────────────────────
  const parseFullCsv = async (file: File, currentMethod: string): Promise<ParsedCsvRow[]> => {
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) return [];

    const headers = parseCsvLine(lines[0]).map(normalizeHeader);
    const fIdIdx = headers.findIndex((h) => h === "formulationid");
    const tempIdx = headers.findIndex((h) => h === "tempc" || h === "temp_c" || h === "temp");

    // Find SMILES cols (smiles1, smiles_1, smiles2 …)
    const smilesIdxs: number[] = [];
    for (let n = 1; n <= 6; n++) {
      const idx = headers.findIndex((h) => h === `smiles${n}` || h === `smiles_${n}`);
      if (idx !== -1) smilesIdxs.push(idx);
    }
    // Fallback: single "smiles" column (pure)
    if (smilesIdxs.length === 0) {
      const idx = headers.findIndex((h) => h === "smiles");
      if (idx !== -1) smilesIdxs.push(idx);
    }

    // Find ratio cols
    const ratioIdxs: number[] = [];
    for (let n = 1; n <= 6; n++) {
      const idx = headers.findIndex((h) => h === `ratio${n}` || h === `ratio_${n}`);
      if (idx !== -1) ratioIdxs.push(idx);
    }

    const smilesPairToPairId = new Map<string, number>();
    const pairIdToCount = new Map<number, number>();
    let currentPairId = 0;

    return lines.slice(1).map((line, i) => {
      const cols = parseCsvLine(line);
      const get = (idx: number) => (idx >= 0 ? (cols[idx] ?? "").replace(/^"|"$/g, "").trim() : "");

      const smiles = smilesIdxs.map(get).filter(Boolean);
      let mixtureIdStr;
      let pairIdStr;

      if ((currentMethod === "binary" || currentMethod === "unified") && smiles.length >= 1) {
        const sortedSmiles = [...smiles].sort().join("::");
        let pId = smilesPairToPairId.get(sortedSmiles);
        if (pId === undefined) {
          currentPairId++;
          pId = currentPairId;
          smilesPairToPairId.set(sortedSmiles, pId);
          pairIdToCount.set(pId, 0);
        }

        let count = pairIdToCount.get(pId)!;
        const mixChar = String.fromCharCode(97 + (count % 26)); // a, b, c...
        pairIdToCount.set(pId, count + 1);

        pairIdStr = String(pId);
        mixtureIdStr = mixChar;
      }

      const defaultFId = fIdIdx >= 0 && get(fIdIdx) ? get(fIdIdx) : String(i + 1);
      const formulationId = (pairIdStr && mixtureIdStr) ? `${pairIdStr}${mixtureIdStr}` : defaultFId;

      return {
        formulationId,
        mixtureId: mixtureIdStr,
        pairId: pairIdStr,
        smiles,
        temp_C: get(tempIdx),
        ratios: ratioIdxs.map(get),
      };
    });
  };
  // ─────────────────────────────────────────────────────────────────────────

  const getFormulationIdsFromFile = async (file: File) => {
    const rows = await parseFullCsv(file, selectedMethod);
    return rows.map((r) => r.formulationId);
  };

  const attachFormulationIds = (predictions: PredictionResult[], formulationIds: string[]) =>
    predictions.map((prediction, index) => ({
      ...prediction,
      formulation_id:
        prediction.formulation_id ||
        prediction.Formulation_ID ||
        prediction["Formulation ID"] ||
        formulationIds[index] ||
        String(index + 1),
    }));

  const buildMoleFractionScanValues = () => [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

  const createCsvFile = (content: string, fileName: string) =>
    new File([new Blob([content], { type: 'text/csv' })], fileName, { type: 'text/csv' });

  const handleSubmit = async () => {
    setIsLoading(true);
    setResults([]);
    setResultChartXAxisMode("auto");
    setHasSubmitted(true);
    setErrorMessage("");

    // Push URL state for single mode
    if (activeTab === 'single') {
      const params = new URLSearchParams();
      params.set('method', selectedMethod);
      params.set('model', selectedModelType);
      let isValid = true;
      if (selectedMethod === 'pure') {
        if (!singleSMILES1) isValid = false;
        else {
          params.set('smiles1', singleSMILES1);
          params.set('temp', singleTemp);
        }
      } else if (selectedMethod === 'binary') {
        if (!singleSMILES1 || !singleSMILES2) isValid = false;
        else {
          params.set('smiles1', singleSMILES1);
          params.set('smiles2', singleSMILES2);
          params.set('temp', singleTemp);
        }
      } else if (selectedMethod === 'unified') {
        const validComponents = unifiedComponents.filter(c => c.smiles.trim() !== '');
        if (validComponents.length === 0) isValid = false;
        else {
          params.set('components', encodeURIComponent(JSON.stringify(validComponents)));
          params.set('temp', singleTemp);
        }
      }

      // Only push if valid and we are not already on exactly this URL (e.g. from autoSubmit)
      if (isValid) {
        const newUrl = `/results?${params.toString()}`;
        const currentParams = new URLSearchParams(window.location.search);
        // Ensure consistent sorting/comparing of query strings or simply compare paths
        if (pathname !== '/results' || currentParams.toString() !== params.toString()) {
          router.push(newUrl);
        }
      }
    }

    // Handle Unified mode - use handcrafted or transformer endpoint
    if (activeTab === 'multiple' && selectedMethod === 'unified') {
      if (!uploadedFile) {
        setErrorMessage("Please upload a CSV file.");
        setIsLoading(false);
        return;
      }

      try {
        const formulationIds = await getFormulationIdsFromFile(uploadedFile);
        const formData = new FormData();
        formData.append('file', uploadedFile);
        formData.append('input_type', 'unified');

        // Route to correct endpoint based on model type
        const endpoint = selectedModelType === 'transformer'
          ? '/api/predict/transformer'
          : '/api/predict/handcrafted';

        const response = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const responseData = await response.json();

        if (!response.ok) {
          throw new Error(responseData.detail || "Prediction failed");
        }

        if (responseData.predictions && responseData.predictions.length > 0) {
          const finalResults = attachFormulationIds(responseData.predictions, formulationIds);
          setResults(finalResults);
          // Auto-share CSV results
          const csvText = await uploadedFile.text();
          shareResults(finalResults, selectedMethod, selectedModelType, 'multiple', csvText);
        } else {
          setErrorMessage("No predictions returned. Please check your input file.");
        }
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("An unexpected error occurred.");
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Handle Binary Single mode - scan mole fractions for the same pair
    if (activeTab === 'single' && selectedMethod === 'binary') {
      if (!singleSMILES1 || !singleSMILES2) {
        setErrorMessage("Please fill in both SMILES fields.");
        setIsLoading(false);
        return;
      }

      try {
        const scanRatios = buildMoleFractionScanValues();
        const temp = parseFloat(singleTemp);
        const csvContent = [
          'SMILES_1,SMILES_2,ratio_1,ratio_2,temp_C',
          ...scanRatios.map((ratio) => `"${singleSMILES1}","${singleSMILES2}",${ratio},${Number((1 - ratio).toFixed(10))},${temp}`),
        ].join('\n');
        const file = createCsvFile(csvContent, 'binary_mole_fraction_scan.csv');
        const formulationIds = scanRatios.map((ratio) => `x1=${ratio.toFixed(1)}`);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('input_type', 'binary');

        const endpoint = selectedModelType === 'transformer'
          ? '/api/predict/transformer'
          : '/api/predict/handcrafted';

        const response = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const responseData = await response.json();

        if (!response.ok) {
          throw new Error(responseData.detail || "Prediction failed");
        }

        if (responseData.predictions && responseData.predictions.length > 0) {
          setResultChartXAxisMode("moleFraction");
          setResults(attachFormulationIds(responseData.predictions, formulationIds));
        } else {
          setErrorMessage("No predictions returned. Please check your input.");
        }
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("An unexpected error occurred.");
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Handle Binary Multiple mode
    if (activeTab === 'multiple' && selectedMethod === 'binary') {
      if (!uploadedFile) {
        setErrorMessage("Please upload a CSV file.");
        setIsLoading(false);
        return;
      }

      try {
        const formulationIds = await getFormulationIdsFromFile(uploadedFile);
        const formData = new FormData();
        formData.append('file', uploadedFile);

        // Route to correct endpoint based on model type
        const endpoint = selectedModelType === 'transformer'
          ? '/api/predict/transformer'
          : '/api/predict/handcrafted';

        formData.append('input_type', 'binary');

        const response = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const responseData = await response.json();

        if (!response.ok) {
          throw new Error(responseData.detail || "Prediction failed");
        }

        // Transform the response to match PredictionResult format
        if (responseData.predictions && responseData.predictions.length > 0) {
          const finalResults = attachFormulationIds(responseData.predictions, formulationIds);
          setResults(finalResults);
          // Auto-share CSV results
          const csvText = await uploadedFile.text();
          shareResults(finalResults, selectedMethod, selectedModelType, 'multiple', csvText);
        } else {
          setErrorMessage("No predictions returned. Please check your input file.");
        }
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("An unexpected error occurred.");
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Handle Pure Single mode
    if (activeTab === 'single' && selectedMethod === 'pure') {
      if (!singleSMILES1) {
        setErrorMessage("Please fill in the SMILES field.");
        setIsLoading(false);
        return;
      }

      try {
        const csvContent = [
          'SMILES_1,temp_C',
          `"${singleSMILES1}",${singleTemp}`,
        ].join('\n');
        const file = createCsvFile(csvContent, 'pure_predict.csv');
        const formulationIds = ['1'];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('input_type', 'pure');

        const endpoint = selectedModelType === 'transformer'
          ? '/api/predict/transformer'
          : '/api/predict/handcrafted';

        const response = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const responseData = await response.json();

        if (!response.ok) {
          throw new Error(responseData.detail || "Prediction failed");
        }

        if (responseData.predictions && responseData.predictions.length > 0) {
          setResults(attachFormulationIds(responseData.predictions, formulationIds));
        } else {
          setErrorMessage("No predictions returned. Please check your input.");
        }
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("An unexpected error occurred.");
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Handle Unified Single mode - dynamic components
    if (activeTab === 'single' && selectedMethod === 'unified') {
      // Validate at least one SMILES is provided
      const validComponents = unifiedComponents.filter(c => c.smiles.trim() !== '');
      if (validComponents.length === 0) {
        setErrorMessage("Please fill in at least one SMILES field.");
        setIsLoading(false);
        return;
      }

      // Validate mole fractions sum to 1 (allow ±0.001 floating-point tolerance)
      const ratioSum = validComponents.reduce((sum, c) => sum + (parseFloat(c.ratio) || 0), 0);
      if (Math.abs(ratioSum - 1.0) > 0.001) {
        setErrorMessage(`Sum of mole fractions should be 1. Current sum: ${ratioSum.toFixed(4)}`);
        setIsLoading(false);
        return;
      }

      try {
        const headers = validComponents.map((_, i) => `SMILES_${i + 1}`);
        headers.push('temp_C');
        validComponents.forEach((_, i) => headers.push(`ratio_${i + 1}`));
        const csvContent = [
          headers.join(','),
          (() => {
            const values = validComponents.map(c => `"${c.smiles}"`);
            values.push(String(singleTemp));
            values.push(...validComponents.map(c => c.ratio));
            return values.join(',');
          })(),
        ].join('\n');
        const file = createCsvFile(csvContent, 'unified_predict.csv');
        const formulationIds = ['1'];

        const formData = new FormData();
        formData.append('file', file);
        formData.append('input_type', 'unified');

        // Route to correct endpoint based on model type
        const endpoint = selectedModelType === 'transformer'
          ? '/api/predict/transformer'
          : '/api/predict/handcrafted';

        const response = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const responseData = await response.json();

        if (!response.ok) {
          throw new Error(responseData.detail || "Prediction failed");
        }

        // Backend returns { predictions: [...] }
        if (responseData.predictions && responseData.predictions.length > 0) {
          setResults(attachFormulationIds(responseData.predictions, formulationIds));
        } else {
          setErrorMessage("No predictions returned. Please check your input.");
        }
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("An unexpected error occurred.");
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }
    if (activeTab === 'multiple' && selectedMethod === 'pure') {
      if (!uploadedFile) {
        setErrorMessage("Please upload a CSV file.");
        setIsLoading(false);
        return;
      }

      try {
        const formulationIds = await getFormulationIdsFromFile(uploadedFile);
        const formData = new FormData();
        formData.append('file', uploadedFile);

        // Route to correct endpoint based on model type
        const endpoint = selectedModelType === 'transformer'
          ? '/api/predict/transformer'
          : '/api/predict/handcrafted';

        formData.append('input_type', 'pure');

        const response = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });

        const responseData = await response.json();

        if (!response.ok) {
          throw new Error(responseData.detail || "Prediction failed");
        }

        if (responseData.predictions && responseData.predictions.length > 0) {
          const finalResults = attachFormulationIds(responseData.predictions, formulationIds);
          setResults(finalResults);
          // Auto-share CSV results
          const csvText = await uploadedFile.text();
          shareResults(finalResults, selectedMethod, selectedModelType, 'multiple', csvText);
        } else {
          setErrorMessage("No predictions returned. Please check your input file.");
        }
      } catch (error) {
        if (error instanceof Error) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("An unexpected error occurred.");
        }
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Fallback - shouldn't reach here with current UI
    setErrorMessage("Please select a valid method and input mode.");
    setIsLoading(false);
  };

  const isSubmitDisabled = !selectedMethod || isLoading ||
    (activeTab === 'multiple' && !uploadedFile) ||
    (activeTab === 'single' && selectedMethod === 'pure' && !singleSMILES1) ||
    (activeTab === 'single' && selectedMethod === 'binary' && (!singleSMILES1 || !singleSMILES2)) ||
    (activeTab === 'single' && selectedMethod === 'unified' && !unifiedComponents.some(c => c.smiles.trim() !== ''));

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setUploadedFile(file);
    setIsSampleLoaded(false);
    setSelectedSample("");
    setResults([]);
    setHasSubmitted(false);
    if (file) {
      const rows = await parseFullCsv(file, selectedMethod);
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
        setResults([]);
        setHasSubmitted(false);
        const rows = await parseFullCsv(file, selectedMethod);
        setPreviewRows(rows);
      } else {
        alert(`Sample file not found. Please ensure ${filePath} is in the public directory.`);
      }
    } catch (error) {
      alert('Error loading sample file.');
    }
  };

  const handleMethodChange = (method: string) => {
    clearPredictionState();
    setSelectedMethod(method);
    setSelectedSample("");
    setUploadedFile(null);
    setIsSampleLoaded(false);
    setIsSingleSampleLoaded(false);
    // Reset unified components when method changes
    setUnifiedComponents([{ id: '1', smiles: '', ratio: '1.0' }]);
  };

  const handleModelTypeChange = (value: string) => {
    clearPredictionState();
    setSelectedModelType(value);
  };

  // Try Sample button handler
  const handleTrySample = () => {
    // Validation: Ensure method and model type are selected
    if (!selectedMethod) {
      alert('Please select a method (Pure Surfactants, Binary Mixture, or Unified) first.');
      return;
    }
    if (!selectedModelType) {
      alert('Please select a model type (Handcrafted or Transformer) first.');
      return;
    }

    clearPredictionState();

    if (selectedMethod === 'pure') {
      // Load pure sample for pure method
      loadSampleFile('/pure_test_file.csv');
      setSelectedSample('/pure_test_file.csv');
    } else if (selectedMethod === 'binary') {
      // Load binary sample for binary method
      loadSampleFile('/binary_test_file.csv');
      setSelectedSample('/binary_test_file.csv');
    } else if (selectedMethod === 'unified') {
      // Load unified sample for unified method
      loadSampleFile('/unified_test_file.csv');
      setSelectedSample('/unified_test_file.csv');
    }
  };

  // Try Sample for Single Input
  const handleTrySampleSingle = () => {
    // Validation: Ensure method and model type are selected
    if (!selectedMethod) {
      alert('Please select a method first.');
      return;
    }
    if (!selectedModelType) {
      alert('Please select a model type (Handcrafted or Transformer) first.');
      return;
    }

    clearPredictionState();

    if (selectedMethod === 'pure') {
      setSingleSMILES1('CCCCCCCC(=O)N(C)C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO');
      setSingleTemp('25');
    } else if (selectedMethod === 'binary') {
      setSingleSMILES1('CCCCCCCCCCCC[N+](C)(C)CCCS(=O)(=O)[O-]');
      setSingleSMILES2('CCCCCCCCCCCC[N+](C)(C)C.[Br-]');
      setSingleTemp('25');
    } else if (selectedMethod === 'unified') {
      // Load a ternary sample for unified
      setUnifiedComponents([
        { id: '1', smiles: 'CCCCCCCCCCCC[N+](C)(C)C', ratio: '0.4' },
        { id: '2', smiles: 'CCCCCCCC(=O)N(C)C', ratio: '0.3' },
        { id: '3', smiles: 'CCO', ratio: '0.3' }
      ]);
      setSingleTemp('25');
    }
    setIsSingleSampleLoaded(true);
  };

  // Clear Sample for Single Input
  const handleClearSampleSingle = () => {
    clearPredictionState();
    setSingleSMILES1('');
    setSingleSMILES2('');
    setSingleTemp('25');
    setUnifiedComponents([{ id: '1', smiles: '', ratio: '1.0' }]);
    setIsSingleSampleLoaded(false);
  };

  // Clear Sample handler
  const handleClearSample = () => {
    clearPredictionState();
    setUploadedFile(null);
    setSelectedSample("");
    setIsSampleLoaded(false);
    setPreviewRows([]);

    // Reset file input
    const fileInput = document.getElementById('file-upload') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
  };

  const handleDownloadSampleCsv = () => {
    if (!selectedMethod) {
      alert('Please select a method first.');
      return;
    }

    let filePath = '';
    if (selectedMethod === 'pure') {
      filePath = '/pure_test_file.csv';
    } else if (selectedMethod === 'binary') {
      filePath = '/binary_test_file.csv';
    } else if (selectedMethod === 'unified') {
      filePath = '/unified_test_file.csv';
    }

    if (filePath) {
      const link = document.createElement('a');
      link.href = filePath;
      link.download = filePath.split('/').pop() || 'sample.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleClearAll = () => {
    setSelectedMethod("");
    setSelectedModelType("");
    setUploadedFile(null);
    setResults([]);
    setPreviewRows([]);
    setIsLoading(false);
    setHasSubmitted(false);
    setErrorMessage("");
    setIsSampleLoaded(false);
    setSelectedSample("");
    setSingleSMILES1("");
    setSingleSMILES2("");
    setSingleTemp("25");
    setIsSingleSampleLoaded(false);

    // Reset file input
    const fileInput = document.getElementById('file-upload') as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
  };

  // ── CSV Preview Grid ────────────────────────────────────────────────────
  const CsvPreviewGrid = ({ rows, loading }: { rows: ParsedCsvRow[]; loading: boolean }) => {
    if (rows.length === 0) return null;

    if (loading) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center py-20">
          <div className="flex items-center justify-center gap-3 p-8 bg-primary/5 border border-primary/10 rounded-2xl animate-pulse shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-xl font-bold tracking-tight text-primary">Predicting...</p>
          </div>
        </div>
      );
    }

    return (
      <div className="w-full h-full flex flex-col">
        <div className="mb-4 space-y-1 px-1">
          <h3 className="text-base font-semibold text-foreground">Input Preview</h3>
          <p className="text-sm text-muted-foreground">
            Hit the Predict button to calculate predictions.
          </p>
        </div>

        <div className="flex-1 overflow-hidden border border-border rounded-xl bg-card shadow-sm flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-muted/50 border-b border-border sticky top-0 z-10">
                <tr>
                  <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Formulation ID</th>
                  <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Surfactants & Mole Fractions</th>
                  <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-24">Temp</th>
                  <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-24">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.formulationId} className="hover:bg-muted/50/50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="text-sm font-semibold text-foreground">{row.formulationId}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1.5">
                        {row.smiles.map((smi, si) => (
                          <div key={si} className="flex items-center gap-2">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground min-w-[20px] text-center">
                              {si + 1}
                            </span>
                            <code className="text-[11px] font-mono text-muted-foreground bg-muted/30 px-2 py-0.5 rounded border border-border truncate max-w-[250px] block" title={smi}>
                              {smi}
                            </code>
                            {row.ratios[si] && (
                              <span className="text-[11px] font-bold text-primary whitespace-nowrap">
                                x{si + 1} = {row.ratios[si]}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-muted-foreground">
                      {row.temp_C ? `${row.temp_C} °C` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40">Pending</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };
  // ─────────────────────────────────────────────────────────────────────────

  // Component to render error message
  const ErrorDisplay = () => (
    <div className="flex flex-col items-center justify-center h-full space-y-4">
      <div className="flex items-center justify-center w-16 h-16 bg-destructive/10 rounded-full">
        <AlertCircle className="w-8 h-8 text-destructive" />
      </div>
      <div className="text-center space-y-2">
        <h3 className="text-lg font-semibold text-foreground">Invalid Input</h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          {errorMessage}
        </p>
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex h-full max-w-screen-2xl flex-col overflow-hidden px-6 py-5 bg-accent/10">
      {/* Clear Button - Top Right */}
      <div className="flex justify-end mb-1">
      </div>
      <div className="flex h-full min-h-0 gap-6 overflow-hidden">
        {/* Input Section — hidden when embedded in wizard flow */}
        {!isInputCollapsed && !hideSidebar && (
          <Card className="flex h-full w-[24%] min-w-[300px] flex-shrink-0 flex-col bg-card shadow-lg shadow-primary/5 border-primary/10">
            <CardHeader className="pb-3 pt-4 flex-shrink-0">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold tracking-tight">
                  Input
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Button
                    onClick={handleClearAll}
                    variant="outline"
                    size="sm"
                    className="px-3 py-2 text-sm text-muted-foreground border-border hover:bg-muted bg-transparent"
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Clear All
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setIsInputCollapsed(true)}
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-muted-foreground"
                    aria-label="Minimize input panel"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="flex flex-col flex-1 overflow-hidden px-4 py-3 space-y-4" style={{ overflowX: 'visible' }}>

              {/* Configuration Section - Horizontal Compact Layout */}
              <div className="flex-shrink-0">
                {/* First Row: Mixture Type */}
                <div className="space-y-1.5 mb-3">
                  <div className="flex items-center gap-1.5">
                    <Label htmlFor="method-select" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Mixture Type
                    </Label>
                    <div className="group relative">
                      <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help hover:text-muted-foreground" />
                      <div className="fixed hidden group-hover:block bg-popover text-popover-foreground text-xs rounded p-3 w-72 shadow-xl z-[9999] translate-x-6">
                        <p>Select the surfactant mixture type as either <strong>Pure</strong>, <strong>Binary</strong>, or <strong>Unified</strong> for CMC prediction. The Unified mixture type accepts all types of mixtures including pure, binary, ternary, etc.</p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {methodOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleMethodChange(option.value)}
                        className={cn(
                          "h-9 rounded-full border text-xs font-medium transition-colors",
                          selectedMethod === option.value
                            ? "border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                            : "border-primary/20 bg-transparent text-muted-foreground hover:bg-muted"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Second Row: Model Type */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <Label htmlFor="model-type-select" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Model
                    </Label>
                    <div className="group relative">
                      <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help hover:text-muted-foreground" />
                      <div className="fixed hidden group-hover:block bg-popover text-popover-foreground text-xs rounded p-3 w-72 shadow-xl z-[9999] translate-x-6">
                        <p className="mb-1.5">Choose the model architecture for prediction:</p>
                        <p className="mb-1"><strong>MF-ANN</strong> — A transformer-based model that uses representations from the MolFormer foundational model as input features, finetuned with an artificial neural network (ANN).</p>
                        <p><strong>Handcrafted features</strong> — Uses selected cheminformatics-based features derived from the Mordred library as input features for ANN training.</p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {modelOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => handleModelTypeChange(option.value)}
                        className={cn(
                          "h-9 rounded-full border px-3 text-xs font-medium transition-colors",
                          selectedModelType === option.value
                            ? "border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                            : "border-primary/20 bg-transparent text-muted-foreground hover:bg-muted"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Input Mode Tabs */}
              <Tabs defaultValue="multiple" value={activeTab} onValueChange={setActiveTab} className="w-full flex-1 min-h-0 flex flex-col">
                <TabsList className="grid w-full grid-cols-2 h-8 mb-3 bg-muted p-0.5 flex-shrink-0">
                  <TabsTrigger value="multiple" className="text-xs font-medium">Multiple</TabsTrigger>
                  <TabsTrigger value="single" className="text-xs font-medium" disabled={!selectedMethod}>Single</TabsTrigger>
                </TabsList>

                <TabsContent value="multiple" className="flex-1 min-h-0 overflow-hidden data-[state=inactive]:hidden data-[state=active]:flex flex-col">
                  <CsvUploadArea
                    selectedMethod={selectedMethod}
                    selectedModelType={selectedModelType}
                    uploadedFile={uploadedFile}
                    isSampleLoaded={isSampleLoaded}
                    handleFileInputChange={handleFileInputChange}
                    handleTrySample={handleTrySample}
                    handleClearSample={handleClearSample}
                    handleDownloadSampleCsv={handleDownloadSampleCsv}
                  />
                </TabsContent>

                <TabsContent value="single" className="flex-1 min-h-0 overflow-hidden data-[state=inactive]:hidden data-[state=active]:flex flex-col">
                  <SingleFormulationForm
                    selectedMethod={selectedMethod}
                    selectedModelType={selectedModelType}
                    singleSMILES1={singleSMILES1}
                    setSingleSMILES1={setSingleSMILES1}
                    singleSMILES2={singleSMILES2}
                    setSingleSMILES2={setSingleSMILES2}
                    singleTemp={singleTemp}
                    setSingleTemp={setSingleTemp}
                    unifiedComponents={unifiedComponents}
                    addUnifiedComponent={addUnifiedComponent}
                    removeUnifiedComponent={removeUnifiedComponent}
                    updateUnifiedSMILES={updateUnifiedSMILES}
                    updateUnifiedRatio={updateUnifiedRatio}
                    clearPredictionState={clearPredictionState}
                    isSingleSampleLoaded={isSingleSampleLoaded}
                    handleTrySampleSingle={handleTrySampleSingle}
                    handleClearSampleSingle={handleClearSampleSingle}
                  />
                </TabsContent>
              </Tabs>

              {/* Predict Button */}
              <div className="pt-2 pb-1 mt-1 flex justify-center flex-shrink-0 bg-transparent">
                <Button
                  onClick={handleSubmit}
                  className="w-3/4 bg-primary text-primary-foreground  font-semibold shadow-lg shadow-primary/20 hover:bg-primary/90 hover:scale-[1.02] active:scale-95 transition-all"
                  disabled={isSubmitDisabled}
                >
                  {isLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
                  Predict
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Results Section */}
        <Card className="bg-card shadow-lg shadow-primary/5 flex flex-1 min-w-0 flex-col overflow-hidden border-primary/10">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {isInputCollapsed && !hideSidebar && (
                  <Button
                    type="button"
                    onClick={() => setIsInputCollapsed(false)}
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-muted-foreground"
                    aria-label="Expand input panel"
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </Button>
                )}
                <CardTitle className="text-base font-semibold tracking-tight flex items-center gap-2.5">
                  {results.length > 0 && (
                    <>
                      <span>
                        {"Results"}
                      </span>
                      {/* Pill 1: Mixture Type */}
                      <span className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary capitalize">
                        {selectedMethod === 'pure' ? 'Pure Surfactant' : selectedMethod === 'binary' ? 'Binary Mixture' : selectedMethod === 'unified' ? 'Unified' : 'Mixture'}
                      </span>
                      {/* Pill 2: Model Selected */}
                      <span className="rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-accent-foreground">
                        {selectedModelType === 'transformer' ? 'MF-ANN Model' : 'Handcrafted Model'}
                      </span>
                    </>
                  )}
                </CardTitle>
              </div>

              {results.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resultsTableRef.current?.downloadPlot()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-all hover:bg-muted hover:text-foreground"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Plot
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    disabled={isSharing}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-all hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    {isSharing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-primary" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5" />
                        {shareId ? "Copy Link" : "Share"}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="flex h-full min-h-0 items-center justify-center overflow-hidden">
            {/* Show error message if we have submitted but no results and there's an error */}
            {hasSubmitted && !isLoading && results.length === 0 && errorMessage ? (
              <ErrorDisplay />
            ) : results.length > 0 || (isLoading && previewRows.length === 0) || (hasSubmitted && previewRows.length === 0) ? (
              <ResultsTable ref={resultsTableRef} results={results} isLoading={isLoading} modelType={selectedModelType === '' ? undefined : selectedModelType as 'handcrafted' | 'transformer'} chartXAxisMode={resultChartXAxisMode} />
            ) : previewRows.length > 0 ? (
              <div className="flex w-full h-full flex-col overflow-hidden px-1 pt-1">
                <CsvPreviewGrid rows={previewRows} loading={isLoading} />
              </div>
            ) : (
              <ResultsTable ref={resultsTableRef} results={results} isLoading={isLoading} modelType={selectedModelType === '' ? undefined : selectedModelType as 'handcrafted' | 'transformer'} chartXAxisMode={resultChartXAxisMode} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default InputBar;
