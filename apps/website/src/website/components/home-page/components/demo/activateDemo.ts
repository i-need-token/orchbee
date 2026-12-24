import type { ActivationContext } from '../../../../activation';
import { DEMO_SCENES, demoValueAt } from './demo-timeline';

// The drawn parts that change with the beats: the attribute that lists a part's values, and the one it
// sets, which `off` removes.
const TRACKS = [
	['states', 'state'],
	['focuses', 'focus'],
	['currents', 'current'],
] as const;

// Plays the demo's scenes one after the other, round and round, while the demo is on the screen. A
// press on a line plays its scene and rests at its end; the button beside the lines pauses and goes on.
// Under reduced motion nothing plays: the demo shows an Agent asking the person, and a press on a line
// shows that scene's still.
export function activateDemo({ document, reducedMotion }: ActivationContext): void {
	const view = document.defaultView;
	const demo = document.querySelector<HTMLElement>('[data-demo]');
	const toggle = document.querySelector<HTMLButtonElement>('[data-demo-toggle]');
	if (view === null || demo === null || toggle === null) return;

	const lines = [...demo.querySelectorAll<HTMLButtonElement>('[data-demo-scene]')];
	const parts = [...demo.querySelectorAll<HTMLElement>('[data-from]')];
	const tracks = TRACKS.map(
		([list, target]) =>
			[
				list,
				target,
				[...demo.querySelectorAll<HTMLElement | SVGElement>(`[data-${list}]`)],
			] as const,
	);

	const show = (beat: number): void => {
		for (const part of parts) {
			const from = Number(part.dataset['from']);
			const until = Number(part.dataset['until'] ?? Number.POSITIVE_INFINITY);
			part.hidden = beat < from || beat >= until;
		}
		for (const [list, target, elements] of tracks) {
			for (const element of elements) {
				const value = demoValueAt(element.dataset[list] ?? '', beat);
				if (value === 'off') delete element.dataset[target];
				else if (value !== undefined) element.dataset[target] = value;
			}
		}
	};
	const select = (index: number): void => {
		for (const [position, line] of lines.entries()) {
			if (position === index) line.setAttribute('aria-current', 'step');
			else line.removeAttribute('aria-current');
		}
	};
	const showStill = (index: number): void => {
		select(index);
		show(DEMO_SCENES[index]?.still ?? 0);
	};
	demo.toggleAttribute('data-played', true);

	if (reducedMotion) {
		for (const [index, line] of lines.entries()) {
			line.disabled = false;
			line.addEventListener('click', () => {
				showStill(index);
			});
		}
		showStill(1);
		return;
	}

	let scene = 0;
	/** The scene's beat that comes next. */
	let next = 0;
	/** The filling of the scene's line, which is also the scene's clock. */
	let clock: Animation | undefined;
	let timer = 0;
	let onScreen = false;
	let paused = false;
	/** Whether the visitor picked the scene, and whether it has come to its end since. */
	let picked = false;
	let rested = false;

	const setPaused = (value: boolean): void => {
		paused = value;
		toggle.toggleAttribute('data-paused', value);
		toggle.setAttribute('aria-label', toggle.dataset[value ? 'playLabel' : 'pauseLabel'] ?? '');
	};
	const run = (): void => {
		view.clearTimeout(timer);
		if (clock === undefined) return;
		if (paused || !onScreen) {
			clock.pause();
			return;
		}
		clock.play();
		const { beats, length } = DEMO_SCENES[scene] ?? { beats: [], length: 0 };
		timer = view.setTimeout(
			advance,
			Math.max(0, (beats[next] ?? length) - Number(clock.currentTime ?? 0)),
		);
	};
	const advance = (): void => {
		const current = DEMO_SCENES[scene];
		if (current === undefined) return;
		if (next < current.beats.length) {
			show(current.first + next);
			next += 1;
			run();
		} else if (picked) {
			picked = false;
			rested = true;
			setPaused(true);
			run();
		} else start((scene + 1) % DEMO_SCENES.length);
	};
	const start = (index: number): void => {
		clock?.cancel();
		scene = index;
		next = 0;
		rested = false;
		select(index);
		clock = lines[index]
			?.querySelector('[data-demo-fill]')
			?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
				duration: DEMO_SCENES[index]?.length ?? 0,
				fill: 'forwards',
			});
		run();
	};

	for (const [index, line] of lines.entries()) {
		line.disabled = false;
		line.addEventListener('click', () => {
			picked = true;
			setPaused(false);
			start(index);
		});
	}
	toggle.hidden = false;
	toggle.addEventListener('click', () => {
		setPaused(!paused);
		if (rested) start((scene + 1) % DEMO_SCENES.length);
		else run();
	});

	let intersects = false;
	const follow = (): void => {
		onScreen = intersects && !document.hidden;
		if (onScreen && clock === undefined) start(0);
		else run();
	};
	new IntersectionObserver(
		(entries) => {
			intersects = entries.at(-1)?.isIntersecting === true;
			follow();
		},
		{ threshold: 0.2 },
	).observe(demo);
	document.addEventListener('visibilitychange', follow);
}
