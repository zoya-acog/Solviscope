import { NextRequest, NextResponse } from "next/server";
import { dbGet } from "@/utils/db";

interface SharedResultRow {
  id: string;
  method: string;
  model: string;
  input_type: string;
  csv_content: string | null;
  results_json: string;
  created_at: number;
}

/**
 * GET /api/shared-results/[id]
 *
 * Retrieve a previously stored shared-results session by its short ID.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const row = await dbGet<SharedResultRow>(
      "SELECT * FROM shared_results WHERE id = ?",
      [id]
    );

    if (!row) {
      return NextResponse.json(
        { error: "Shared results not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      id: row.id,
      method: row.method,
      model: row.model,
      inputType: row.input_type,
      csvContent: row.csv_content,
      results: JSON.parse(row.results_json),
      createdAt: row.created_at,
    });
  } catch (error) {
    console.error("Error fetching shared results:", error);
    return NextResponse.json(
      { error: "Failed to fetch shared results" },
      { status: 500 }
    );
  }
}
