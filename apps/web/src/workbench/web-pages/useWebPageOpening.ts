import {
	createTypedActionRuntime,
	defineAction,
	type ActionAvailability,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	WORKBENCH_ACTION_IDS,
	workbenchWebPageCreateInput,
	type WorkbenchActionCatalog,
	type WorkbenchWebPageCreateInput,
} from '../actions/workbench-action-ids';
import type { PanelWebProfile } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import type {
	WorkbenchWebContentOpen,
	WorkbenchWebContentOpened,
	WorkbenchWebContentProfileChoice,
	WorkbenchWebContents,
} from '../types/workbench-web-contents';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';

interface UseWebPageOpeningOptions {
	readonly actionRuntime: ActionRuntime;
	readonly beginTerminalHandover: WorkbenchFocusRouting['beginTerminalHandover'];
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where New Web Page is registered and runs. */
	readonly scope: ActionScope;
	/** The Session's commands on pages; absent where it serves none. */
	readonly webContents: WorkbenchWebContents | undefined;
	/**
	 * Desktop's pages once they show in this window; null where they do not, as in the website's demo,
	 * where a new page would be only its card.
	 */
	readonly webPages: WorkbenchWebPages | null;
}

/** A page to open, and whether this window shows it once it opened. */
interface WebPageOpening {
	readonly request: WorkbenchWebContentOpen;
	readonly shows: boolean;
}

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const DEFAULT_PROFILE: WorkbenchWebContentProfileChoice = { kind: 'default' };
/** The place it would open at is gone. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** What a page opened from a page takes of its profile: the same one, a Temporary instance shared. */
function openerProfile(profile: PanelWebProfile): WorkbenchWebContentProfileChoice {
	switch (profile.kind) {
		case 'default':
			return DEFAULT_PROFILE;
		case 'named':
			return { kind: 'named', profileId: profile.profileId };
		case 'temporary':
			return { kind: 'temporary', temporaryId: profile.temporaryId };
	}
}

/**
 * New Web Page, where the Session serves pages and Desktop shows them in this window: a blank page
 * with the Default profile in a new Tab, at the end of the Area the window's keys act on and on its
 * Workspace's machine, or from a Panel's menu right after the Panel's Tab and on that Tab's machine,
 * as a new terminal takes its Tab's or else its Workspace's. A page's link to a new window, or a
 * window it opens without a size of its own, opens a new Tab right after the page's Tab, with the
 * page's machine and profile and the page as its opener; this window shows it unless the person
 * asked for it in the background. A Tab this window opens is shown in it, and its Area takes the
 * keys, as a new terminal's does, unless the person went on to something else; a blank page then
 * leaves them to its address field.
 */
