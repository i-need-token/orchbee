import type { TabModelSnapshot } from '@orchbee/tab-strip/model';
import { z } from 'zod';
import { TerminalPresentationIdSchema } from '@orchbee/workbench-client-protocol';

import type { ProjectWorkspaceState } from '../../project-workspace';
import {
	collectPanelLeaves,
	panelContentId,
	panelTerminalContents,
	type PanelLeaf,
	type PanelWorkspaceState,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type {
	WorkbenchPublication,
	WorkbenchPublishedTab,
	WorkbenchPublishedTerminalContext,
} from '../model/workbench-publication';

const identifierSchema = z.string().min(1);
const nullableIdentifierSchema = identifierSchema.nullable();

const activeLocationSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('no-workspace') }),
	z.strictObject({
		kind: z.literal('workspace'),
		workspaceId: identifierSchema,
	}),
]);

const tabCollectionViewSchema = z.strictObject({
	activeTabId: nullableIdentifierSchema,
	collapsedGroupIds: z.array(identifierSchema),
	mostRecentGroupId: nullableIdentifierSchema,
	selectedTabIds: z.array(identifierSchema),
	selectionAnchorId: nullableIdentifierSchema,
});

const panelViewSchema = z.strictObject({
	/** The child terminal each of the Panel's terminal contents shows in place of its main one. */
	activeChildPresentationIds: z.array(TerminalPresentationIdSchema),
	panelId: identifierSchema,
	/** The content the Panel shows. */
	shownContentId: identifierSchema,
	/** Where it stood among the Panel's contents, whose neighbour stands in once it leaves. */
	shownContentIndex: z.number().int().min(0),
});

const tabPanelViewSchema = z.strictObject({
	focusedPanelId: identifierSchema,
	/** Whether no terminal of the Tab takes the keyboard by itself, until a click or a switch. */
	keyboardWithheld: z.boolean(),
	maximizedPanelId: nullableIdentifierSchema,
	panels: z.array(panelViewSchema),
	tabId: identifierSchema,
});

const panelWorkspaceViewSchema = z.strictObject({
	tabs: z.array(tabPanelViewSchema),
});

const terminalContextViewSchema = z.strictObject({
	panelWorkspace: panelWorkspaceViewSchema,
	tabCollection: tabCollectionViewSchema,
	terminalContextId: identifierSchema,
});

const workbenchClientViewBaseSchema = z.strictObject({
	activeLocation: activeLocationSchema,
	expandedProjectIds: z.array(identifierSchema),
	recentsExpanded: z.boolean(),
	terminalContexts: z.array(terminalContextViewSchema),
	version: z.literal(1),
});

const WorkbenchClientViewSchema = workbenchClientViewBaseSchema.superRefine((view, context) => {
	for (const issue of validateClientView(view)) {
		context.addIssue({ code: 'custom', message: issue });
	}
});

export type WorkbenchClientView = z.infer<typeof WorkbenchClientViewSchema>;
type WorkbenchClientViewInput = Omit<WorkbenchClientView, 'version'>;
type TerminalContextView = WorkbenchClientView['terminalContexts'][number];
/** This Client's view of one Tab's Panels: which one has focus or fills the Tab, and what each shows. */
export type WorkbenchClientTabPanelView = TerminalContextView['panelWorkspace']['tabs'][number];
type TabPanelView = WorkbenchClientTabPanelView;
type PanelView = TabPanelView['panels'][number];
/** Views of Tabs that return to a publication, by terminal context and then by Tab. */
type ReturningTabPanelViews = ReadonlyMap<string, ReadonlyMap<string, TabPanelView>>;
const NO_RETURNING_TAB_PANEL_VIEWS: ReturningTabPanelViews = new Map();

/** What this Client's stores hold, from which its view is read. */
interface WorkbenchClientViewSource {
	readonly projectWorkspace: ProjectWorkspaceState;
	readonly terminalContexts: readonly {
		readonly panelWorkspace: PanelWorkspaceState;
		readonly tabCollection: TabModelSnapshot;
		readonly terminalContextId: string;
	}[];
}

