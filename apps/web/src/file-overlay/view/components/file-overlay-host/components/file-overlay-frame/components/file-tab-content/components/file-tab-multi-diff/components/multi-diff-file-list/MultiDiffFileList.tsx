import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
	type Ref,
} from 'react';

import {
	ChangedFileRow,
	changedFilesRowName,
	ChangedFilesTree,
	changedFoldersOf,
	type ChangedFilesItem,
	type ChangedFilesLeft,
	type ChangedFilesRow,
	type ChangedFilesTreeRow,
} from '../../../../../../../../../../../../changed-files';
import type { CodeEditorMultiDiffHandle } from '../../../../../../../../../../../../code-editor';
import {
	VIRTUAL_TREE_ROW_HEIGHT,
	VirtualTree,
	VirtualTreeSegments,
	type VirtualTreeOpenEvent,
	type VirtualTreeRowState,
} from '../../../../../../../../../../../../virtual-tree';
import type { FileOverlayPlace } from '../../../../../../../../../../file-overlay-contract';
import type { MultiDiffEntry } from '../../types/multi-diff-entry';

const subscribeToNothing = (): (() => void) => () => undefined;

/** What the list's owner does with it. */
export interface MultiDiffFileListHandle {
	/** Gives the list the keys, at the row that had them, else at the selected one. */
	readonly focus: () => void;
	readonly holdsKeys: () => boolean;
}

interface MultiDiffFileListProps {
	/** The diffs the list goes with; null until they show. */
	readonly handle: CodeEditorMultiDiffHandle | null;
	/** Where the tab's list was left; null before it was. */
	readonly left: ChangedFilesLeft | null;
	readonly onLeave: (left: ChangedFilesLeft) => void;
	readonly place: FileOverlayPlace;
	readonly platform: KeyboardShortcutPlatform;
	readonly ref: Ref<MultiDiffFileListHandle>;
	readonly rows: readonly ChangedFilesRow<MultiDiffEntry>[];
	/** Whether a file shows its folder, as in a list without folder rows. */
	readonly showsFolders: boolean;
}

function isFile({ element }: ChangedFilesTreeRow<MultiDiffEntry>): boolean {
	return element.kind === 'file';
}

/**
 * A multi-diff's file list, as VS Code's: it selects the file in view, and opening one scrolls the
 * diffs to it, which a double-click or Enter also expands and gives the keys.
 */
export function MultiDiffFileList({
	handle,
	left,
	onLeave,
	place,
	platform,
	ref,
	rows,
	showsFolders,
}: MultiDiffFileListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const treeReference = useRef<HTMLDivElement>(null);
	const [model] = useState(() => new ChangedFilesTree<MultiDiffEntry>(left));
	const tellLeft = useMemoizedFn(() => onLeave(model.left()));
	useLayoutEffect(() => tellLeft, [tellLeft]);
	const current = useSyncExternalStore(
		handle?.subscribe ?? subscribeToNothing,
		() => handle?.currentKey() ?? null,
	);
	const shownKey = useMemoizedFn(() => current);
	useLayoutEffect(() => {
		model.show(rows, shownKey());
	}, [model, rows, shownKey]);
	useLayoutEffect(() => {
		model.select(current);
	}, [current, model]);
	useImperativeHandle(
		ref,
		() => ({
			focus: () => {
				model.focusRow();
				treeReference.current?.focus({ preventScroll: true });
			},
			holdsKeys: () => {
				const tree = treeReference.current;
				return tree !== null && tree.contains(tree.ownerDocument.activeElement);
			},
		}),
		[model],
	);
	const open = useMemoizedFn(
		({ preserveFocus, row }: VirtualTreeOpenEvent<string, ChangedFilesItem<MultiDiffEntry>>) => {
			if (row.element.kind !== 'file') return;
			handle?.open(row.element.file.key, { focus: !preserveFocus });
		},
	);
	const renderRow = useMemo(
		() =>
			(
				{ element, segments }: ChangedFilesTreeRow<MultiDiffEntry>,
				state: VirtualTreeRowState,
			): ReactNode =>
				element.kind === 'file' ? (
					<ChangedFileRow
						file={element.file}
						place={place}
						showsFolder={showsFolders}
						state={state}
					/>
				) : (
					<VirtualTreeSegments
						names={changedFoldersOf(segments.map((segment) => segment.element))}
						state={state}
					/>
				),
		[place, showsFolders],
	);
	return (
		<VirtualTree
			alignIconWithTwistie={isFile}
			keyboardNavigationLabel={changedFilesRowName}
			keyboardScope={{ widget: 'multi-diff-files' }}
			label={intl.formatMessage(fileOverlayMessages.fileList)}
			model={model.tree}
			platform={platform}
			renderRow={renderRow}
			rowHeight={VIRTUAL_TREE_ROW_HEIGHT}
			surface='sheet'
			treeReference={treeReference}
			onOpen={open}
		/>
	);
}
