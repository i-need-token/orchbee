import type { ActivationContext } from '../../../../activation';

// The address parameter that keeps the field chosen across a reload or a shared link.
const PARAMETER = 'palette';
const DEFAULT_PALETTE = 'cobalt';

// Preview only: shows the swatches and lets them pick the story's field of color, which the page's
// root carries as `data-palette`; the address keeps the choice. It goes once a field is chosen.
export function activatePalettePreview({ document }: ActivationContext): void {
	const view = document.defaultView;
	const preview = document.querySelector<HTMLElement>('[data-palette-preview]');
	if (view === null || preview === null) return;
	const swatches = [...preview.querySelectorAll<HTMLButtonElement>('[data-palette-choice]')];
	const names = swatches.map((swatch) => swatch.dataset['paletteChoice'] ?? DEFAULT_PALETTE);

	const choose = (name: string): void => {
		if (name === DEFAULT_PALETTE) delete document.documentElement.dataset['palette'];
		else document.documentElement.dataset['palette'] = name;
		for (const swatch of swatches) {
			swatch.setAttribute('aria-pressed', String(swatch.dataset['paletteChoice'] === name));
		}
	};

	const asked = new URL(view.location.href).searchParams.get(PARAMETER);
	choose(asked !== null && names.includes(asked) ? asked : DEFAULT_PALETTE);
	preview.hidden = false;
	for (const swatch of swatches) {
		swatch.addEventListener('click', () => {
			const name = swatch.dataset['paletteChoice'] ?? DEFAULT_PALETTE;
			choose(name);
			const address = new URL(view.location.href);
			if (name === DEFAULT_PALETTE) address.searchParams.delete(PARAMETER);
			else address.searchParams.set(PARAMETER, name);
			view.history.replaceState(view.history.state, '', address);
		});
	}
}
