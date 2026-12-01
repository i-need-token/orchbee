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

import type { CodeEditorMultiDiffHandle } from '../../../../../../../../../../../../code-editor';
import {
	VirtualTree,
	VirtualTreeSegments,
	type VirtualTreeOpenEvent,
	type VirtualTreeRowState,
} from '../../../../../../../../../../../../virtual-tree';
import type { FileOverlayPlace } from '../../../../../../../../../../file-overlay-contract';
import {
	MultiDiffFileTree,
	type MultiDiffFileItem,
	type MultiDiffFileTreeRow,
} from '../../model/MultiDiffFileTree';
import type { MultiDiffEntry } from '../../types/multi-diff-entry';
import type { MultiDiffFileRow as FileRow } from '../../utils/multi-diff-file-rows';
import { MultiDiffFileRow } from '../multi-diff-file-row/MultiDiffFileRow';

/** VS Code's file list row height. */
const ROW_HEIGHT = 22;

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
	readonly place: FileOverlayPlace;
	readonly platform: KeyboardShortcutPlatform;
	readonly ref: Ref<MultiDiffFileListHandle>;
	readonly rows: readonly FileRow<MultiDiffEntry>[];
	/** Whether a file shows its folder, as in a list without folder rows. */
	readonly showsFolders: boolean;
}

function navigationLabel({ element, segments }: MultiDiffFileTreeRow): string {
	if (element.kind === 'file') return element.file.name;
	return segments.map(({ element: item }) => nameOf(item)).join('/');
}

function nameOf(item: MultiDiffFileItem): string {
	return item.kind === 'folder' ? item.name : '';
}

function isFile({ element }: MultiDiffFileTreeRow): boolean {
	return element.kind === 'file';
}

/**
 * A multi-diff's file list, as VS Code's: it selects the file in view, and opening one scrolls the
 * diffs to it, which a double-click or Enter also expands and gives the keys.
 */
export function MultiDiffFileList({
	handle,
	place,
	platform,
	ref,
	rows,
	showsFolders,
}: MultiDiffFileListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const treeReference = useRef<HTMLDivElement>(null);
	const [model] = useState(() => new MultiDiffFileTree());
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
		({ preserveFocus, row }: VirtualTreeOpenEvent<string, MultiDiffFileItem>) => {
			if (row.element.kind !== 'file') return;
			handle?.open(row.element.file.key, { focus: !preserveFocus });
		},
	);
	const renderRow = useMemo(
		() =>
			({ element, segments }: MultiDiffFileTreeRow, state: VirtualTreeRowState): ReactNode =>
				element.kind === 'file' ? (
					<MultiDiffFileRow
						file={element.file}
						place={place}
						showsFolder={showsFolders}
						state={state}
					/>
				) : (
					<VirtualTreeSegments
						names={segments.map(({ element: item }) => nameOf(item))}
						state={state}
					/>
				),
		[place, showsFolders],
	);
	return (
		<VirtualTree
			alignIconWithTwistie={isFile}
			keyboardNavigationLabel={navigationLabel}
			keyboardScope={{ widget: 'multi-diff-files' }}
			label={intl.formatMessage(fileOverlayMessages.fileList)}
			model={model.tree}
			platform={platform}
			renderRow={renderRow}
			rowHeight={ROW_HEIGHT}
			treeReference={treeReference}
			onOpen={open}
		/>
	);
}
