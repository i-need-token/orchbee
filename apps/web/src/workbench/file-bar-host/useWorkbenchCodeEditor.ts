import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { codeEditorFontZoom } from '../../code-editor';
import type { FileOverlayEditorHost } from '../../file-overlay';
import { registerWorkbenchCodeEditorActions } from './registerWorkbenchCodeEditorActions';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import { resolveWorkbenchFocusRegionFromTarget } from '../utils/workbench-focus-dom';
import {
	formatWorkbenchShortcut,
	type WorkbenchShortcutBindings,
} from '../utils/workbench-shortcuts';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';

interface UseWorkbenchCodeEditorOptions {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	/** The keys configured commands hold, which run those commands in place of the Workbench's. */
	readonly heldLabels: ReadonlySet<string>;
	/** What the Markdown documents of the overlay name beside themselves. */
	readonly markdownLinks: FileOverlayEditorHost['markdownLinks'];
	/** The Workbench's notification cards, where the editors' commands say what VS Code's say. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** The window's quick input, where the overlay's info row asks. */
	readonly quickInput: FileOverlayEditorHost['quickInput'];
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly shortcutBindings: WorkbenchShortcutBindings;
	readonly shortcutLabelForAction: FileOverlayEditorHost['shortcutLabelForAction'];
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
}

/**
 * What the overlay's text editor needs of the Workbench, and the editor font size Actions, which
 * exist wherever the File Bar is offered.
 */
export function useWorkbenchCodeEditor({
	actionRuntime,
	actionScope,
	heldLabels,
	markdownLinks,
	notifications,
	quickInput,
	reportActionOutcome,
	shortcutBindings,
	shortcutLabelForAction,
	shortcutPlatform,
}: UseWorkbenchCodeEditorOptions): FileOverlayEditorHost {
	React.useEffect(() => {
		const registration = registerWorkbenchCodeEditorActions({
			runtime: actionRuntime,
			scope: actionScope,
			zoom: codeEditorFontZoom,
		});
		return () => registration.dispose();
	}, [actionRuntime, actionScope]);
	const searchActions = useMemoizedFn(() => {
		const invocation = { scope: actionScope, source: 'context-menu' } as const;
		reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(WORKBENCH_ACTION_IDS.openSearch, { filter: 'actions' }, invocation),
		);
	});
	const inform = useMemoizedFn((message: string) => {
		void notifications.notify({ message, severity: 'info' });
	});
	// VS Code's menu shows Command Palette's keys, which are Search actions' in Orchbee.
	const shortcut = formatWorkbenchShortcut('actionsSearch', shortcutPlatform, shortcutBindings);
	const searchActionsShortcut = heldLabels.has(shortcut) ? undefined : shortcut;
	return React.useMemo(
		() => ({
			actionRuntime,
			actionScope,
			inFocusRegion,
			inform,
			markdownLinks,
			quickInput,
			reportActionOutcome,
			searchActions,
			searchActionsShortcut,
			shortcutLabelForAction,
		}),
		[
			actionRuntime,
			actionScope,
			inform,
			markdownLinks,
			quickInput,
			reportActionOutcome,
			searchActions,
			searchActionsShortcut,
			shortcutLabelForAction,
		],
	);
}

function inFocusRegion(target: EventTarget): boolean {
	return resolveWorkbenchFocusRegionFromTarget(target) !== null;
}
