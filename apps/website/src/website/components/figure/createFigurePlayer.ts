// The attributes that list the values a part takes, each with the one that holds its present value.
const TRACKS = [
	['states', 'state'],
	['focuses', 'focus'],
	['currents', 'current'],
	['selects', 'selected'],
	['actives', 'active'],
	['alones', 'alone'],
	['opens', 'open'],
	['steps', 'step'],
	['clocks', 'clock'],
	['pans', 'pan'],
] as const;

// How long the pointer's press takes, and the ring it leaves, in milliseconds.
const PRESS = 320;
const RIPPLE = 520;

/** Plays the story of one figure. */
export interface FigurePlayer {
	/** Shows the picture at `time`, in milliseconds from the start, and rests there. */
	readonly hold: (time: number) => void;
	/** Goes on from where the story stands. */
	readonly play: () => void;
	readonly pause: () => void;
	/** Puts the story back to its start and plays it. */
	readonly restart: () => void;
}

/** The times an attribute lists, in milliseconds. */
function numbersOf(list: string | undefined): readonly number[] {
	return (list ?? '').split(' ').filter(Boolean).map(Number);
}

type Entries = readonly (readonly [time: number, value: string])[];

/** The entries of a track: when each value comes, in order. */
function entriesOf(track: string): Entries {
	return track
		.split(' ')
		.filter(Boolean)
		.map((entry) => {
			const colon = entry.indexOf(':');
			return [Number(entry.slice(0, colon)), entry.slice(colon + 1)] as const;
		});
}

/** The last value of a track that has come at `time`. */
function valueAt(entries: Entries, time: number): string | undefined {
	return entries.filter(([at]) => at <= time).at(-1)?.[1];
}

/**
 * Finds the parts of `figure` that change and plays them by time: parts that show from and until a
 * time (`data-cue`), values (`data-states` and the other tracks), text typed letter by letter
 * (`data-typed`), and a person's pointers (`data-pointer`, with its places and presses). It wakes only
 * when the picture changes. The figure is marked while it plays (`data-playing`), and each part that
 * turns by itself (`data-turns`) while it can be seen (`data-seen`). `calm`, for a visitor who asked for
 * reduced motion, leaves out the pointer's presses. `fill`, where given, is a line that fills as the
 * story goes on; `onEnd` runs at the story's end.
 */
export function createFigurePlayer(
	figure: HTMLElement,
	{
		view,
		calm,
		fill,
		onEnd,
	}: {
		readonly view: Window;
		readonly calm: boolean;
		readonly fill?: Element | null | undefined;
		readonly onEnd: () => void;
	},
): FigurePlayer {
	const length = Number(figure.dataset['figure']);
	// From here on a part that does not show is `hidden`, whatever the picture without script leaves out.
	for (const part of figure.querySelectorAll<HTMLElement | SVGElement>("[data-cue$='off']"))
		part.dataset['cue'] = part.dataset['cue']?.replace(' off', '');
	const parts = [...figure.querySelectorAll<HTMLElement | SVGElement>('[data-cue]')].map(
		(element) => {
			const [from = 0, until = Number.POSITIVE_INFINITY] = numbersOf(element.dataset['cue']);
			return { element, from, until };
		},
	);
	const tracks = TRACKS.flatMap(([list, target]) =>
		[...figure.querySelectorAll<HTMLElement | SVGElement>(`[data-${list}]`)].map((element) => ({
			element,
			target,
			entries: entriesOf(element.dataset[list] ?? ''),
		})),
	);
	const typed = [...figure.querySelectorAll<HTMLElement>('[data-typed]')].map((element) => {
		const [from = 0, until = 0] = numbersOf(element.dataset['typed']);
		return { element, text: element.textContent, from, until };
	});
	const pointers = [...figure.querySelectorAll<HTMLElement>('[data-pointer]')].map((pointer) =>
		createPointer(figure, pointer),
	);

	// For one that turns outside the picture's edge the browser would work on every frame.
	const seen = new IntersectionObserver((entries) => {
		for (const { target, isIntersecting } of entries)
			target.toggleAttribute('data-seen', isIntersecting);
	});
	for (const turning of figure.querySelectorAll('[data-turns]')) seen.observe(turning);

	// Every time at which the picture changes, in order.
	const times = [
		...new Set([
			0,
			...parts.flatMap(({ from, until }) => (Number.isFinite(until) ? [from, until] : [from])),
			...tracks.flatMap(({ entries }) => entries.map(([time]) => time)),
			...typed.flatMap(({ text, from, until }) =>
				Array.from({ length: text.length }, (_, letter) =>
					Math.round(from + ((until - from) * (letter + 1)) / text.length),
				),
			),
			...pointers.flatMap(({ times: moves }) => moves),
			length,
		]),
	].sort((left, right) => left - right);

	const show = (time: number): void => {
		for (const { element, from, until } of parts) {
			// Only an HTML element has the property `hidden`; the attribute hides a drawing as well.
			const hidden = time < from || time >= until;
			if (element.hasAttribute('hidden') !== hidden) element.toggleAttribute('hidden', hidden);
		}
		for (const { element, target, entries } of tracks) {
			const value = valueAt(entries, time);
			if (value === 'off') delete element.dataset[target];
			else if (value !== undefined && element.dataset[target] !== value)
				element.dataset[target] = value;
		}
		for (const { element, text, from, until } of typed) {
			const part = Math.min(1, Math.max(0, (time - from) / (until - from)));
			const letters = text.slice(0, Math.round(text.length * part));
			if (element.textContent !== letters) element.textContent = letters;
		}
		for (const pointer of pointers) pointer.show(time);
	};

	// The story's clock, which is also the filling of its line.
	const clock = (fill ?? figure).animate(
		fill ? [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }] : [],
		{ duration: length, fill: 'both' },
	);
	clock.pause();
	let playing = false;
	/** The place in `times` of the change that comes next. */
	let next = 0;
	let timer = 0;
	const wait = (): void => {
		view.clearTimeout(timer);
		const time = times[next];
		if (!playing || time === undefined) return;
		timer = view.setTimeout(advance, Math.max(0, time - Number(clock.currentTime ?? 0)));
	};
	const advance = (): void => {
		const time = times[next];
		if (time === undefined) return;
		if (time >= length) {
			playing = false;
			clock.pause();
			onEnd();
			return;
		}
		show(time);
		if (!calm) for (const pointer of pointers) pointer.press(time);
		next += 1;
		wait();
	};
	const pause = (): void => {
		playing = false;
		clock.pause();
		view.clearTimeout(timer);
		figure.toggleAttribute('data-playing', false);
	};
	const play = (): void => {
		playing = true;
		clock.play();
		wait();
		figure.toggleAttribute('data-playing', true);
	};
	const seek = (time: number): void => {
		clock.currentTime = time;
		show(time);
		next = times.findIndex((each) => each > time);
	};
	figure.toggleAttribute('data-played', true);
	return {
		hold: (time) => {
			pause();
			seek(time);
		},
		play,
		pause,
		restart: () => {
			seek(0);
			play();
		},
	};
}

