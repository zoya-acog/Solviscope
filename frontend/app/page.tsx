import Header from "@/components/Header";
import LandingPage from "@/components/LandingPage";
import Link from "next/link";

export const metadata = {
  title: "SolviScope-Mixtures | Solvent-Antisolvent Ranking Platform",
  description:
    "Rank-order solvent and solvent-antisolvent pairs for organic compounds using mixture-aware machine learning.",
};

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col bg-background">
      <Header alwaysVisible />
      <div className="flex flex-1 flex-col pt-[72px]">
        <div className="flex-1">
          <LandingPage />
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
