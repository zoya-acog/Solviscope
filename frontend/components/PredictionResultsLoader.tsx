import React, { useState, useEffect } from 'react';
import { PredictionResultsGrid, PredictionResult } from './PredictionResultsGrid';
import { PureAnalysisResults, PureAnalysisData } from './PureAnalysisResults';
import { Loader2, AlertCircle } from 'lucide-react';
import { CUSTOM_SOLVENTS } from './PredictionWizard';

interface ValidatedRow {
  formulationId: string;
  mixtureId?: string;
  pairId?: string;
  smilesList: string[];
  temp_C: string;
  ratios: string[];
  validity: 'Valid' | 'Invalid' | 'Validating';
}

interface Props {
  inputType: string;
  soluteSmiles: string;
  solvent1Smiles: string[];
  solvent2Smiles: string[];
  comp1: string;
  temperature: string;
  solventSystem?: string;
  validatedRows?: ValidatedRow[];
  soluteName?: string;
}

export function PredictionResultsLoader({
  inputType, soluteSmiles, solvent1Smiles, solvent2Smiles, comp1, temperature, solventSystem, validatedRows = [], soluteName = ""
}: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<PredictionResult[]>([]);
  const [pureData, setPureData] = useState<PureAnalysisData | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchPredictions = async () => {
      setLoading(true);
      setError(null);

      try {
        if (inputType === 'default') {
          if (solventSystem === 'pure') {
            // Pure Sweep mode: test solute against standard pure dataset
            const response = await fetch('/api/predict/pure-solvents', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ solute_smiles: soluteSmiles, solute_name: soluteName || undefined }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to fetch pure solvent analysis');
            if (isMounted) setPureData(data);
          } else {
            // Default Binary mode: single solute SMILES, sweep over preset solvent pairs
            const response = await fetch('/api/predict/sweep', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ solute_smiles: soluteSmiles }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Failed to fetch predictions');
            if (isMounted) setResults(data.predictions || []);
          }
        } else {
            // CSV/Custom mode: send each validated CSV row to /api/predict/custom
            const validRows = validatedRows.filter(r => r.validity === 'Valid');

            if (validRows.length === 0) {
              throw new Error('No valid rows to predict. Please go back and check your input.');
            }

            const allResults: PredictionResult[] = [];

            for (const row of validRows) {
              // smilesList = [solute, solvent1, solvent2], ratios = [solute_frac, comp1, comp2]
              const [sol, sv1, sv2] = row.smilesList;
              const [, c1, c2] = row.ratios;

              const isPure = !sv2;
              let payload: any;
              
              if (isPure) {
                payload = [
                  {
                    solute_smiles: sol,
                    solvent_smiles: sv1,
                    temperature_k: parseFloat(row.temp_C) || 298.15,
                  }
                ];
              } else {
                payload = {
                  solute_smiles: sol,
                  solvent1_smiles: sv1,
                  solvent2_smiles: sv2,
                  comp_1: parseFloat(c1 ?? '0'),
                  comp_2: parseFloat(c2 ?? '0'),
                  temperature: parseFloat(row.temp_C) || 298.15,
                };
              }

              const endpoint = isPure ? '/api/predict/pure' : '/api/predict/custom';

              const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              });

              const data = await response.json();
              if (!response.ok) throw new Error(data.error || `Row ${row.formulationId}: prediction failed`);

              // Endpoint returns { predictions: [responseData] }
              const rawPredictions: PredictionResult[] = data.predictions || [];
              const mappedPredictions = rawPredictions.map((p) => {
                const s1Match = CUSTOM_SOLVENTS.find(s => s.smiles === p.solvent1_smiles);
                const s2Match = CUSTOM_SOLVENTS.find(s => s.smiles === p.solvent2_smiles);
                return {
                  ...p,
                  solvent1_name: s1Match ? s1Match.label : p.solvent1_name,
                  solvent2_name: s2Match ? s2Match.label : p.solvent2_name,
                };
              });
              
              allResults.push(...mappedPredictions);
            }
            if (isMounted) setResults(allResults);
          }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'An error occurred');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchPredictions();
    return () => { isMounted = false; };
  }, [inputType, soluteSmiles, solvent1Smiles, solvent2Smiles, comp1, temperature, validatedRows]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4 rounded-xl border border-primary/10 bg-card p-6 shadow-sm">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <h3 className="text-lg font-bold text-foreground">Predicting...</h3>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4 rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center">
        <AlertCircle className="h-10 w-10 text-destructive" />
        <h3 className="text-lg font-bold text-destructive">Prediction Failed</h3>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }

  if (pureData) {
    return <PureAnalysisResults data={pureData} />;
  }

  return (
    <div className="flex flex-col h-full">
      <PredictionResultsGrid results={results} inputType={inputType} />
    </div>
  );
}