export function createWorkbenchClientView(input: WorkbenchClientViewInput): WorkbenchClientView {
	return WorkbenchClientViewSchema.parse({ ...input, version: 1 });
}

export function createDefaultWorkbenchClientView(
	publication: WorkbenchPublication,
): WorkbenchClientView {
	return reconcileWorkbenchClientView(publication, undefined);
}

/** Reads what this Client chose out of its stores, which a publication then reconciles. */
export function projectWorkbenchClientView(source: WorkbenchClientViewSource): WorkbenchClientView {
	return createWorkbenchClientView({
		activeLocation: { ...source.projectWorkspace.activeLocation },
		expandedProjectIds: [...source.projectWorkspace.expandedProjectIds],
		recentsExpanded: source.projectWorkspace.recentsExpanded,
		terminalContexts: source.terminalContexts
			.map(({ panelWorkspace, tabCollection, terminalContextId }) => ({
				panelWorkspace: {
					tabs: panelWorkspace.tabs.map((tab) => ({
						focusedPanelId: tab.focusedPanelId,
						keyboardWithheld: tab.keyboardWithheld === true,
						maximizedPanelId: tab.maximizedPanelId,
						panels: collectPanelLeaves(tab.root).map((panel) => ({
							activeChildPresentationIds: panelTerminalContents(panel).flatMap((content) =>
								content.activeChildPresentationId === null
									? []
									: [content.activeChildPresentationId],
							),
							panelId: panel.id,
							shownContentId: panel.shownContentId,
							shownContentIndex: Math.max(
								0,
								panel.contents.findIndex(
									(content) => panelContentId(content) === panel.shownContentId,
								),
							),
						})),
						tabId: tab.tabId,
					})),
				},
				tabCollection: {
					activeTabId: tabCollection.activeTabId,
					collapsedGroupIds: tabCollection.groups
						.filter((group) => group.collapsed)
						.map((group) => group.id),
					mostRecentGroupId: tabCollection.mostRecentGroupId,
					selectedTabIds: tabCollection.tabs
						.filter((tab) => tabCollection.selectedTabIds.has(tab.id))
						.map((tab) => tab.id),
					selectionAnchorId: tabCollection.selectionAnchorId,
				},
				terminalContextId,
			}))
			.sort((left, right) => compareIdentifiers(left.terminalContextId, right.terminalContextId)),
	});
}

/**
 * Keeps every choice of `candidate` that still names something `publication` holds. A Tab that
 * `candidate` lacks takes its view from `returning`, where this Client kept it while an earlier
 * publication withheld the Tab. `previousWorkspaceIds` is the sidebar order `candidate` was chosen
 * in, which places a Workspace that is gone among the ones that remain.
 */
export function reconcileWorkbenchClientView(
	publication: WorkbenchPublication,
	candidate: WorkbenchClientView | undefined,
	returning: ReturningTabPanelViews = NO_RETURNING_TAB_PANEL_VIEWS,
	previousWorkspaceIds: readonly string[] = [],
): WorkbenchClientView {
	const expandedCandidates = new Set(candidate?.expandedProjectIds ?? []);
	const heldContentIds = new Set(
		publication.terminalContexts.flatMap((terminalContext) =>
			terminalContext.tabs.flatMap((tab) =>
				collectPanelLeaves(tab.root).flatMap((panel) => panel.contents.map(panelContentId)),
			),
		),
	);
	const candidateContexts = new Map(
		(candidate?.terminalContexts ?? []).map((context) => [context.terminalContextId, context]),
	);
	return createWorkbenchClientView({
		activeLocation: reconcileActiveLocation(
			publication,
			candidate?.activeLocation,
			previousWorkspaceIds,
		),
		expandedProjectIds: publication.projects
			.filter((project) => expandedCandidates.has(project.id))
			.map((project) => project.id),
		recentsExpanded: candidate?.recentsExpanded ?? true,
		terminalContexts: publication.terminalContexts.map((terminalContext) =>
			reconcileTerminalContextView(
				terminalContext,
				candidateContexts.get(terminalContext.terminalContextId),
				returning.get(terminalContext.terminalContextId),
				heldContentIds,
			),
		),
	});
}

