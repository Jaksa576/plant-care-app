import type {
  PlantIdentificationCandidate,
  PlantIdentificationFailureCategory,
} from "@/lib/plant-identification/types";
import { normalizeCareProfileName } from "@/lib/care-profiles/normalize";

const PLANTNET_BASE_URL = "https://my-api.plantnet.org/v2/identify";
const PLANTNET_RESULT_LIMIT = 3;

export type PlantIdentificationFlow = "add-plant" | "plant-profile";

export type PlantIdentificationDiagnostic = {
  flow?: PlantIdentificationFlow;
  category: PlantIdentificationFailureCategory;
  reason: string;
  correlationId: string;
  status?: number | null;
  providerProject?: string | null;
  imageType?: string | null;
  imageSize?: number | null;
  resultCount?: number | null;
  normalizedCandidateCount?: number | null;
  exceptionName?: string | null;
  exceptionMessage?: string | null;
  payloadSummary?: Record<string, string | number | boolean | null> | null;
};

type PlantNetConfig = {
  apiKey: string;
  project: string;
};

export type PlantNetIdentifyResult =
  | { status: "success"; data: PlantIdentificationCandidate[]; diagnostic: PlantIdentificationDiagnostic }
  | { status: "no-candidates"; data: []; diagnostic: PlantIdentificationDiagnostic }
  | { status: "failure"; data: null; error: string; category: PlantIdentificationFailureCategory; diagnostic: PlantIdentificationDiagnostic };

type IdentifyOptions = {
  flow?: PlantIdentificationFlow;
  correlationId?: string;
};

