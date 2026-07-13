import type { PlantIdentificationCandidate, PlantIdentificationStatus } from "@/lib/plant-identification/types";

export type PlantIdentificationState = {
  status: PlantIdentificationStatus;
  message: string | null;
  candidates: PlantIdentificationCandidate[];
};

export const genericIdentificationErrorState: PlantIdentificationState = {
  status: "error",
  message: "We couldn't check that photo right now. You can retry or continue manually.",
  candidates: [],
};

const allowedStatuses: PlantIdentificationStatus[] = ["idle", "success", "no-candidates", "error"];
const allowedLabels: PlantIdentificationCandidate["confidenceLabel"][] = ["strong", "possible", "low"];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function normalizeScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value));
}

export function normalizePlantIdentificationCandidate(
  value: unknown,
): PlantIdentificationCandidate | null {
  if (!isPlainRecord(value)) return null;
  if (value.provider !== "plantnet") return null;

  const scientificName = normalizeString(value.scientificName)?.trim();
  if (!scientificName) return null;

  const commonName = value.commonName === null ? null : normalizeString(value.commonName)?.trim();
  if (commonName === undefined) return null;

  const confidenceScore = normalizeScore(value.confidenceScore);
  if (confidenceScore === null) return null;

  if (!allowedLabels.includes(value.confidenceLabel as PlantIdentificationCandidate["confidenceLabel"])) {
    return null;
  }

  if (!Array.isArray(value.alternateScientificNames)) return null;
  if (value.alternateScientificNames.some((name) => typeof name !== "string")) return null;
  const alternateScientificNames = value.alternateScientificNames
    .map((name) => name.trim())
    .filter(Boolean);

  return {
    provider: "plantnet",
    scientificName,
    commonName: commonName || null,
    confidenceScore,
    confidenceLabel: value.confidenceLabel as PlantIdentificationCandidate["confidenceLabel"],
    alternateScientificNames,
  };
}

export function normalizePlantIdentificationState(value: unknown): PlantIdentificationState {
  if (!isPlainRecord(value)) return genericIdentificationErrorState;
  if (!allowedStatuses.includes(value.status as PlantIdentificationStatus)) {
    return genericIdentificationErrorState;
  }
  if (!(typeof value.message === "string" || value.message === null)) {
    return genericIdentificationErrorState;
  }
  if (!Array.isArray(value.candidates)) return genericIdentificationErrorState;

  const candidates = value.candidates.map(normalizePlantIdentificationCandidate);
  if (candidates.some((candidate) => candidate === null)) return genericIdentificationErrorState;

  const status = value.status as PlantIdentificationStatus;
  if (status !== "success" && candidates.length > 0) return genericIdentificationErrorState;

  return {
    status,
    message: value.message,
    candidates: candidates as PlantIdentificationCandidate[],
  };
}
