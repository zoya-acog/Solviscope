import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { smiles_list } = body;

    if (!smiles_list || !Array.isArray(smiles_list)) {
      return NextResponse.json(
        { error: 'smiles_list array is required' },
        { status: 400 }
      );
    }

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';
    
    // Call the user's /validate/smiles endpoint
    const response = await fetch(`${backendUrl}/validate/smiles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ smiles_list }),
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || 'Failed to validate SMILES' },
        { status: response.status }
      );
    }

    // Convert the array of { smiles, valid, ... } to { results: { "SMILES": true/false } }
    const results: Record<string, boolean> = {};
    if (Array.isArray(responseData)) {
      responseData.forEach((item: any) => {
        results[item.smiles] = item.valid;
      });
    }

    return NextResponse.json({ results });
  } catch (error) {
    console.error('Error in validate-smiles API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
