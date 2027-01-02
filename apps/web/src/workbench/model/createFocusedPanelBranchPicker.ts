import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchBranchInput } from '../actions/workbench-action-ids';
import type {
	WorkbenchSearchProviderArgumentPicker,
	WorkbenchSearchProviderArgumentRead,
} from '../types/workbench-search-provider';
import type { WorkbenchWorktrees } from '../types/workbench-worktrees';
import { resolveFocusedPanel } from '../utils/resolveFocusedPanel';
import { branchRowDetails, workbenchBranchRows } from './workbench-branch-rows';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

interface CreateFocusedPanelBranchPickerOptions {
	readonly intl: IntlShape;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly worktrees: WorkbenchWorktrees;
}

function unavailable(label: string): WorkbenchSearchProviderArgumentRead {
	return { kind: 'unavailable', label };
}

/**
 * Search's choice for Open Existing Branch from the focused Panel, as the TUI's `Ctrl+B O` lists the
 * branches in reach of where that Panel's terminal stands. Each choice names the Panel it was read
 * for, so the opening acts on the discovery the person was shown. Until Git answers, and when it
 * answers with nothing to open, one line says why in the menus' words.
 */
export function createFocusedPanelBranchPicker({
	intl,
	projectWorkspaceRuntime,
	worktrees,
}: CreateFocusedPanelBranchPickerOptions): WorkbenchSearchProviderArgumentPicker {
	const listingUnavailable = intl.formatMessage(workbenchMessages.worktreeListingUnavailable);
	return {
		kind: 'read',
		placeholder: intl.formatMessage(workbenchMessages.searchArgumentPlaceholder),
		prompt: intl.formatMessage(workbenchMessages.searchArgumentPrompt, {
			action: intl.formatMessage(workbenchMessages.branchOpen),
		}),
		read: async () => {
			const focused = resolveFocusedPanel(projectWorkspaceRuntime);
			if (focused === null) return unavailable(listingUnavailable);
			const { panelId, presentationId, workspaceId } = focused;
			const panel = { panelId, presentationId };
			const result = await worktrees.discover(workspaceId, panel);
			if (result.kind === 'failed') {
				return unavailable(
					result.reason === 'not-repository'
						? intl.formatMessage(workbenchMessages.worktreeNotRepository)
						: listingUnavailable,
				);
			}
			const rows = workbenchBranchRows(result.discovery.survey);
			if (rows.length === 0) {
				return unavailable(intl.formatMessage(workbenchMessages.branchesNone));
			}
			return {
				kind: 'options',
				options: rows.map((row, index) => {
					const { name, opening } = row;
					const input: WorkbenchBranchInput = { opening, panel, workspaceId };
					const path = opening.kind === 'open' && opening.path !== name ? opening.path : null;
					const details = [...branchRowDetails(row, intl), ...(path === null ? [] : [path])];
					return {
						description: details.length === 0 ? undefined : details.join(' · '),
						// The menus' order, kept when a query sorts the matches by identity.
						id: String(index).padStart(5, '0'),
						input,
						keywords: path === null ? [] : [path],
						label: name,
					};
				}),
			};
		},
		readFailed: listingUnavailable,
		reading: intl.formatMessage(workbenchMessages.branchesReading),
	};
}
