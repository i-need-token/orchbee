import type { ActivationContext } from '../../../../activation';
import { applyTerminalTheme } from '../../../terminal-text/applyTerminalTheme';

// How far a card leans at its edges, in degrees, either way.
const LEAN_DEGREES = 3;

// Gives each drawn window on a feature card the terminal theme it carries. Then leans each card a
// little toward the pointer over it, and back flat once the pointer leaves; under reduced motion,
// or where nothing hovers, the cards stay flat.
export function activateFeatures({ document, reducedMotion }: ActivationContext): void {
	const cards = document.querySelectorAll<HTMLElement>('[data-feature-card]');
	for (const card of cards)
		for (const window of card.querySelectorAll<HTMLElement>('[data-terminal-theme]'))
			applyTerminalTheme(window, window);
	const view = document.defaultView;
	if (view === null || reducedMotion || !view.matchMedia('(hover: hover)').matches) return;
	for (const card of cards) {
		let frame = 0;
		card.addEventListener('pointermove', (event) => {
			const rect = card.getBoundingClientRect();
			const across = (event.clientX - rect.left) / rect.width - 0.5;
			const down = (event.clientY - rect.top) / rect.height - 0.5;
			view.cancelAnimationFrame(frame);
			frame = view.requestAnimationFrame(() => {
				const lean = 2 * LEAN_DEGREES;
				card.style.setProperty('--ob-comp-website-card-tilt-x', `${(-down * lean).toFixed(2)}deg`);
				card.style.setProperty('--ob-comp-website-card-tilt-y', `${(across * lean).toFixed(2)}deg`);
			});
		});
		card.addEventListener('pointerleave', () => {
			view.cancelAnimationFrame(frame);
			card.style.removeProperty('--ob-comp-website-card-tilt-x');
			card.style.removeProperty('--ob-comp-website-card-tilt-y');
		});
	}
}
