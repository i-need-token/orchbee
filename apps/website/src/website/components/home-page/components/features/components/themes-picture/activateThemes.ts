import type { ActivationContext } from '../../../../../../activation';

// Shows the whole window of the themes' picture in the theme a visitor presses, at once, and its slices
// again once they press that theme a second time.
export function activateThemes({ document }: ActivationContext): void {
	const picture = document.querySelector<HTMLElement>('[data-themes]');
	const slice = picture?.querySelector<HTMLElement>('[data-themes-slice]');
	const drawing = slice?.querySelector<HTMLElement>('[data-drawn-window]');
	if (!picture || !slice || !drawing) return;

	const choices = [...picture.querySelectorAll<HTMLButtonElement>('[data-themes-choice]')];
	const first = choices[0];
	const show = (choice: HTMLButtonElement | undefined): void => {
		for (const each of choices) each.setAttribute('aria-pressed', String(each === choice));
		slice.toggleAttribute('data-whole', choice !== undefined);
		// The slice's own theme is the first of all.
		const { themesChoice: polarity, themesName: name } = (choice ?? first)?.dataset ?? {};
		if (polarity !== undefined) drawing.dataset['theme'] = polarity;
		if (name === undefined) delete drawing.dataset['colorTheme'];
		else drawing.dataset['colorTheme'] = name;
	};
	for (const choice of choices) {
		choice.disabled = false;
		choice.addEventListener('click', () => {
			show(choice.getAttribute('aria-pressed') === 'true' ? undefined : choice);
		});
	}
}