/**
 * A Workspace that is gone gives way to the next one after it in the sidebar order it was chosen
 * in that remains, else the one before it, the neighbour the TUI lands on when it closes; without
 * either, to the first one the sidebar lists, and the last one to none.
 */
function reconcileActiveLocation(
	publication: WorkbenchPublication,
	candidate: WorkbenchClientView['activeLocation'] | undefined,
	previousWorkspaceIds: readonly string[],
): WorkbenchClientView['activeLocation'] {
	const workspaceIds = new Set(publication.workspaces.map((workspace) => workspace.id));
	if (candidate?.kind === 'workspace' && workspaceIds.has(candidate.workspaceId)) {
		return { ...candidate };
	}
	const position =
		candidate?.kind === 'workspace' ? previousWorkspaceIds.indexOf(candidate.workspaceId) : -1;
	let neighbour: string | undefined;
	if (position >= 0) {
		neighbour = previousWorkspaceIds.slice(position + 1).find((id) => workspaceIds.has(id));
		for (let index = position - 1; neighbour === undefined && index >= 0; index -= 1) {
			const previous = previousWorkspaceIds[index];
			if (previous !== undefined && workspaceIds.has(previous)) neighbour = previous;
		}
	}
	const workspaceId = neighbour ?? workspaceIdsInDisplayOrder(publication)[0];
	return workspaceId === undefined ? { kind: 'no-workspace' } : { kind: 'workspace', workspaceId };
}

/** The sidebar lists each Project's Workspaces in Project order, then Recents. */
export function workspaceIdsInDisplayOrder(
	listing: Pick<WorkbenchPublication, 'projects' | 'workspaces'>,
): readonly string[] {
	return [
		...listing.projects.flatMap((project) =>
			listing.workspaces.filter((workspace) => workspace.projectId === project.id),
		),
		...listing.workspaces.filter((workspace) => workspace.projectId === null),
	].map((workspace) => workspace.id);
}

/**
 * A Tab that is gone gives way to the next one after it that remains, else the one before it, the
 * survivor its close itself selects, as in the TUI; without either, to the first Tab.
 */
function survivingActiveTabId(
	terminalContext: WorkbenchPublishedTerminalContext,
	candidate: TerminalContextView | undefined,
	tabIds: ReadonlySet<string>,
): string | null {
	const activeTabId = candidate?.tabCollection.activeTabId ?? null;
	if (activeTabId !== null && tabIds.has(activeTabId)) return activeTabId;
	const previousOrder = candidate?.panelWorkspace.tabs.map((tab) => tab.tabId) ?? [];
	const position = activeTabId === null ? -1 : previousOrder.indexOf(activeTabId);
	if (position >= 0) {
		const next = previousOrder.slice(position + 1).find((tabId) => tabIds.has(tabId));
		if (next !== undefined) return next;
		for (let index = position - 1; index >= 0; index -= 1) {
			const previous = previousOrder[index];
			if (previous !== undefined && tabIds.has(previous)) return previous;
		}
	}
	return terminalContext.tabs[0]?.id ?? null;
}

