import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const inputType = formData.get('input_type') as string; // 'pure', 'binary', or 'unified'

    if (!file) {
      return NextResponse.json(
        { detail: 'CSV file is required' },
        { status: 400 }
      );
    }

    if (!inputType || !['pure', 'binary', 'unified'].includes(inputType)) {
      return NextResponse.json(
        { detail: 'Invalid input_type. Must be pure, binary, or unified' },
        { status: 400 }
      );
    }

    // Read file content as ArrayBuffer and create a new Blob
    const fileBuffer = await file.arrayBuffer();
    const blob = new Blob([fileBuffer], { type: file.type || 'text/csv' });

    // Create FormData to send to FastAPI backend
    const backendFormData = new FormData();
    backendFormData.append('file', blob, file.name);

    // Forward request to FastAPI backend handcrafted endpoint
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8005';
    const response = await fetch(`${backendUrl}/predict/${inputType}-handcrafted`, {
      method: 'POST',
      body: backendFormData,
    });

    const responseData = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { detail: responseData.detail || 'Prediction failed' },
        { status: response.status }
      );
    }

    return NextResponse.json(responseData);
  } catch (error) {
    console.error('Error in handcrafted predict API route:', error);
    return NextResponse.json(
      { detail: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
