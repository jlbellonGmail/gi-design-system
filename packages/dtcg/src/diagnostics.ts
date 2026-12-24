/** Machine-readable diagnostic codes. Messages are English; consumers translate by code. */
export type DiagnosticCode =
  | 'INVALID_JSON'
  | 'NOT_OBJECT'
  | 'INVALID_NAME'
  | 'UNKNOWN_PROPERTY'
  | 'TOKEN_AND_GROUP'
  | 'INCOMPLETE_TOKEN'
  | 'INVALID_TYPE'
  | 'TYPE_UNDETERMINED'
  | 'INVALID_VALUE'
  | 'INVALID_DESCRIPTION'
  | 'INVALID_DEPRECATED'
  | 'INVALID_EXTENSIONS'
  | 'DEPRECATED_PATTERN'
  | 'CASE_COLLISION'
  | 'REF_SYNTAX'
  | 'REF_UNRESOLVABLE'
  | 'REF_NOT_TOKEN'
  | 'REF_CYCLE'
  | 'REF_TYPE_MISMATCH'
  | 'REF_AND_VALUE'
  | 'EXTENDS_INVALID'
  | 'EXTENDS_UNRESOLVABLE'
  | 'EXTENDS_TARGET_TOKEN'
  | 'EXTENDS_CYCLE'
  | 'RESOLVER_INVALID'
  | 'RESOLVER_VERSION'
  | 'RESOLVER_POINTER'
  | 'RESOLVER_CYCLE'
  | 'RESOLVER_NAME'
  | 'RESOLVER_LOAD'
  | 'RESOLVER_FORBIDDEN_SOURCE'
  | 'INPUT_INVALID'
  | 'INPUT_UNKNOWN_MODIFIER'
  | 'INPUT_UNKNOWN_CONTEXT'
  | 'INPUT_MISSING';

export type Severity = 'error' | 'warning';

export interface Diagnostic {
  code: DiagnosticCode;
  severity: Severity;
  message: string;
  /** JSON Pointer (RFC 6901) of the offending location, or a token path. */
  path?: string;
  /** Other locations taking part in the problem, e.g. every member of a reference cycle. */
  related?: string[];
}

export class DtcgError extends Error {
  readonly diagnostics: Diagnostic[];
  constructor(diagnostics: Diagnostic[]) {
    const errors = diagnostics.filter((d) => d.severity === 'error');
    super(errors.length === 1 ? `${errors[0].code}: ${errors[0].message}` : `${errors.length} DTCG errors: ${errors.map((e) => e.code).join(', ')}`);
    this.name = 'DtcgError';
    this.diagnostics = diagnostics;
  }
}

export class Diagnostics {
  readonly list: Diagnostic[] = [];
  error(code: DiagnosticCode, message: string, path?: string, related?: string[]): void {
    this.list.push({ code, severity: 'error', message, ...(path === undefined ? {} : { path }), ...(related ? { related } : {}) });
  }
  warn(code: DiagnosticCode, message: string, path?: string): void {
    this.list.push({ code, severity: 'warning', message, ...(path === undefined ? {} : { path }) });
  }
  get hasErrors(): boolean {
    return this.list.some((d) => d.severity === 'error');
  }
  throwIfErrors(): void {
    if (this.hasErrors) throw new DtcgError(this.list);
  }
}