export function useWebPageOpening({
	actionRuntime,
	beginTerminalHandover,
	otherMachines,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	webContents,
	webPages,
}: UseWebPageOpeningOptions): void {
	React.useEffect(() => {
		if (webContents === undefined || webPages === null) return undefined;
		const runtime = projectWorkspaceRuntime;
		const typedRuntime = createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime);
		const shownWorkspace = (): string | null => {
			const location = runtime.getSnapshot().activeLocation;
			return location.kind === 'workspace' ? location.workspaceId : null;
		};
		const levels = () => otherMachines?.getSnapshot().placement?.levels;
		// The boundary right after a Tab of an Area, as its row orders them.
		const after = (terminalContextId: string, tabId: string): number | undefined => {
			const tabs = runtime
				.getTerminalContext(terminalContextId)
				?.panelWorkspaceStore.getSnapshot().tabs;
			const index = tabs?.findIndex((tab) => tab.tabId === tabId) ?? -1;
			return index < 0 ? undefined : index + 1;
		};
		const plan = (input: WorkbenchWebPageCreateInput): WebPageOpening | null => {
			if (input === undefined || input.kind === 'in-area') {
				const workspaceId = shownWorkspace();
				const area =
					input === undefined
						? runtime.getFocusedTerminalContext()
						: runtime.getTerminalContext(input.terminalContextId);
				if (workspaceId === null || area === null) return null;
				return {
					request: {
						destination: { kind: 'new-tab', terminalContextId: area.terminalContextId },
						machine: levels()?.workspaces[workspaceId] ?? 'local',
						profile: DEFAULT_PROFILE,
						workspaceId,
					},
					shows: true,
				};
			}
			if (input.kind === 'after-panel') {
				const workspaceId = shownWorkspace();
				const index = after(input.terminalContextId, input.tabId);
				if (workspaceId === null || index === undefined) return null;
				const known = levels();
				return {
					request: {
						destination: { index, kind: 'new-tab', terminalContextId: input.terminalContextId },
						machine: known?.tabs[input.tabId] ?? known?.workspaces[workspaceId] ?? 'local',
						profile: DEFAULT_PROFILE,
						workspaceId,
					},
					shows: true,
				};
			}
			const opener = findWorkbenchWebPage(runtime, input.contentId);
			if (opener === null) return null;
			const index = after(opener.terminalContextId, opener.tabId);
			return {
				request: {
					destination: {
						kind: 'new-tab',
						terminalContextId: opener.terminalContextId,
						...(index === undefined ? {} : { index }),
					},
					machine: opener.content.machine,
					opener: { contentId: input.contentId, kind: 'page' },
					profile: openerProfile(opener.content.profile),
					url: input.url,
					workspaceId: opener.workspaceId,
				},
				shows: !input.background,
			};
		};
		// The Tab the page opened in, or stood in already, shows in its Area, which takes the keys, while
		// its Workspace is still the one this window shows. It answers whether it did.
		const show = (workspaceId: string, opened: WorkbenchWebContentOpened): boolean => {
			if (shownWorkspace() !== workspaceId) return false;
			const context = runtime.getTerminalContext(opened.terminalContextId);
			if (context === null) return false;
			if (context.panelWorkspaceStore.getActiveTabId() !== opened.tabId) {
				context.tabModel.selectTab(opened.tabId);
			}
			runtime.showArea(opened.terminalContextId);
			runtime.focusArea(opened.terminalContextId);
			return true;
		};
		const registration = typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => WORKBENCH_ACTION_IDS.createWebPage,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => (plan(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context, input) => {
						const opening = plan(input);
						if (opening === null) return SCOPE_CHANGED;
						const handover = beginTerminalHandover();
						const result = await webContents.open(context, opening.request);
						switch (result.kind) {
							case 'completed':
								if (
									opening.shows &&
									result.value !== undefined &&
									show(opening.request.workspaceId, result.value)
								) {
									handover.complete();
								}
								return COMPLETED;
							case 'unchanged':
								return UNCHANGED;
							default:
								return result;
						}
					},
				},
				id: WORKBENCH_ACTION_IDS.createWebPage,
				input: workbenchWebPageCreateInput,
				title: webPageMessages.newWebPage,
			}),
		);
		const stopListening = webPages.listen((event) => {
			if (event.kind !== 'open-requested') return;
			// A page no Area holds is the window's Peek, which opens what it asks for in itself.
			if (findWorkbenchWebPage(projectWorkspaceRuntime, event.contentId) === null) return;
			const input = {
				background: event.background,
				contentId: event.contentId,
				kind: 'from-page',
				url: event.url,
			} as const;
			// The person's click in the page asked for it, so a refusal is said as for a click.
			reportActionOutcome(
				'pointer',
				() =>
					typedRuntime.execute(WORKBENCH_ACTION_IDS.createWebPage, input, {
						scope,
						source: 'pointer',
					}),
				webPageMessages.newWebPageFailed,
			);
		});
		return () => {
			stopListening();
			registration.dispose();
		};
	}, [
		actionRuntime,
		beginTerminalHandover,
		otherMachines,
		projectWorkspaceRuntime,
		reportActionOutcome,
		scope,
		webContents,
		webPages,
	]);
}
