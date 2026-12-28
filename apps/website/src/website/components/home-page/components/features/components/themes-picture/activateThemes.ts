import {
	ACCENT_COLOR_TOKENS,
	ACCENT_COLOR_WHEEL,
	accentColorTokens,
} from '@orchbee/design-tokens/accent-color';

import type { ActivationContext } from '../../../../../../activation';

// Dresses the themes' picture as a visitor chooses, at once: a theme shows the whole window in it instead
// of the slices, and a theme color colors the window and the cards in every theme. A second press on
// either takes it back.
export function activateThemes({ document }: ActivationContext): void {
	const picture = document.querySelector<HTMLElement>('[data-themes]');
	const cards = [...(picture?.querySelectorAll<HTMLButtonElement>('[data-themes-choice]') ?? [])];
	const slices = [...(picture?.querySelectorAll<HTMLElement>('[data-themes-slice]') ?? [])];
	const [own] = cards;
	const [whole] = slices;
	if (!picture || !own || !whole) return;

	let theme: HTMLButtonElement | undefined;
	let color = '';
	const show = (): void => {
		for (const card of cards) card.setAttribute('aria-pressed', String(card === theme));
		// The first slice shows a chosen theme whole; its own is that of the first card.
		whole.toggleAttribute('data-whole', theme !== undefined);
		wearThemeOf(theme ?? own, whole);
		for (const place of [...slices, ...cards]) wearColor(place, color, cards);
	};
	for (const card of cards) {
		card.disabled = false;
		card.addEventListener('click', () => {
			theme = card === theme ? undefined : card;
			show();
		});
	}
	activateColors(picture, (chosen) => {
		color = chosen;
		show();
	});
}

/** Tells the theme color a visitor chooses in the row of them, empty for the themes' own, and marks it. */
function activateColors(picture: HTMLElement, choose: (color: string) => void): void {
	const ready = [...picture.querySelectorAll<HTMLButtonElement>('[data-themes-color]')];
	const picker = picture.querySelector<HTMLInputElement>('[data-themes-any-color]');
	const wheel = picker?.nextElementSibling;
	const mixed = wheel?.firstElementChild;
	const name = picture.querySelector('[data-themes-color-name]');
	if (!picker || !(wheel instanceof HTMLElement) || !(mixed instanceof HTMLElement) || !name)
		return;

	let color = '';
	const show = (chosen: string): void => {
		color = chosen;
		const button = ready.find((each) => each.dataset['themesColor'] === color);
		for (const each of ready) each.setAttribute('aria-pressed', String(each === button));
		wheel.toggleAttribute('data-chosen', button === undefined);
		mixed.style.background = button === undefined ? color : '';
		name.textContent = button?.getAttribute('aria-label') ?? color;
		choose(color);
	};
	for (const button of ready) {
		button.disabled = false;
		button.addEventListener('click', () => {
			const chosen = button.dataset['themesColor'] ?? '';
			// The picker opens on the color in use.
			if (chosen !== '') picker.value = chosen;
			show(chosen === color ? '' : chosen);
		});
	}
	wheel.style.background = ACCENT_COLOR_WHEEL;
	picker.disabled = false;
	picker.addEventListener('input', () => show(picker.value));
}

/** The element that carries a place's theme: the drawn window in a slice, the small picture in a card. */
function themed(place: HTMLElement): HTMLElement | null {
	return place.querySelector<HTMLElement>('[data-theme]');
}

function wearThemeOf(card: HTMLElement, slice: HTMLElement): void {
	const [from, to] = [themed(card), themed(slice)];
	for (const name of ['data-theme', 'data-color-theme']) {
		const value = from?.getAttribute(name) ?? null;
		if (value === null) to?.removeAttribute(name);
		else to?.setAttribute(name, value);
	}
}

/** Colors a place with a theme color as the product settles it against the place's theme, whose window's
 * colors that theme's card holds (`windowColors`); an empty one leaves the theme its own. */
function wearColor(place: HTMLElement, color: string, cards: readonly HTMLElement[]): void {
	const drawing = themed(place);
	const { theme, colorTheme } = drawing?.dataset ?? {};
	const card = cards.find((each) => {
		const { dataset } = themed(each) ?? {};
		return dataset?.['theme'] === theme && dataset?.['colorTheme'] === colorTheme;
	});
	if (!drawing || !card) return;
	const [ground = 0, panel = 0, raised = 0, ink = 0] = (card.dataset['themesChoice'] ?? '')
		.split(' ')
		.map((digits) => Number.parseInt(digits, 16));
	const tokens = accentColorTokens(color, {
		polarity: theme === 'dark' ? 'dark' : 'light',
		window: { ground, panel, raised, ink },
	});
	for (const token of ACCENT_COLOR_TOKENS) {
		drawing.style.setProperty(token, color === '' ? '' : tokens[token]);
	}
}
