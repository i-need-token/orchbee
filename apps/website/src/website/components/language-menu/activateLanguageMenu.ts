import type { ActivationContext } from '../../activation';

// Closes the bar's menu of languages when the visitor chooses one, presses Escape, or presses or moves
// the keyboard's focus outside it.
export function activateLanguageMenu({ document }: ActivationContext): void {
	const menu = document.querySelector<HTMLDetailsElement>('details[data-language-menu]');
	if (menu === null) return;
	const closeOutside = ({ target }: Event): void => {
		if (target instanceof Node && !menu.contains(target)) menu.open = false;
	};
	document.addEventListener('click', closeOutside);
	document.addEventListener('focusin', closeOutside);
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape' || !menu.open) return;
		menu.open = false;
		menu.querySelector('summary')?.focus();
	});
	menu.addEventListener('click', ({ target }) => {
		if (target instanceof Element && target.closest('a') !== null) menu.open = false;
	});
}
