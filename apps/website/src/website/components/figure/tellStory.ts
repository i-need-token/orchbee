// The story of a drawn figure as time. A figure is drawn once, with everything it will ever show, and
// each part says when it shows and which values it takes, in attributes a component writes with
// `figure-attributes`. The script moves through the times (`createFigurePlayer`); without it, the page
// holds the picture of one of them.

/**
 * When a part of a figure shows: from `from` on, up to `until`, in milliseconds from the start of the
 * story. `shown` says whether the picture without script holds it.
 */
export interface Cue {
	readonly from: number;
	readonly until?: number;
	readonly shown: boolean;
}

/**
 * When someone types a text: its first letter comes just after `from` and its last at `until`. `shown`
 * says whether the picture without script holds it.
 */
export interface Typing {
	readonly from: number;
	readonly until: number;
	readonly shown: boolean;
}

/**
 * The values a part takes one after the other: `track` lists them as `time:value`, parted by spaces,
 * and `still` is the one the picture without script holds. A component writes the track as one of the
 * plural attributes `createFigurePlayer` knows, such as `data-states`.
 */
export interface Track<Value extends string> {
	readonly still: Value;
	readonly track: string;
}

/** A value that stays as it is, or those a part takes one after the other. */
export type Changing<Value extends string> = Value | Track<Value>;

/** Whether a part is so, or when it is. */
export type Flag = boolean | Track<'on' | 'off'>;

/** A moment of a story, or a time some milliseconds after it. */
export type When<Moment extends string> =
	| Moment
	| 'start'
	| readonly [after: Moment | 'start', milliseconds: number];

/** A story, whose moments have names. */
export interface Story<Moment extends string> {
	/** How long it plays, in milliseconds. */
	readonly length: number;
	/** The time whose picture tells it best without motion. */
	readonly still: number;
	readonly at: (when: When<Moment>) => number;
	readonly cue: (from: When<Moment>, until?: When<Moment>) => Cue;
	/** One cue for each of `count` parts that come one after the other, `step` milliseconds apart. */
	readonly run: (
		from: When<Moment>,
		step: number,
		count: number,
		until?: When<Moment>,
	) => readonly Cue[];
	readonly typing: (from: When<Moment>, until: When<Moment>) => Typing;
	/** How long an Agent has worked, as it writes it, from `from` to `until`: from no seconds to
	 * `seconds`, told faster than it was, or counting `seconds` more after `start`. Where something else
	 * than an Agent writes it, `write` gives its text, which holds no space. */
	readonly clock: (
		from: When<Moment>,
		until: When<Moment>,
		seconds: number,
		start?: number,
		write?: (seconds: number) => string,
	) => Track<string>;
	readonly track: <Value extends string>(
		first: Value,
		...later: readonly (readonly [when: When<Moment>, value: Value])[]
	) => Track<Value>;
}

// How often a clock moves on, in milliseconds.
const TICK = 500;

/** `seconds` as an Agent writes them. A track parts its entries by spaces, so the one inside a time
 * does not break. */
function timeText(seconds: number): string {
	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m\u00A0${String(seconds % 60).padStart(2, '0')}s`;
}

/**
 * Tells a story: its moments in order, each with how long after the one before it comes, the time of
 * its still, and how long its last picture stays.
 */
export function tellStory<const Moment extends string>(
	waits: Readonly<Record<Moment, number>>,
	{ still, rest }: { readonly still: When<NoInfer<Moment>>; readonly rest: number },
): Story<Moment> {
	const times = new Map<string, number>();
	let end = 0;
	for (const [moment, wait] of Object.entries<number>(waits)) {
		end += wait;
		times.set(moment, end);
	}
	const at = (when: When<Moment>): number =>
		typeof when === 'string' ? (times.get(when) ?? 0) : (times.get(when[0]) ?? 0) + when[1];
	const stillTime = at(still);
	const cueBetween = (from: number, until: number | undefined): Cue => ({
		from,
		...(until === undefined ? {} : { until }),
		shown: from <= stillTime && (until === undefined || stillTime < until),
	});
	const trackOf = <Value extends string>(
		first: Value,
		later: readonly (readonly [time: number, value: Value])[],
	): Track<Value> => ({
		still: later.filter(([time]) => time <= stillTime).at(-1)?.[1] ?? first,
		track: [`0:${first}`, ...later.map(([time, value]) => `${time}:${value}`)].join(' '),
	});
	return {
		length: end + rest,
		still: stillTime,
		at,
		cue: (from, until) => cueBetween(at(from), until === undefined ? undefined : at(until)),
		run: (from, step, count, until) =>
			Array.from({ length: count }, (_, index) =>
				cueBetween(at(from) + index * step, until === undefined ? undefined : at(until)),
			),
		typing: (from, until) => ({ from: at(from), until: at(until), shown: at(from) <= stillTime }),
		clock: (from, until, seconds, start = 0, write = timeText) => {
			const ticks = Math.max(1, Math.floor((at(until) - at(from)) / TICK));
			return trackOf(
				write(start),
				Array.from({ length: ticks }, (_, tick) => [
					at(from) + (tick + 1) * TICK,
					write(start + Math.round((seconds * (tick + 1)) / ticks)),
				]),
			);
		},
		track: (first, ...later) =>
			trackOf(
				first,
				later.map(([when, value]) => [at(when), value]),
			),
	};
}
