import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json(); // Array of PureRequest objects

    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';
    
    const response = await fetch(`${backendUrl}/predict/pure`, {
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

    return NextResponse.json({ predictions: responseData });
  } catch (error) {
    console.error('Error in pure API route:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
