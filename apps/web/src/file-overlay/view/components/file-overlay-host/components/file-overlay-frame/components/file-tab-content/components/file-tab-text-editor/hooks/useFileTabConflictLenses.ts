import { useMemoizedFn } from '@orchbee/foundation/react';
import type { ComponentProps } from 'react';

import type {
	CodeEditorMergeConflictLens,
	loadCodeEditor,
} from '../../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../../file-session';
import { useFileOverlayHostEditor } from '../../../../../../../contexts/file-overlay-host-store';
import { MERGE_CONFLICT_ACTION_IDS } from '../utils/merge-conflict-action-ids';

type TextViewProps = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>;

/** VS Code's lenses above a merge conflict, in order. */
const LENSES: readonly CodeEditorMergeConflictLens[] = [
	'acceptCurrent',
	'acceptIncoming',
	'acceptBoth',
	'compare',
];
const ACCEPT_LENSES = LENSES.filter((lens) => lens !== 'compare');
const NO_LENSES: readonly CodeEditorMergeConflictLens[] = [];

/**
 * The lenses above each merge conflict in a text that takes edits, whose presses run the Actions they
 * stand for on their conflict. Text of no file has no Compare Changes, which shows a file's sides.
 */
export function useFileTabConflictLenses(
	document: TextViewProps['document'],
	resource: FileResource | null,
): Pick<TextViewProps, 'conflictLenses' | 'onConflictLens'> {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const onConflictLens = useMemoizedFn((lens: CodeEditorMergeConflictLens, line: number): void => {
		const invocation = { scope: actionScope, source: 'button' } as const;
		actionRuntime.execute(MERGE_CONFLICT_ACTION_IDS[lens], { line }, invocation);
	});
	const lenses = resource === null ? ACCEPT_LENSES : LENSES;
	return { conflictLenses: document.writable ? lenses : NO_LENSES, onConflictLens };
}