function reconcileTerminalContextView(
	terminalContext: WorkbenchPublishedTerminalContext,
	candidate: TerminalContextView | undefined,
	returning: ReadonlyMap<string, TabPanelView> | undefined,
	heldContentIds: ReadonlySet<string>,
): TerminalContextView {
	const tabIds = new Set(terminalContext.tabs.map((tab) => tab.id));
	const groupIds = new Set(terminalContext.groups.map((group) => group.id));
	const activeTabId = survivingActiveTabId(terminalContext, candidate, tabIds);
	const selectedCandidates = new Set(candidate?.tabCollection.selectedTabIds ?? []);
	const selectedTabIds = terminalContext.tabs
		.filter((tab) => selectedCandidates.has(tab.id))
		.map((tab) => tab.id);
	if (activeTabId !== null && !selectedTabIds.includes(activeTabId))
		selectedTabIds.push(activeTabId);
	const activeGroupId =
		activeTabId === null
			? null
			: (terminalContext.tabs.find((tab) => tab.id === activeTabId)?.group ?? null);
	const mostRecentGroupId =
		candidate?.tabCollection.mostRecentGroupId !== null &&
		candidate?.tabCollection.mostRecentGroupId !== undefined &&
		groupIds.has(candidate.tabCollection.mostRecentGroupId)
			? candidate.tabCollection.mostRecentGroupId
			: (activeGroupId ?? terminalContext.groups.at(-1)?.id ?? null);
	const selectionAnchorId =
		candidate?.tabCollection.selectionAnchorId !== null &&
		candidate?.tabCollection.selectionAnchorId !== undefined &&
		tabIds.has(candidate.tabCollection.selectionAnchorId)
			? candidate.tabCollection.selectionAnchorId
			: activeTabId;
	const collapsedCandidates = new Set(candidate?.tabCollection.collapsedGroupIds ?? []);
	const candidateTabs = new Map([
		...(returning ?? []),
		...(candidate?.panelWorkspace.tabs ?? []).map((tab): [string, TabPanelView] => [
			tab.tabId,
			tab,
		]),
	]);
	return {
		panelWorkspace: {
			tabs: terminalContext.tabs.map((tab) =>
				reconcileTabPanelView(tab, candidateTabs.get(tab.id), heldContentIds),
			),
		},
		tabCollection: {
			activeTabId,
			collapsedGroupIds: terminalContext.groups
				.filter((group) => collapsedCandidates.has(group.id))
				.map((group) => group.id),
			mostRecentGroupId,
			selectedTabIds,
			selectionAnchorId,
		},
		terminalContextId: terminalContext.terminalContextId,
	};
}

function reconcileTabPanelView(
	tab: WorkbenchPublishedTab,
	candidate: TabPanelView | undefined,
	heldContentIds: ReadonlySet<string>,
): TabPanelView {
	const panels = collectPanelLeaves(tab.root);
	const panelIds = new Set(panels.map((panel) => panel.id));
	const candidatePanels = new Map(candidate?.panels.map((panel) => [panel.panelId, panel]) ?? []);
	const firstPanelId = panels[0]?.id;
	if (firstPanelId === undefined) throw new Error(`Tab ${tab.id} has no Panel.`);
	const focusedPanelId = candidate?.focusedPanelId;
	const previousOrdinal =
		candidate?.panels.findIndex((panel) => panel.panelId === focusedPanelId) ?? -1;
	return {
		focusedPanelId:
			candidate !== undefined && panelIds.has(candidate.focusedPanelId)
				? candidate.focusedPanelId
				: survivingFocusedPanelId(panels, firstPanelId, previousOrdinal),
		keyboardWithheld:
			candidate !== undefined &&
			(candidate.keyboardWithheld || shownContentMovedAway(candidate, panels, heldContentIds)),
		maximizedPanelId:
			candidate?.maximizedPanelId !== null &&
			candidate?.maximizedPanelId !== undefined &&
			panelIds.has(candidate.maximizedPanelId)
				? candidate.maximizedPanelId
				: null,
		panels: panels.map((node) => reconcilePanelView(node, candidatePanels.get(node.id))),
		tabId: tab.id,
	};
}

/**
 * Whether the content this Client showed in the Tab's focused Panel, the one its keyboard went to,
 * has left that Panel for somewhere the Session still holds it: a move, not a close.
 */
function shownContentMovedAway(
	candidate: TabPanelView,
	panels: readonly PanelLeaf[],
	heldContentIds: ReadonlySet<string>,
): boolean {
	const focused = candidate.panels.find((panel) => panel.panelId === candidate.focusedPanelId);
	if (focused === undefined || !heldContentIds.has(focused.shownContentId)) return false;
	const panel = panels.find((candidatePanel) => candidatePanel.id === focused.panelId);
	return !(
		panel?.contents.some((content) => panelContentId(content) === focused.shownContentId) ?? false
	);
}

