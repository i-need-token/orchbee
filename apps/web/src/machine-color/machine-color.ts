import { channels, difference } from '@orchbee/design-tokens/color-math';
import { z } from 'zod';

import { DARK_SURFACE, LIGHT_SURFACE, readableColor, ruledColor } from '../color';

/**
 * The machine color presets in the catalog's order, as the record and every command spell them.
 * This Client offers none, but shows the ones a machine has. Each theme makes them readable through its `--ob-sys-color-machine-*` tokens.
 */
const MACHINE_COLOR_PRESETS = [
	'cyan',
	'teal',
	'sky',
	'blue',
	'indigo',
	'violet',
	'purple',
	'magenta',
	'pink',
	'brown',
	'slate',
	'grey',
] as const;

type MachineColorPreset = (typeof MACHINE_COLOR_PRESETS)[number];

/** A color of the person's own, `#rrggbb` in lowercase. */
type MachineCustomColor = `#${string}`;

/** A saved machine's color: a preset or a color of the person's own. */
export type MachineColor = MachineColorPreset | MachineCustomColor;

const CUSTOM_COLOR = /^#[\da-f]{6}$/u;

function isMachineCustomColor(color: string): color is MachineCustomColor {
	return CUSTOM_COLOR.test(color);
}

export const MachineColorSchema = z.union([
	z.enum(MACHINE_COLOR_PRESETS),
	z.custom<MachineCustomColor>((value) => typeof value === 'string' && isMachineCustomColor(value)),
]);

/** Typed `#` and six hexadecimal digits in either case, around blanks; `null` for anything else. */
export function parseMachineCustomColor(text: string): MachineCustomColor | null {
	const color = text.trim().toLowerCase();
	return isMachineCustomColor(color) ? color : null;
}

/** A machine's color as chosen: a preset's theme token, or the custom color itself. */
export function machineSwatchColor(color: MachineColor): string {
	return isMachineCustomColor(color) ? color : `var(--ob-sys-color-machine-${color})`;
}

/**
 * The `--ob-comp-machine-color` value a machine's name, mark or dot is drawn in: a preset's theme
 * token, or the custom color where a name in it reads. Where it would not, each theme takes the
 * nearest color of its hue that does.
 */
export function machineColorValue(color: MachineColor): string {
	if (!isMachineCustomColor(color)) return machineSwatchColor(color);
	const onLight = readableColor(color, LIGHT_SURFACE, true, 'text');
	const onDark = readableColor(color, DARK_SURFACE, false, 'text');
	return onLight === color && onDark === color ? color : `light-dark(${onLight}, ${onDark})`;
}

/** How near the farthest color a new machine's must come, so that chance still has a say. */
const NEARLY_FARTHEST = 0.9;

/** How many colors by the rules a new machine's is chosen among. */
const CANDIDATES = 32;

/**
 * A new machine's color: one at random by the rules for a color nobody named, among those about as
 * far as any can be from the `#rrggbb` colors the other machines show, since the color is what tells
 * them apart.
 */
export function newMachineColor(taken: readonly string[]): MachineColor {
	const apartness = (color: string): number =>
		Math.min(1, ...taken.map((other) => difference(channels(color), channels(other))));
	const candidates = Array.from({ length: CANDIDATES }, () =>
		ruledColor(Math.random(), Math.random()),
	).filter(isMachineCustomColor);
	const farthest = Math.max(...candidates.map(apartness));
	const apart = candidates.filter((color) => apartness(color) >= farthest * NEARLY_FARTHEST);
	return apart[Math.floor(Math.random() * apart.length)] ?? 'cyan';
}
