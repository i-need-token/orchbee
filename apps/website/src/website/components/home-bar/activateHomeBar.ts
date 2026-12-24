import type { ActivationContext } from '../../activation';

// Shows the bar's Download button once the head's own has left the screen.
export function activateHomeBar({ document }: ActivationContext): void {
	const bar = document.querySelector<HTMLElement>('[data-site-header]');
	const actions = document.querySelector<HTMLElement>('[data-head-actions]');
	if (bar === null || actions === null) return;
	new IntersectionObserver((entries) => {
		bar.toggleAttribute('data-past-head', entries.at(-1)?.isIntersecting === false);
	}).observe(actions);
}
