import { defineAction, noActionInput, type ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect } from 'react';

import { FILE_OVERLAY_MARKDOWN_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import type { FileViewKind } from '../../../../../../../../file-previews';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';
import { FILE_VIEW_CATEGORIES } from '../constants/file-view-categories';

/** Toggle Preview is the view switch's, `useFileTabViews`. */
type FileTabMarkdownCommand = Exclude<
	keyof typeof FILE_OVERLAY_MARKDOWN_ACTION_IDS,
	'togglePreview'
>;

/** What VS Code's Markdown commands do on what the active tab shows; one left out is not offered. */
type FileTabMarkdownCommands = {
	readonly [Command in FileTabMarkdownCommand]?: (() => void) | undefined;
};

const TITLES = {
	openPreview: markdownPreviewMessages.openPreview,
	openPreviewToSide: markdownPreviewMessages.openPreviewToSide,
	openSource: markdownPreviewMessages.openSourceFile,
	refresh: markdownPreviewMessages.refreshPreview,
	reopenAsPreview: markdownPreviewMessages.openAsPreview,
	reopenAsSource: markdownPreviewMessages.reopenAsSource,
	toggleLock: markdownPreviewMessages.togglePreviewLocking,
} as const satisfies Readonly<Record<FileTabMarkdownCommand, MessageDescriptor>>;

const COMMANDS: readonly FileTabMarkdownCommand[] = [
	'openPreview',
	'openPreviewToSide',
	'openSource',
	'refresh',
	'toggleLock',
	'reopenAsPreview',
	'reopenAsSource',
];

const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The tab shows something else now. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * VS Code's Markdown commands on the active tab, as Actions while the calling content shows. A preview
 * of another kind offers those it has a use for under its own name.
 */
export function useFileTabMarkdownActions(
	commands: FileTabMarkdownCommands,
	kind: FileViewKind = 'markdown',
): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const offered = useMemoizedFn(
		(command: FileTabMarkdownCommand): boolean => commands[command] !== undefined,
	);
	const execute = useMemoizedFn((command: FileTabMarkdownCommand): ActionResult<void> => {
		const run = commands[command];
		if (run === undefined) return SCOPE_CHANGED;
		run();
		return COMPLETED;
	});
	useEffect(() => {
		const registrations = COMMANDS.map((command) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: FILE_VIEW_CATEGORIES[kind],
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'markdown-preview',
						mode: 'foreground',
					},
					getAvailability: () => ({ kind: offered(command) ? 'enabled' : 'hidden' }),
					handler: { execute: () => execute(command) },
					id: FILE_OVERLAY_MARKDOWN_ACTION_IDS[command],
					input: noActionInput,
					title: TITLES[command],
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, execute, kind, offered]);
	// Title buttons and Action search read availability again once it changes.
	const offering = COMMANDS.filter((command) => commands[command] !== undefined).join(' ');
	useEffect(() => {
		actionRuntime.notifyChanged();
	}, [actionRuntime, offering]);
}
