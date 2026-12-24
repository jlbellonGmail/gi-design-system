// ThemeError contract (DESIGN-03 §8). messageKey is translated by the consumer; detail is for logs and tests.
export type ThemeErrorCode =
  | 'INVALID_SPEC' | 'UNKNOWN_CONTEXT' | 'UNKNOWN_TOKEN'
  | 'OVERRIDE_FORBIDDEN' | 'ALIAS_CYCLE' | 'ALIAS_MISSING'
  | 'UNSUPPORTED_CAPABILITY' | 'CONTRAST_FAILED'
  | 'VERSION_INCOMPATIBLE' | 'ARTIFACT_UNAVAILABLE'
  | 'INTEGRITY_MISMATCH' | 'REVISION_CONFLICT';

export interface ThemeError {
  code: ThemeErrorCode;
  path?: string;
  messageKey: string;
  detail?: string;
}
