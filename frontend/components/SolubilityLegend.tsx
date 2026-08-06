import { SOLUBILITY_CATEGORIES } from "@/utils/heatmapColors";

interface Props {
  categories?: { label: string; range: string; color: string }[];
}

export function SolubilityLegend({ categories = SOLUBILITY_CATEGORIES }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {categories.map((cat) => (
        <div key={cat.label} className="flex items-center gap-1.5">
          <span
            className="h-3.5 w-3.5 rounded-sm border border-border/40"
            style={{ backgroundColor: cat.color }}
          />
          <span className="text-xs text-muted-foreground">
            {cat.label} <span className="text-muted-foreground/70">({cat.range})</span>
          </span>
        </div>
      ))}
    </div>
  );
}
