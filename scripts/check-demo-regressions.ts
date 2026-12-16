import assert from "node:assert/strict";
import { DocumentType, LocationStatus, type Candidate, type Document } from "@prisma/client";
import config from "../next.config";
import { getArrivalReadiness } from "../src/lib/arrival-readiness";
import { getCandidateDocumentChecklist } from "../src/lib/document-checklist";
import { normalizeImportedPhone } from "../src/lib/imported-phone";
import { getLegalBlockingFollowUps, parseStructuredLegalOutcome } from "../src/lib/legal-outcome";
import { addWarsawCalendarDays, formatWarsawDateTime, parseArrivalDate, toWarsawDateTimeInput } from "../src/lib/logistics-time";
import { getCandidateOperationalAlerts, type OperationalCandidate } from "../src/lib/operational-alerts-shared";

import { classifyReviewFieldSources, getReviewOcrMode } from "../src/lib/review-ocr-status";

async function main() {
  const savedFields = { firstName: "OCR", expiryDate: "MRZ", notes: "MANUAL", city: "CANDIDATE" } as const;
  const legacyFailure = getReviewOcrMode("VERIFIED", "OCR_FAILED", "No se extrajeron campos");
  assert.equal(legacyFailure, "failed");
  assert.deepEqual(classifyReviewFieldSources(savedFields, legacyFailure), {
    firstName: "RECORD", expiryDate: "RECORD", notes: "MANUAL", city: "CANDIDATE",
  });
  assert.equal(getReviewOcrMode("REVIEW_REQUIRED", undefined, "Error persistido"), "failed");
  assert.equal(getReviewOcrMode("FAILED", undefined, undefined), "failed");
  assert.equal(getReviewOcrMode("manual_review", undefined, " "), "manual");
  assert.equal(classifyReviewFieldSources(savedFields, "manual").expiryDate, "RECORD");
  const successfulOcr = getReviewOcrMode("REVIEW_REQUIRED", "OCR_CAPTURED", "");
  assert.equal(successfulOcr, "automatic");
  assert.deepEqual(classifyReviewFieldSources(savedFields, successfulOcr), savedFields);

  assert.equal(normalizeImportedPhone("Tel: +48 (600) 123-456"), "+48600123456");
  assert.equal(normalizeImportedPhone(600123456), "600123456");
  for (const x of [undefined, "", "13/12/2026", "2026-12-13", "QA-FAKE-20261213", "cmxpumfpu000sv1jxg1pgndsw"]) {
    assert.equal(normalizeImportedPhone(x), null, String(x));
  }

  for (const [wall, utc] of [
    ["2026-12-17T10:00", "2026-12-17T09:00:00.000Z"],
    ["2027-07-17T10:00", "2027-07-17T08:00:00.000Z"],
  ]) {
    const date = parseArrivalDate(wall);
    assert.equal(date.toISOString(), utc);
    assert.equal(toWarsawDateTimeInput(date), wall);
    assert.match(formatWarsawDateTime(date, "es"), /10:00/);
  }
  assert.equal(parseArrivalDate("2026-12-17T10:00:00+01:00").toISOString(), "2026-12-17T09:00:00.000Z");
  for (const invalid of ["2026-02-31T10:00", "2026-02-31T10:00Z", "2027-03-28T02:30", "2027-10-31T02:30", ""]) {
    assert.throws(() => parseArrivalDate(invalid), invalid);
  }
  assert.equal(addWarsawCalendarDays(parseArrivalDate("2027-03-27T00:00"), 7).toISOString(), "2027-04-02T22:00:00.000Z");

  const future = new Date(Date.now() + 180 * 24 * 3600_000);
  const placeholder = { type: DocumentType.PASSPORT, isVerified: false, number: null, expiryDate: null } as Document;
  const passport = { type: DocumentType.PASSPORT, isVerified: true, number: "QA-ONLY", expiryDate: future, extractedData: { documentDisposition: "PRIMARY" } } as unknown as Document;
  const candidate = {
    firstName: "QA",
    status: "APROBADO",
    locationStatus: LocationStatus.EN_ORIGEN,
    reviewNotes: "Categoria: Aprobacion con seguimiento operativo\nAcciones: Preparar para logística",
    accommodation: "Ficticio",
    arrivalNotes: "Ficticias",
    documents: [placeholder, passport],
    logistics: [{ arrivalDate: new Date(Date.now() + 3600_000), createdAt: new Date(), pickedUpBy: "QA" }],
  } as unknown as OperationalCandidate;
  assert.equal(getCandidateDocumentChecklist(candidate).isReadyForLegal, true);
  assert.equal(getCandidateDocumentChecklist({ ...candidate, documents: [passport, placeholder] }).isReadyForLegal, true);
  assert.equal(getCandidateDocumentChecklist({ ...candidate, documents: [placeholder] }).isReadyForLegal, false);
  assert.equal(getCandidateDocumentChecklist({ ...candidate, documents: [{ ...passport, extractedData: { documentDisposition: "SUPPORTING" } }] }).isReadyForLegal, false);
  assert.deepEqual(getLegalBlockingFollowUps(parseStructuredLegalOutcome("Acciones: Preparar para logística, Solicitar nuevo pasaporte")), ["Solicitar nuevo pasaporte"]);
  assert.equal(getArrivalReadiness(candidate).legalFollowUpOpen, false);
  assert.equal(getCandidateOperationalAlerts(candidate).some((alert) => alert.type === "LOGISTICS_LEGAL_BLOCKER"), false);
  const blocked = { ...candidate, reviewNotes: "Acciones: Preparar para logistica, Solicitar nuevo pasaporte" } satisfies Candidate;
  assert.equal(getCandidateOperationalAlerts(blocked).some((alert) => alert.type === "LOGISTICS_LEGAL_BLOCKER"), true);

  const rules = await config.headers!();
  assert.equal(rules[0].headers.find(({ key }) => key === "X-Frame-Options")?.value, "DENY");
  assert.equal(rules.filter(({ headers }) => headers.some(({ key, value }) => key === "X-Frame-Options" && value === "SAMEORIGIN")).length, 1);
  assert.equal(rules.at(-1)?.source, "/api/documents/:id");
  assert.equal(rules.at(-1)?.headers.find(({ key }) => key === "Content-Security-Policy")?.value, "frame-ancestors 'self'");
  console.log("Demo regressions: phone, Warsaw time (winter/summer/DST), passport, operational follow-up and scoped PDF frame headers OK.");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
