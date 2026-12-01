import type { CodeEditorQuickDiffKind } from '../../code-editor-quick-diff';
import type { editor } from '../../monaco-entry';
import {
	quickDiffChangeType,
	quickDiffTouches,
	type QuickDiffChange,
	type QuickDiffChangeType,
} from '../../quick-diff-changes';
import styles from './QuickDiffMarks.module.css';

/** The colors a kind of change marks the minimap and the overview ruler in, by VS Code's names. */
interface QuickDiffMarkColors {
	readonly minimap: string;
	readonly ruler: string;
}

const COLORS: Readonly<Record<QuickDiffChangeType, QuickDiffMarkColors>> = {
	added: { minimap: 'minimapGutter.addedBackground', ruler: 'editorOverviewRuler.addedForeground' },
	deleted: {
		minimap: 'minimapGutter.deletedBackground',
		ruler: 'editorOverviewRuler.deletedForeground',
	},
	modified: {
		minimap: 'minimapGutter.modifiedBackground',
		ruler: 'editorOverviewRuler.modifiedForeground',
	},
};

/** The class every mark in the gutter has, which a press on one is told by. */
export const QUICK_DIFF_MARK_CLASS: string = styles['mark'] ?? '';

/** What the gutter's marks say on hover, in the interface's language. */
export type QuickDiffMarkLabels = Readonly<Record<QuickDiffChangeType, string>>;

/** The classes of a change's mark in the gutter. */
function markClass(
	type: QuickDiffChangeType,
	kind: CodeEditorQuickDiffKind,
	atTop: boolean,
): string {
	const secondary = kind === 'secondary' ? styles['secondary'] : undefined;
	const top = atTop ? styles['top'] : undefined;
	return [QUICK_DIFF_MARK_CLASS, styles[type], secondary, top]
		.filter((name) => name !== undefined)
		.join(' ');
}

/**
 * VS Code's marks for a text's changes: a bar beside added lines, a hatched one beside changed
 * lines, and a triangle where lines are gone, below the line they followed or above the first one.
 * Changes against the last commit draw dimmer, and not at all beside a change against the index.
 */
export function quickDiffDecorations(
	changes: readonly QuickDiffChange[],
	labels: QuickDiffMarkLabels,
	monaco: Pick<typeof editor, 'MinimapPosition' | 'OverviewRulerLane'>,
): editor.IModelDeltaDecoration[] {
	const primary = changes.filter(({ kind }) => kind === 'primary');
	return changes.flatMap(({ change, kind }): editor.IModelDeltaDecoration[] => {
		if (kind === 'secondary' && primary.some((each) => quickDiffTouches(each.change, change))) {
			return [];
		}
		const type = quickDiffChangeType(change);
		const { modifiedEndLineNumber, modifiedStartLineNumber: start } = change;
		const atTop = type === 'deleted' && start === 0;
		const line = atTop ? 1 : start;
		// A deletion's column picks the row of a wrapped line: the first above it, the last below it.
		const column = type === 'deleted' && !atTop ? Number.MAX_SAFE_INTEGER : 1;
		const { minimap, ruler } = COLORS[type];
		return [
			{
				options: {
					isWholeLine: type !== 'deleted',
					linesDecorationsClassName: markClass(type, kind, atTop),
					linesDecorationsTooltip: labels[type],
					minimap: { color: { id: minimap }, position: monaco.MinimapPosition.Gutter },
					overviewRuler: { color: { id: ruler }, position: monaco.OverviewRulerLane.Left },
				},
				range: {
					endColumn: column,
					endLineNumber: modifiedEndLineNumber || line,
					startColumn: column,
					startLineNumber: line,
				},
			},
		];
	});
}
