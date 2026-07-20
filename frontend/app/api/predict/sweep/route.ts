import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { solute_smiles } = body;

    if (!solute_smiles) {
      return NextResponse.json(
        { error: 'solute_smiles is required' },
        { status: 400 }
      );
    }

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';
    
    const response = await fetch(`${backendUrl}/predict/sweep`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ solute_smiles }),
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || 'Failed to execute sweep' },
        { status: response.status }
      );
    }

    return NextResponse.json({ predictions: responseData });
  } catch (error) {
    console.error('Error in sweep API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
