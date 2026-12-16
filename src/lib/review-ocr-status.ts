export type ReviewOcrMode = "automatic" | "failed" | "manual";

export function getReviewOcrMode(
  documentStatus: string | null | undefined,
  extractedStatus: unknown,
  error: unknown,
): ReviewOcrMode {
  const status = (documentStatus ?? "").trim().toUpperCase();
  const extracted = typeof extractedStatus === "string" ? extractedStatus.trim().toUpperCase() : "";
  if (status === "FAILED" || status === "OCR_FAILED" || extracted === "FAILED" ||
      extracted === "OCR_FAILED" || (typeof error === "string" && error.trim().length > 0)) {
    return "failed";
  }
  if (status === "MANUAL_REVIEW" || extracted === "MANUAL_REVIEW") return "manual";
  return "automatic";
}

// Stored values remain available to the reviewer; an unsuccessful automatic read
// is not evidence that any of those values came from this file's OCR or MRZ.
export function classifyReviewFieldSources<T extends string>(
  sources: Record<string, T>,
  mode: ReviewOcrMode,
): Record<string, T | "RECORD"> {
  if (mode === "automatic") return sources;
  return Object.fromEntries(
    Object.entries(sources).map(([field, source]) =>
      [field, source === "OCR" || source === "MRZ" ? "RECORD" : source],
    ),
  );
}
