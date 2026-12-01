import { defineAction, type ActionInputValidation, type ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { useEffect } from 'react';

import type { CodeEditorDiffLayout } from '../../../../../../../../../code-editor';
import type { FileOverlayDiffView } from '../../../../../../../../model';
import type {
	FileOverlayMenuCommand,
	FileOverlayTitleMenuEntry,
} from '../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostDiffView,
	useFileOverlayHostEditor,
} from '../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentMenu } from '../../../contexts/file-overlay-frame-store';
import { useFileTabMenuCommands, type FileTabMenuItem } from './useFileTabMenuCommands';

type DiffViewMode = 'automatic' | 'inline' | 'side-by-side';

interface DiffViewInput {
	readonly mode: DiffViewMode;
}

const ACTION_ID = 'file-overlay.diff.show-sides';
const CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
const COMPLETED: ActionResult<void> = { kind: 'completed' };

const INPUT: ActionInputValidation<DiffViewInput> = {
	name: 'DiffViewInput',
	parse: (input) => {
		const mode =
			typeof input === 'object' && input !== null && 'mode' in input ? input.mode : undefined;
		return mode === 'automatic' || mode === 'inline' || mode === 'side-by-side'
			? { data: { mode }, success: true }
			: { code: 'expected-diff-view-input', success: false };
	},
};

/** What each item of VS Code's submenu sets. */
const MODES: Readonly<Record<DiffViewMode, Partial<FileOverlayDiffView>>> = {
	automatic: { renderSideBySide: true, useInlineViewWhenSpaceIsLimited: true },
	inline: { renderSideBySide: false },
	'side-by-side': { renderSideBySide: true, useInlineViewWhenSpaceIsLimited: false },
};

function modeOf(view: FileOverlayDiffView): DiffViewMode {
	if (!view.renderSideBySide) return 'inline';
	return view.useInlineViewWhenSpaceIsLimited ? 'automatic' : 'side-by-side';
}

/**
 * VS Code's Diff View submenu in the title of the shown diff, or list of diffs, with what else the
 * diff adds to its group of More Actions. How diffs show is one choice for all of them, as VS Code's
 * settings make it. A null layout, before the diff shows, offers none of it.
 */
export function useFileTabDiffView(
	layout: CodeEditorDiffLayout | null,
	more: () => readonly FileOverlayMenuCommand[],
): void {
	const intl = useOrchbeeIntl();
	const diffView = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const menuCommands = useFileTabMenuCommands();
	const checked = useMemoizedFn(
		(mode: DiffViewMode): boolean =>
			mode === modeOf(diffView) && (mode !== 'automatic' || layout?.temporaryInline() !== true),
	);
	const show = useMemoizedFn((mode: DiffViewMode) => {
		changeDiffView(MODES[mode]);
		if (mode === 'automatic') layout?.resetTemporaryInline();
	});
	const shown = layout !== null;
	useEffect(() => {
		if (!shown) return undefined;
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'diff-view',
					mode: 'foreground',
				},
				getAvailability: (_context, { mode }) => ({ checked: checked(mode), kind: 'enabled' }),
				handler: {
					execute: (context, { mode }) => {
						context.markCommitted();
						show(mode);
						return COMPLETED;
					},
				},
				// VS Code parity: diffEditor.setViewMode.inline, .sideBySide and .automatic.
				id: ACTION_ID,
				input: INPUT,
				title: fileOverlayMessages.diffView,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, checked, show, shown]);
	const entries = useMemoizedFn((): readonly FileOverlayTitleMenuEntry[] => {
		if (layout === null) return [];
		const items: readonly FileTabMenuItem[] = [
			{
				actionId: ACTION_ID,
				id: 'diffEditor.setViewMode.inline',
				input: { mode: 'inline' },
				label: fileOverlayMessages.diffViewInline,
			},
			{
				actionId: ACTION_ID,
				id: 'diffEditor.setViewMode.sideBySide',
				input: { mode: 'side-by-side' },
				label: fileOverlayMessages.diffViewSideBySide,
			},
			{
				actionId: ACTION_ID,
				id: 'diffEditor.setViewMode.automatic',
				input: { mode: 'automatic' },
				label: fileOverlayMessages.diffViewAutomatic,
				values: { layout: layout.automaticSideBySide() ? 'sideBySide' : 'inline' },
			},
		];
		// VS Code's item says how the diff shows, and runs nothing.
		const temporary: readonly FileOverlayMenuCommand[] = layout.temporaryInline()
			? [
					{
						checked: true,
						disabled: true,
						id: 'diffEditor.viewMode.inlineTemporary',
						kind: 'command',
						label: intl.formatMessage(fileOverlayMessages.diffViewInlineTemporary),
						run: () => undefined,
						shortcut: undefined,
					},
				]
			: [];
		return [
			{
				entries: [...menuCommands(items), ...temporary],
				id: 'diff-view',
				kind: 'submenu',
				label: intl.formatMessage(fileOverlayMessages.diffView),
			},
			...more(),
		];
	});
	// VS Code's group 1_diff.
	useFileOverlayFrameContentMenu(entries, 1);
}
