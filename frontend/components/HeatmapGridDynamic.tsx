"use client";

import { useMemo } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PureAnalysisData } from "./PureAnalysisResults";

interface HeatmapGridDynamicProps {
  results: PureAnalysisData;
  temperatures: number[];
}

function getDynamicColor(
  value: number,
  minValue: number,
  maxValue: number,
): string {
  const normalized = (value - minValue) / (maxValue - minValue);
  const grayValue = Math.round(200 * (1 - normalized));
  return `rgb(${grayValue}, ${grayValue}, ${grayValue})`;
}

function getCSSVariable(variable: string): string {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
}

function getSolubilityInfo(logS: number): {
  label: string;
  color: string;
  textColor: string;
} {
  if (logS >= 0.5) {
    return {
      label: "Excellent",
      color: getCSSVariable("--solubility-excellent") || "#006400",
      textColor:
        getCSSVariable("--solubility-excellent-foreground") || "#ffffff",
    };
  }
  if (logS >= -1.0) {
    return {
      label: "Good",
      color: getCSSVariable("--solubility-good") || "#90ee90",
      textColor: getCSSVariable("--solubility-good-foreground") || "#166534",
    };
  }
  if (logS >= -3.0) {
    return {
      label: "Moderate",
      color: getCSSVariable("--solubility-moderate") || "#ffd700",
      textColor:
        getCSSVariable("--solubility-moderate-foreground") || "#854d0e",
    };
  }
  if (logS >= -5.0) {
    return {
      label: "Poorly Soluble",
      color: getCSSVariable("--solubility-poor") || "#ff8c00",
      textColor: getCSSVariable("--solubility-poor-foreground") || "#9a3412",
    };
  }
  return {
    label: "Practically Insoluble",
    color: getCSSVariable("--solubility-insoluble") || "#8b0000",
    textColor:
      getCSSVariable("--solubility-insoluble-foreground") || "#ffffff",
  };
}

