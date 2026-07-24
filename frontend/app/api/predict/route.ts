import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const data = formData.get('data') as File;

    if (!data) {
      return NextResponse.json(
        { error: 'Data is required' },
        { status: 400 }
      );
    }

    const text = await data.text();
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    
    if (lines.length < 2) {
      return NextResponse.json({ error: 'Empty or invalid CSV' }, { status: 400 });
    }

    // Split CSV safely considering quotes
    const splitCsv = (line: string) => line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(s => s.replace(/(^"|"$)/g, ''));
    
    const headers = splitCsv(lines[0]);
    const findHeader = (...candidates: string[]) =>
      headers.findIndex(h => candidates.some(c => h.toLowerCase() === c.toLowerCase()));
    const idxS0 = findHeader('SMILES_0', 'Solute_SMILES');
    const idxS1 = findHeader('SMILES_1', 'Solvent1_SMILES');
    const idxS2 = findHeader('SMILES_2', 'Solvent2_SMILES');
    const idxC1 = headers.findIndex(h => h === 'comp_1');
    const idxTemp = headers.findIndex(h => h.includes('Temperature'));

    if (idxS0 === -1 || idxS1 === -1 || idxS2 === -1 || idxC1 === -1 || idxTemp === -1) {
       return NextResponse.json({ error: 'Missing required columns in CSV' }, { status: 400 });
    }

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';
    const predictions = [];

    for (let i = 1; i < lines.length; i++) {
        const row = splitCsv(lines[i]);
        if (row.length < headers.length) continue;
        
        const soluteSmiles = row[idxS0];
        const solvent1Smiles = row[idxS1];
        const solvent2Smiles = row[idxS2];
        const comp1 = parseFloat(row[idxC1]);
        const temperature = parseFloat(row[idxTemp]);
        
        const payload = {
            solute_smiles: soluteSmiles,
            solvent1_smiles: solvent1Smiles,
            solvent2_smiles: solvent2Smiles,
            comp_1: comp1,
            temperature: temperature
        };
        
        try {
            const response = await fetch(`${backendUrl}/predict/custom`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            
            if (response.ok) {
                const pred = await response.json();
                predictions.push(pred);
            } else {
                console.warn(`Row ${i} prediction failed:`, response.statusText);
            }
        } catch (e) {
            console.error(`Row ${i} fetch error:`, e);
        }
    }
    
    if (predictions.length === 0) {
        return NextResponse.json({ error: 'Failed to generate predictions for all rows' }, { status: 500 });
    }

    return NextResponse.json({ predictions });
  } catch (error) {
    console.error('Error in predict API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
