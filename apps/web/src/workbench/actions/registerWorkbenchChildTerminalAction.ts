import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import {
	findPanel,
	getContentDisplayedTerminal,
	panelShownTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import { createSharedChildTerminal } from './createSharedChildTerminal';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchChildTerminalCreateInput,
	workbenchChildTerminalCreateInput,
} from './workbench-action-ids';

interface RegisterWorkbenchChildTerminalActionOptions {
	readonly authority: WorkbenchAuthority;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	/** Where the Session's terminals run, which a new terminal's directory follows. */
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

type ChildTerminalTarget =
	| {
			/** The directory the Panel's shown terminal reported, where the new terminal starts. */
			readonly cwd: string | undefined;
			readonly kind: 'ready';
			readonly panelId: string;
			/** The terminal content the child joins: the one the Panel shows. */
			readonly primaryPresentationId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| { readonly kind: 'unavailable' };

/**
 * New child terminal: adds a terminal to a Panel of the active Tab, after its main terminal and every
 * child it holds, and shows it there. It starts in the directory the Panel's shown terminal reported,
 * as a split does, unless that terminal runs on another machine than the main terminal, where the
 * new one runs. An Agent start needs a Session that can start Agents.
 */
export function registerWorkbenchChildTerminalAction({
	authority,
	beginTerminalHandover,
	otherMachines,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchChildTerminalActionOptions): ActionDisposable {
	const resolve = (
		input: WorkbenchChildTerminalCreateInput,
		targetPanelId: string | undefined,
	): ChildTerminalTarget => {
		const terminalContext = projectWorkspaceRuntime.getFocusedTerminalContext();
		const store = terminalContext?.panelWorkspaceStore;
		const tabId = store?.getActiveTabId() ?? null;
		const tab = store?.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
		if (terminalContext === null || tabId === null || tab === undefined) {
			return { kind: 'unavailable' };
		}
		const panel = findPanel(tab.root, input?.panelId ?? targetPanelId ?? tab.focusedPanelId);
		if (panel === null) return { kind: 'unavailable' };
		const content = panelShownTerminal(panel);
		// A child terminal joins the terminal the Panel shows, so a Panel showing a file has none.
		if (content === null) return { kind: 'unavailable' };
		const shown = getContentDisplayedTerminal(content);
		// A directory on another machine names nothing on the main terminal's.
		const elsewhere =
			shown.presentationId !== content.primaryPresentation.presentationId &&
			otherMachines?.getSnapshot().marks?.terminals[shown.presentationId] !== undefined;
		return {
			cwd: elsewhere ? undefined : (shown.currentCwd ?? undefined),
			kind: 'ready',
			panelId: panel.id,
			primaryPresentationId: content.primaryPresentation.presentationId,
			tabId,
			terminalContextId: terminalContext.terminalContextId,
		};
	};
	const availability = (
		input: WorkbenchChildTerminalCreateInput,
		targetPanelId: string | undefined,
	): ActionAvailability => {
		if (
			input?.agentStart !== undefined &&
			(!authority.childTerminalActions || authority.agentCatalog?.getSnapshot()?.startable !== true)
		) {
			return { kind: 'hidden' };
		}
		return resolve(input, targetPanelId).kind === 'unavailable'
			? { kind: 'disabled' }
			: { kind: 'enabled' };
	};
	const targetPanelOf = (target: { readonly id: string; readonly type: string } | undefined) =>
		target?.type === 'panel' ? target.id : undefined;

	return typedRuntime.register(
		scope,
		defineAction({
			category: { id: 'panels', title: workbenchMessages.actionCategoryPanels },
			execution: {
				concurrency: 'parallel',
				concurrencyKey: (input) => `child-terminal:${input?.panelId ?? 'focused'}`,
				mode: 'foreground',
			},
			getAvailability: (context, input) => availability(input, targetPanelOf(context.target)),
			handler: {
				execute: async (context, input) => {
					const target = resolve(input, targetPanelOf(context.target));
					if (target.kind === 'unavailable') {
						return { code: 'active-tab-unavailable', kind: 'blocked' };
					}
					return await createSharedChildTerminal(
						context,
						{
							...(input?.agentStart === undefined ? {} : { agentStart: input.agentStart }),
							...(target.cwd === undefined ? {} : { cwd: target.cwd }),
							panelId: target.panelId,
							primaryPresentationId: target.primaryPresentationId,
							...(input?.profile === undefined ? {} : { profile: input.profile }),
							tabId: target.tabId,
							terminalContextId: target.terminalContextId,
						},
						{ authority, beginTerminalHandover, runtime: projectWorkspaceRuntime },
					);
				},
			},
			id: WORKBENCH_ACTION_IDS.createChildTerminal,
			input: workbenchChildTerminalCreateInput,
			title: workbenchMessages.panelNewChildTerminal,
		}),
	);
}
