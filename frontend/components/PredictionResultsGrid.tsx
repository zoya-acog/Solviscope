import React, { useState, useMemo } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { ColDef, GridReadyEvent, ModuleRegistry, AllCommunityModule } from 'ag-grid-community';
import 'ag-grid-community/styles/ag-grid.css';
import 'ag-grid-community/styles/ag-theme-alpine.css';

ModuleRegistry.registerModules([AllCommunityModule]);
import { ChevronDown, ChevronRight, CheckCircle2, Download } from 'lucide-react';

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

export function PredictionResultsGrid({ results, inputType }: PredictionResultsGridProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Group the results by Solvent Pair if Sweep mode (72 results)
  const groupedResults = useMemo(() => {
    if (inputType !== 'default' || results.length <= 1) return null;
    
    const groups: Record<string, PredictionResult[]> = {};
    results.forEach(res => {
      const pairKey = `${res.solvent1_name} + ${res.solvent2_name}`;
      if (!groups[pairKey]) groups[pairKey] = [];
      groups[pairKey].push(res);
    });
    
    // Sort the fractions ascending within each group
    Object.keys(groups).forEach(key => {
      groups[key].sort((a, b) => a.comp_1 - b.comp_1);
    });
    
    return groups;
  }, [results, inputType]);

  const toggleGroup = (key: string) => {
    setExpandedGroups(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const columnDefs: ColDef[] = [
    { field: 'comp_1', headerName: 'Solvent 1 Fraction', flex: 1, valueFormatter: (params) => params.value?.toFixed(2) },
    { field: 'comp_2', headerName: 'Solvent 2 Fraction', flex: 1, valueFormatter: (params) => params.value?.toFixed(2) },
    { field: 'temperature', headerName: 'Temp (K)', flex: 1 },
    { field: 'predicted_score', headerName: 'Predicted Score', flex: 1, 
      valueFormatter: (params) => params.value?.toFixed(4),
      cellStyle: (params) => {
          const val = params.value;
          if (val > 0.5) return { color: '#059669', fontWeight: 'bold' as const };
          if (val < -0.5) return { color: '#dc2626', fontWeight: 'normal' as const };
          return { color: 'inherit', fontWeight: 'normal' as const };
      }
    }
  ];

  const exportToCsv = () => {
    // Basic CSV export
    let csv = "Solvent 1 Name,Solvent 1 SMILES,Solvent 2 Name,Solvent 2 SMILES,Solvent 1 Fraction,Solvent 2 Fraction,Temperature (K),Predicted Score\n";
    results.forEach(r => {
        csv += `"${r.solvent1_name}","${r.solvent1_smiles}","${r.solvent2_name}","${r.solvent2_smiles}",${r.comp_1},${r.comp_2},${r.temperature},${r.predicted_score}\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'predictions.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!groupedResults) {
    // Single result mode (Custom)
    return (
      <div className="w-full space-y-4">
        <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-foreground">Custom Prediction Result</h3>
        </div>
        <div className="ag-theme-alpine w-full h-[150px]">
          <AgGridReact
            rowData={results}
            columnDefs={[
                { field: 'solvent1_name', headerName: 'Solvent 1', flex: 1 },
                { field: 'solvent2_name', headerName: 'Solvent 2', flex: 1 },
                ...columnDefs
            ]}
            domLayout="autoHeight"
          />
        </div>
      </div>
    );
  }

  // Grouped accordion view for Sweep
  return (
    <div className="w-full space-y-6">
      <div className="flex justify-between items-center">
        <div>
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                Sweep Complete
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
                Evaluated {Object.keys(groupedResults).length} solvent pairs across {results.length} total compositions.
            </p>
        </div>
        <button
            onClick={exportToCsv}
            className="flex items-center gap-2 rounded-lg bg-card border border-primary/20 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 transition-all shadow-sm"
        >
            <Download className="h-4 w-4" />
            Export CSV
        </button>
      </div>

      <div className="space-y-3">
        {Object.entries(groupedResults).map(([pairKey, pairResults]) => (
          <div key={pairKey} className="border border-primary/10 rounded-xl overflow-hidden bg-card shadow-sm">
            <button
              onClick={() => toggleGroup(pairKey)}
              className="w-full flex items-center justify-between p-4 bg-accent/20 hover:bg-accent/40 transition-colors"
            >
              <div className="flex items-center gap-3">
                {expandedGroups[pairKey] ? (
                  <ChevronDown className="h-5 w-5 text-primary" />
                ) : (
                  <ChevronRight className="h-5 w-5 text-muted-foreground" />
                )}
                <span className="font-semibold text-foreground">{pairKey}</span>
              </div>
              <span className="text-xs font-medium bg-primary/10 text-primary px-2.5 py-1 rounded-full">
                4 Fractions
              </span>
            </button>
            
            {expandedGroups[pairKey] && (
              <div className="p-4 border-t border-primary/10 bg-background/50">
                <div className="ag-theme-alpine w-full h-[215px]">
                  <AgGridReact
                    rowData={pairResults}
                    columnDefs={columnDefs}
                  />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
