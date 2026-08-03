"use client";

import { useRouter } from "next/navigation";

/* ─────────────────────────────────────────────────────────
   ICON COMPONENTS  (inline SVGs matching the screenshot)
───────────────────────────────────────────────────────── */



/** Step 1 – Solute: single molecule / hexagon */
function IconSolute() {
  return (
    <svg viewBox="0 0 40 40" fill="none" className="h-8 w-8 stroke-primary" strokeWidth={1.5}>
      <polygon points="20,6 30,12 30,24 20,30 10,24 10,12" />
      <circle cx="20" cy="18" r="4" fill="currentColor" className="text-primary" fillOpacity="0.2" />
    </svg>
  );
}

/** Step 2 – Solvents: flask / beaker */
function IconSolvent() {
  return (
    <svg viewBox="0 0 40 40" fill="none" className="h-8 w-8 stroke-primary" strokeWidth={1.5}>
      <path d="M14 8 L14 18 L8 30 C8 33 10 35 14 35 L26 35 C30 35 32 33 32 30 L26 18 L26 8" />
      <line x1="12" y1="14" x2="28" y2="14" />
      <line x1="12" y1="20" x2="28" y2="20" />
    </svg>
  );
}

/** Step 3 – Validate: grid/table */
function IconValidate() {
  return (
    <svg viewBox="0 0 40 40" fill="none" className="h-8 w-8 stroke-primary" strokeWidth={1.5}>
      <rect x="6" y="8" width="28" height="24" rx="2" />
      <line x1="6" y1="16" x2="34" y2="16" />
      <line x1="6" y1="24" x2="34" y2="24" />
      <line x1="16" y1="8" x2="16" y2="32" />
      <line x1="26" y1="8" x2="26" y2="32" />
    </svg>
  );
}

/** Step 4 – Rank: brain */
function IconPredict() {
  return (
    <svg viewBox="0 0 40 40" fill="none" className="h-8 w-8 stroke-primary" strokeWidth={1.5}>
      <path d="M20 8 C14 8 8 12 8 19 C8 25 12 30 20 32 C28 30 32 25 32 19 C32 12 26 8 20 8Z" />
      <line x1="20" y1="8" x2="20" y2="32" />
      <path d="M8 19 Q14 17 20 20 Q26 23 32 19" />
      <circle cx="14" cy="14" r="2" fill="currentColor" className="text-primary" />
      <circle cx="26" cy="14" r="2" fill="currentColor" className="text-primary" />
    </svg>
  );
}

/* ─────────────────────────────────────────────────────────
   DATA
───────────────────────────────────────────────────────── */
const steps = [
  {
    id: 1,
    Icon: IconSolute,
    title: "Solute",
    desc: "Enter the SMILES of your compound of interest.",
  },
  {
    id: 2,
    Icon: IconSolvent,
    title: "Solvents",
    desc: "Choose or upload the pure solvents and binary solvent systems to evaluate.",
  },
  {
    id: 3,
    Icon: IconValidate,
    title: "Validate",
    desc: "We validate your inputs and assess the model's domain of applicability for the selected solvent systems.",
  },
  {
    id: 4,
    Icon: IconPredict,
    title: "Rank",
    desc: "Our model ranks pure solvents and binary solvent systems, helping identify the most promising candidates for your compound across mixture compositions.",
  },
];

/* ─────────────────────────────────────────────────────────
   MAIN COMPONENT
───────────────────────────────────────────────────────── */
export default function LandingPage() {
  const router = useRouter();

  return (
    <div className="h-full bg-background text-foreground">
      {/* ── HERO ──────────────────────────────────────────────────── */}
      <section className="flex flex-col items-center justify-center px-6 pb-6 pt-10 text-center">
        {/* Title */}
        <h1 className="mb-2 text-4xl font-black tracking-tight text-foreground md:text-5xl">
          SOLVISCOPE
        </h1>
        <p className="mb-4 text-lg font-semibold text-muted-foreground">
          Pure + Binary Solvent System Ranking Platform
        </p>

        {/* Info Text */}
        <p className="max-w-3xl text-sm text-muted-foreground leading-relaxed">
          SolviScope ranks pure and binary solvent systems for organic compounds using a mixture-aware machine learning platform. Designed to help researchers prioritize the most promising solvent systems for testing, reducing experimental workload while accelerating purification, crystallization, and formulation workflows.
        </p>

        {/* CTA button */}
        <div className="mb-6 mt-6">
          <button
            type="button"
            onClick={() => router.push("/predict")}
            className="rounded-lg bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/20 hover:opacity-90 active:scale-95 transition-all"
          >
            Start Ranking
          </button>
        </div>
      </section>

      {/* ── MAIN CONTENT CARD ─────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-4 pb-8">
        <div className="rounded-xl border border-border bg-card p-6 shadow-lg shadow-primary/5">

          {/* ── HOW IT WORKS ──────────────────────────────────────── */}
          <div className="mb-6">
            <h2 className="mb-4 text-lg font-bold text-foreground text-center">How It Works</h2>

            {/* Steps row */}
            <div className="grid grid-cols-4 gap-0">
              {steps.map((step, idx) => {
                const { Icon } = step;
                return (
                  <div key={step.id} className="relative flex flex-col items-center text-center">
                    {/* Step number badge */}
                    <div className="mb-3 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-accent text-xs font-semibold text-accent-foreground shadow-sm">
                      {step.id}
                    </div>

                    {/* Icon circle + dashed connector */}
                    <div className="relative flex w-full items-center justify-center">
                      {/* Dashed line: left side (not for first) */}
                      {idx > 0 && (
                        <div
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-border"
                          style={{ width: "calc(50% - 28px)", right: "auto" }}
                        />
                      )}
                      {/* Icon container */}
                      <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full border border-border bg-accent shadow-sm">
                        <Icon />
                      </div>
                      {/* Dashed line: right side (not for last) */}
                      {idx < steps.length - 1 && (
                        <div
                          aria-hidden="true"
                          className="absolute right-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-border"
                          style={{ width: "calc(50% - 28px)", left: "auto" }}
                        />
                      )}
                    </div>

                    {/* Label & description */}
                    <p className="mt-3 text-sm font-bold text-foreground">{step.title}</p>
                    <p className="mt-1 px-1 text-[11px] leading-snug text-muted-foreground">
                      {step.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      </section>
    </div>
  );
}
