import { defineAction, noActionInput, type ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect } from 'react';

import { FILE_OVERLAY_MARKDOWN_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';

type FileTabMarkdownCommand = keyof typeof FILE_OVERLAY_MARKDOWN_ACTION_IDS;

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
	togglePreview: markdownPreviewMessages.togglePreview,
} as const satisfies Readonly<Record<FileTabMarkdownCommand, MessageDescriptor>>;

const COMMANDS: readonly FileTabMarkdownCommand[] = [
	'openPreview',
	'openPreviewToSide',
	'openSource',
	'refresh',
	'toggleLock',
	'reopenAsPreview',
	'reopenAsSource',
	'togglePreview',
];

const CATEGORY = { id: 'markdown', title: markdownPreviewMessages.category };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The tab shows something else now. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/** VS Code's Markdown commands on the active tab, as Actions while the calling content shows. */
export function useFileTabMarkdownActions(commands: FileTabMarkdownCommands): void {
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
					category: CATEGORY,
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
	}, [actionRuntime, actionScope, execute, offered]);
	// Title buttons and Action search read availability again once it changes.
	const offering = COMMANDS.filter((command) => commands[command] !== undefined).join(' ');
	useEffect(() => {
		actionRuntime.notifyChanged();
	}, [actionRuntime, offering]);
}
