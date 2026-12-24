// How a drawn part writes down when it shows and which values it takes, for `createFigurePlayer`.

import type { Changing, Cue, Flag, Typing } from './tellStory';

/** The `data-cue` of a part that shows during `cue`: from when, until when if it ever goes, and `off`
 * where the picture without script leaves it out. A part without one always shows. */
export function cueOf(cue: Cue | undefined): string | undefined {
	if (cue === undefined) return undefined;
	return [cue.from, cue.until, cue.shown ? undefined : 'off']
		.filter((part) => part !== undefined)
		.join(' ');
}

/** The `data-typed` of a text someone types: from when, until when, and `off` where the picture without
 * script leaves it out. */
export function typedOf({ from, until, shown }: Typing): string {
	return `${String(from)} ${String(until)}${shown ? '' : ' off'}`;
}

/** What a changing value is in the picture without script. */
export function stillOf<Value extends string>(value: Changing<Value>): Value {
	return typeof value === 'object' ? value.still : value;
}

/** What a changing value is over time, or nothing where it stays. */
export function trackOf(value: Changing<string> | Flag | undefined): string | undefined {
	return typeof value === 'object' ? value.track : undefined;
}

/** Whether a flag is set in the picture without script. */
function isOn(flag: Flag | undefined): boolean {
	return typeof flag === 'object' ? flag.still === 'on' : flag === true;
}

/** The value of an attribute that is there while `flag` is set. */
export function present(flag: Flag | undefined): '' | undefined {
	return isOn(flag) ? '' : undefined;
}
