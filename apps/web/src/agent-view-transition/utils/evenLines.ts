import type { DustBox } from '../dust/dust-types';

const LINE_HEIGHT = 20;
const LINE_STEP = 28;

/** Lines like a page's, for a conversation that shows none of its own yet. */
export function evenLines(width: number, height: number): readonly DustBox[] {
	const count = Math.max(1, Math.floor((height * 0.8) / LINE_STEP));
	return Array.from({ length: count }, (_, index) => ({
		height: LINE_HEIGHT,
		left: width * 0.06,
		top: height * 0.08 + index * LINE_STEP,
		width: width * (index % 4 === 3 ? 0.5 : 0.86),
	}));
}
