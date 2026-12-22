export const DELETION_REASONS = [
  "Too expensive",
  "Not posting enough",
  "Missing a platform/feature",
  "Found another tool",
  "Technical problems",
  "Privacy concerns",
  "Other",
] as const;

export type DeletionReason = (typeof DELETION_REASONS)[number];

export function isDeletionReason(value: unknown): value is DeletionReason {
  return (
    typeof value === "string" &&
    (DELETION_REASONS as readonly string[]).includes(value)
  );
}
