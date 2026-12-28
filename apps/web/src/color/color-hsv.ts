import { channels, hex } from '@orchbee/design-tokens/color-math';

/** A color as a color area shows it: its hue in degrees, and how saturated and how bright it is, from 0 to 1. */
export interface Hsv {
	readonly hue: number;
	readonly saturation: number;
	readonly value: number;
}

export function colorHsv(color: string): Hsv {
	const [red, green, blue] = channels(color);
	const most = Math.max(red, green, blue);
	const spread = most - Math.min(red, green, blue);
	let hue = 0;
	if (spread > 0) {
		if (most === red) hue = ((green - blue) / spread + 6) % 6;
		else if (most === green) hue = (blue - red) / spread + 2;
		else hue = (red - green) / spread + 4;
	}
	return { hue: hue * 60, saturation: most === 0 ? 0 : spread / most, value: most };
}

export function hsvColor({ hue, saturation, value }: Hsv): string {
	const channel = (offset: number): number => {
		const place = (offset + hue / 60) % 6;
		return value - value * saturation * Math.max(0, Math.min(place, 4 - place, 1));
	};
	return hex([channel(5), channel(3), channel(1)]);
}
