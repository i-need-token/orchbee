import { defineAction, noActionInput, type ActionScope } from '@orchbee/actions';
import { fileBarMessages, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchKeyboardScopeRegistry } from '../../workbench-keyboard-scopes';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import { isWorkbenchTextEntryWithin } from '../utils/workbench-focus-dom';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };

interface UseWorkbenchListHoversOptions {
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'typedRuntime'>;
	readonly keyboardScopes: WorkbenchKeyboardScopeRegistry;
}

/** What shows the hover of the list that has the keys; null where none has them. */
function focusedListHover(keyboardScopes: WorkbenchKeyboardScopeRegistry): (() => void) | null {
	const { activeElement } = document;
	for (const { element, scope } of keyboardScopes.scopesAt(activeElement)) {
		if (scope.kind === 'widget' && scope.showHover !== undefined) {
			return isWorkbenchTextEntryWithin(activeElement, element) ? null : scope.showHover;
		}
	}
	return null;
}

/** Shows the hover of the row a list of the File Bar or the file overlay has focused. */
export function useWorkbenchListHovers({
	actionScope,
	fileOverlay: { typedRuntime },
	keyboardScopes,
}: UseWorkbenchListHoversOptions): void {
	React.useEffect(() => {
		const registration = typedRuntime.register(
			actionScope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'workbench',
					mode: 'foreground',
				},
				getAvailability: () =>
					focusedListHover(keyboardScopes) === null ? { kind: 'hidden' } : { kind: 'enabled' },
				handler: {
					execute: (context) => {
						const show = focusedListHover(keyboardScopes);
						if (show === null) return { kind: 'unchanged' };
						context.markCommitted();
						show();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: list.showHover.
				id: WORKBENCH_ACTION_IDS.showListHover,
				input: noActionInput,
				title: fileBarMessages.showListHover,
			}),
		);
		return () => registration.dispose();
	}, [actionScope, keyboardScopes, typedRuntime]);
}
