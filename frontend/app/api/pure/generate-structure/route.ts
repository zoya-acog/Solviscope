import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { smiles, size = 400 } = body;

    if (!smiles) {
      return NextResponse.json(
        { error: 'SMILES string is required' },
        { status: 400 }
      );
    }

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';

    const response = await fetch(`${backendUrl}/pure/generate-structure`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ smiles, size }),
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || 'Failed to generate structure' },
        { status: response.status }
      );
    }

    return NextResponse.json({
      results: {
        success: responseData.success,
        image_base64: responseData.structure_base64,
        error: responseData.error,
      }
    });
  } catch (error) {
    console.error('Error in pure/generate-structure API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
