import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    // Parse JSON body instead of FormData
    const body = await request.json();
    const { smiles, temp_C, model_type } = body;

    if (!smiles) {
      return NextResponse.json(
        { error: 'SMILES string is required' },
        { status: 400 }
      );
    }

    // Default temperature to 25 if not provided
    const temp = temp_C !== undefined ? temp_C : 25.0;

    // Determine which endpoint to use based on model_type
    // Default to handcrafted if not specified
    const endpoint = model_type === 'transformer' 
      ? '/counterfactuals/pure-transformer'
      : '/counterfactuals/pure-handcrafted';

    // Forward request to FastAPI backend
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8005';
    const response = await fetch(`${backendUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        smiles: smiles,
        temp_C: temp,
      }),
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: responseData.detail || responseData.error || 'Failed to generate counterfactuals' },
        { status: response.status }
      );
    }

    const normalizeVariant = (variant: Record<string, unknown>) => {
      const surfactantClass = variant.surfactant_class ?? variant.class;

      return {
        ...variant,
        ...(typeof surfactantClass === 'string' && surfactantClass.trim()
          ? { surfactant_class: surfactantClass.trim().toLowerCase() }
          : {}),
      };
    };

    // Backend returns { reference, lower_cmc, higher_cmc }. Normalize optional
    // molecule metadata so the UI is casing-agnostic for classes like cationic.
    return NextResponse.json({
      reference: normalizeVariant(responseData.reference || {}),
      lower_cmc: (responseData.lower_cmc || []).map(normalizeVariant),
      higher_cmc: (responseData.higher_cmc || []).map(normalizeVariant),
    });
  } catch (error) {
    console.error('Error in counterfactuals API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
