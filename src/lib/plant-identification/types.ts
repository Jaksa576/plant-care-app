export type PlantIdentificationCandidate = {
  provider: "plantnet";
  scientificName: string;
  commonName: string | null;
  confidenceScore: number;
  confidenceLabel: "strong" | "possible" | "low";
  alternateScientificNames: string[];
};

export type PlantIdentificationStatus = "idle" | "success" | "no-candidates" | "error";

export type PlantIdentificationFailureCategory =
  | "success"
  | "invalid_input"
  | "missing_config"
  | "network_error"
  | "provider_auth"
  | "provider_rate_limit"
  | "provider_payload_too_large"
  | "provider_invalid_request"
  | "provider_unavailable"
  | "provider_non_json"
  | "provider_unexpected_shape"
  | "candidate_normalization_failed"
  | "client_or_action_unexpected_error";
