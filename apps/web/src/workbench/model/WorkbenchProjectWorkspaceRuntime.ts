import { TabModel, type TabModelInit } from '@orchbee/tab-strip/model';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	projectWorkbenchClientView,
	reconcileWorkbenchClientView,
	type WorkbenchClientTabPanelView,
	type WorkbenchClientView,
	workspaceIdsInDisplayOrder,
} from '../document/workbench-client-view';
import {
	createProjectWorkspaceState,
	transitionProjectWorkspace,
	type ProjectWorkspaceEvent,
	type ProjectWorkspaceState,
	type ProjectWorkspaceTransition,
	findWorkbenchWorkspace,
	heldSidebarScope,
	listWorkspaceDockedContexts,
	scopeHoldingActiveWorkspace,
	workspaceHoldsArea,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import { neighborDockedAreas, readWorkbenchDockedLayout } from './workbench-docked-layout';
import {
	PanelWorkspaceStore,
	type WorkbenchTabTitlePolicy,
} from '../components/workbench-panel-workspace/model/PanelWorkspaceStore';
import {
	collectPanelLeaves,
	panelTerminalPresentations,
	findTerminal,
	validatePanelWorkspaceState,
	type PanelLayoutNode,
	type PanelWorkspaceState,
	type ShownConversationName,
	type TerminalPresentation,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { terminalCloseImpact, type TerminalCloseImpact } from './terminal-close-impact';
import type {
	WorkbenchPublication,
	WorkbenchPublishedTerminalContext,
} from './workbench-publication';
import { workbenchActiveLocationsEqual } from './workbench-terminal-location-activation';
import type { WorkbenchTerminalMetadataObservation } from './resolveTerminalMetadataObservation';
import type { WorkbenchWindowView } from './workbench-window-view';
import type { WorkbenchRequestedPage } from '../types/workbench-web-contents';
import {
	revalidateCurrentDirectoryTerminalTarget,
	resolveCurrentDirectoryTerminalTarget,
	type CurrentDirectoryTerminalTarget,
	type CurrentDirectoryTerminalTargetResolution,
} from './resolve-current-directory-terminal-target';

type Listener = () => void;
/** Gives the keyboard to what the focused Panel shows, a terminal or a page, while that is still it. */
type TerminalInputFocus = (shown: string) => void;
type ClaimTerminalInputFocus = () => TerminalInputFocus | undefined;
/** Gives a file content the keyboard once its Panel shows it, as a terminal's claim does. */
type FileContentInputFocus = (contentId: string) => void;
type ClaimFileContentInputFocus = () => FileContentInputFocus | undefined;
/** Closes the views of file contents, after their unsaved text is saved or given up; whether all closed. */
type CloseFileContents = (contentIds: readonly string[]) => Promise<boolean>;
/** Settles once the Session holds none of the file contents for this window any longer. */
type ReleaseUnsavedContents = (contentIds: readonly string[]) => Promise<void>;
/** Asks the person whether to leave web pages that ask before they are left; whether they do. */
type AskToLeavePages = (contentIds: readonly string[], signal: AbortSignal) => Promise<boolean>;
/** Brings an Area of Tabs in front in its Workspace; whether that changed what the window draws. */
type ShowArea = (terminalContextId: string) => boolean;
/** What the mounted Workbench draws of the shown Workspace, as it draws it now. */
type ReadWindowView = () => WorkbenchWindowView;
/** Opens a page another Client asked for; its content id, or null where it cannot open. */
type OpenRequestedPage = (page: WorkbenchRequestedPage) => Promise<string | null>;

export interface WorkbenchTerminalContext {
	readonly panelWorkspaceStore: PanelWorkspaceStore;
	readonly tabModel: TabModel;
	readonly terminalContextId: string;
}

interface PublishedWorkbenchTerminalContext extends WorkbenchTerminalContext {
	/** The publication's fingerprint of the context these models were built from. */
	readonly fingerprint: string;
	/** The Tabs the authority holds that this window leaves out for now. */
	readonly withheldTabIds: ReadonlySet<string>;
}

type TerminalContextView = WorkbenchClientView['terminalContexts'][number];
type PanelViews = ReadonlyMap<string, WorkbenchClientTabPanelView['panels'][number]>;

/** What this Client keeps of a Tab a publication withholds, which the Tab takes up again. */
interface WithheldTabView {
	readonly panelFocusHistory: readonly string[];
	readonly view: WorkbenchClientTabPanelView;
}

/** Withheld Tabs' views, by terminal context and then by Tab. */
type WithheldTabViews = ReadonlyMap<string, ReadonlyMap<string, WithheldTabView>>;

/** Where this window's keys are among a Workspace's Areas of Tabs. */
interface WorkspaceKeys {
	/** The Area that has them, docked or floating. */
	readonly area: string;
	/** The docked Area that last had them, which has them again as a floating window lets them go. */
	readonly docked: string;
}

interface WorkbenchProjectWorkspaceRuntimeOptions {
	/** The view this window recovers, when it reopens; otherwise the publication's default view. */
	readonly initialClientView?: WorkbenchClientView | undefined;
	/**
	 * The Areas of Tabs the window recovers its keys in, each Workspace's own last; a Workspace without
	 * one has them in its first docked Area.
	 */
	readonly initialFocusedAreas?: readonly string[] | undefined;
	/** What the Server published when this window connected. */
	readonly initialPublication: WorkbenchPublication;
}

/** Whether a terminal's self-report changed this window's view of it. */
type TerminalMetadataObservationResult =
	| { readonly kind: 'applied' | 'unchanged' }
	| { readonly kind: 'rejected'; readonly reason: string };

export class WorkbenchProjectWorkspaceRuntime {
	private readonly contexts = new Map<string, PublishedWorkbenchTerminalContext>();
	private readonly contextSubscriptions = new Map<string, () => void>();
	private clientViewFingerprint: string | undefined;
	private readonly clientViewListeners = new Set<Listener>();
	private readonly listeners = new Set<Listener>();
	private terminalTopologyFingerprint: string | undefined;
	private readonly terminalTopologyListeners = new Set<Listener>();
	private claimInputFocus: ClaimTerminalInputFocus | undefined;
	private claimFileInputFocus: ClaimFileContentInputFocus | undefined;
	private readonly pageFocuses = new Set<(contentId: string) => void>();
	private readonly pageReleases = new Set<() => void>();
	private closeFileViews: CloseFileContents | undefined;
	private askLeavingPages: AskToLeavePages | undefined;
	private showAreaInFront: ShowArea | undefined;
	private readWindow: ReadWindowView | undefined;
	private openRequested: OpenRequestedPage | undefined;
	private releaseUnsaved: ReleaseUnsavedContents | undefined;
	/** The file contents whose text this window holds unsaved changes for, sorted. */
	private heldUnsaved: readonly string[] = [];
	/** How many closes leave each file content out of what the window reports unsaved. */
	private readonly releasingUnsaved = new Map<string, number>();
	/** What the window reports unsaved: the contents it holds, but those a close leaves out. */
	private unsavedContents: readonly string[] = [];
	/** The file contents other Clients hold unsaved, as the Session last listed them. */
	private heldElsewhere: ReadonlySet<string> = new Set();
	/** What names each main Presentation whose Panel shows a conversation the Session sends no title of. */
	private shownConversations: ReadonlyMap<string, ShownConversationName> = new Map();
	private state = createProjectWorkspaceState();
	private withheldTabViews: WithheldTabViews = new Map();
	/** Where the keys are in each Workspace; one that is not here has them in its first docked Area. */
	private readonly workspaceKeys = new Map<string, WorkspaceKeys>();

	public constructor(options: WorkbenchProjectWorkspaceRuntimeOptions) {
		this.adoptPublication(options.initialPublication, options.initialClientView);
		for (const terminalContextId of options.initialFocusedAreas ?? []) {
			this.focusArea(terminalContextId);
		}
	}

	public readonly getSnapshot = (): ProjectWorkspaceState => this.state;

	public getClientView(): WorkbenchClientView {
		return projectWorkbenchClientView(this.runtimeSnapshot());
	}

	/** The mounted Workbench decides when this window can give an external request its keyboard. */
	public bindTerminalInputFocus(claim: ClaimTerminalInputFocus): () => void {
		this.claimInputFocus = claim;
		return () => {
			if (this.claimInputFocus === claim) this.claimInputFocus = undefined;
		};
	}

	/** The mounted file views decide when this window can give a file content the keyboard. */
	public bindFileContentInputFocus(claim: ClaimFileContentInputFocus): () => void {
		this.claimFileInputFocus = claim;
		return () => {
			if (this.claimFileInputFocus === claim) this.claimFileInputFocus = undefined;
		};
	}

	public claimFileContentInputFocus(): FileContentInputFocus | undefined {
		const claim = this.claimFileInputFocus;
		const focus = claim?.();
		if (focus === undefined) return undefined;
		return (contentId) => {
			if (this.claimFileInputFocus === claim) focus(contentId);
		};
	}

	/** The mounted pages of a kind give the keyboard to the Panel that shows the one asked for. */
	public bindPageInputFocus(focus: (contentId: string) => void): () => void {
		this.pageFocuses.add(focus);
		return () => {
			this.pageFocuses.delete(focus);
		};
	}

	/** Gives the keyboard to the Panel that shows a page, once it does. */
	public focusPage(contentId: string): void {
		for (const focus of this.pageFocuses) focus(contentId);
	}

	/** The mounted pages of a kind that hold the keyboard outside the document let go of it. */
	public bindPageInputRelease(release: () => void): () => void {
		this.pageReleases.add(release);
		return () => {
			this.pageReleases.delete(release);
		};
	}

	/** Takes the keyboard back from whichever page has it or waits for it. */
	public releasePages(): void {
		for (const release of this.pageReleases) release();
	}

	/** The mounted file views close the file contents a close from this window removes. */
	public bindFileContentClose(close: CloseFileContents): () => void {
		this.closeFileViews = close;
		return () => {
			if (this.closeFileViews === close) this.closeFileViews = undefined;
		};
	}

	/**
	 * Keeps the file contents whose text this window holds unsaved changes for, which the window
	 * reports to the Session so that nothing removes them meanwhile.
	 */
	public holdUnsavedContents(contentIds: readonly string[]): void {
		this.heldUnsaved = [...new Set(contentIds)].sort();
		this.reportUnsavedContents();
	}

	/**
	 * Leaves the file contents out of what the window reports unsaved while a close of them runs,
	 * which starts once the Session acknowledged that or nothing reports, so it is not refused for
	 * this window's own text; whichever of them the close leaves is reported again after it.
	 */
	public async closeReleasingUnsavedContents<Result>(
		contentIds: readonly string[],
		close: () => Promise<Result>,
	): Promise<Result> {
		for (const id of contentIds) {
			this.releasingUnsaved.set(id, (this.releasingUnsaved.get(id) ?? 0) + 1);
		}
		this.reportUnsavedContents();
		try {
			await this.releaseUnsaved?.(contentIds);
			return await close();
		} finally {
			for (const id of contentIds) {
				const closes = (this.releasingUnsaved.get(id) ?? 1) - 1;
				if (closes > 0) this.releasingUnsaved.set(id, closes);
				else this.releasingUnsaved.delete(id);
			}
			this.reportUnsavedContents();
		}
	}

	private reportUnsavedContents(): void {
		const next = this.heldUnsaved.filter((id) => !this.releasingUnsaved.has(id));
		const previous = this.unsavedContents;
		if (next.length === previous.length && next.every((id, index) => id === previous[index])) {
			return;
		}
		this.unsavedContents = next;
		// What the window reports changed, though nothing it shows did.
		this.clientViewFingerprint = undefined;
		this.emitTopologyAndClientView();
	}

	public getUnsavedContents(): readonly string[] {
		return this.unsavedContents;
	}

	/** Keeps the file contents other Clients hold unsaved, which this window then only shows. */
	public holdElsewhere(contentIds: ReadonlySet<string>): void {
		const previous = this.heldElsewhere;
		if (contentIds.size === previous.size && [...contentIds].every((id) => previous.has(id))) {
			return;
		}
		this.heldElsewhere = contentIds;
		this.clientViewFingerprint = undefined;
		this.emitTopologyAndClientView();
	}

	public readonly getHeldElsewhere = (): ReadonlySet<string> => this.heldElsewhere;

	/** The window's report to the Session decides when a hold has left it. */
	public bindUnsavedContentsRelease(release: ReleaseUnsavedContents): () => void {
		this.releaseUnsaved = release;
		return () => {
			if (this.releaseUnsaved === release) this.releaseUnsaved = undefined;
		};
	}

	/** Whether the file contents may leave: true where no file view holds them. */
	public closeFileContents(contentIds: readonly string[]): Promise<boolean> {
		return this.closeFileViews?.(contentIds) ?? Promise.resolve(true);
	}

	/** The mounted Workbench asks whether to leave the pages a close or a move would unload. */
	public bindPageLeaveQuestion(ask: AskToLeavePages): () => void {
		this.askLeavingPages = ask;
		return () => {
			if (this.askLeavingPages === ask) this.askLeavingPages = undefined;
		};
	}

	/** Whether the person leaves the web pages `contentIds`; null while no Workbench can ask. */
	public askToLeavePages(
		contentIds: readonly string[],
		signal: AbortSignal,
	): Promise<boolean | null> {
		return this.askLeavingPages?.(contentIds, signal) ?? Promise.resolve(null);
	}

	/** The mounted Workbench decides how an Area of Tabs comes in front when a request names it. */
	public bindAreaShow(show: ShowArea): () => void {
		this.showAreaInFront = show;
		return () => {
			if (this.showAreaInFront === show) this.showAreaInFront = undefined;
		};
	}

	/**
	 * Brings an Area of Tabs in front in its Workspace: the floating window large, with its Area's
	 * Tabs, or a docked Area out from under the floating window, which shrinks. Whether that changed
	 * what the window draws; null while no Workbench is mounted to draw it.
	 */
	public showArea(terminalContextId: string): boolean | null {
		return this.showAreaInFront?.(terminalContextId) ?? null;
	}

	/**
	 * Goes into an Area of Tabs: it comes in front and has the keys, at once in the Workspace the
	 * window shows and as soon as another one shows.
	 */
	public enterArea(terminalContextId: string): void {
		this.showArea(terminalContextId);
		this.focusArea(terminalContextId);
	}

	/** The mounted Workbench tells what it draws of the shown Workspace when a read of the window asks. */
	public bindWindowView(read: ReadWindowView): () => void {
		this.readWindow = read;
		return () => {
			if (this.readWindow === read) this.readWindow = undefined;
		};
	}

	/** What the mounted Workbench draws of the shown Workspace; null while none is mounted. */
	public readWindowView(): WorkbenchWindowView | null {
		return this.readWindow?.() ?? null;
	}

	/** The mounted Workbench opens the pages other Clients ask this window for. */
	public bindPageRequests(open: OpenRequestedPage): () => void {
		this.openRequested = open;
		return () => {
			if (this.openRequested === open) this.openRequested = undefined;
		};
	}

	/**
	 * Opens a page another Client asks this window for: its content id, or null where it cannot open;
	 * null at once while nothing here opens pages.
	 */
	public openRequestedPage(page: WorkbenchRequestedPage): Promise<string | null> | null {
		return this.openRequested?.(page) ?? null;
	}

	public claimTerminalInputFocus(): TerminalInputFocus | undefined {
		const claim = this.claimInputFocus;
		const focus = claim?.();
		if (focus === undefined) return undefined;
		return (presentationId) => {
			if (this.claimInputFocus === claim) focus(presentationId);
		};
	}

	/**
	 * Keeps each Workspace's keys in the Area of Tabs that has them, wherever a publication puts it. As
	 * that Area leaves its Workspace, closed, merged or moved by any window, the docked Area that last
	 * had them takes them, and as that one leaves, an Area of Tabs it shared an edge with that stays,
	 * else the first docked one.
	 */
	private keepKeys(previous: ProjectWorkspaceState): void {
		for (const before of previous.workspaces) {
			const after = findWorkbenchWorkspace(this.state, before.id);
			if (after === undefined) {
				this.workspaceKeys.delete(before.id);
				continue;
			}
			const keys = this.keysOf(before);
			const docked = listWorkspaceDockedContexts(after);
			const lastDocked = docked.includes(keys.docked)
				? keys.docked
				: (neighborDockedAreas(readWorkbenchDockedLayout(before), keys.docked).find((id) =>
						docked.includes(id),
					) ?? after.terminalContextId);
			const area = workspaceHoldsArea(after, keys.area) ? keys.area : lastDocked;
			this.workspaceKeys.set(after.id, {
				area,
				docked: docked.includes(area) ? area : lastDocked,
			});
			if (area !== keys.area) this.clientViewFingerprint = undefined;
		}
	}

	private keysOf(workspace: WorkbenchWorkspace): WorkspaceKeys {
		const { id, terminalContextId } = workspace;
		return this.workspaceKeys.get(id) ?? { area: terminalContextId, docked: terminalContextId };
	}

	/** Takes what an outside authority published as the whole shared state of this runtime. */
	public applyPublishedWorkbench(publication: WorkbenchPublication): void {
		this.adoptPublication(publication, this.getClientView());
		this.emit();
	}

	/**
	 * Keeps every choice of `candidate` that the publication still allows and every observation of a
	 * terminal it still holds. A context whose fingerprint did not change keeps its live models.
	 */
	private adoptPublication(
		publication: WorkbenchPublication,
		candidate: WorkbenchClientView | undefined,
	): void {
		const returning = this.withholdTabViews(publication, candidate);
		const view = reconcileWorkbenchClientView(
			publication,
			candidate,
			new Map(
				[...returning].map(([terminalContextId, tabs]) => [
					terminalContextId,
					new Map([...tabs].map(([tabId, withheld]) => [tabId, withheld.view])),
				]),
			),
			workspaceIdsInDisplayOrder(this.state),
		);
		const contextViews = new Map(
			view.terminalContexts.map((context) => [context.terminalContextId, context]),
		);
		const observedTerminals = collectRuntimeTerminals(this.contexts);
		const previous = this.state;
		this.state = publishedProjectWorkspaceState(this.state, publication, view);
		this.keepKeys(previous);
		const previousContexts = new Map(this.contexts);
		for (const unsubscribe of this.contextSubscriptions.values()) unsubscribe();
		this.contextSubscriptions.clear();
		this.contexts.clear();
		for (const published of publication.terminalContexts) {
			const existing = previousContexts.get(published.terminalContextId);
			if (existing?.fingerprint === published.fingerprint) {
				this.contexts.set(published.terminalContextId, existing);
				continue;
			}
			const hydrated = hydrateTerminalContext(
				published,
				requireDefined(contextViews.get(published.terminalContextId)),
				observedTerminals,
				new Map([
					...[...(returning.get(published.terminalContextId) ?? [])].map(
						([tabId, withheld]): [string, readonly string[]] => [tabId, withheld.panelFocusHistory],
					),
					...(existing?.panelWorkspaceStore.getSnapshot().tabs ?? []).map(
						(tab): [string, readonly string[]] => [tab.tabId, tab.panelFocusHistory],
					),
				]),
			);
			const tabModel = new TabModel(hydrated.tabCollection);
			this.contexts.set(published.terminalContextId, {
				fingerprint: published.fingerprint,
				panelWorkspaceStore: new PanelWorkspaceStore(tabModel, {
					initialState: hydrated.panelWorkspace,
					tabTitlePolicies: hydrated.tabTitlePolicies,
				}),
				tabModel,
				terminalContextId: published.terminalContextId,
				withheldTabIds: new Set(published.withheldTabIds),
			});
		}
		this.nameShownConversations(this.shownConversations);
	}

	/**
	 * Keeps this Client's view of each Tab the publication withholds, as the TUI keeps the navigation
	 * memory of a Tab whose close is on its way, and answers the kept views of the Tabs that return.
	 * A Tab the publication neither withholds nor holds is gone, and its view with it.
	 */
	private withholdTabViews(
		publication: WorkbenchPublication,
		candidate: WorkbenchClientView | undefined,
	): WithheldTabViews {
		const candidateContexts = new Map(
			(candidate?.terminalContexts ?? []).map((context) => [context.terminalContextId, context]),
		);
		const withheld = new Map<string, ReadonlyMap<string, WithheldTabView>>();
		const returning = new Map<string, ReadonlyMap<string, WithheldTabView>>();
		for (const published of publication.terminalContexts) {
			const { terminalContextId } = published;
			const kept = this.withheldTabViews.get(terminalContextId);
			const shownViews = new Map(
				(candidateContexts.get(terminalContextId)?.panelWorkspace.tabs ?? []).map((tab) => [
					tab.tabId,
					tab,
				]),
			);
			const shownTabs = new Map(
				(this.contexts.get(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? []).map(
					(tab) => [tab.tabId, tab],
				),
			);
			const contextWithheld = new Map<string, WithheldTabView>();
			for (const tabId of published.withheldTabIds) {
				const view = shownViews.get(tabId);
				const held =
					view === undefined
						? kept?.get(tabId)
						: {
								panelFocusHistory: shownTabs.get(tabId)?.panelFocusHistory ?? [view.focusedPanelId],
								view,
							};
				if (held !== undefined) contextWithheld.set(tabId, held);
			}
			const contextReturning = new Map<string, WithheldTabView>();
			for (const tab of published.tabs) {
				const held = kept?.get(tab.id);
				if (held !== undefined && !shownViews.has(tab.id)) contextReturning.set(tab.id, held);
			}
			if (contextWithheld.size > 0) withheld.set(terminalContextId, contextWithheld);
			if (contextReturning.size > 0) returning.set(terminalContextId, contextReturning);
		}
		this.withheldTabViews = withheld;
		return returning;
	}

	public readonly subscribe = (listener: Listener): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	public readonly subscribeClientView = (listener: Listener): (() => void) => {
		if (this.clientViewListeners.size === 0) {
			this.clientViewFingerprint = JSON.stringify(this.getClientView());
		}
		this.clientViewListeners.add(listener);
		this.syncContextSubscriptions();
		return () => {
			this.clientViewListeners.delete(listener);
			if (this.clientViewListeners.size === 0) this.clientViewFingerprint = undefined;
			this.syncContextSubscriptions();
		};
	};

	/** Observe navigation without treating grouping or newly published contexts as navigation. */
	public readonly subscribeNavigation = (listener: Listener): (() => void) => {
		const identity = () => {
			const context = this.getFocusedTerminalContext();
			if (context === null) return JSON.stringify({ location: this.state.activeLocation });
			const activeTabId = context.tabModel.getSnapshot().activeTabId;
			const tab = context.panelWorkspaceStore
				.getSnapshot()
				.tabs.find((candidate) => candidate.tabId === activeTabId);
			const view = this.getClientView().terminalContexts.find(
				(candidate) => candidate.terminalContextId === context.terminalContextId,
			);
			return JSON.stringify({
				location: this.state.activeLocation,
				activeTabId,
				panel: tab?.focusedPanelId,
				panels: view?.panelWorkspace.tabs.find((candidate) => candidate.tabId === activeTabId)
					?.panels,
			});
		};
		let previous = identity();
		return this.subscribeClientView(() => {
			const next = identity();
			if (next === previous) return;
			previous = next;
			listener();
		});
	};

	public readonly getTerminalTopologyRevision = (): string =>
		JSON.stringify(this.runtimeSnapshot());

	/**
	 * The terminal topology without the Tab selection. Its Tabs, Panels and terminals stay the same
	 * through a Tab switch, so an observer of the layout alone, such as the sidebar's Agent rows,
	 * keeps its value and skips the render.
	 */
	public readonly getTerminalLayoutRevision = (): string => {
		const { projectWorkspace, terminalContexts } = this.runtimeSnapshot();
		return JSON.stringify({
			projectWorkspace,
			terminalContexts: terminalContexts.map(({ tabCollection, ...context }) => ({
				...context,
				groups: tabCollection.groups,
				tabs: tabCollection.tabs,
			})),
		});
	};

	public readonly subscribeTerminalTopology = (listener: Listener): (() => void) => {
		if (this.terminalTopologyListeners.size === 0) {
			this.terminalTopologyFingerprint = this.getTerminalTopologyRevision();
		}
		this.terminalTopologyListeners.add(listener);
		this.syncContextSubscriptions();
		return () => {
			this.terminalTopologyListeners.delete(listener);
			if (this.terminalTopologyListeners.size === 0) {
				this.terminalTopologyFingerprint = undefined;
			}
			this.syncContextSubscriptions();
		};
	};

	/**
	 * Keeps which Area of Tabs of its Workspace has this window's keys, docked or floating, as a press
	 * or focus inside it gives it. Each Workspace keeps its own while another shows.
	 */
	public focusArea(terminalContextId: string): void {
		const workspace = this.workspaceHolding(terminalContextId);
		if (workspace === undefined) return;
		const keys = this.keysOf(workspace);
		if (keys.area === terminalContextId) return;
		this.workspaceKeys.set(workspace.id, {
			area: terminalContextId,
			docked: listWorkspaceDockedContexts(workspace).includes(terminalContextId)
				? terminalContextId
				: keys.docked,
		});
		// What the window's keys act on changed, though nothing it shows did.
		this.clientViewFingerprint = undefined;
		this.emitTopologyAndClientView();
	}

	/** Lets a floating Area's keys go, if it has them, to the docked Area that last had them. */
	public leaveArea(terminalContextId: string): void {
		const workspace = this.workspaceHolding(terminalContextId);
		if (workspace === undefined) return;
		const { area, docked } = this.keysOf(workspace);
		if (area === terminalContextId) this.focusArea(docked);
	}

	/** The Area of Tabs this window's keys act on in the shown Workspace; null where none is open. */
	public getFocusedTerminalContext(): WorkbenchTerminalContext | null {
		const area = this.getFocusedArea();
		return (
			(area === null ? null : this.getTerminalContext(area)) ?? this.getActiveTerminalContext()
		);
	}

	/**
	 * The Area of Tabs of the shown Workspace that has this window's keys, docked or floating: its
	 * first docked one until another took them; null where no Workspace is open.
	 */
	public getFocusedArea(): string | null {
		const workspace = this.activeWorkspace();
		return workspace === undefined ? null : this.keysOf(workspace).area;
	}

	/**
	 * The Areas of Tabs that have this window's keys in their Workspaces: of each Workspace the docked
	 * one that last had them, then the floating one while it has them.
	 */
	public getFocusedAreas(): readonly string[] {
		return this.state.workspaces.flatMap((workspace) => {
			const { area, docked } = this.keysOf(workspace);
			return area === docked ? [docked] : [docked, area];
		});
	}

	/**
	 * The docked Area of Tabs of a Workspace that last had this window's keys, its first until another
	 * did. What its floating window moves into the layout goes there or beside it, Dock to current Tab
	 * docks into its current Tab, and a new Tab asked for from outside the layout opens in it.
	 */
	public getCurrentDockedArea(workspace: WorkbenchWorkspace): string {
		return this.keysOf(workspace).docked;
	}

	private workspaceHolding(terminalContextId: string): WorkbenchWorkspace | undefined {
		return this.state.workspaces.find((workspace) =>
			workspaceHoldsArea(workspace, terminalContextId),
		);
	}

	/** The Workspace the window shows; undefined where none is open. */
	private activeWorkspace(): WorkbenchWorkspace | undefined {
		const { activeLocation } = this.state;
		return activeLocation.kind === 'workspace'
			? findWorkbenchWorkspace(this.state, activeLocation.workspaceId)
			: undefined;
	}

	/**
	 * The active Workspace's first docked Area of Tabs, which the window's route follows; null where no
	 * Workspace is open, which has none.
	 */
	public getActiveTerminalContext(): WorkbenchTerminalContext | null {
		const activeLocation = this.state.activeLocation;
		if (activeLocation.kind === 'no-workspace') return null;
		const workspace = findWorkbenchWorkspace(this.state, activeLocation.workspaceId);
		if (workspace === undefined) {
			throw new Error('The active Workspace has no terminal context.');
		}
		return this.requireContext(workspace.terminalContextId);
	}

	public getTerminalContext(terminalContextId: string): WorkbenchTerminalContext | null {
		return this.contexts.get(terminalContextId) ?? null;
	}

	public resolveActiveTerminalCurrentDirectoryTarget(
		targetPanelId?: string,
	): CurrentDirectoryTerminalTargetResolution {
		const context = this.getFocusedTerminalContext();
		if (context === null) return { kind: 'unavailable', reason: 'active-tab-unavailable' };
		return resolveCurrentDirectoryTerminalTarget({
			activeTabId: context.tabModel.getSnapshot().activeTabId,
			state: context.panelWorkspaceStore.getSnapshot(),
			targetPanelId: targetPanelId ?? null,
			terminalContextId: context.terminalContextId,
		});
	}

	public resolveTerminalCurrentDirectoryTarget(
		target: CurrentDirectoryTerminalTarget,
	): CurrentDirectoryTerminalTargetResolution {
		const context = this.getFocusedTerminalContext();
		if (context === null) return { kind: 'unavailable', reason: 'terminal-target-stale' };
		return revalidateCurrentDirectoryTerminalTarget({
			activeTabId: context.tabModel.getSnapshot().activeTabId,
			state: context.panelWorkspaceStore.getSnapshot(),
			target,
			terminalContextId: context.terminalContextId,
		});
	}

	/**
	 * How many terminals run in every Workspace, as this window last saw them: a terminal that ended,
	 * failed to launch, or never started is not running, and neither is one a progressing close took
	 * out of the window.
	 */
	public countRunningTerminals(): number {
		let running = 0;
		for (const context of this.contexts.values()) {
			for (const tab of context.panelWorkspaceStore.getSnapshot().tabs) {
				for (const panel of collectPanelLeaves(tab.root)) {
					for (const terminal of panelTerminalPresentations(panel)) {
						if (terminal.lifecycle.kind === 'running') running += 1;
					}
				}
			}
		}
		return running;
	}

	/**
	 * What closing these Tabs of an Area does to every terminal they hold, given those a machine
	 * `stopped`.
	 */
	public getTerminalTabsCloseImpact(
		terminalContextId: string,
		tabIds: readonly string[],
		stopped: ((presentationId: TerminalPresentationId) => boolean) | undefined,
	): TerminalCloseImpact {
		const requestedTabIds = new Set(tabIds);
		return terminalCloseImpact(
			(this.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? [])
				.filter((tab) => requestedTabIds.has(tab.tabId))
				.flatMap((tab) => collectPanelLeaves(tab.root))
				.flatMap((panel) => panelTerminalPresentations(panel)),
			stopped,
		);
	}

	/**
	 * The folder of the Workspace whose Area of Tabs holds `presentationId`, where a new Tab of it
	 * starts while nothing else names one; null where no Area holds it or its Workspace records none.
	 */
	public getPresentationWorkspaceFolder(presentationId: TerminalPresentationId): string | null {
		return this.presentationWorkspace(presentationId)?.directory?.path ?? null;
	}

	/** The Workspace whose Area of Tabs holds `presentationId`; null where no Area holds it. */
	public getPresentationWorkspaceId(presentationId: TerminalPresentationId): string | null {
		return this.presentationWorkspace(presentationId)?.id ?? null;
	}

	/** Whether a Panel of any Area holds `presentationId`. */
	public holdsPresentation(presentationId: string): boolean {
		return collectRuntimeTerminals(this.contexts).has(presentationId);
	}

	/**
	 * Names the terminals whose Panels show their Agents' conversations, by the Panels' main
	 * Presentations, where the Session sends no title of theirs. Every other terminal goes by its own
	 * names again.
	 */
	public nameShownConversations(names: ReadonlyMap<string, ShownConversationName>): void {
		this.shownConversations = names;
		for (const context of this.contexts.values()) {
			context.panelWorkspaceStore.transition({ names, type: 'shown-conversations-named' });
		}
	}

	public applyTerminalMetadataObservation(
		presentationId: TerminalPresentationId,
		observation: WorkbenchTerminalMetadataObservation,
	): TerminalMetadataObservationResult {
		const matches: Array<{
			readonly store: PanelWorkspaceStore;
			readonly tabId: string;
			readonly terminal: TerminalPresentation;
		}> = [];
		for (const context of this.contexts.values()) {
			for (const tab of context.panelWorkspaceStore.getSnapshot().tabs) {
				const terminal = findTerminal(tab.root, presentationId);
				if (terminal !== null) {
					matches.push({ store: context.panelWorkspaceStore, tabId: tab.tabId, terminal });
				}
			}
		}
		const match = matches.length === 1 ? matches[0] : undefined;
		if (match === undefined) {
			return {
				kind: 'rejected',
				reason: matches.length === 0 ? 'terminal-not-found' : 'terminal-presentation-conflict',
			};
		}
		const transition = match.store.transition({
			...(observation.currentDirectory.kind === 'reported'
				? { currentCwd: observation.currentDirectory.currentCwd }
				: {}),
			naturalTask: observation.naturalTask ?? null,
			naturalTitle: observation.naturalTitle,
			presentationId,
			tabId: match.tabId,
			type: 'terminal-metadata-changed',
		});
		return transition.outcome === 'rejected'
			? { kind: 'rejected', reason: transition.rejection ?? 'terminal-event-rejected' }
			: { kind: transition.outcome };
	}

	public transition(
		event: ProjectWorkspaceEvent,
		beforeCommit?: (() => void) | undefined,
	): ProjectWorkspaceTransition {
		const result = transitionProjectWorkspace(this.state, event);
		if (result.outcome !== 'applied') return result;
		beforeCommit?.();
		this.state = result.state;
		this.emit();
		return result;
	}

	private presentationWorkspace(presentationId: TerminalPresentationId): WorkbenchWorkspace | null {
		for (const [terminalContextId, context] of this.contexts) {
			const tabs = context.panelWorkspaceStore.getSnapshot().tabs;
			if (!tabs.some((tab) => findTerminal(tab.root, presentationId) !== null)) continue;
			return (
				this.getSnapshot().workspaces.find((candidate) =>
					workspaceHoldsArea(candidate, terminalContextId),
				) ?? null
			);
		}
		return null;
	}

	private requireContext(terminalContextId: string): PublishedWorkbenchTerminalContext {
		const context = this.contexts.get(terminalContextId);
		if (context === undefined) {
			throw new Error(`Terminal context ${terminalContextId} does not exist.`);
		}
		return context;
	}

	private emit(): void {
		this.syncContextSubscriptions();
		for (const listener of this.listeners) {
			try {
				listener();
			} catch {
				// Observers cannot take ownership of or relabel an authoritative transition.
				continue;
			}
		}
		this.emitTopologyAndClientView();
	}

	private readonly emitTopologyAndClientView = (): void => {
		if (this.terminalTopologyListeners.size > 0) {
			const fingerprint = this.getTerminalTopologyRevision();
			if (fingerprint !== this.terminalTopologyFingerprint) {
				this.terminalTopologyFingerprint = fingerprint;
				for (const listener of this.terminalTopologyListeners) {
					try {
						listener();
					} catch {
						// Topology observers cannot take ownership of an authoritative transition.
						continue;
					}
				}
			}
		}
		if (this.clientViewListeners.size > 0) {
			const fingerprint = JSON.stringify(this.getClientView());
			if (fingerprint !== this.clientViewFingerprint) {
				this.clientViewFingerprint = fingerprint;
				for (const listener of this.clientViewListeners) {
					try {
						listener();
					} catch {
						// Client View observers cannot take ownership of an authoritative transition.
						continue;
					}
				}
			}
		}
	};

	private runtimeSnapshot() {
		return {
			projectWorkspace: this.state,
			terminalContexts: [...this.contexts].map(([terminalContextId, context]) => ({
				panelWorkspace: context.panelWorkspaceStore.getSnapshot(),
				tabCollection: context.tabModel.getSnapshot(),
				tabTitlePolicies: context.panelWorkspaceStore.getTabTitlePolicies(),
				terminalContextId,
			})),
		};
	}

	private syncContextSubscriptions(): void {
		if (this.clientViewListeners.size === 0 && this.terminalTopologyListeners.size === 0) {
			for (const unsubscribe of this.contextSubscriptions.values()) unsubscribe();
			this.contextSubscriptions.clear();
			return;
		}
		for (const [terminalContextId, unsubscribe] of this.contextSubscriptions) {
			if (this.contexts.has(terminalContextId)) continue;
			unsubscribe();
			this.contextSubscriptions.delete(terminalContextId);
		}
		for (const [terminalContextId, context] of this.contexts) {
			if (this.contextSubscriptions.has(terminalContextId)) continue;
			this.contextSubscriptions.set(
				terminalContextId,
				context.panelWorkspaceStore.subscribe(this.emitTopologyAndClientView),
			);
		}
	}
}

function collectRuntimeTerminals(
	contexts: ReadonlyMap<string, WorkbenchTerminalContext>,
): ReadonlyMap<string, TerminalPresentation> {
	const terminals = new Map<string, TerminalPresentation>();
	for (const context of contexts.values()) {
		for (const tab of context.panelWorkspaceStore.getSnapshot().tabs) {
			for (const panel of collectPanelLeaves(tab.root)) {
				for (const terminal of panelTerminalPresentations(panel)) {
					terminals.set(terminal.presentationId, terminal);
				}
			}
		}
	}
	return terminals;
}

function retainActiveLocation(
	previous: ProjectWorkspaceState['activeLocation'],
	next: ProjectWorkspaceState['activeLocation'],
): ProjectWorkspaceState['activeLocation'] {
	return workbenchActiveLocationsEqual(previous, next) ? previous : next;
}

/**
 * This Client's location outlives a publication unless its Workspace is gone, which selects the
 * first Workspace in display order, or the no-Workspace location once none is left. A Project it has
 * not seen before starts expanded, even when the view it starts from, such as a recovered one,
 * already expands it.
 */
function publishedProjectWorkspaceState(
	previous: ProjectWorkspaceState,
	publication: WorkbenchPublication,
	view: WorkbenchClientView,
): ProjectWorkspaceState {
	const knownProjectIds = new Set(previous.projects.map((project) => project.id));
	const viewExpandedProjectIds = new Set(view.expandedProjectIds);
	const activeLocation = retainActiveLocation(previous.activeLocation, view.activeLocation);
	const sidebarScope = scopeHoldingActiveWorkspace(previous, {
		activeLocation,
		workspaces: publication.workspaces,
	});
	return {
		activeLocation,
		expandedProjectIds: publication.projects
			.map((project) => project.id)
			.filter(
				(projectId) => viewExpandedProjectIds.has(projectId) || !knownProjectIds.has(projectId),
			),
		projects: publication.projects,
		recentsExpanded: view.recentsExpanded,
		// A Project that went away gives the list back to every Workspace.
		sidebarScope: heldSidebarScope(sidebarScope, publication),
		workspaces: publication.workspaces,
	};
}

/** What one terminal context's stores start from. */
interface HydratedTerminalContext {
	readonly panelWorkspace: PanelWorkspaceState;
	readonly tabCollection: TabModelInit;
	readonly tabTitlePolicies: readonly WorkbenchTabTitlePolicy[];
}

/**
 * Builds a published context's stores around this Client's reconciled view of it. Each terminal
 * keeps what this window saw it report, and each Tab the Panel focus order it last held.
 */
function hydrateTerminalContext(
	published: WorkbenchPublishedTerminalContext,
	view: TerminalContextView,
	observedTerminals: ReadonlyMap<string, TerminalPresentation>,
	panelFocusHistories: ReadonlyMap<string, readonly string[]>,
): HydratedTerminalContext {
	const tabViews = new Map(view.panelWorkspace.tabs.map((tab) => [tab.tabId, tab]));
	const panelWorkspace: PanelWorkspaceState = {
		tabs: published.tabs.map((tab) => {
			const tabView = requireDefined(tabViews.get(tab.id));
			return {
				focusedPanelId: tabView.focusedPanelId,
				...(tabView.keyboardWithheld ? { keyboardWithheld: true } : {}),
				maximizedPanelId: tabView.maximizedPanelId,
				panelFocusHistory: survivingPanelFocusHistory(
					tab.root,
					tabView.focusedPanelId,
					panelFocusHistories.get(tab.id),
				),
				root: hydratePanelNode(
					tab.root,
					new Map(tabView.panels.map((panel) => [panel.panelId, panel])),
					observedTerminals,
				),
				tabId: tab.id,
			};
		}),
	};
	const invariantErrors = validatePanelWorkspaceState(panelWorkspace);
	if (invariantErrors.length > 0) {
		throw new Error(`Hydrated Panel workspace is invalid: ${invariantErrors.join('; ')}`);
	}
	const collapsedGroupIds = new Set(view.tabCollection.collapsedGroupIds);
	return {
		panelWorkspace,
		tabCollection: {
			activeTabId: view.tabCollection.activeTabId,
			groups: published.groups.map((group) => ({
				...group,
				collapsed: collapsedGroupIds.has(group.id),
			})),
			mostRecentGroupId: view.tabCollection.mostRecentGroupId,
			selectedTabIds: view.tabCollection.selectedTabIds,
			selectionAnchorId: view.tabCollection.selectionAnchorId,
			tabs: published.tabs.map((tab) => ({
				group: tab.group,
				id: tab.id,
				pinned: tab.pinned,
				title: tab.customTitle ?? tab.title,
			})),
		},
		tabTitlePolicies: published.tabs.map((tab) => ({
			customTitle: tab.customTitle,
			fallbackTitle: tab.title,
			tabId: tab.id,
		})),
	};
}

function hydratePanelNode(
	node: PanelLayoutNode,
	panelViews: PanelViews,
	observedTerminals: ReadonlyMap<string, TerminalPresentation>,
): PanelLayoutNode {
	if (node.kind === 'panel') {
		const { activeChildPresentationId } = requireDefined(panelViews.get(node.id));
		const { content } = node;
		if (content.kind !== 'terminal') return node;
		return {
			...node,
			content: {
				...content,
				activeChildPresentationId:
					content.childPresentations.find(
						(child) => child.presentationId === activeChildPresentationId,
					)?.presentationId ?? null,
				childPresentations: content.childPresentations.map((terminal) =>
					observedTerminal(terminal, observedTerminals),
				),
				primaryPresentation: observedTerminal(content.primaryPresentation, observedTerminals),
			},
		};
	}
	return {
		...node,
		children: node.children.map((child) => ({
			...child,
			node: hydratePanelNode(child.node, panelViews, observedTerminals),
		})),
	};
}

/** What this window saw a terminal report outlives a publication; everything else is published. */
function observedTerminal(
	published: TerminalPresentation,
	observedTerminals: ReadonlyMap<string, TerminalPresentation>,
): TerminalPresentation {
	const observed = observedTerminals.get(published.presentationId);
	return observed === undefined
		? published
		: {
				...published,
				currentCwd: observed.currentCwd,
				naturalTask: observed.naturalTask,
				naturalTitle: observed.naturalTitle,
			};
}

function survivingPanelFocusHistory(
	root: PanelLayoutNode,
	focusedPanelId: string,
	panelFocusHistory: readonly string[] | undefined,
): readonly string[] {
	const livePanelIds = new Set(collectPanelLeaves(root).map((panel) => panel.id));
	return [
		...(panelFocusHistory ?? []).filter(
			(panelId) => livePanelIds.has(panelId) && panelId !== focusedPanelId,
		),
		focusedPanelId,
	];
}

function requireDefined<Value>(value: Value | undefined): Value {
	if (value === undefined) throw new Error('Expected a reconciled Workbench value.');
	return value;
}
