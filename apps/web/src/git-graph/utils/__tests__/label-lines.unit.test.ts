import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { GraphLabel } from '../../model/graphReferences';
import { layLabels, type LaidLabels } from '../label-lines';

/** As in a real window: most names are short, and some longer than a whole line. */
const nameArbitrary = fc.oneof(
	{ arbitrary: fc.integer({ max: 24, min: 1 }), weight: 4 },
	{ arbitrary: fc.integer({ max: 160, min: 60 }), weight: 1 },
);
const labelsArbitrary = fc.array(nameArbitrary, { maxLength: 60, minLength: 1 }).map((lengths) =>
	lengths.map((length, at): GraphLabel => {
		const short = `${at}-`.padEnd(length, 'n');
		const reference = {
			commit: '',
			gone: false,
			kind: 'branch',
			local: short,
			name: `refs/heads/${short}`,
			object: null,
			remote: null,
			short,
			timeMs: 0,
			upstream: null,
			worktree: null,
		} as const;
		return { current: false, reference, remotes: [] };
	}),
);
const roomArbitrary = fc.integer({ max: 900, min: 160 });
const textWidth = (text: string): number => text.length * 6;

/** The names a row shows and those its count stands for, in their order. */
function namesOf({ end, lines }: LaidLabels): readonly string[] {
	const shown = lines.flat().map(({ label }) => label);
	return [...shown, ...(end?.leftOut ?? [])].map(({ reference }) => reference.name);
}

describe('the labels of a commit', () => {
	it('stand in lines that hold them, none of them lost and the message with room of its own', () => {
		fc.assert(
			fc.property(labelsArbitrary, roomArbitrary, fc.boolean(), (labels, room, whole) => {
				const laid = layLabels({ labels, less: 'Show less', room, textWidth, whole });
				expect(namesOf(laid)).toEqual(labels.map(({ reference }) => reference.name));
				const taken = laid.lines.map((line) => line.reduce((sum, { width }) => sum + width, 0));
				for (const width of taken) expect(width).toBeLessThanOrEqual(room);
				expect(room - (taken.at(-1) ?? 0)).toBeGreaterThanOrEqual(Math.min(room / 3, 100));
			}),
		);
	});

	it('are counted only where many more lines would show them, and all there once asked for', () => {
		fc.assert(
			fc.property(labelsArbitrary, roomArbitrary, (labels, room) => {
				const request = { labels, less: 'Show less', room, textWidth };
				const usual = layLabels({ ...request, whole: false });
				const whole = layLabels({ ...request, whole: true });
				expect(whole.lines.flat()).toHaveLength(labels.length);
				const saved = whole.lines.length - usual.lines.length;
				expect(saved === 0 || saved > 2).toBe(true);
				expect((usual.end?.leftOut.length ?? 0) > 0).toBe(saved > 0);
			}),
		);
	});
});