export default function HeatmapGridDynamic({
  results,
  temperatures,
}: HeatmapGridDynamicProps) {
  const cellSize = 30;
  const heatmapData = results.heatmap_data;

  const soluteLabel =
    results?.solute_name?.trim() ||
    (results?.solute_smiles
      ? results.solute_smiles.length > 40
        ? `${results.solute_smiles.slice(0, 40)}...`
        : results.solute_smiles
      : "");

  const { minValue, maxValue } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;

    heatmapData?.forEach((row: any) => {
      temperatures.forEach((temp) => {
        const value = row[temp.toString()];
        if (value !== undefined && value !== null && !isNaN(Number(value))) {
          const numValue = Number(value);
          min = Math.min(min, numValue);
          max = Math.max(max, numValue);
        }
      });
    });

    return { minValue: min, maxValue: max };
  }, [heatmapData, temperatures]);

  const legendCategories = [
    {
      label: "Excellent",
      range: "\u2265 0.5",
      colorClass: "legend-solubility-excellent",
    },
    {
      label: "Good",
      range: "-1.0 to 0.5",
      colorClass: "legend-solubility-good",
    },
    {
      label: "Moderate",
      range: "-3.0 to -1.0",
      colorClass: "legend-solubility-moderate",
    },
    {
      label: "Poor",
      range: "-5.0 to -3.0",
      colorClass: "legend-solubility-poor",
    },
    {
      label: "Insoluble",
      range: "< -5.0",
      colorClass: "legend-solubility-insoluble",
    },
  ];

  const generateTicks = () => {
    const range = maxValue - minValue;
    const numTicks = 6;
    const ticks = [];
    for (let i = 0; i < numTicks; i++) {
      const value = maxValue - (range * i) / (numTicks - 1);
      ticks.push(value);
    }
    return ticks;
  };

  const ticks = generateTicks();

  return (
    <TooltipProvider delayDuration={200}>
      <div className="w-full">
        <div className="mb-4 text-center">
          <h3 className="text-base font-bold text-foreground">
            Predicted solubility in different solvents across temperature
            (Dynamic Scale)
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Solute: {soluteLabel}
          </p>
        </div>

        <div className="flex gap-2 items-start justify-center">
          <div className="flex flex-col min-w-[180px]">
            {heatmapData?.map((row: any) => (
              <div
                key={row.solvent}
                className="text-xs font-medium text-foreground text-right pr-2 truncate"
                style={{ height: `${cellSize}px`, lineHeight: `${cellSize}px` }}
                title={row.solvent}
              >
                {row.solvent}
              </div>
            ))}
          </div>

          <div className="flex flex-col border border-border rounded-lg overflow-hidden">
            <div className="flex flex-col">
              {heatmapData?.map((row: any, rowIndex: number) => (
                <div key={rowIndex} className="flex">
                  {temperatures.map((temp) => {
                    const value = row[temp.toString()];
                    const mgMlValue = row[`${temp}_mg_ml`];
                    const isValid =
                      value !== undefined &&
                      value !== null &&
                      !isNaN(Number(value));

                    if (!isValid) {
                      return (
                        <div
                          key={temp}
                          className="flex items-center justify-center bg-muted border border-border"
                          style={{
                            width: `${cellSize}px`,
                            height: `${cellSize}px`,
                          }}
                        >
                          <span className="text-[8px] text-muted-foreground">
                            N/A
                          </span>
                        </div>
                      );
                    }

                    const numValue = Number(value);
                    const numMgMl =
                      mgMlValue !== undefined && mgMlValue !== null
                        ? Number(mgMlValue)
                        : null;

                    const cellColor = getDynamicColor(
                      numValue,
                      minValue,
                      maxValue,
                    );

                    const {
                      color: badgeColor,
                      textColor: badgeTextColor,
                      label,
                    } = getSolubilityInfo(numValue);

                    return (
                      <Tooltip key={temp}>
                        <TooltipTrigger asChild>
                          <div
                            className="cursor-pointer transition-all duration-200 border-2 hover:scale-110 hover:z-10 relative"
                            style={{
                              width: `${cellSize}px`,
                              height: `${cellSize}px`,
                              backgroundColor: cellColor,
                              borderColor: "transparent",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.borderColor = "#ffffff";
                              e.currentTarget.style.boxShadow = `0 0 16px 4px rgba(255, 255, 255, 0.6), 0 0 8px 2px ${cellColor}`;
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.borderColor = "transparent";
                              e.currentTarget.style.boxShadow = "none";
                            }}
                          />
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[200px] bg-gray-900 opacity-90">
                          <div className="flex flex-col space-y-1.5">
                            <div className="text-sm font-semibold">
                              {row.solvent}
                            </div>
                            <div className="text-xs space-y-0.5">
                              <div>
                                <span className="font-semibold">
                                  Temperature:
                                </span>{" "}
                                {temp}K
                              </div>
                              <div>
                                <span className="font-semibold">
                                  Predicted LogS:
                                </span>{" "}
                                {numValue.toFixed(2)}
                              </div>
                              {numMgMl !== null && (
                                <div>
                                  <span className="font-semibold">
                                    Solubility:
                                  </span>{" "}
                                  {numMgMl.toFixed(2)} mg/mL
                                </div>
                              )}
                            </div>
                            <div
                              className="inline-block px-2 py-1 rounded text-xs font-semibold self-start"
                              style={{
                                backgroundColor: badgeColor,
                                color: badgeTextColor,
                              }}
                            >
                              {label}
                            </div>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="flex border-t border-border">
              {temperatures.map((temp) => (
                <div
                  key={temp}
                  className="text-xs font-medium text-center text-foreground bg-muted"
                  style={{
                    width: `${cellSize}px`,
                    height: "28px",
                    lineHeight: "28px",
                  }}
                >
                  {temp}
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-2 ml-4">
            <div
              className="relative border border-border rounded"
              style={{
                width: "20px",
                height: `${heatmapData ? heatmapData.length * cellSize : 0}px`,
                background:
                  "linear-gradient(to bottom, #000, rgb(200,200,200))",
              }}
            />

            <div
              className="relative"
              style={{
                height: `${heatmapData ? heatmapData.length * cellSize : 0}px`,
              }}
            >
              {ticks.map((tick, index) => {
                const percentage =
                  ((maxValue - tick) / (maxValue - minValue)) * 100;
                return (
                  <div
                    key={index}
                    className="absolute text-xs font-medium text-foreground"
                    style={{
                      top: `${percentage}%`,
                      transform: "translateY(-50%)",
                    }}
                  >
                    {tick.toFixed(1)}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 ml-6">
            <div className="text-xs font-semibold text-foreground mb-1">
              Predicted LogS (mol/L)
            </div>
            {legendCategories.map((category, index) => (
              <div key={index} className="flex items-center gap-2">
                <div
                  className={`${category.colorClass} w-6 h-6 rounded border border-border`}
                />
                <div className="flex flex-col">
                  <span className="text-xs font-medium text-foreground">
                    {category.label}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {category.range}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="text-center mt-3">
          <p className="text-xs font-semibold text-foreground">
            Temperature (K)
          </p>
        </div>
      </div>
    </TooltipProvider>
  );
}
