"use client";

import { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
import { Loader2, AlertCircle, Share2, Check, Download } from "lucide-react";
import Header from "@/components/Header";
import { ResultsTable, type PredictionResult } from "@/components/ResultsTable";
import Link from "next/link";

interface SharedData {
  id: string;
  method: string;
  model: string;
  inputType: string;
  results: PredictionResult[];
  createdAt: number;
}

export default function SharedResultsPage() {
  const params = useParams();
  const shareId = params?.shareId as string;

  const [data, setData] = useState<SharedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const resultsTableRef = useRef<{ downloadPlot: () => void }>(null);

  useEffect(() => {
    if (!shareId) return;

    const fetchSharedResults = async () => {
      try {
        const response = await fetch(`/api/shared-results/${shareId}`);
        if (!response.ok) {
          if (response.status === 404) {
            setError("Shared results not found. The link may have expired or is invalid.");
          } else {
            setError("Failed to load shared results. Please try again.");
          }
          return;
        }
        const result = await response.json();
        setData(result);
      } catch {
        setError("An unexpected error occurred while loading shared results.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchSharedResults();
  }, [shareId]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const methodLabel =
    data?.method === "pure"
      ? "Pure Surfactant"
      : data?.method === "binary"
        ? "Binary Mixture"
        : data?.method === "unified"
          ? "Unified"
          : "Mixture";

  const modelLabel =
    data?.model === "transformer" ? "MF-ANN Model" : "Handcrafted Model";

  return (
    <main className="h-screen overflow-hidden bg-background">
      <Header />
      <div className="flex h-screen flex-col overflow-hidden pt-[72px]">
        <div className="min-h-0 flex-1 overflow-hidden flex flex-col">
          {/* Loading State */}
          {isLoading && (
            <div className="flex flex-1 items-center justify-center">
              <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                <p className="text-sm font-medium text-muted-foreground">
                  Loading shared results...
                </p>
              </div>
            </div>
          )}

          {/* Error State */}
          {!isLoading && error && (
            <div className="flex flex-1 items-center justify-center">
              <div className="flex flex-col items-center gap-4 text-center max-w-md">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
                  <AlertCircle className="h-8 w-8 text-destructive" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold text-foreground">
                    Unable to Load Results
                  </h3>
                  <p className="text-sm text-muted-foreground">{error}</p>
                </div>
                <Link
                  href="/predict"
                  className="mt-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  Start New Prediction
                </Link>
              </div>
            </div>
          )}

          {/* Results State */}
          {!isLoading && data && (
            <div className="flex flex-1 flex-col overflow-hidden px-6 py-4">
              {/* Header bar */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/95 px-5 py-3.5 shadow-sm">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Results
                  </h2>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary">
                    {methodLabel}
                  </span>
                  <span className="rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-accent-foreground">
                    {modelLabel}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resultsTableRef.current?.downloadPlot()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Plot
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-primary" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>
                  <Link
                    href="/predict"
                    className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    New Prediction
                  </Link>
                </div>
              </div>

              {/* Results table */}
              <div className="flex-1 min-h-0 overflow-hidden">
                <ResultsTable
                  ref={resultsTableRef}
                  results={data.results}
                  isLoading={false}
                  modelType={
                    data.model === "transformer"
                      ? "transformer"
                      : data.model === "handcrafted"
                        ? "handcrafted"
                        : undefined
                  }
                />
              </div>
            </div>
          )}
        </div>

        <footer className="flex-shrink-0 border-t border-border bg-card/95 px-6 py-5 text-center text-sm text-muted-foreground">
          Copyright © 2017-2026{" "}
          <Link
            href="https://www.aganitha.ai/"
            className="font-medium text-primary hover:underline"
          >
            Aganitha.ai
          </Link>{" "}
          All rights reserved.
        </footer>
      </div>
    </main>
  );
}
