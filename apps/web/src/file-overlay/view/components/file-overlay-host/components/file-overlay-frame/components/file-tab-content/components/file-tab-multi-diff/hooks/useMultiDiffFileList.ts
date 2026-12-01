import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionInputValidation,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';
import { useEffect, useLayoutEffect, useRef, useState, type RefCallback } from 'react';

import type { CodeEditorMultiDiffHandle } from '../../../../../../../../../../../code-editor';
import type { FileOverlayDiffFileList } from '../../../../../../../../../../model';
import {
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostDiffView,
	useFileOverlayHostEditor,
} from '../../../../../../../contexts/file-overlay-host-store';
import type { MultiDiffFileListHandle } from '../components/multi-diff-file-list/MultiDiffFileList';
import { MULTI_DIFF_ACTION_IDS } from '../constants/multi-diff-action-ids';

/** What the list's menu sets: how it shows the files, or which side of the diffs it stands on. */
type MultiDiffFileListInput =
	| Pick<FileOverlayDiffFileList, 'position'>
	| Pick<FileOverlayDiffFileList, 'viewMode'>;

const CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const ENABLED: ActionAvailability = { kind: 'enabled' };

const INPUT: ActionInputValidation<MultiDiffFileListInput> = {
	name: 'MultiDiffFileListInput',
	parse: (input) => {
		if (typeof input === 'object' && input !== null) {
			const position = 'position' in input ? input.position : undefined;
			if (position === 'left' || position === 'right') return { data: { position }, success: true };
			const viewMode = 'viewMode' in input ? input.viewMode : undefined;
			if (viewMode === 'list' || viewMode === 'tree') return { data: { viewMode }, success: true };
		}
		return { code: 'expected-multi-diff-file-list-input', success: false };
	},
};

/**
 * VS Code's Toggle Files, Focus File List and the list's menu for the shown multi-diff, as Actions in
 * the Workbench's scope while it shows. Returns the reference its file list takes, so that Focus File
 * List can show a hidden one and give it the keys, which go back to the diffs as it hides.
 */
export function useMultiDiffFileList(
	handle: CodeEditorMultiDiffHandle | null,
): RefCallback<MultiDiffFileListHandle> {
	const { fileList } = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const [shown, setShown] = useState<MultiDiffFileListHandle | null>(null);
	const keysWanted = useRef(false);
	useLayoutEffect(() => {
		if (shown === null || !keysWanted.current) return;
		keysWanted.current = false;
		shown.focus();
	}, [shown]);
	const change = useMemoizedFn((next: Partial<FileOverlayDiffFileList>) => {
		changeDiffView({ fileList: { ...fileList, ...next } });
	});
	const focus = useMemoizedFn(() => {
		if (shown !== null) {
			shown.focus();
			return;
		}
		keysWanted.current = true;
		change({ hidden: false });
	});
	const toggle = useMemoizedFn(() => {
		const heldKeys = shown?.holdsKeys() === true;
		change({ hidden: !fileList.hidden });
		if (heldKeys) handle?.focus();
	});
	const listed = useMemoizedFn(() => !fileList.hidden);
	const arranged = useMemoizedFn((input: MultiDiffFileListInput) =>
		'position' in input
			? input.position === fileList.position
			: input.viewMode === fileList.viewMode,
	);
	useEffect(() => {
		const execution = {
			concurrency: 'parallel',
			concurrencyKey: () => 'multi-diff-files',
			mode: 'foreground',
		} as const;
		const registrations = [
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution,
					getAvailability: () => ({ checked: listed(), kind: 'enabled' }),
					handler: {
						execute: (context) => {
							context.markCommitted();
							toggle();
							return COMPLETED;
						},
					},
					// VS Code parity: multiDiffEditor.toggleFileList.
					id: MULTI_DIFF_ACTION_IDS.toggleFiles,
					input: noActionInput,
					title: fileOverlayMessages.toggleFiles,
				}),
			),
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution,
					getAvailability: () => ENABLED,
					handler: {
						execute: (context) => {
							context.markCommitted();
							focus();
							return COMPLETED;
						},
					},
					// VS Code parity: multiDiffEditor.focusFileList.
					id: MULTI_DIFF_ACTION_IDS.focusFiles,
					input: noActionInput,
					title: fileOverlayMessages.focusFileList,
				}),
			),
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution,
					getAvailability: (_context, input) => ({ checked: arranged(input), kind: 'enabled' }),
					handler: {
						execute: (context, input) => {
							context.markCommitted();
							change(input);
							return COMPLETED;
						},
					},
					// VS Code parity: multiDiffEditor.viewFileListAsList and its siblings.
					id: MULTI_DIFF_ACTION_IDS.arrangeFiles,
					input: INPUT,
					title: fileOverlayMessages.fileListMenu,
				}),
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, arranged, change, focus, listed, toggle]);
	useEffect(() => {
		// The title's button and menu show how the list stands.
		actionRuntime.notifyChanged();
	}, [actionRuntime, fileList]);
	return setShown;
}
