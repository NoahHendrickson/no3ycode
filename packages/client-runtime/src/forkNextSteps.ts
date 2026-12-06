/**
 * Words of a next step's button, shared by the Mac and iOS — see
 * `.fork/customizations.yaml#fork-next-steps`. A thread's shell carries its open offer.
 */

/** A risky step's button after its first click, e.g. "Confirm merge"; an acronym keeps its case. */
export function forkConfirmLabel(button: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
  return `Confirm ${/^\p{Lu}(?!\p{Lu})/u.test(button) ? button.charAt(0).toLowerCase() + button.slice(1) : button}`;
}
