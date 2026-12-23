import {
	defineAction,
	noActionInput,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect } from 'react';

import { FILE_OVERLAY_IMAGE_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';

type FileTabImageCommand = keyof typeof FILE_OVERLAY_IMAGE_ACTION_IDS;

type FileTabImageResult = ActionResult<void> | Promise<ActionResult<void>>;

/**
 * What VS Code's image preview commands do on what the active tab shows; one left out is not offered.
 */
type FileTabImageCommands = {
	readonly [Command in FileTabImageCommand]?:
		| ((context: ActionExecutionContext) => FileTabImageResult)
		| undefined;
};

const TITLES = {
	reopenAsPreview: codeEditorMessages.imageReopenAsPreview,
	reopenAsText: codeEditorMessages.imageReopenAsText,
	selectZoomLevel: codeEditorMessages.imageSelectZoomLevel,
	zoomIn: codeEditorMessages.imageZoomIn,
	zoomOut: codeEditorMessages.imageZoomOut,
} as const satisfies Readonly<Record<FileTabImageCommand, MessageDescriptor>>;

const COMMANDS: readonly FileTabImageCommand[] = [
	'reopenAsPreview',
	'reopenAsText',
	'selectZoomLevel',
	'zoomIn',
	'zoomOut',
];

const CATEGORY = { id: 'image-preview', title: codeEditorMessages.imageCategory };
/** The tab shows something else now. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/** VS Code's image preview commands on the active tab, as Actions while the calling content shows. */
export function useFileTabImageActions(commands: FileTabImageCommands): void {
	const { actionRuntime, actionScope } = useFileOverlayHostEditor();
	const offered = useMemoizedFn(
		(command: FileTabImageCommand): boolean => commands[command] !== undefined,
	);
	const execute = useMemoizedFn(
		(command: FileTabImageCommand, context: ActionExecutionContext): FileTabImageResult =>
			commands[command]?.(context) ?? SCOPE_CHANGED,
	);
	useEffect(() => {
		const registrations = COMMANDS.map((command) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => 'image-preview',
						mode: 'foreground',
					},
					getAvailability: () => ({ kind: offered(command) ? 'enabled' : 'hidden' }),
					handler: { execute: (context) => execute(command, context) },
					id: FILE_OVERLAY_IMAGE_ACTION_IDS[command],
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
