/**
 * Pure helpers for Meta's Instagram rupload protocol.
 *
 * Meta expects ONE POST whose body runs from `offset` to end-of-file
 * (offset header = first byte sent, file_size = total bytes). Sending
 * small partial chunks as separate POSTs does not advance Meta's
 * accepted offset — it later rejects with 412 OffsetInvalidError:
 * "Maximum accepted offset: 0, offset received: N".
 * If an upload is interrupted, resume by re-POSTing from the offset
 * Meta says it accepted, with the remaining bytes as the body.
 */

/** Extract "Maximum accepted offset: N" from a Meta rupload error. */
export function parseMaximumAcceptedOffset(text: string): number | null {
  const match = /Maximum accepted offset:\s*(\d+)/i.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/**
 * Decide the offset to resume from after a 412. Returns null when
 * resuming cannot make progress (already complete, or Meta's accepted
 * offset is out of range), so callers fail instead of looping.
 */
export function nextResumeOffset(
  fileSize: number,
  maximumAcceptedOffset: number | null,
): number | null {
  if (maximumAcceptedOffset === null) return null;
  if (maximumAcceptedOffset < 0 || maximumAcceptedOffset >= fileSize) return null;
  return maximumAcceptedOffset;
}

/** Bytes remaining to send in the single POST that starts at `offset`. */
export function remainingBytes(fileSize: number, offset: number): number {
  return Math.max(0, fileSize - offset);
}
