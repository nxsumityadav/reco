/**
 * Free-plan limits. Reco is free for now; these keep a shared bucket and the agent budget fair, and
 * become the free tier when paid plans arrive. Each can be raised with an env var.
 */
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const LIMITS = {
  /** Largest single upload. */
  fileMb: num(process.env.RECO_FREE_FILE_MB, 20),
  /** All files across all cases. */
  storageMb: num(process.env.RECO_FREE_STORAGE_MB, 500),
  /** Files attached to one case. */
  filesPerCase: num(process.env.RECO_FREE_FILES_PER_CASE, 25),
  /** Cases open at the same time. */
  activeCases: num(process.env.RECO_FREE_ACTIVE_CASES, 3),
};

const MB = 1024 * 1024;

/** Why an upload can't be added, in plain words, or null if it fits. */
export function uploadBlocked(size: number, caseFiles: number, usedBytes: number): string | null {
  if (size > LIMITS.fileMb * MB) return `Files can be up to ${LIMITS.fileMb} MB on the free plan. This one is ${(size / MB).toFixed(1)} MB.`;
  if (caseFiles >= LIMITS.filesPerCase) return `A case can hold ${LIMITS.filesPerCase} files on the free plan. Remove one to add another.`;
  if (usedBytes + size > LIMITS.storageMb * MB) return `You've used your ${LIMITS.storageMb} MB of file space. Delete files from old cases to make room.`;
  return null;
}
