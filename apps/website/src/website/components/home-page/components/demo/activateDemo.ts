import type { ActivationContext } from '../../../../activation';
import { createFigurePlayer } from '../../../figure/createFigurePlayer';

// How long one demo takes to give way to the next, in milliseconds.
const FADE = 260;

// Plays the three demos one after the other, round and round, while the window is on the screen. A press
// on a line plays its demo, which then stays and plays again. The button beside the lines stops every
// moving part of the page and lets it go on. Under reduced motion the demos play as well, but their
// pictures change at once: nothing glides or fades.
export function activateDemo({ document, reducedMotion }: ActivationContext): void {
	const view = document.defaultView;
	const demo = document.querySelector<HTMLElement>('[data-demo]');
	const toggle = document.querySelector<HTMLButtonElement>('[data-motion-toggle]');
	if (view === null || demo === null || toggle === null) return;

	const root = document.documentElement;
	const lines = [...demo.querySelectorAll<HTMLButtonElement>('[data-demo-line]')];
	const figures = [...demo.querySelectorAll<HTMLElement>('[data-demo-figure]')];
	let shown = 0;
	/** Whether the visitor chose the demo that shows. */
	let chosen = false;
	let onScreen = false;

	const plays = (): boolean =>
		onScreen && !document.hidden && !root.hasAttribute('data-motion-paused');
	const players = figures.map((figure, index) =>
		createFigurePlayer(figure, {
			view,
			calm: reducedMotion,
			fill: lines[index]?.querySelector('[data-demo-fill]'),
			onEnd: () => {
				start(chosen ? shown : (shown + 1) % figures.length);
			},
		}),
	);
	const follow = (): void => {
		if (plays()) players[shown]?.play();
		else players[shown]?.pause();
	};
	/** Puts away every demo but the one that shows, back at its first picture. */
	const settle = (): void => {
		for (const [index, figure] of figures.entries()) {
			if (index === shown) continue;
			figure.hidden = true;
			players[index]?.hold(0);
		}
	};
	/** Plays the demo at `index` from its start; another one gives way to it. */
	const start = (index: number): void => {
		const figure = figures[index];
		if (figure === undefined) return;
		players[shown]?.pause();
		for (const [place, line] of lines.entries()) {
			if (place === index) line.setAttribute('aria-current', 'true');
			else line.removeAttribute('aria-current');
		}
		if (index !== shown) {
			shown = index;
			figure.hidden = false;
			if (reducedMotion) settle();
			else {
				figure.toggleAttribute('data-entering', true);
				figure
					.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' })
					.addEventListener('finish', () => {
						figure.toggleAttribute('data-entering', false);
						settle();
					});
			}
		}
		players[index]?.restart();
		follow();
	};
	const setPaused = (paused: boolean): void => {
		root.toggleAttribute('data-motion-paused', paused);
		toggle.toggleAttribute('data-paused', paused);
		toggle.setAttribute('aria-label', toggle.dataset[paused ? 'playLabel' : 'pauseLabel'] ?? '');
		follow();
	};

	for (const player of players) player.hold(0);
	toggle.hidden = false;
	toggle.addEventListener('click', () => {
		setPaused(!root.hasAttribute('data-motion-paused'));
	});
	for (const [index, line] of lines.entries()) {
		line.disabled = false;
		line.addEventListener('click', () => {
			chosen = true;
			setPaused(false);
			start(index);
		});
	}
	new IntersectionObserver(
		(entries) => {
			onScreen = entries.at(-1)?.isIntersecting === true;
			follow();
		},
		{ threshold: 0.2 },
	).observe(demo);
	document.addEventListener('visibilitychange', follow);
}
