import { useEffect, useMemo, useState } from 'react';

import type { CodeEditorCodeLines } from '../../../../code-editor';
import { useConversationView } from '../contexts/conversation-view-context';
import type { DiffLine } from '../utils/diffLines';

/** Code longer than this keeps the color of text, since coloring it would hold up the page. */
const MOST_CHARACTERS = 200_000;

/** A change's lines as the code of one side, and where each of the change's lines is in it. */
interface Side {
	readonly code: string;
	readonly places: ReadonlyMap<number, number>;
}

/** The file as it was around a change, or as it is after it; a gap between two places is a line. */
function sideOf(lines: readonly DiffLine[], other: 'added' | 'removed'): Side {
	const code: string[] = [];
	const places = new Map<number, number>();
	lines.forEach(({ kind, text }, index) => {
		if (kind === other) return;
		places.set(index, code.length);
		code.push(kind === 'hunk' ? '' : text);
	});
	return { code: code.join('\n'), places };
}

interface Colored {
	readonly code: string;
	readonly language: string;
	readonly lines: CodeEditorCodeLines;
}

/** The lines of some code in its language's colors; null until they are there, or for none. */
function useColors(code: string, language: string): CodeEditorCodeLines | null {
	const { messagePorts } = useConversationView();
	const { highlight } = messagePorts;
	const [colored, setColored] = useState<Colored | null>(null);
	useEffect(() => {
		if (code.trim() === '' || code.length > MOST_CHARACTERS) return undefined;
		let current = true;
		void highlight(code, language).then(
			(lines) => {
				if (current && lines !== null) setColored({ code, language, lines });
			},
			// A language that does not load leaves its code plain.
			() => undefined,
		);
		return () => {
			current = false;
		};
	}, [code, highlight, language]);
	return colored?.code === code && colored.language === language ? colored.lines : null;
}

/**
 * The colors of a change's lines, by each line's place, as the editor colors the file they are in:
 * the lines that went as they stood in it before, and the rest as they stand in it now, so that what
 * one side leaves open, as a string, does not run on into the other. Null for a line still plain.
 */
export function useColoredLines(
	lines: readonly DiffLine[],
	language: string,
): (index: number) => CodeEditorCodeLines[number] | null {
	const before = useMemo(() => sideOf(lines, 'added'), [lines]);
	const after = useMemo(() => sideOf(lines, 'removed'), [lines]);
	const went = lines.some(({ kind }) => kind === 'removed');
	const old = useColors(went ? before.code : '', language);
	const now = useColors(after.code, language);
	return useMemo(() => {
		const runs = (side: Side, colors: CodeEditorCodeLines | null, index: number) => {
			const place = side.places.get(index);
			return place === undefined ? null : (colors?.[place] ?? null);
		};
		return (index) => runs(after, now, index) ?? runs(before, old, index);
	}, [after, before, now, old]);
}
