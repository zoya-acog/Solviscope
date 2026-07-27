import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json(); // Array of PureRequest objects

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';
    
    const response = await fetch(`${backendUrl}/pure/predict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const responseData = await response.json();

    if (!response.ok) {
      let errorMessage = responseData.error || 'Failed to execute pure prediction';
      if (responseData.detail) {
        if (Array.isArray(responseData.detail)) {
          errorMessage = responseData.detail.map((d: any) => `${d.loc?.join('.')}: ${d.msg}`).join(', ');
        } else if (typeof responseData.detail === 'string') {
          errorMessage = responseData.detail;
        } else {
          errorMessage = JSON.stringify(responseData.detail);
        }
      }
      return NextResponse.json(
        { error: errorMessage },
        { status: response.status }
      );
    }

    const mappedResults = responseData.map((res: any, idx: number) => {
      const input = body[idx];
      return {
        solvent1_name: "Pure Solvent",
        solvent1_smiles: input.solvent_smiles,
        solvent2_name: "None",
        solvent2_smiles: "",
        comp_1: 1.0,
        comp_2: 0.0,
        temperature: res.temperature_k || input.temperature_k,
        predicted_score: res.predicted_logs
      };
    });

    return NextResponse.json({ predictions: mappedResults });
  } catch (error) {
    console.error('Error in pure API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
