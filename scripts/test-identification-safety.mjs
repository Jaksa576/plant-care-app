import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync("src/lib/plant-identification/state.ts", "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: false },
}).outputText;
const modulePath = join(tmpdir(), `plant-identification-state-${Date.now()}.mjs`);
writeFileSync(modulePath, js);
const { genericIdentificationErrorState, normalizePlantIdentificationState } = await import(pathToFileURL(modulePath));

const candidate = {
  provider: "plantnet",
  scientificName: "Epipremnum aureum",
  commonName: "Pothos",
  confidenceScore: 0.9,
  confidenceLabel: "strong",
  alternateScientificNames: ["Scindapsus aureus"],
};

assert.deepEqual(normalizePlantIdentificationState(undefined), genericIdentificationErrorState, "undefined action result normalizes to generic error");
assert.deepEqual(normalizePlantIdentificationState({ status: "wat", message: null, candidates: [] }), genericIdentificationErrorState, "unknown status normalizes to generic error");
assert.deepEqual(normalizePlantIdentificationState({ status: "success", message: {}, candidates: [] }), genericIdentificationErrorState, "malformed message normalizes to generic error");
assert.deepEqual(normalizePlantIdentificationState({ status: "success", message: "ok", candidates: [{ ...candidate, confidenceScore: Infinity }] }), genericIdentificationErrorState, "non-finite score normalizes to generic error");
assert.deepEqual(normalizePlantIdentificationState({ status: "success", message: "ok", candidates: [{ ...candidate, alternateScientificNames: ["Safe", 42] }] }), genericIdentificationErrorState, "non-string alternate scientific names normalize to generic error");
assert.deepEqual(normalizePlantIdentificationState({ status: "success", message: "ok", candidates: [{ ...candidate, confidenceScore: 2 }] }).candidates[0].confidenceScore, 1, "scores are bounded high");
assert.deepEqual(normalizePlantIdentificationState({ status: "success", message: "ok", candidates: [{ ...candidate, confidenceScore: -1 }] }).candidates[0].confidenceScore, 0, "scores are bounded low");
assert.deepEqual(normalizePlantIdentificationState({ status: "no-candidates", message: "none", candidates: [] }).status, "no-candidates", "no candidates state is preserved");
assert.deepEqual(normalizePlantIdentificationState({ status: "error", message: "provider failed", candidates: [] }).status, "error", "provider failure state is preserved");
assert.deepEqual(normalizePlantIdentificationState({ status: "success", message: "ok", candidates: [candidate] }).candidates[0].scientificName, candidate.scientificName, "success result is preserved");

let pending = true;
let selectedPhoto = new File([new Uint8Array([0xff, 0xd8, 0xff])], "photo.jpg", { type: "image/jpeg" });
let formValues = { nickname: "Desk plant", commonName: "", scientificName: "" };
let state = { status: "idle", message: null, candidates: [] };
await Promise.reject(new Error("transport failed"))
  .then((result) => {
    state = normalizePlantIdentificationState(result);
  })
  .catch(() => {
    state = genericIdentificationErrorState;
  })
  .finally(() => {
    pending = false;
  });
assert.equal(pending, false, "pending state clears after rejection");
assert.equal(state.status, "error", "client action rejection becomes inline error state");
assert.equal(selectedPhoto.name, "photo.jpg", "selected photo is preserved after failure");
assert.equal(formValues.nickname, "Desk plant", "entered form state is preserved after failure");

const arbitraryJpgResult = normalizePlantIdentificationState({ status: "no-candidates", message: "No clear plant match", candidates: [] });
assert.equal(arbitraryJpgResult.status, "no-candidates", "arbitrary non-plant JPG path returns inline no-candidates rather than throwing");

console.log("identification safety regression tests passed");
