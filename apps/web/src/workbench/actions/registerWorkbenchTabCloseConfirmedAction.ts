import {
	defineAction,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';

import type { WorkbenchCloseQuestionOption } from '../model/createWorkbenchCloseQuestionOption';
import type { TerminalCloseImpact } from '../model/terminal-close-impact';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import { closeReturningToTerminal } from './closeReturningToTerminal';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchTabSetTargetInput,
	workbenchTabSetTargetInput,
} from './workbench-action-ids';
import type { WorkbenchFocusAfterTabClose } from './workbench-tab-close-focus';

interface RegisterWorkbenchTabCloseConfirmedActionOptions {
	readonly authority: WorkbenchAuthority;
	readonly beginTerminalHandover: WorkbenchFocusRouting['beginTerminalHandover'];
	readonly closeQuestionOption: WorkbenchCloseQuestionOption;
	readonly focusAfterTabClose: WorkbenchFocusAfterTabClose;
	/** The localized sentence naming what a close ends; keep it stable across renders. */
	readonly formatCloseWarning: (impact: TerminalCloseImpact) => string;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/** The TUI names this many Tabs in a close question and counts the rest. */
const NAMED_TABS = 3;

interface ShownTabs {
	/** Whether the set holds every Tab its terminal context shows. */
	readonly everyTab: boolean;
	readonly tabIds: readonly string[];
	readonly terminalContextId: string;
	readonly titles: readonly string[];
}

function closureFor({ tabIds, terminalContextId }: ShownTabs) {
	return { tabIds, terminalContextId, type: 'tabs-close' as const };
}

/**
 * The close question's title: the choice that closes a whole docked Area or the floating window, as
 * the TUI names it, while the Tabs are still all of it; else the Tabs.
 */
function closeTitle(input: WorkbenchTabSetTargetInput, tabs: ShownTabs) {
	if (tabs.everyTab && input?.whole === 'area') return workbenchMessages.areasCloseTitle;
	if (tabs.everyTab && input?.whole === 'floating-window') {
		return workbenchMessages.floatingWindowCloseTitle;
	}
	return { ...workbenchMessages.tabCloseTitle, values: { count: tabs.tabIds.length } };
}

/**
 * Close these Tabs after asking. A Close of one Tab or of a set asks the authority first, as the
 * TUI does, and raises this question only when the authority answers that something may still run
 * in one of them; this is that question, and the first Action closes the floating window's Tabs.
 */
export function registerWorkbenchTabCloseConfirmedAction({
	authority,
	beginTerminalHandover,
	closeQuestionOption,
	focusAfterTabClose,
	formatCloseWarning,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchTabCloseConfirmedActionOptions): readonly ActionDisposable[] {
	/** The Tabs in the order the strip shows them, while it still shows every one. */
	const shownTabs = (input: WorkbenchTabSetTargetInput): ShownTabs | null => {
		// The floating window's Tabs close here too, as its own Tab row shows them.
		const shown =
			input === undefined
				? null
				: projectWorkspaceRuntime.getTerminalContext(input.terminalContextId);
		if (input === undefined || shown === null) return null;
		const requested = new Set(input.tabIds);
		const every = shown.tabModel.getSnapshot().tabs;
		const tabs = every.filter((tab) => requested.has(tab.id));
		return tabs.length === requested.size
			? {
					everyTab: tabs.length === every.length,
					tabIds: tabs.map((tab) => tab.id),
					terminalContextId: input.terminalContextId,
					titles: tabs.map((tab) => tab.title),
				}
			: null;
	};
	const category = { id: 'tabs', title: workbenchTabMessages.actionCategoryTabs };
	const execution = {
		concurrency: 'serialize',
		concurrencyKey: (input: WorkbenchTabSetTargetInput) =>
			`${input?.terminalContextId ?? ''}:${input?.tabIds.join(',') ?? ''}`,
		mode: 'foreground',
	} as const;
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) =>
					shownTabs(input) === null ? { kind: 'hidden' } : { kind: 'enabled' },
				// Tabs that run nothing close without asking, and only the authority can tell.
				handler: {
					execute: async (context, input) => {
						const tabs = shownTabs(input);
						if (tabs === null) return { code: 'scope-changed', kind: 'blocked' };
						const result = await closeReturningToTerminal(
							authority,
							context,
							{ ...closureFor(tabs), type: 'tabs-close-if-idle' },
							{ focusAfterTabClose, handover: beginTerminalHandover() },
						);
						if (result.kind !== 'blocked' || result.code !== 'confirmation-required') {
							return result;
						}
						const asked = typedRuntime.execute(WORKBENCH_ACTION_IDS.closeTabConfirmed, input, {
							scope,
							source: context.source,
						});
						// The floating window's other tabs close once these have, so its close waits.
						return input?.whole === 'floating-window' ? asked.completion : { kind: 'unchanged' };
					},
				},
				id: WORKBENCH_ACTION_IDS.closeTabSet,
				input: workbenchTabSetTargetInput,
				title: workbenchTabMessages.close,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				confirmation: (input) => {
					const tabs = shownTabs(input);
					if (tabs === null) return null;
					const named = tabs.titles.slice(0, NAMED_TABS);
					return {
						cancelLabel: workbenchMessages.panelCancel,
						confirmLabel: workbenchMessages.panelClose,
						defaultAnswer: 'confirm',
						description: {
							...workbenchMessages.tabCloseDescription,
							values: {
								more: tabs.titles.length - named.length,
								names: named.join(', '),
								warning: formatCloseWarning(
									projectWorkspaceRuntime.getTerminalTabsCloseImpact(
										tabs.terminalContextId,
										tabs.tabIds,
										authority.terminalStopped,
									),
								),
							},
						},
						option: closeQuestionOption(),
						risk: 'destructive',
						title: closeTitle(input, tabs),
						watch: (withdraw) => authority.watchClose(closureFor(tabs), withdraw),
					};
				},
				execution,
				// It names the Tabs the authority asked about, so without them nothing offers it.
				getAvailability: (_context, input) =>
					shownTabs(input) === null ? { kind: 'hidden' } : { kind: 'enabled' },
				handler: {
					execute: async (context, input) => {
						const tabs = shownTabs(input);
						if (tabs === null) return { code: 'scope-changed', kind: 'blocked' };
						return closeReturningToTerminal(authority, context, closureFor(tabs), {
							focusAfterTabClose,
							handover: beginTerminalHandover(),
						});
					},
				},
				id: WORKBENCH_ACTION_IDS.closeTabConfirmed,
				input: workbenchTabSetTargetInput,
				title: workbenchTabMessages.close,
			}),
		),
	];
}
