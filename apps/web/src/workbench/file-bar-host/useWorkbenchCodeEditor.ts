import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	codeEditorDisplay,
	codeEditorFontZoom,
	readCodeEditorDisplay,
	writeCodeEditorDisplay,
	type CodeEditorDisplayStorage,
} from '../../code-editor';
import type { FileOverlayEditorHost } from '../../file-overlay';
import { registerWorkbenchCodeEditorActions } from './registerWorkbenchCodeEditorActions';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import {
	isWorkbenchTextEntryWithin,
	resolveWorkbenchFocusRegionFromTarget,
} from '../utils/workbench-focus-dom';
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
	/** Where this device remembers how the editors show. */
	readonly storage: CodeEditorDisplayStorage | undefined;
}

/**
 * What the overlay's text editor needs of the Workbench, and the Actions over every editor's font
 * size and display, which exist wherever the File Bar is offered.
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
	storage,
}: UseWorkbenchCodeEditorOptions): FileOverlayEditorHost {
	React.useEffect(() => {
		codeEditorDisplay.change(readCodeEditorDisplay(storage));
		return codeEditorDisplay.subscribe(() => {
			writeCodeEditorDisplay(storage, codeEditorDisplay.getOptions());
			actionRuntime.notifyChanged();
		});
	}, [actionRuntime, storage]);
	React.useEffect(() => {
		const registration = registerWorkbenchCodeEditorActions({
			display: codeEditorDisplay,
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
	const undoReplace = useMemoizedFn(() => {
		const invocation = { scope: actionScope, source: 'programmatic' } as const;
		const actionId = WORKBENCH_ACTION_IDS.undoSearchReplace;
		const resolved = actionRuntime.resolveAction(actionId, undefined, invocation);
		if (resolved?.availability.kind !== 'enabled') return false;
		reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(actionId, undefined, invocation),
		);
		return true;
	});
	// VS Code's menu shows Command Palette's keys, which are Search actions' in Orchbee.
	const shortcut = formatWorkbenchShortcut('actionsSearch', shortcutPlatform, shortcutBindings);
	const searchActionsShortcut =
		shortcut === null || heldLabels.has(shortcut) ? undefined : shortcut;
	return React.useMemo(
		() => ({
			actionRuntime,
			actionScope,
			hasTextFieldFocus,
			inFocusRegion,
			inform,
			markdownLinks,
			quickInput,
			reportActionOutcome,
			searchActions,
			searchActionsShortcut,
			shortcutLabelForAction,
			undoReplace,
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
			undoReplace,
		],
	);
}

function hasTextFieldFocus(): boolean {
	const { activeElement, documentElement } = document;
	return (
		resolveWorkbenchFocusRegionFromTarget(activeElement) !== null &&
		isWorkbenchTextEntryWithin(activeElement, documentElement)
	);
}

function inFocusRegion(target: EventTarget): boolean {
	return resolveWorkbenchFocusRegionFromTarget(target) !== null;
}
