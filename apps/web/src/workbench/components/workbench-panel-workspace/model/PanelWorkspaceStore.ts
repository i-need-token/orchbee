import type { TabModel } from '@orchbee/tab-strip/model';

import type { PanelContent } from './panel-layout-types';
import {
	findPanel,
	panelContentNoticeTitle,
	panelContentTitle,
	transitionPanelWorkspace,
	type PanelWorkspaceEvent,
	type PanelWorkspaceState,
	type PanelWorkspaceTransition,
} from './panel-workspace-state';

type Listener = () => void;

interface PanelWorkspaceStoreOptions {
	/** The Panels the Server published for this terminal context. */
	readonly initialState: PanelWorkspaceState;
	/** The published names of every Tab the Tab model holds. */
	readonly tabTitlePolicies: readonly WorkbenchTabTitlePolicy[];
}

/**
 * The names a publication gave one Tab: the one a person chose, if any, and the one it falls back
 * to. Only a publication changes them, and it builds a new store.
 */
export interface WorkbenchTabTitlePolicy {
	readonly customTitle: string | null;
	readonly fallbackTitle: string;
	readonly tabId: string;
}

/**
 * Holds this Client's view of the published Panels and keeps each Tab strip title current: a Tab a
 * person named shows that name, and any other Tab shows the title of its focused Panel's main
 * terminal, which changes with what that terminal reports. A child terminal the Panel's drawer
 * shows never names the Tab.
 */
export class PanelWorkspaceStore {
	private readonly listeners = new Set<Listener>();
	/** The Tab the strip showed when this store last looked, whose switch gives a Tab's keyboard back. */
	private shownTabId: string | null;
	private readonly tabTitlePolicies: ReadonlyMap<string, WorkbenchTabTitlePolicy>;
	private synchronizingTabTitles = false;
	private readonly tabModel: TabModel;
	private unsubscribeTabModel: (() => void) | null = null;
	private state: PanelWorkspaceState;

	public constructor(tabModel: TabModel, options: PanelWorkspaceStoreOptions) {
		this.tabModel = tabModel;
		this.shownTabId = tabModel.getSnapshot().activeTabId;
		this.tabTitlePolicies = new Map(
			options.tabTitlePolicies.map((policy) => [policy.tabId, policy]),
		);
		this.state = options.initialState;
		this.syncTabTitles();
	}

	public readonly getSnapshot = (): PanelWorkspaceState => this.state;
	public readonly getActiveTabId = (): string | null => this.tabModel.getSnapshot().activeTabId;
	/** The title the Tab strip shows, while the Tab is there. */
	public getTabTitle(tabId: string): string | null {
		return this.tabModel.getSnapshot().tabs.find((tab) => tab.id === tabId)?.title ?? null;
	}
	/**
	 * The title a notification names the Tab by, while the Tab is there: the one the strip shows, but
	 * without the title of an Agent's conversation, which stays out of notifications.
	 */
	public getTabNoticeTitle(tabId: string): string | null {
		return this.tabTitlePolicies.has(tabId)
			? this.resolveTabTitle(tabId, panelContentNoticeTitle)
			: null;
	}
	public getTabTitlePolicies(): readonly WorkbenchTabTitlePolicy[] {
		return this.tabModel.getSnapshot().tabs.map((tab) => this.requireTabTitlePolicy(tab.id));
	}

	public readonly subscribe = (listener: Listener): (() => void) => {
		if (this.unsubscribeTabModel === null) {
			this.unsubscribeTabModel = this.tabModel.subscribe(this.reconcileTabs);
			this.reconcileTabs();
		}
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
			if (this.listeners.size === 0) {
				this.unsubscribeTabModel?.();
				this.unsubscribeTabModel = null;
			}
		};
	};

	public transition(event: PanelWorkspaceEvent): PanelWorkspaceTransition {
		const result = transitionPanelWorkspace(this.state, event);
		if (result.state !== this.state) {
			this.state = result.state;
			this.syncTabTitles();
			this.emit();
		}
		return result;
	}

	public readonly reconcileTabs = (): void => {
		if (this.synchronizingTabTitles) return;
		const { activeTabId, tabs } = this.tabModel.getSnapshot();
		const result = this.transition({ tabIds: tabs.map((tab) => tab.id), type: 'tabs-reconciled' });
		this.returnKeyboardOnSwitch(activeTabId);
		this.syncTabTitles();
		if (result.outcome === 'unchanged') {
			this.emit();
		}
	};

	/** A switch to a Tab gives back the keyboard a move withheld there, as a click in it does. */
	private returnKeyboardOnSwitch(activeTabId: string | null): void {
		if (activeTabId === this.shownTabId) return;
		this.shownTabId = activeTabId;
		const tab = this.state.tabs.find((candidate) => candidate.tabId === activeTabId);
		if (tab?.keyboardWithheld !== true) return;
		this.transition({ panelId: tab.focusedPanelId, tabId: tab.tabId, type: 'panel-focused' });
	}

	private emit(): void {
		for (const listener of this.listeners) {
			listener();
		}
	}

	private requireTabTitlePolicy(tabId: string): WorkbenchTabTitlePolicy {
		const policy = this.tabTitlePolicies.get(tabId);
		if (policy === undefined) throw new Error(`Tab ${tabId} has no title policy.`);
		return policy;
	}

	private resolveTabTitle(
		tabId: string,
		nameContent: (content: PanelContent) => string = panelContentTitle,
	): string {
		const policy = this.requireTabTitlePolicy(tabId);
		if (policy.customTitle !== null) return policy.customTitle;
		const tab = this.state.tabs.find((candidate) => candidate.tabId === tabId);
		if (tab === undefined) return policy.fallbackTitle;
		const panel = findPanel(tab.root, tab.focusedPanelId);
		return panel === null ? policy.fallbackTitle : nameContent(panel.content);
	}

	private syncTabTitles(): void {
		for (const tab of this.tabModel.getSnapshot().tabs) {
			const title = this.resolveTabTitle(tab.id);
			if (tab.title === title) continue;
			this.synchronizingTabTitles = true;
			try {
				this.tabModel.updateTab(tab.id, { title });
			} finally {
				this.synchronizingTabTitles = false;
			}
		}
	}
}
