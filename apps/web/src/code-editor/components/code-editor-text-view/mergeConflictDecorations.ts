import type { MergeConflict, MergeConflictRange } from '../../merge-conflicts';
import type { editor } from '../../monaco-entry';
import styles from './MergeConflictMarks.module.css';

/** The notes after the markers of both sides, in the interface's language. */
export interface MergeConflictNotes {
	readonly currentNote: string;
	readonly incomingNote: string;
}

/** What the marks need of Monaco, from what `loadCodeEditor` resolves to. */
export type MergeConflictDecorationsRuntime = Pick<
	typeof editor,
	'InjectedTextCursorStops' | 'OverviewRulerLane'
>;

/** A kind of region: its classes, and its color in the overview ruler by VS Code's name. */
interface RegionMarks {
	readonly content: string | undefined;
	readonly header: string | undefined;
	readonly ruler: string;
}

const CURRENT: RegionMarks = {
	content: styles['current'],
	header: styles['currentHeader'],
	ruler: 'editorOverviewRuler.currentContentForeground',
};
const INCOMING: RegionMarks = {
	content: styles['incoming'],
	header: styles['incomingHeader'],
	ruler: 'editorOverviewRuler.incomingContentForeground',
};
const ANCESTOR: RegionMarks = {
	content: styles['ancestor'],
	header: styles['ancestorHeader'],
	ruler: 'editorOverviewRuler.commonContentForeground',
};

function isEmpty(range: MergeConflictRange): boolean {
	return range.startLineNumber === range.endLineNumber && range.startColumn === range.endColumn;
}

/**
 * VS Code's marks for the conflicts of a text: each side and each common ancestor in its color, with
 * a note after the marker of each side that says which change it is, and the sides' lines in the
 * overview ruler.
 */
export function mergeConflictDecorations(
	conflicts: readonly MergeConflict[],
	notes: MergeConflictNotes,
	monaco: MergeConflictDecorationsRuntime,
): editor.IModelDeltaDecoration[] {
	const contentOf = (
		range: MergeConflictRange,
		marks: RegionMarks,
	): editor.IModelDeltaDecoration[] =>
		// VS Code colors no lines of a region that holds none, or only an empty one.
		isEmpty(range)
			? []
			: [
					{
						options: {
							className: marks.content ?? null,
							isWholeLine: true,
							overviewRuler: {
								color: { id: marks.ruler },
								position: monaco.OverviewRulerLane.Full,
							},
						},
						range,
					},
				];
	const markerOf = (
		range: MergeConflictRange,
		marks: RegionMarks | null,
		note: string | null,
	): editor.IModelDeltaDecoration => ({
		options: {
			after:
				note === null
					? null
					: {
							content: ` ${note}`,
							cursorStops: monaco.InjectedTextCursorStops.Left,
							inlineClassName: styles['note'] ?? null,
						},
			className: marks?.header ?? null,
			inlineClassName: styles['marker'] ?? null,
			isWholeLine: true,
		},
		range,
	});
	return conflicts.flatMap(({ ancestors, current, incoming, splitter }) => [
		markerOf(current.header, CURRENT, notes.currentNote),
		...contentOf(current.decorated, CURRENT),
		...ancestors.flatMap((ancestor) => [
			markerOf(ancestor.header, ANCESTOR, null),
			...contentOf(ancestor.decorated, ANCESTOR),
		]),
		markerOf(splitter, null, null),
		...contentOf(incoming.decorated, INCOMING),
		markerOf(incoming.header, INCOMING, notes.incomingNote),
	]);
}
