/** Whether a key goes into a field the person types in, where digits and Enter are text. */
function typingIn(target: EventTarget | null): boolean {
	if (target instanceof HTMLTextAreaElement) return true;
	return (
		target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio'
	);
}

function plain(event: KeyboardEvent): boolean {
	return !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing;
}

/** The option a digit key picks, from 0; null for any other key, a modified one, or one typed. */
export function digitOption(event: KeyboardEvent): number | null {
	if (!plain(event) || typingIn(event.target)) return null;
	if (event.key.length !== 1 || event.key < '1' || event.key > '9') return null;
	return Number(event.key) - 1;
}

/** Whether a key hands focus back to the input box, which never answers the request. */
export function leavesCard(event: KeyboardEvent): boolean {
	return event.key === 'Escape' && plain(event);
}

/** Whether a key submits a choice made on a checkbox or radio button, as Enter in a text box does. */
export function submitsChoice(event: KeyboardEvent): boolean {
	if (event.key !== 'Enter' || !plain(event) || event.shiftKey) return false;
	const { target } = event;
	return (
		target instanceof HTMLInputElement && (target.type === 'checkbox' || target.type === 'radio')
	);
}

/** Moves focus to the option a digit key names among those under `root`; whether it did. */
export function focusDigitOption(event: KeyboardEvent, root: ParentNode): boolean {
	const digit = digitOption(event);
	if (digit === null) return false;
	const option = root.querySelectorAll<HTMLElement>('[data-option]')[digit];
	if (option === undefined) return false;
	option.focus();
	return true;
}
