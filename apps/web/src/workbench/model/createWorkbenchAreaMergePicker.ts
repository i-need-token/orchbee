import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchAreaMergeInput } from '../actions/workbench-action-ids';
import type { WorkbenchSearchProviderArgumentPicker } from '../types/workbench-search-provider';
import { formatWorkbenchAreaPlace } from '../utils/formatWorkbenchAreaPlace';
import { listWorkbenchAreaMergeTargets } from './listWorkbenchAreaMergeTargets';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

interface CreateWorkbenchAreaMergePickerOptions {
	readonly intl: IntlShape;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * Search's choice for Merge Area, read as Search lists it: the Merge into rows of the Area the keys
 * act on, as its Area menu reads them, as the TUI's Merge into Area… lists them. Each choice names
 * that Area, so the merge acts on the one the person was shown.
 */
export function createWorkbenchAreaMergePicker({
	intl,
	projectWorkspaceRuntime,
}: CreateWorkbenchAreaMergePickerOptions): WorkbenchSearchProviderArgumentPicker {
	const terminalContextId = projectWorkspaceRuntime.getFocusedTerminalContext()?.terminalContextId;
	return {
		kind: 'options',
		options:
			terminalContextId === undefined
				? []
				: listWorkbenchAreaMergeTargets(projectWorkspaceRuntime, terminalContextId).map(
						({ name, place, terminalContextId: targetTerminalContextId }, index) => {
							const input: WorkbenchAreaMergeInput = { targetTerminalContextId, terminalContextId };
							return {
								description: place === null ? undefined : formatWorkbenchAreaPlace(intl, place),
								// The menu's order, kept when a query sorts the matches by identity.
								id: String(index).padStart(4, '0'),
								input,
								keywords: [],
								label: intl.formatMessage(workbenchMessages.floatingWindowMerge, { name }),
							};
						},
					),
		placeholder: intl.formatMessage(workbenchMessages.searchArgumentPlaceholder),
		prompt: intl.formatMessage(workbenchMessages.searchArgumentPrompt, {
			action: intl.formatMessage(workbenchMessages.areasMergeAction),
		}),
	};
}
