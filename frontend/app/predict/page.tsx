import Header from "@/components/Header";
import PredictionWizard from "@/components/PredictionWizard";
import Link from "next/link";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";

export const metadata = {
  title: "SolviScope-Mixtures | Solvent-Antisolvent Ranking Tool",
  description: "Rank-order solvent and solvent-antisolvent pairs for organic compounds.",
};

export default function PredictPage() {
  return (
    <main className="h-screen overflow-hidden bg-background">
      <Header />
      <div className="flex h-screen flex-col overflow-hidden pt-[72px]">
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="animate-spin w-8 h-8 text-primary" /></div>}>
            <PredictionWizard />
          </Suspense>
        </div>
        <footer className="flex-shrink-0 border-t border-border bg-card/95 px-6 py-5 text-center text-sm text-muted-foreground">
          Copyright © 2017-2026{" "}
          <Link href="https://www.aganitha.ai/" className="font-medium text-primary hover:underline">
            Aganitha.ai
          </Link>{" "}
          All rights reserved.
        </footer>
      </div>
    </main>
  );
}
