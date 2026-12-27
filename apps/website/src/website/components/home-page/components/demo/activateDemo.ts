import type { ActivationContext } from '../../../../activation';
import { createFigurePlayer } from '../../../figure/createFigurePlayer';

// How long one demo takes to give way to the next, in milliseconds.
const FADE = 260;

// Plays the three demos one after the other, once, while the window is on the screen, and then rests on
// the picture that tells the first one best. A press on a line plays its demo, which rests on its last
// picture. The button beside the lines stops a demo and lets it go on, and plays the one that shows
// again once it rests. Under reduced motion the demos play as well, but their pictures change at once:
// nothing glides or fades.
export function activateDemo({ document, reducedMotion }: ActivationContext): void {
	const view = document.defaultView;
	const demo = document.querySelector<HTMLElement>('[data-demo]');
	const toggle = document.querySelector<HTMLButtonElement>('[data-demo-toggle]');
	if (view === null || demo === null || toggle === null) return;

	const lines = [...demo.querySelectorAll<HTMLButtonElement>('[data-demo-line]')];
	const figures = [...demo.querySelectorAll<HTMLElement>('[data-figure]')];
	let shown = 0;
	/** Whether one demo still follows another: until the last has played or the visitor chose one. */
	let follows = true;
	let state: 'plays' | 'paused' | 'rests' = 'plays';
	let onScreen = false;

	const players = figures.map((figure, index) =>
		createFigurePlayer(figure, {
			view,
			calm: reducedMotion,
			fill: lines[index]?.querySelector('[data-demo-fill]'),
			onEnd: () => {
				if (follows && shown < figures.length - 1) {
					start(shown + 1);
					return;
				}
				if (follows) {
					bring(0);
					players[0]?.hold(Number(figures[0]?.dataset['still']));
				}
				enter('rests');
			},
		}),
	);
	const follow = (): void => {
		if (state === 'plays' && onScreen && !document.hidden) players[shown]?.play();
		else players[shown]?.pause();
	};
	const enter = (next: typeof state): void => {
		state = next;
		demo.toggleAttribute('data-rests', next === 'rests');
		toggle.toggleAttribute('data-plays', next === 'plays');
		toggle.setAttribute(
			'aria-label',
			toggle.dataset[next === 'plays' ? 'pauseLabel' : 'playLabel'] ?? '',
		);
		follow();
	};
	/** Puts away every demo but the one that shows, back at its first picture. */
	const settle = (): void => {
		for (const [index, figure] of figures.entries()) {
			if (index === shown) continue;
			figure.hidden = true;
			players[index]?.hold(0);
		}
	};
	/** Brings in the demo at `index`; the one before gives way to it. */
	const bring = (index: number): void => {
		const figure = figures[index];
		if (figure === undefined || index === shown) return;
		players[shown]?.pause();
		shown = index;
		for (const [place, line] of lines.entries()) {
			if (place === index) line.setAttribute('aria-current', 'true');
			else line.removeAttribute('aria-current');
		}
		figure.hidden = false;
		if (reducedMotion) {
			settle();
			return;
		}
		figure.toggleAttribute('data-entering', true);
		figure
			.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' })
			.addEventListener('finish', () => {
				figure.toggleAttribute('data-entering', false);
				settle();
			});
	};
	/** Plays the demo at `index` from its start. */
	const start = (index: number): void => {
		bring(index);
		players[index]?.restart();
		enter('plays');
	};

	for (const player of players) player.hold(0);
	toggle.hidden = false;
	toggle.addEventListener('click', () => {
		if (state === 'rests') {
			follows = false;
			start(shown);
		} else enter(state === 'plays' ? 'paused' : 'plays');
	});
	for (const [index, line] of lines.entries()) {
		line.disabled = false;
		line.addEventListener('click', () => {
			follows = false;
			start(index);
		});
	}
	enter('plays');
	new IntersectionObserver(
		(entries) => {
			onScreen = entries.at(-1)?.isIntersecting === true;
			follow();
		},
		{ threshold: 0.2 },
	).observe(demo);
	document.addEventListener('visibilitychange', follow);
}
