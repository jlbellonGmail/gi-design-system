// Behaviour helpers for the GI components. Framework-agnostic; the visual contract lives in components.css.

/** Formats an amount in the given currency; money formatting belongs to i18n, tokens only style it. */
export function formatAmount(value: number, currency: 'ARS' | 'USD', locale = 'es-AR'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'symbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

/** Parses an es-AR style amount ("1.234,56"); returns undefined when it is not a valid non-negative amount. */
export function parseAmount(text: string): number | undefined {
  const t = text.trim().replace(/\s/g, '');
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return undefined;
  return Number(t.replace(/\./g, '').replace(',', '.'));
}

export interface FieldBinding { validate(): boolean; dispose(): void }

/**
 * Wires a .gi-field: the error element is linked through aria-describedby and aria-invalid reflects validity.
 * `check` returns an error message or undefined.
 */
export function bindField(input: HTMLInputElement, error: HTMLElement, check: (value: string) => string | undefined): FieldBinding {
  const ids = new Set((input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean));
  const text = error.querySelector('[data-gi-error-text]') ?? error;
  const validate = () => {
    const msg = check(input.value);
    if (msg) {
      text.textContent = msg; error.hidden = false; input.setAttribute('aria-invalid', 'true'); ids.add(error.id);
    } else {
      text.textContent = ''; error.hidden = true; input.removeAttribute('aria-invalid'); ids.delete(error.id);
    }
    if (ids.size) input.setAttribute('aria-describedby', [...ids].join(' ')); else input.removeAttribute('aria-describedby');
    return !msg;
  };
  const onBlur = () => { if (input.value) validate(); };
  input.addEventListener('blur', onBlur);
  return { validate, dispose: () => input.removeEventListener('blur', onBlur) };
}

/**
 * Opens a native modal dialog and returns focus to the opener when it closes (Escape included).
 * Resolves with the dialog's returnValue.
 */
export function openDialog(dialog: HTMLDialogElement, opener: HTMLElement | null = document.activeElement as HTMLElement | null): Promise<string> {
  return new Promise((resolve) => {
    const onClose = () => { dialog.removeEventListener('close', onClose); opener?.focus(); resolve(dialog.returnValue); };
    dialog.addEventListener('close', onClose);
    dialog.returnValue = '';
    dialog.showModal();
    (dialog.querySelector<HTMLElement>('[autofocus]') ?? dialog.querySelector<HTMLElement>('button, input, [tabindex="0"]'))?.focus();
  });
}