function createCorrelationId() {
  return `pid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeMessage(message: string) {
  return message.replace(/api[-_ ]?key=[^\s&]+/gi, "api-key=[redacted]").slice(0, 160);
}

function getErrorName(error: unknown) {
  return error instanceof Error ? error.name : typeof error;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? sanitizeMessage(error.message) : "unknown error";
}

function getValueType(value: unknown) {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value;
}

function summarizePayload(value: unknown): Record<string, string | number | boolean | null> {
  if (!isRecord(value)) {
    return { topLevelType: getValueType(value) };
  }

  const keys = Object.keys(value).slice(0, 8).join(",");
  const results = value.results;
  const first = Array.isArray(results) ? results[0] : null;
  const firstRecord = isRecord(first) ? first : null;
  const species = firstRecord?.species;

  return {
    topLevelType: "object",
    topLevelKeys: keys || null,
    hasResults: Object.prototype.hasOwnProperty.call(value, "results"),
    resultsType: getValueType(results),
    resultCount: Array.isArray(results) ? results.length : null,
    firstItemType: getValueType(first),
    firstHasSpecies: firstRecord ? Object.prototype.hasOwnProperty.call(firstRecord, "species") : null,
    firstSpeciesType: getValueType(species),
  };
}

function logIdentificationDiagnostic(diagnostic: PlantIdentificationDiagnostic) {
  console.error("[plant-identification]", diagnostic);
}

function createDiagnostic(input: {
  flow?: PlantIdentificationFlow;
  category: PlantIdentificationFailureCategory;
  reason: string;
  correlationId: string;
  config?: PlantNetConfig;
  image?: Blob;
  status?: number | null;
  resultCount?: number | null;
  normalizedCandidateCount?: number | null;
  error?: unknown;
  payload?: unknown;
}): PlantIdentificationDiagnostic {
  return {
    flow: input.flow,
    category: input.category,
    reason: input.reason,
    correlationId: input.correlationId,
    status: input.status ?? null,
    providerProject: input.config?.project ?? null,
    imageType: input.image?.type || null,
    imageSize: input.image?.size ?? null,
    resultCount: input.resultCount ?? null,
    normalizedCandidateCount: input.normalizedCandidateCount ?? null,
    exceptionName: input.error ? getErrorName(input.error) : null,
    exceptionMessage: input.error ? getErrorMessage(input.error) : null,
    payloadSummary: input.payload === undefined ? null : summarizePayload(input.payload),
  };
}

function failure(input: {
  category: PlantIdentificationFailureCategory;
  reason: string;
  message: string;
  correlationId: string;
  flow?: PlantIdentificationFlow;
  config?: PlantNetConfig;
  image?: Blob;
  status?: number | null;
  error?: unknown;
  payload?: unknown;
  resultCount?: number | null;
  normalizedCandidateCount?: number | null;
}): PlantNetIdentifyResult {
  const diagnostic = createDiagnostic(input);
  logIdentificationDiagnostic(diagnostic);
  return { status: "failure", data: null, error: input.message, category: input.category, diagnostic };
}

function noCandidates(input: {
  reason: string;
  correlationId: string;
  flow?: PlantIdentificationFlow;
  config?: PlantNetConfig;
  image?: Blob;
  payload?: unknown;
  resultCount?: number | null;
  normalizedCandidateCount?: number | null;
}): PlantNetIdentifyResult {
  const diagnostic = createDiagnostic({ ...input, category: "provider_unexpected_shape" });
  logIdentificationDiagnostic(diagnostic);
  return { status: "no-candidates", data: [], diagnostic };
}

function getProviderFailure(status: number): { category: PlantIdentificationFailureCategory; message: string } {
  if (status === 401 || status === 403) return { category: "provider_auth", message: "Plant identification is not configured correctly right now. You can still save this plant manually." };
  if (status === 413) return { category: "provider_payload_too_large", message: "That photo was too large for identification. Try a smaller JPG or PNG, or continue manually." };
  if (status === 429) return { category: "provider_rate_limit", message: "Plant identification is temporarily rate-limited. Try again later or continue manually." };
  if (status === 400) return { category: "provider_invalid_request", message: "The identification provider could not use that photo. Try a clearer JPG or PNG, or continue manually." };
  if (status >= 500) return { category: "provider_unavailable", message: "Plant identification is temporarily unavailable. Your plant details are still editable." };
  return { category: "provider_unavailable", message: "Plant identification could not process this photo. Your plant details are still editable." };
}

function getConfidenceLabel(score: number): PlantIdentificationCandidate["confidenceLabel"] {
  if (score >= 0.75) return "strong";
  if (score >= 0.45) return "possible";
  return "low";
}

function getPlantNetImageFilename(imageType: string) {
  return imageType === "image/png" ? "plant-photo.png" : "plant-photo.jpg";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function readCommonName(value: unknown) {
  if (Array.isArray(value)) return value.map(readString).find(Boolean) ?? null;
  const singleValue = readString(value);
  return singleValue || null;
}

function readScore(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(value, 1));
}

export function normalizePlantNetCandidate(value: unknown): PlantIdentificationCandidate | null {
  try {
    if (!isRecord(value) || !isRecord(value.species)) return null;
    const species = value.species;
    const scientificName = readString(species.scientificNameWithoutAuthor) || readString(species.scientificName);
    if (!scientificName) return null;
    const confidenceScore = readScore(value.score);
    if (confidenceScore === null) return null;
    return {
      provider: "plantnet",
      scientificName,
      commonName: readCommonName(species.commonNames),
      confidenceScore,
      confidenceLabel: getConfidenceLabel(confidenceScore),
      alternateScientificNames: [],
    };
  } catch {
    return null;
  }
}

export function groupSimilarCandidates(candidates: PlantIdentificationCandidate[]) {
  try {
    const byKey = new Map<string, PlantIdentificationCandidate>();
    for (const candidate of candidates) {
      const scientificKey = normalizeCareProfileName(candidate.scientificName);
      const commonKey = normalizeCareProfileName(candidate.commonName);
      const key = commonKey || scientificKey;
      if (!key) continue;
      const existing = byKey.get(key);
      if (!existing || candidate.confidenceScore > existing.confidenceScore) {
        byKey.set(key, { ...candidate, alternateScientificNames: existing ? [existing.scientificName] : [] });
      } else if (existing.scientificName !== candidate.scientificName) {
        existing.alternateScientificNames = [...new Set([...existing.alternateScientificNames, candidate.scientificName])];
      }
    }
    return [...byKey.values()].sort((a, b) => b.confidenceScore - a.confidenceScore).slice(0, PLANTNET_RESULT_LIMIT);
  } catch (error) {
    throw new Error(`candidate grouping failed: ${getErrorMessage(error)}`);
  }
}

export async function identifyPlantWithPlantNet(
  config: PlantNetConfig,
  image: Blob,
  options: IdentifyOptions = {},
): Promise<PlantNetIdentifyResult> {
  const correlationId = options.correlationId ?? createCorrelationId();

  if (image.size <= 0) {
    return failure({ category: "invalid_input", reason: "empty-image", message: "That image could not be read. Choose a JPG or PNG photo and try again.", correlationId, flow: options.flow, config, image });
  }

  const endpoint = new URL(`${PLANTNET_BASE_URL}/${encodeURIComponent(config.project)}`);
  endpoint.searchParams.set("api-key", config.apiKey);
  endpoint.searchParams.set("lang", "en");
  endpoint.searchParams.set("nb-results", String(PLANTNET_RESULT_LIMIT));

  let response: Response;
  try {
    const formData = new FormData();
    formData.append("images", image, getPlantNetImageFilename(image.type));
    formData.append("organs", "auto");
    response = await fetch(endpoint, { method: "POST", body: formData });
  } catch (error) {
    return failure({ category: "network_error", reason: "provider-fetch-threw", message: "Plant identification could not reach the provider right now. Your plant details are still editable.", correlationId, flow: options.flow, config, image, error });
  }

  if (!response.ok) {
    const mapped = getProviderFailure(response.status);
    return failure({ category: mapped.category, reason: "provider-non-ok-response", message: mapped.message, correlationId, flow: options.flow, config, image, status: response.status });
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    return failure({ category: "provider_non_json", reason: "provider-json-parse-error", message: "Plant identification returned an unreadable response. Your plant details are still editable.", correlationId, flow: options.flow, config, image, error });
  }

  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    return failure({ category: "provider_unexpected_shape", reason: "provider-unexpected-response-shape", message: "Plant identification returned an unexpected response. Your plant details are still editable.", correlationId, flow: options.flow, config, image, payload });
  }

  const results = payload.results;
  const candidates = results.map(normalizePlantNetCandidate).filter((candidate): candidate is PlantIdentificationCandidate => Boolean(candidate));

  let grouped: PlantIdentificationCandidate[];
  try {
    grouped = groupSimilarCandidates(candidates);
  } catch (error) {
    return failure({ category: "candidate_normalization_failed", reason: "candidate-normalization-failed", message: "Plant identification returned candidates we could not read safely. Your plant details are still editable.", correlationId, flow: options.flow, config, image, error, payload, resultCount: results.length, normalizedCandidateCount: candidates.length });
  }

  if (grouped.length === 0) {
    return noCandidates({ reason: "no-normalized-candidates", correlationId, flow: options.flow, config, image, payload, resultCount: results.length, normalizedCandidateCount: candidates.length });
  }

  return { status: "success", data: grouped, diagnostic: createDiagnostic({ flow: options.flow, category: "success", reason: "success", correlationId, config, image, resultCount: results.length, normalizedCandidateCount: grouped.length }) };
}
