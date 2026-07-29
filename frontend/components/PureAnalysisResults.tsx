import React, { useMemo, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { ColDef } from 'ag-grid-community';
import 'ag-grid-community/styles/ag-grid.css';
import 'ag-grid-community/styles/ag-theme-alpine.css';
import StructureModal from './StructureModal';
import { CheckCircle2, FlaskConical, ThermometerSun, LayoutGrid, TableProperties } from 'lucide-react';

interface SolventRanking {
  solvent_name: string;
  solvent_smiles: string;
  predicted_logs: number;
  solubility_mg_ml: number;
  rank: number;
}

export interface PureAnalysisData {
  solute_smiles: string;
  solute_name?: string;
  ranking_temperature_k: number;
  rankings: SolventRanking[];
  static_heatmap_base64: string;
  dynamic_heatmap_base64: string;
  temperatures: number[];
  heatmap_data: any[];
}

interface Props {
  data: PureAnalysisData;
}

// Minimal structure renderer component specifically for this grid
const StructureCellRenderer = (props: any) => {
  const smiles = props.value;
  if (!smiles) return <span>-</span>;
  return (
    <div className="flex h-full items-center justify-center py-1">
      <div 
        className="h-10 w-10 sm:h-12 sm:w-12 rounded-full bg-background border border-border/60 p-1.5 shadow-sm hover:shadow-md hover:border-primary/40 transition-all cursor-pointer group flex items-center justify-center overflow-hidden"
        onClick={() => props.onOpenModal && props.onOpenModal(smiles)}
        title="Click to view structure"
      >
        <img 
          src={`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(smiles)}/PNG?record_type=2d&image_size=100x100`}
          alt="Structure"
          className="w-full h-full object-contain opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-all duration-300"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z'/%3E%3Cpolyline points='3.27 6.96 12 12.01 20.73 6.96'/%3E%3Cline x1='12' y1='22.08' x2='12' y2='12'/%3E%3C/svg%3E";
            target.className = "w-5 h-5 opacity-50";
          }}
        />
      </div>
    </div>
  );
};

export function PureAnalysisResults({ data }: Props) {
  const [modalSmiles, setModalSmiles] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'heatmap' | 'table'>('heatmap');

  const columnDefs = useMemo<ColDef[]>(() => [
    {
      field: "rank",
      headerName: "Rank",
      width: 80,
      cellClass: "font-bold text-center",
    },
    {
      field: "solvent_name",
      headerName: "Solvent",
      flex: 1,
      minWidth: 150,
      cellClass: "font-medium text-foreground",
    },
    {
      field: "solvent_smiles",
      headerName: "Structure",
      width: 100,
      cellRenderer: StructureCellRenderer,
      cellRendererParams: { onOpenModal: setModalSmiles },
      sortable: false,
      filter: false,
      cellClass: "text-center",
    },
    {
      field: "predicted_logs",
      headerName: "LogS",
      width: 120,
      valueFormatter: (p) => p.value?.toFixed(4),
      cellClass: "text-center font-semibold text-primary",
    },
    {
      field: "solubility_mg_ml",
      headerName: "Solubility (mg/mL)",
      width: 160,
      valueFormatter: (p) => p.value?.toFixed(2),
      cellClass: "text-center",
    },
  ], []);

  const defaultColDef = useMemo(() => ({
    resizable: true,
    sortable: true,
    filter: true,
  }), []);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      {/* ── HEADER ── */}
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-6 py-4 shadow-sm z-10">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 border border-primary/20 shadow-inner">
            <CheckCircle2 className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-foreground tracking-tight">Pure Solvent Analysis</h2>
            <div className="flex items-center gap-3 text-sm text-muted-foreground mt-0.5">
              <span className="flex items-center gap-1">
                <FlaskConical className="h-3.5 w-3.5" />
                {data.solute_name || 'Compound'}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 font-mono">
                <ThermometerSun className="h-3.5 w-3.5" />
                {data.ranking_temperature_k} K
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center bg-muted p-1 rounded-lg border border-border">
          <button
            onClick={() => setViewMode('heatmap')}
            className={`flex items-center justify-center p-2 rounded-md transition-colors ${viewMode === 'heatmap' ? 'bg-background shadow-sm text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            title="Heatmap View"
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`flex items-center justify-center p-2 rounded-md transition-colors ${viewMode === 'table' ? 'bg-background shadow-sm text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            title="Table View"
          >
            <TableProperties className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ── CONTENT ── */}
      <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-8 bg-accent/10">
        
        {/* RANKINGS GRID */}
        {viewMode === 'table' && (
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="text-lg font-bold text-foreground">Top Solvents</h3>
              <p className="text-xs text-muted-foreground">Ranked by predicted LogS at {data.ranking_temperature_k}K.</p>
            </div>
            
            <div className="ag-theme-alpine w-full h-[400px] rounded-xl overflow-hidden border border-border shadow-sm">
              <AgGridReact
                rowData={data.rankings}
                columnDefs={columnDefs}
                defaultColDef={defaultColDef}
                rowHeight={60}
                headerHeight={48}
                animateRows={true}
              />
            </div>
          </div>
        )}

        {/* HEATMAPS */}
        {viewMode === 'heatmap' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="flex flex-col gap-3">
              <div>
                <h3 className="text-lg font-bold text-foreground">Solubility Heatmap (Static)</h3>
                <p className="text-xs text-muted-foreground">Absolute solubility across temperature ranges.</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm h-fit">
                <img 
                  src={`data:image/png;base64,${data.static_heatmap_base64}`} 
                  alt="Static Heatmap" 
                  className="w-full h-auto object-contain rounded-md"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div>
                <h3 className="text-lg font-bold text-foreground">Solubility Heatmap (Dynamic)</h3>
                <p className="text-xs text-muted-foreground">Relative solubility gradient.</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm h-fit">
                <img 
                  src={`data:image/png;base64,${data.dynamic_heatmap_base64}`} 
                  alt="Dynamic Heatmap" 
                  className="w-full h-auto object-contain rounded-md"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL */}
      {modalSmiles && (
        <StructureModal
          isOpen={true}
          smiles={modalSmiles}
          onClose={() => setModalSmiles(null)}
        />
      )}
    </div>
  );
}