/** A person's pointer in a figure: where it is at a time, and the times it moves and presses. */
function createPointer(
	figure: HTMLElement,
	pointer: HTMLElement,
): {
	readonly times: readonly number[];
	readonly show: (time: number) => void;
	readonly press: (time: number) => void;
} {
	const places = entriesOf(pointer.dataset['places'] ?? '');
	const presses = new Set(
		(pointer.dataset['presses'] ?? '').split(' ').filter(Boolean).map(Number),
	);
	/** The place it stands at, or `away`. */
	let at: string | undefined;

	/** Puts the pointer's tip on the middle of the part `name` names. */
	const pointAt = (name: string): void => {
		const layer = pointer.offsetParent;
		const place = figure.querySelector(`[data-place~="${name}"]`);
		if (!(layer instanceof HTMLElement) || place === null) return;
		const from = layer.getBoundingClientRect();
		const to = place.getBoundingClientRect();
		// The pointer stands inside the zoomed window, so a distance on the screen counts there by the
		// window's zoom.
		const zoom = from.width / layer.offsetWidth;
		if (!(zoom > 0)) return;
		const left = (to.left + to.width / 2 - from.left) / zoom;
		const top = (to.top + to.height / 2 - from.top) / zoom;
		pointer.style.translate = `${String(left)}px ${String(top)}px`;
	};
	return {
		times: [...places.map(([time]) => time), ...presses],
		show: (time) => {
			const name = valueAt(places, time) ?? 'away';
			if (name === at) return;
			pointer.hidden = false;
			if (name !== 'away') {
				// It appears where it is needed, and moves only from one place to the next.
				const appears = at === undefined || at === 'away';
				if (appears) pointer.style.transitionProperty = 'none';
				pointAt(name);
				if (appears) {
					pointer.getBoundingClientRect();
					pointer.style.removeProperty('transition-property');
				}
			}
			pointer.toggleAttribute('data-away', name === 'away');
			at = name;
		},
		press: (time) => {
			if (!presses.has(time)) return;
			pointer
				.querySelector('[data-pointer-body]')
				?.animate([{ scale: 1 }, { scale: 0.82, offset: 0.35 }, { scale: 1 }], {
					duration: PRESS,
					easing: 'ease-out',
				});
			pointer.querySelector('[data-pointer-ripple]')?.animate(
				[
					{ opacity: 0.5, scale: 0.3 },
					{ opacity: 0, scale: 1 },
				],
				{ duration: RIPPLE, easing: 'ease-out' },
			);
		},
	};
}
