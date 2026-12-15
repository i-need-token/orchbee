import {
	defineAction,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import {
	findPanel,
	getTerminalAutomaticTitle,
	getTerminalDisplayTitle,
	panelMainTerminal,
	panelTerminalContents,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchTabTitleEditorRequest } from './registerWorkbenchTabTitleAction';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchPanelNameInput,
	workbenchPanelNameInput,
} from './workbench-action-ids';

export interface WorkbenchPanelNameEditorRequest extends WorkbenchTabTitleEditorRequest {
	readonly panelId: string;
	readonly presentationId: string;
	readonly fallbackTitle: string;
}

interface RegisterWorkbenchPanelNameActionOptions {
	readonly authority: WorkbenchAuthority;
	readonly openEditor: (request: WorkbenchPanelNameEditorRequest) => void;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/** The Panel always names its primary Presentation, even while a child terminal is displayed. */
export function registerWorkbenchPanelNameAction({
	authority,
	openEditor,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchPanelNameActionOptions): ActionDisposable {
	return typedRuntime.register(
		scope,
		defineAction({
			id: WORKBENCH_ACTION_IDS.renamePanel,
			category: { id: 'panels', title: workbenchMessages.actionCategoryPanels },
			input: workbenchPanelNameInput,
			title: workbenchMessages.panelRenameTitle,
			execution: {
				concurrency: 'parallel',
				concurrencyKey: (input) =>
					input === undefined
						? 'active-panel-name'
						: `${input.terminalContextId}:${input.tabId}:${input.panelId}`,
				mode: 'foreground',
			},
			getAvailability: (_context, input) => {
				const target = resolve(input);
				return 'unavailable' in target ? { kind: 'disabled' } : { kind: 'enabled' };
			},
			handler: {
				execute: (context, input) => {
					if (context.signal.aborted) return { kind: 'cancelled' };
					const target = resolve(input);
					if ('unavailable' in target) {
						return { kind: 'blocked', code: 'panel-name-target-unavailable' };
					}
					if (input?.kind === 'commit')
						return authority.change(context, {
							type: 'panel-renamed',
							terminalContextId: target.terminalContextId,
							tabId: target.tabId,
							panelId: target.panelId,
							label: input.title,
							presentationId: authority.areaCommands === true ? target.presentationId : undefined,
						});
					context.markCommitted();
					openEditor(target);
					return { kind: 'completed' };
				},
			},
		}),
	);

	/** The Panel to name, or why there is none: a named Panel is gone, or the active one is missing. */
	function resolve(
		input: WorkbenchPanelNameInput,
	): WorkbenchPanelNameEditorRequest | { readonly unavailable: true } {
		const missing = { unavailable: true } as const;
		const terminalContext =
			input === undefined
				? projectWorkspaceRuntime.getFocusedTerminalContext()
				: projectWorkspaceRuntime.getTerminalContext(input.terminalContextId);
		if (terminalContext === null) {
			return input === undefined ? { unavailable: true } : missing;
		}
		const store = terminalContext.panelWorkspaceStore;
		const tabId = input?.tabId ?? store.getActiveTabId();
		const tab = store.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
		if (tab === undefined) {
			return input === undefined ? { unavailable: true } : missing;
		}
		const panel = findPanel(tab.root, input?.panelId ?? tab.focusedPanelId);
		if (panel === null) {
			return input === undefined ? { unavailable: true } : missing;
		}
		// The editor opens on the terminal content the Panel shows, and its name goes to the content it
		// opened on, wherever that content stands among the Panel's contents now.
		const terminal =
			input?.kind === 'commit'
				? panelTerminalContents(panel).find(
						(content) => content.primaryPresentation.presentationId === input.presentationId,
					)
				: panelMainTerminal(panel);
		const primary = terminal?.primaryPresentation;
		if (primary === undefined) {
			return input === undefined ? { unavailable: true } : missing;
		}
		return {
			panelId: panel.id,
			tabId: tab.tabId,
			terminalContextId: terminalContext.terminalContextId,
			presentationId: primary.presentationId,
			fallbackTitle: getTerminalAutomaticTitle(primary),
			title: getTerminalDisplayTitle(primary),
			unnamed: primary.customTitle === undefined,
		};
	}
}
