/** Deterministic process exit codes of the `vouch` CLI. */
export const EXIT_CODES = {
  /** The gate passed. */
  pass: 0,
  /** Gate violation, or the unmodified code failed its own tests. */
  violation: 1,
  /** Invalid config, bad usage or an unexpected runtime error. */
  error: 2,
} as const;

/** One of the {@link EXIT_CODES} values. */
export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];
