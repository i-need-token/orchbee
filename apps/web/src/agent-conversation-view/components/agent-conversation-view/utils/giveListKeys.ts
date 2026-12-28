/**
 * Gives a conversation's list the keys, from where they scroll it, without its focus ring: that would
 * frame the whole conversation where nobody went there by the keys.
 */
export function giveListKeys(list: HTMLElement | null): void {
	list?.focus({ focusVisible: false, preventScroll: true });
}