/**
 * Keeps what this Client showed in a Panel while the Panel still holds it. A shown content that left
 * gives way to its neighbour, the one that took its place, else the one before it; a Panel new to
 * this Client shows its first content.
 */
function reconcilePanelView(node: PanelLeaf, candidate: PanelView | undefined): PanelView {
	const childIds = new Set(
		panelTerminalContents(node).flatMap((content) =>
			content.childPresentations.map((presentation) => presentation.presentationId),
		),
	);
	const contentIds = node.contents.map(panelContentId);
	const keptIndex = candidate === undefined ? -1 : contentIds.indexOf(candidate.shownContentId);
	const shownContentIndex =
		keptIndex !== -1
			? keptIndex
			: Math.min(candidate?.shownContentIndex ?? 0, contentIds.length - 1);
	const shownContentId = contentIds[shownContentIndex];
	if (shownContentId === undefined) throw new Error(`Panel ${node.id} holds no content.`);
	return {
		activeChildPresentationIds: (candidate?.activeChildPresentationIds ?? []).filter(
			(presentationId) => childIds.has(presentationId),
		),
		panelId: node.id,
		shownContentId,
		shownContentIndex,
	};
}

/**
 * A focused Panel that the Tab no longer holds gives way to the Panel at its place in this Client's
 * previous order, clamped to the Panels that remain, the stand-in the TUI picks; without that place,
 * the first Panel.
 */
function survivingFocusedPanelId(
	panels: readonly PanelLeaf[],
	firstPanelId: string,
	previousOrdinal: number,
): string {
	if (previousOrdinal < 0) return firstPanelId;
	return panels[Math.min(previousOrdinal, panels.length - 1)]?.id ?? firstPanelId;
}

function validateClientView(
	view: Pick<
		z.infer<typeof workbenchClientViewBaseSchema>,
		'expandedProjectIds' | 'terminalContexts'
	>,
): readonly string[] {
	const issues: string[] = [];
	validateUnique(view.expandedProjectIds, 'expanded Project', issues);
	let previousContextId: string | undefined;
	for (const terminalContext of view.terminalContexts) {
		if (
			previousContextId !== undefined &&
			compareIdentifiers(previousContextId, terminalContext.terminalContextId) >= 0
		) {
			issues.push('Client terminal contexts must use unique canonical identity order.');
		}
		previousContextId = terminalContext.terminalContextId;
		validateUnique(terminalContext.tabCollection.collapsedGroupIds, 'collapsed Tab group', issues);
		validateUnique(terminalContext.tabCollection.selectedTabIds, 'selected Tab', issues);
		if (
			terminalContext.tabCollection.activeTabId !== null &&
			!terminalContext.tabCollection.selectedTabIds.includes(
				terminalContext.tabCollection.activeTabId,
			)
		) {
			issues.push('The active client Tab must be selected.');
		}
		if (
			terminalContext.tabCollection.activeTabId === null &&
			terminalContext.tabCollection.selectedTabIds.length > 0
		) {
			issues.push('A client without an active Tab cannot retain selected Tabs.');
		}
		const tabIds = terminalContext.panelWorkspace.tabs.map((tab) => tab.tabId);
		validateUnique(tabIds, 'client Panel-workspace Tab', issues);
		for (const tab of terminalContext.panelWorkspace.tabs) {
			validateUnique(
				tab.panels.map((panel) => panel.panelId),
				'client Panel',
				issues,
			);
		}
	}
	return issues;
}

function validateUnique(values: readonly string[], description: string, issues: string[]): void {
	const seen = new Set<string>();
	for (const value of values) {
		if (seen.has(value)) issues.push(`Duplicate ${description}: ${value}.`);
		seen.add(value);
	}
}

function compareIdentifiers(left: string, right: string): number {
	if (left < right) return -1;
	return left === right ? 0 : 1;
}
