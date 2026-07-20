import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { dbRun } from "@/utils/db";

/**
 * POST /api/shared-results
 *
 * Store prediction results so they can be retrieved via a short shareable URL.
 * Body (JSON): { method, model, inputType, csvContent?, results }
 * Returns:     { id: "<shareId>" }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { method, model, inputType, csvContent, results } = body;

    if (!method || !model || !results || !Array.isArray(results) || results.length === 0) {
      return NextResponse.json(
        { error: "method, model, and a non-empty results array are required" },
        { status: 400 }
      );
    }

    // Generate a short, URL-friendly ID (8 hex chars = 4 billion combos)
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);

    await dbRun(
      `INSERT INTO shared_results (id, method, model, input_type, csv_content, results_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id,
        method,
        model,
        inputType || "multiple",
        csvContent || null,
        JSON.stringify(results),
      ]
    );

    return NextResponse.json({ id });
  } catch (error) {
    console.error("Error storing shared results:", error);
    return NextResponse.json(
      { error: "Failed to store shared results" },
      { status: 500 }
    );
  }
}
