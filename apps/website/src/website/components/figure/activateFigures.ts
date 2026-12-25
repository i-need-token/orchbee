import type { ActivationContext } from '../../activation';
import { createFigurePlayer, type FigurePlayer } from './createFigurePlayer';

// How long the last picture of a story takes to give way to its first, in milliseconds.
const FADE = 260;
// How far into the screen, from its top or bottom edge, a figure reaches before it plays. How much of its
// area shows says nothing: on a phone most of a wide figure lies past the screen's right edge.
const EDGES = '-20% 0px';

// Plays every drawn figure of the page that tells a story (`data-figure`) while it is on the screen, over
// and over, except those a demo plays by itself (`data-demo-figure`). While the visitor has the page's
// motion paused (`data-motion-paused` on the document), none goes on. Under reduced motion the stories
// play as well, but their pictures change at once: nothing glides or fades.
export function activateFigures({ document, reducedMotion }: ActivationContext): void {
	const view = document.defaultView;
	const figures = [
		...document.querySelectorAll<HTMLElement>('[data-figure]:not([data-demo-figure])'),
	];
	if (view === null || figures.length === 0) return;

	const onScreen = new Set<Element>();
	const runs = (figure: Element): boolean =>
		onScreen.has(figure) &&
		!document.hidden &&
		!document.documentElement.hasAttribute('data-motion-paused');

	const players = new Map<Element, FigurePlayer>();
	for (const figure of figures) {
		const again = (): void => {
			player.restart();
			if (!runs(figure)) player.pause();
		};
		const player: FigurePlayer = createFigurePlayer(figure, {
			view,
			calm: reducedMotion,
			onEnd: () => {
				if (reducedMotion) {
					again();
					return;
				}
				figure
					.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-in' })
					.addEventListener('finish', () => {
						again();
						figure.animate([{ opacity: 0 }, { opacity: 1 }], {
							duration: FADE,
							easing: 'ease-out',
						});
					});
			},
		});
		player.hold(0);
		players.set(figure, player);
	}

	const follow = (): void => {
		for (const [figure, player] of players) {
			if (runs(figure)) player.play();
			else player.pause();
		}
	};
	const observer = new IntersectionObserver(
		(entries) => {
			for (const { target, isIntersecting } of entries) {
				if (isIntersecting) onScreen.add(target);
				else onScreen.delete(target);
			}
			follow();
		},
		{ rootMargin: EDGES },
	);
	for (const figure of figures) observer.observe(figure);
	document.addEventListener('visibilitychange', follow);
	new MutationObserver(follow).observe(document.documentElement, {
		attributeFilter: ['data-motion-paused'],
	});
}
