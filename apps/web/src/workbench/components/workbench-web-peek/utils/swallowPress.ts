/** Keeps an event from what it was made on and from the browser's default action. */
function swallow(event: Event): void {
	event.preventDefault();
	event.stopPropagation();
}

/**
 * Takes the press that `event` begins, caught before what it was made on heard it, so that nothing
 * hears the press or the click, middle click or menu it ends in. The next press goes on as usual, and
 * so does a click made meanwhile without this pointer, as by a key.
 */
export function swallowPress(event: PointerEvent, view: Window): void {
	const { pointerId } = event;
	swallow(event);
	const take = (next: Event): void => {
		if (next instanceof PointerEvent && next.pointerId !== pointerId) return;
		swallow(next);
	};
	const rest = ['mousedown', 'click', 'auxclick', 'contextmenu'] as const;
	for (const type of rest) view.addEventListener(type, take, true);
	view.addEventListener(
		'pointerdown',
		() => {
			for (const type of rest) view.removeEventListener(type, take, true);
		},
		{ capture: true, once: true },
	);
}
