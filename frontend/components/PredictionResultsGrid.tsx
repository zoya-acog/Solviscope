"use client";

import React, { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { AgGridReact } from "ag-grid-react";
import {
  ColDef,
  GridReadyEvent,
  ModuleRegistry,
  AllCommunityModule,
  GridApi,
} from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";
import {
  FileSpreadsheet,
  CheckCircle2,
  BarChart3,
  Loader2,
  Info,
} from "lucide-react";
import { prefetchStructureImage } from "@/utils/prediction";
import StructureModal from "@/components/StructureModal";

ModuleRegistry.registerModules([AllCommunityModule]);

export interface PredictionResult {
  solvent1_name: string;
  solvent1_smiles: string;
  solvent2_name: string;
  solvent2_smiles: string;
  comp_1: number;
  comp_2: number;
  temperature: number;
  predicted_score: number;
}

interface PredictionResultsGridProps {
  results: PredictionResult[];
  inputType: string;
}

// ─── Rank cell renderer ──────────────────────────────────────────────────────
function RankCellRenderer(params: any) {
  const val = params.value;
  if (val == null) return <span>-</span>;
  return <span className="font-semibold text-foreground">{val}</span>;
}

// ─── Rank header with info tooltip ───────────────────────────────────────────
function RankHeaderComponent() {
  return (
    <div className="flex items-center gap-1.5">
      <span className="ag-header-cell-label">
        <span className="ag-header-cell-text" role="columnheader">Rank</span>
      </span>
      <span
        className="cursor-help"
        title="Pairs are ranked by model score in descending order. Rank 1 is the most favorable solvent-antisolvent system for your compound. Scores are relative — a negative score does not indicate a bad system, only that it ranked lower than others in this run."
      >
        <Info className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      </span>
    </div>
  );
}

// ─── Structure cell renderer ─────────────────────────────────────────────────
function StructureCellRenderer(params: any) {
  const smiles = params.value;
  const onOpenModal = params.onOpenModal;
  const [svgData, setSvgData] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!smiles) { setLoading(false); return; }
    let cancelled = false;
    fetch("/api/generate-structure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smiles }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const svg = data?.results?.image_base64;
        if (svg) setSvgData(svg);
        setLoading(false);
      })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [smiles]);

  if (!smiles) return <span className="text-muted-foreground">-</span>;

  return (
    <div
      className="w-14 h-14 bg-white border border-border rounded-lg overflow-hidden flex items-center justify-center p-0.5 cursor-pointer hover:border-primary/50 hover:shadow-sm transition-all"
      onClick={() => onOpenModal?.(smiles)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onOpenModal?.(smiles); }}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : svgData ? (
        <div
          className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: svgData }}
        />
      ) : (
        <span className="text-[9px] text-muted-foreground">N/A</span>
      )}
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────
export function PredictionResultsGrid({
  results,
  inputType,
}: PredictionResultsGridProps) {
  const gridApiRef = useRef<GridApi | null>(null);
  const [modalSmiles, setModalSmiles] = useState<string | null>(null);

  const isSweep = (inputType === "default" || inputType === "custom") && results.length > 1;
  const isPureMode = results.length > 0 && results.every(r => r.solvent2_name === "None" || !r.solvent2_smiles);

  // ── Summary Stats ────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    if (!results.length)
      return { total: 0, pairs: 0 };
    const pairs = new Set(
      results.map((r) => `${r.solvent1_name}+${r.solvent2_name}`)
    ).size;
    return {
      total: results.length,
      pairs,
    };
  }, [results]);

  // ── Prefetch structure images for all SMILES ──────────────────────────────
  useEffect(() => {
    const smilesSet = new Set<string>();
    results.forEach((r) => {
      if (r.solvent1_smiles) smilesSet.add(r.solvent1_smiles);
      if (r.solvent2_smiles) smilesSet.add(r.solvent2_smiles);
    });
    smilesSet.forEach((smiles) => {
      prefetchStructureImage(smiles);
    });
  }, [results]);

  // ── Column Definitions ───────────────────────────────────────────────────
  const columnDefs = useMemo<ColDef[]>(() => {
    const cols: ColDef[] = [
      {
        field: "solvent1_name",
        headerName: "Solvent",
        flex: 1,
        minWidth: 130,
        cellClass: "font-medium text-foreground",
      },
      {
        field: "solvent1_smiles",
        headerName: "Structure",
        width: 80,
        cellRenderer: StructureCellRenderer,
        cellRendererParams: { onOpenModal: setModalSmiles },
        sortable: false,
        filter: false,
        resizable: false,
        cellClass: "text-center",
      },
      ...(isPureMode ? [] : [
        {
          field: "solvent2_name",
          headerName: "Solvent 2",
          flex: 1,
          minWidth: 130,
          cellClass: "font-medium text-foreground",
        },
        {
          field: "solvent2_smiles",
          headerName: "Structure",
          width: 80,
          cellRenderer: StructureCellRenderer,
          cellRendererParams: { onOpenModal: setModalSmiles },
          sortable: false,
          filter: false,
          resizable: false,
          cellClass: "text-center",
        },
        {
          field: "comp_1",
          headerName: "Fraction 1",
          width: 110,
          valueFormatter: (p: any) => p.value?.toFixed(2),
          cellClass: "text-center",
        },
        {
          field: "comp_2",
          headerName: "Fraction 2",
          width: 110,
          valueFormatter: (p: any) => p.value?.toFixed(2),
          cellClass: "text-center",
        }
      ]),
      {
        field: "temperature",
        headerName: "Temp (K)",
        width: 100,
        valueFormatter: (p: any) => p.value?.toFixed(1),
        cellClass: "text-center",
      },
      ...(isPureMode ? [
        {
          field: "predicted_score",
          headerName: "LogS (Predicted)",
          width: 150,
          valueFormatter: (p: any) => p.value?.toFixed(4),
          cellClass: "text-center font-bold text-primary bg-primary/5",
          sort: "desc" as const,
        }
      ] : [
        {
          field: "__rank",
          headerName: "Rank",
          width: 120,
          cellRenderer: RankCellRenderer,
          headerComponent: RankHeaderComponent,
          cellClass: "text-center",
          comparator: (a: any, b: any) => (a ?? 0) - (b ?? 0),
          sort: "asc" as const,
        }
      ])
    ];
    return cols;
  }, [isPureMode]);

  // ── Default Column Config ────────────────────────────────────────────────
  const defaultColDef = useMemo(
    () => ({
      resizable: true,
      sortable: true,
      filter: true,
      suppressMovable: true,
    }),
    []
  );

  // ── Grid Ready ───────────────────────────────────────────────────────────
  const onGridReady = useCallback((params: GridReadyEvent) => {
    gridApiRef.current = params.api;
  }, []);

  // ── Auto-size columns after data loads ───────────────────────────────────
  const onFirstDataRendered = useCallback((params: any) => {
    params.api.sizeColumnsToFit();
  }, []);

  // ── Export Excel ─────────────────────────────────────────────────────────
  const exportExcel = async () => {
    const ExcelJS = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Predictions");

    ws.columns = [
      { header: "Rank", key: "__rank", width: 8 },
      { header: "Solvent 1", key: "solvent1_name", width: 20 },
      { header: "Solvent 1 Structure", key: "solvent1_structure", width: 20 },
      { header: "Solvent 1 SMILES", key: "solvent1_smiles", width: 22 },
      { header: "Solvent 2", key: "solvent2_name", width: 20 },
      { header: "Solvent 2 Structure", key: "solvent2_structure", width: 20 },
      { header: "Solvent 2 SMILES", key: "solvent2_smiles", width: 22 },
      { header: "Fraction 1", key: "comp_1", width: 12 },
      { header: "Fraction 2", key: "comp_2", width: 12 },
      { header: "Temp (K)", key: "temperature", width: 12 },

    ];

    // Style header row
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E293B" },
    };
    ws.getRow(1).alignment = { horizontal: "center" };

    // Convert SVG string to PNG ArrayBuffer using canvas
    const svgToPngBuffer = (svgString: string, width: number, height: number): Promise<ArrayBuffer | null> => {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
          const url = URL.createObjectURL(svgBlob);
          img.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (!ctx) { URL.revokeObjectURL(url); resolve(null); return; }
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(url);
            canvas.toBlob((blob) => {
              if (!blob) { resolve(null); return; }
              blob.arrayBuffer().then(resolve);
            }, "image/png");
          };
          img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
          img.src = url;
        } catch {
          resolve(null);
        }
      });
    };

    // Fetch and cache structure images as PNG buffers
    const structureImageCache = new Map<string, ArrayBuffer>();

    const fetchStructureImage = async (smiles: string): Promise<ArrayBuffer | null> => {
      if (structureImageCache.has(smiles)) {
        return structureImageCache.get(smiles)!;
      }
      try {
        const response = await fetch("/api/generate-structure", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ smiles, size: 200 }),
        });
        if (!response.ok) return null;
        const data = await response.json();
        const svgString = data.results?.svg || data.results?.image_base64;
        if (svgString && typeof svgString === "string" && svgString.trim().startsWith("<")) {
          const pngBuffer = await svgToPngBuffer(svgString, 200, 200);
          if (pngBuffer) {
            structureImageCache.set(smiles, pngBuffer);
            return pngBuffer;
          }
        }
      } catch (err) {
        console.error("Error fetching structure image:", err);
      }
      return null;
    };

    // Collect all unique SMILES and prefetch images
    const uniqueSmiles = new Set<string>();
    results.forEach((r) => {
      if (r.solvent1_smiles) uniqueSmiles.add(r.solvent1_smiles);
      if (r.solvent2_smiles) uniqueSmiles.add(r.solvent2_smiles);
    });
    await Promise.all(Array.from(uniqueSmiles).map((smiles) => fetchStructureImage(smiles)));

    // Structure column indices (0-indexed positions in ws.columns)
    // Col 0: Rank, Col 1: Solvent 1, Col 2: Solvent 1 Structure, Col 3: Solvent 1 SMILES
    // Col 4: Solvent 2, Col 5: Solvent 2 Structure, Col 6: Solvent 2 SMILES
    const solvent1StructCol = 2;
    const solvent2StructCol = 5;

    // Compute ranks for Excel
    const sortedForRank = [...results].sort((a, b) => (b.predicted_score ?? 0) - (a.predicted_score ?? 0));
    const excelRankMap = new Map<string, number>();
    sortedForRank.forEach((r, i) => {
      const key = `${r.solvent1_smiles}|${r.solvent2_smiles}|${r.comp_1}|${r.comp_2}|${r.temperature}`;
      excelRankMap.set(key, i + 1);
    });

    results.forEach((r, i) => {
      const key = `${r.solvent1_smiles}|${r.solvent2_smiles}|${r.comp_1}|${r.comp_2}|${r.temperature}`;
      const rank = excelRankMap.get(key) ?? 0;
      const rowData: any = { ...r, __rank: rank };
      const row = ws.addRow(rowData);

      // Set row height for images
      row.height = 110;

      // Add solvent 1 structure image
      if (r.solvent1_smiles) {
        const img1 = structureImageCache.get(r.solvent1_smiles);
        if (img1) {
          const imageId = wb.addImage({ buffer: img1 as any, extension: "png" });
          ws.addImage(imageId, {
            tl: { col: solvent1StructCol, row: i + 1 },
            ext: { width: 120, height: 100 },
          });
        }
      }

      // Add solvent 2 structure image
      if (r.solvent2_smiles) {
        const img2 = structureImageCache.get(r.solvent2_smiles);
        if (img2) {
          const imageId = wb.addImage({ buffer: img2 as any, extension: "png" });
          ws.addImage(imageId, {
            tl: { col: solvent2StructCol, row: i + 1 },
            ext: { width: 120, height: 100 },
          });
        }
      }
    });

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "solviscope_predictions.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Compute ranks (descending by predicted_score) ─────────────────────────
  const rankedData = useMemo(() => {
    const sorted = [...results].sort((a, b) => (b.predicted_score ?? 0) - (a.predicted_score ?? 0));
    const rankMap = new Map<string, number>();
    sorted.forEach((r, i) => {
      const key = `${r.solvent1_smiles}|${r.solvent2_smiles}|${r.comp_1}|${r.comp_2}|${r.temperature}`;
      rankMap.set(key, i + 1);
    });
    return results.map((r) => {
      const key = `${r.solvent1_smiles}|${r.solvent2_smiles}|${r.comp_1}|${r.comp_2}|${r.temperature}`;
      return { ...r, __rank: rankMap.get(key) ?? 0 };
    });
  }, [results]);

  // ── Group row data for AG Grid row grouping ──────────────────────────────
  const rowData = useMemo(() => {
    if (!isSweep) return rankedData;
    return rankedData.map((r) => ({
      ...r,
      solvent_pair: `${r.solvent1_name} + ${r.solvent2_name}`,
    }));
  }, [rankedData, isSweep]);

  // ── Auto-group column def for sweep mode ──────────────────────────────────
  const autoGroupColumnDef = useMemo(() => {
    if (!isSweep) return undefined;
    return {
      headerName: "Solvent Pair",
      field: "solvent_pair" as any,
      minWidth: 280,
      flex: 2,
      cellRendererParams: {
        suppressCount: false,
        innerRenderer: (params: any) => {
          return (
            <div className="flex items-center gap-2 py-1">
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
              <span className="font-semibold text-foreground text-sm">
                {params.value}
              </span>
            </div>
          );
        },
      },
    };
  }, [isSweep]);

  // ── Group default export params ──────────────────────────────────────────
  const groupDefaultExport = isSweep
    ? { suppressRowGroupColumnsExport: true }
    : undefined;

  return (
    <div className="flex flex-col w-full h-full gap-4">
      {/* ── Structure Modal ──────────────────────────────────────────────── */}
      {modalSmiles && (
        <StructureModal
          isOpen={true}
          smiles={modalSmiles}
          onClose={() => setModalSmiles(null)}
        />
      )}

      {/* ── Summary Stats Bar ────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-bold text-foreground">
            {isSweep ? "Ranking Complete" : "Prediction Result"}
          </h3>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Stat pills */}
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 font-semibold text-primary">
              <BarChart3 className="h-3.5 w-3.5" />
              {stats.total} compositions evaluated
            </span>
            {isSweep && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 font-semibold text-secondary-foreground">
                {stats.pairs} solvent pairs
              </span>
            )}

          </div>

          {/* Export button */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={exportExcel}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </button>
          </div>
        </div>
      </div>

      {/* ── AG Grid ──────────────────────────────────────────────────────── */}
      <div
        className="ag-theme-alpine flex-1 min-h-0 rounded-xl overflow-hidden"
      >
        <AgGridReact
          rowData={rowData}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          onGridReady={onGridReady}
          onFirstDataRendered={onFirstDataRendered}
          rowSelection="single"
          animateRows
          pagination
          paginationPageSize={20}
          paginationPageSizeSelector={[10, 20, 50, 100]}
          // Row grouping for sweep mode
          rowGroupPanelShow={isSweep ? "always" : "never"}
          groupDefaultExpanded={isSweep ? 1 : undefined}
          autoGroupColumnDef={autoGroupColumnDef as any}
          // Export
          suppressExcelExport={false}
          getRowId={(params) => JSON.stringify(params.data)}
          // Styling
          rowHeight={64}
          headerHeight={44}
        />
      </div>
    </div>
  );
}
