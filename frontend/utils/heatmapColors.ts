export interface SolubilityColorInfo {
  label: string;
  color: string;
  textColor: string;
}

const EXCELLENT_COLOR = "#006400";
const GOOD_COLOR = "#90ee90";
const MODERATE_COLOR = "#ffd700";
const POOR_COLOR = "#ff8c00";
const INSOLUBLE_COLOR = "#8b0000";

export function getSolubilityInfo(logS: number): SolubilityColorInfo {
  if (logS >= 0.5) {
    return {
      label: "Excellent",
      color: EXCELLENT_COLOR,
      textColor: "#ffffff",
    };
  }
  if (logS >= -1.0) {
    return {
      label: "Good",
      color: GOOD_COLOR,
      textColor: "#166534",
    };
  }
  if (logS >= -3.0) {
    return {
      label: "Moderate",
      color: MODERATE_COLOR,
      textColor: "#854d0e",
    };
  }
  if (logS >= -5.0) {
    return {
      label: "Poorly Soluble",
      color: POOR_COLOR,
      textColor: "#9a3412",
    };
  }
  return {
    label: "Practically Insoluble",
    color: INSOLUBLE_COLOR,
    textColor: "#ffffff",
  };
}

export const SOLUBILITY_CATEGORIES: { label: string; range: string; color: string }[] = [
  { label: "Excellent", range: "\u2265 0.5", color: EXCELLENT_COLOR },
  { label: "Good", range: "-1.0 to 0.5", color: GOOD_COLOR },
  { label: "Moderate", range: "-3.0 to -1.0", color: MODERATE_COLOR },
  { label: "Poor", range: "-5.0 to -3.0", color: POOR_COLOR },
  { label: "Insoluble", range: "< -5.0", color: INSOLUBLE_COLOR },
];

export function getBinarySolubilityInfo(logS: number): SolubilityColorInfo {
  if (logS >= 1.0) {
    return {
      label: "Excellent",
      color: EXCELLENT_COLOR,
      textColor: "#ffffff",
    };
  }
  if (logS >= 0.0) {
    return {
      label: "Good",
      color: GOOD_COLOR,
      textColor: "#166534",
    };
  }
  if (logS >= -2.0) {
    return {
      label: "Moderate",
      color: MODERATE_COLOR,
      textColor: "#854d0e",
    };
  }
  if (logS >= -4.0) {
    return {
      label: "Poor",
      color: POOR_COLOR,
      textColor: "#9a3412",
    };
  }
  return {
    label: "Insoluble",
    color: INSOLUBLE_COLOR,
    textColor: "#ffffff",
  };
}

export const BINARY_SOLUBILITY_CATEGORIES: { label: string; range: string; color: string }[] = [
  { label: "Excellent", range: "\u2265 1.0", color: EXCELLENT_COLOR },
  { label: "Good", range: "0.0 to 1.0", color: GOOD_COLOR },
  { label: "Moderate", range: "-2.0 to 0.0", color: MODERATE_COLOR },
  { label: "Poor", range: "-4.0 to -2.0", color: POOR_COLOR },
  { label: "Insoluble", range: "< -4.0", color: INSOLUBLE_COLOR },
];
