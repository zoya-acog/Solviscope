import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { smiles, size = 400, reference_smiles = null, align_to_reference = false } = body;

    if (!smiles) {
      return NextResponse.json(
        { error: 'SMILES string is required' },
        { status: 400 }
      );
    }

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';
    
    const response = await fetch(`${backendUrl}/generate/structure`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      // Backend expects { smiles_list: [...] }
      body: JSON.stringify({
        smiles_list: [smiles]
      }),
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || 'Failed to generate structure' },
        { status: response.status }
      );
    }

    let svg = null;
    if (Array.isArray(responseData) && responseData.length > 0) {
       svg = responseData[0].svg;
    }

    return NextResponse.json({
        results: {
            success: svg !== null,
            svg: svg,
            image_base64: svg
        }
    });
  } catch (error) {
    console.error('Error in generate-structure API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
