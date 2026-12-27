/**
 * Gives a conversation's list the keys, from where they scroll it, without its focus ring: that would
 * frame the whole conversation where nobody went there by the keys. The browser draws it once a key
 * is pressed.
 */
export function giveListKeys(list: HTMLElement | null): void {
	list?.focus({ focusVisible: false, preventScroll: true });
}
