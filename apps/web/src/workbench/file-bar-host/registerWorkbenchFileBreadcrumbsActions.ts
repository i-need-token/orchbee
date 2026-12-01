import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import { FILE_OVERLAY_BREADCRUMBS_ACTION_IDS } from '../../file-overlay';

interface RegisterWorkbenchFileBreadcrumbsActionsOptions {
	/** Shows breadcrumbs on this device, or hides them. */
	readonly change: (enabled: boolean) => void;
	/** Gives the last breadcrumb the keys, and opens its folder for `select`. */
	readonly focus: (select: boolean) => void;
	readonly isEnabled: () => boolean;
	/** Whether the open overlay's active tab shows a file, whose path breadcrumbs name. */
	readonly named: () => boolean;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
}

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };

/**
 * VS Code's Toggle Breadcrumbs, and the commands that give breadcrumbs the keys. Focus and Select
 * Breadcrumbs shows them first while they are hidden, as VS Code's key for it does.
 */
export function registerWorkbenchFileBreadcrumbsActions({
	change,
	focus,
	isEnabled,
	named,
	runtime,
	scope,
}: RegisterWorkbenchFileBreadcrumbsActionsOptions): readonly ActionDisposable[] {
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: () => 'file-overlay.breadcrumbs',
		mode: 'foreground',
	} as const;
	const focusAction = (
		id: string,
		title: ActionMessageDescriptor,
		select: boolean,
	): ActionDisposable =>
		runtime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({
					kind: named() && (select || isEnabled()) ? 'enabled' : 'hidden',
				}),
				handler: {
					execute: (context) => {
						context.markCommitted();
						if (!isEnabled()) change(true);
						focus(select);
						return { kind: 'completed' };
					},
				},
				id,
				input: noActionInput,
				title,
			}),
		);
	return [
		runtime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ checked: isEnabled(), kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						change(!isEnabled());
						return { kind: 'completed' };
					},
				},
				// VS Code parity: breadcrumbs.toggle.
				id: FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.toggle,
				input: noActionInput,
				title: fileOverlayMessages.toggleBreadcrumbs,
			}),
		),
		// VS Code parity: breadcrumbs.focusAndSelect and breadcrumbs.toggleToOn.
		focusAction(
			FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focusAndSelect,
			fileOverlayMessages.focusAndSelectBreadcrumbs,
			true,
		),
		// VS Code parity: breadcrumbs.focus.
		focusAction(
			FILE_OVERLAY_BREADCRUMBS_ACTION_IDS.focus,
			fileOverlayMessages.focusBreadcrumbs,
			false,
		),
	];
}
