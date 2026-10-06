/**
 * Exactly one process should run WhatsApp sessions, message processing and crons.
 * Defaults to true so a single local/dev process works unchanged.
 * Production: API service RUN_WORKER=false (any number of replicas),
 *             worker service RUN_WORKER=true (exactly one instance).
 */
export function isWorker(): boolean {
  return process.env.RUN_WORKER !== 'false';
}

/**
 * Phase 4a: legacy per-workspace copies (WorkspaceListing / CanonicalRequirement) are no longer written.
 * Set LEGACY_WRITES=true to roll back instantly.
 */
