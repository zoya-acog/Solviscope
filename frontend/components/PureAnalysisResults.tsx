import React, { useMemo, useState, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { ColDef } from 'ag-grid-community';
import 'ag-grid-community/styles/ag-grid.css';
import 'ag-grid-community/styles/ag-theme-alpine.css';
import StructureModal from './StructureModal';
import { CheckCircle2, LayoutGrid, TableProperties, ChevronLeft, ChevronRight, FileSpreadsheet, BarChart3, Loader2 } from 'lucide-react';
import HeatmapGrid from './HeatmapGrid';
import HeatmapGridDynamic from './HeatmapGridDynamic';
import { SolubilityLegend } from './SolubilityLegend';
import { getSolubilityInfo } from '@/utils/heatmapColors';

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
  const [heatmapIndex, setHeatmapIndex] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);

  const downloadExcel = useCallback(async () => {
    if (!data.heatmap_data || data.heatmap_data.length === 0) return;
    setIsDownloading(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Solvent Predictions');

      const temps = data.temperatures;
      const excelColumns: { header: string; key: string; width: number }[] = [
        { header: 'Solvent', key: 'solvent', width: 30 },
      ];
      temps.forEach((t) => {
        excelColumns.push({ header: `${t}K LogS`, key: `${t}_logs`, width: 14 });
        excelColumns.push({ header: `${t}K mg/mL`, key: `${t}_mg_ml`, width: 16 });
      });

      worksheet.columns = excelColumns;

      const headerRow = worksheet.getRow(1);
      headerRow.font = { bold: true, size: 11, color: { argb: 'FF374151' } };
      headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
      headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
      headerRow.height = 25;
      headerRow.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
          right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        };
      });

      data.heatmap_data.forEach((row: any) => {
        const rowData: Record<string, any> = { solvent: row.solvent };
        temps.forEach((t) => {
          const logs = row[t.toString()];
          const mgMl = row[`${t}_mg_ml`];
          rowData[`${t}_logs`] = logs != null ? Math.round(Number(logs) * 100) / 100 : '-';
          rowData[`${t}_mg_ml`] = mgMl != null ? Math.round(Number(mgMl) * 100) / 100 : '-';
        });
        const excelRow = worksheet.addRow(rowData);
        excelRow.height = 22;
        excelRow.eachCell((cell) => {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFF3F4F6' } },
            left: { style: 'thin', color: { argb: 'FFF3F4F6' } },
            bottom: { style: 'thin', color: { argb: 'FFF3F4F6' } },
            right: { style: 'thin', color: { argb: 'FFF3F4F6' } },
          };
          if (typeof cell.value === 'number') cell.numFmt = '0.00';
        });
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', 'solvent_predictions.xlsx');
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error generating Excel file:', error);
      alert('Failed to generate Excel file. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  }, [data.heatmap_data, data.temperatures]);

  const heatmaps = [
    { label: "Solubility Heatmap (Static)", desc: "Absolute solubility across temperature ranges.", component: HeatmapGrid },
    { label: "Solubility Heatmap (Dynamic)", desc: "Relative solubility gradient.", component: HeatmapGridDynamic },
  ];

  const columnDefs = useMemo<ColDef[]>(() => [
    {
      field: "rank",
      headerName: "Rank",
      width: 80,
      minWidth: 80,
      flex: 4,
      cellClass: "font-bold text-center",
    },
    {
      field: "solvent_name",
      headerName: "Solvent",
      width: 180,
      minWidth: 180,
      flex: 9,
      cellClass: "font-medium",
    },
    {
      field: "solvent_smiles",
      headerName: "Solvent Structure",
      width: 100,
      minWidth: 100,
      flex: 5,
      cellRenderer: StructureCellRenderer,
      cellRendererParams: { onOpenModal: setModalSmiles },
      sortable: false,
      filter: false,
      cellClass: "text-center",
    },
    {
      field: "predicted_logs",
      headerName: "Predicted(logS)",
      width: 120,
      minWidth: 120,
      flex: 6,
      valueFormatter: (p) => p.value?.toFixed(4),
      cellClass: "text-center font-semibold",
    },
  ], []);

  const defaultColDef = useMemo(() => ({
    resizable: true,
    sortable: true,
    filter: true,
  }), []);

  const getRowStyle = useCallback((params: any) => {
    const logS = params.data?.predicted_logs;
    if (logS == null || Number.isNaN(Number(logS))) return undefined;
    const info = getSolubilityInfo(Number(logS));
    return {
      backgroundColor: info.color,
      color: info.textColor,
      "--row-bg": info.color,
      "--row-fg": info.textColor,
    } as any;
  }, []);

  return (
    <div className="flex flex-col h-full bg-background">
      {/* ── CONTENT (scrollable) ── */}
      <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6 bg-accent/10">
        {/* ── View Toggle ── */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center bg-muted p-1 rounded-lg border border-border">
            <button
              onClick={() => setViewMode('heatmap')}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                viewMode === 'heatmap' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              Heatmap
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                viewMode === 'table' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <TableProperties className="w-4 h-4" />
              Table
            </button>
          </div>
        </div>
        
        {/* RANKINGS GRID */}
        {viewMode === 'table' && (
          <div className="flex flex-col gap-3">
            {/* ── Summary Stats Bar ── */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                <h3 className="text-lg font-bold text-foreground">Ranking Complete</h3>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-yellow-100 px-3 py-1 font-semibold text-yellow-800 text-xs">
                  {data.ranking_temperature_k} K
                </span>
                <div className="ml-1 hidden lg:flex">
                  <SolubilityLegend />
                </div>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 font-semibold text-primary">
                  <BarChart3 className="h-3.5 w-3.5" />
                  {data.rankings.length} solvents evaluated
                </span>
                <button
                  onClick={downloadExcel}
                  disabled={isDownloading || data.rankings.length === 0}
                  className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors disabled:opacity-50"
                >
                  {isDownloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  )}
                  Excel
                </button>
              </div>
            </div>

            <div className="min-h-[400px] overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
              <div className="ag-theme-alpine solviscope-no-row-hover h-[400px] w-full">
                <AgGridReact
                  rowData={data.rankings}
                  columnDefs={columnDefs}
                  defaultColDef={defaultColDef}
                  getRowStyle={getRowStyle}
                  rowHeight={60}
                  headerHeight={48}
                  animateRows={true}
                  pagination={true}
                  paginationPageSize={20}
                  paginationPageSizeSelector={[10, 20, 50, 100]}
                  domLayout="normal"
                />
              </div>
            </div>
          </div>
        )}

        {/* HEATMAPS */}
        {viewMode === 'heatmap' && (
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => setHeatmapIndex((i) => (i > 0 ? i - 1 : heatmaps.length - 1))}
              className="flex items-center justify-center w-10 h-10 rounded-full border border-border bg-card hover:bg-accent transition-colors shadow-sm shrink-0"
              title="Previous heatmap"
            >
              <ChevronLeft className="w-5 h-5 text-foreground" />
            </button>

            <div className="flex flex-col gap-3 flex-1 max-w-full">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-foreground">{heatmaps[heatmapIndex].label}</h3>
                  <p className="text-xs text-muted-foreground">{heatmaps[heatmapIndex].desc}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {heatmaps.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setHeatmapIndex(i)}
                      className={`w-2 h-2 rounded-full transition-all ${
                        i === heatmapIndex
                          ? 'bg-primary w-4'
                          : 'bg-muted-foreground/30 hover:bg-muted-foreground/50'
                      }`}
                      title={`View ${heatmaps[i].label}`}
                    />
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card p-4 shadow-sm h-fit overflow-auto">
                {heatmapIndex === 0 ? (
                  <HeatmapGrid results={data} temperatures={data.temperatures} />
                ) : (
                  <HeatmapGridDynamic results={data} temperatures={data.temperatures} />
                )}
              </div>
            </div>

            <button
              onClick={() => setHeatmapIndex((i) => (i < heatmaps.length - 1 ? i + 1 : 0))}
              className="flex items-center justify-center w-10 h-10 rounded-full border border-border bg-card hover:bg-accent transition-colors shadow-sm shrink-0"
              title="Next heatmap"
            >
              <ChevronRight className="w-5 h-5 text-foreground" />
            </button>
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
