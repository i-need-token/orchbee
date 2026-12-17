import {
	createDefaultWorkbenchClientView,
	createWorkbenchClientView,
	type WorkbenchClientView,
	type WorkbenchPublication,
	type WorkbenchPublishedTab,
} from '../../workbench';
import { z } from 'zod';
import {
	TerminalPresentationIdSchema,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

const WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY = 'orchbee:web:session-terminal-focus:v1';
const WORKBENCH_AREA_TABS_STORAGE_KEY = 'orchbee:web:session-area-tabs:v1';
/** How many Sessions keep what the window last showed in them, most recent first. */
const MAXIMUM_REMEMBERED_SESSIONS = 32;
/** How many Areas of Tabs of a Session keep the Tab they show, far above what a Session holds. */
const MAXIMUM_REMEMBERED_AREAS = 1024;

const workbenchFocusRecoveryRecordSchema = z.strictObject({
	sessions: z
		.array(
			z.strictObject({
				/** The Session's name as the window's Client reported it. */
				name: z.string().min(1).max(64),
				presentationId: TerminalPresentationIdSchema,
			}),
		)
		.max(MAXIMUM_REMEMBERED_SESSIONS),
});

type WorkbenchFocusRecoveryEntry = z.infer<
	typeof workbenchFocusRecoveryRecordSchema
>['sessions'][number];

const workbenchAreaTabsRecordSchema = z.strictObject({
	sessions: z
		.array(
			z.strictObject({
				areas: z
					.array(
						z.strictObject({
							tabId: z.string().min(1).max(64),
							terminalContextId: z.string().min(1).max(64),
						}),
					)
					.max(MAXIMUM_REMEMBERED_AREAS),
				/** The Session's name as the window's Client reported it. */
				name: z.string().min(1).max(64),
			}),
		)
		.max(MAXIMUM_REMEMBERED_SESSIONS),
});

type WorkbenchAreaTabsEntry = z.infer<typeof workbenchAreaTabsRecordSchema>['sessions'][number];

/** The Tab an Area of Tabs shows. */
export type WorkbenchAreaTab = WorkbenchAreaTabsEntry['areas'][number];

export type WorkbenchFocusRecoveryStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Where the window keeps what it last showed in the Session it shows. */
export interface WorkbenchFocusRecovery {
	/** The Session the window shows, as its Client named it. */
	readonly session: string;
	readonly storage: WorkbenchFocusRecoveryStorage;
}

interface WorkbenchPresentationLocation {
	readonly activeChildPresentationId: TerminalPresentationId | null;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** Letter case does not tell Sessions apart. */
function sameSession(entry: { readonly name: string }, session: string): boolean {
	return entry.name.toLowerCase() === session.toLowerCase();
}

/** Every Session's entry the record holds; none when it is missing, malformed or unreadable. */
function readEntries(
	storage: WorkbenchFocusRecoveryStorage,
): readonly WorkbenchFocusRecoveryEntry[] {
	try {
		const value = storage.getItem(WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY);
		if (value === null) return [];
		const result = workbenchFocusRecoveryRecordSchema.safeParse(JSON.parse(value));
		return result.success ? result.data.sessions : [];
	} catch {
		return [];
	}
}

/** The terminal the window last focused in `session`, which a later window opens at. */
export function readWorkbenchFocusRecovery(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
): TerminalPresentationId | null {
	return readEntries(storage).find((entry) => sameSession(entry, session))?.presentationId ?? null;
}

/**
 * Records `presentationId` as the terminal the window focuses in `session`, or that it focuses none;
 * false when storage refused, which leaves the window as it is.
 */
export function writeWorkbenchFocusRecovery(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
	presentationId: TerminalPresentationId | null,
): boolean {
	const others = readEntries(storage).filter((entry) => !sameSession(entry, session));
	const sessions =
		presentationId === null
			? others
			: [{ name: session, presentationId }, ...others].slice(0, MAXIMUM_REMEMBERED_SESSIONS);
	try {
		storage.setItem(WORKBENCH_FOCUS_RECOVERY_STORAGE_KEY, JSON.stringify({ sessions }));
		return true;
	} catch {
		return false;
	}
}

function readAreaTabEntries(
	storage: WorkbenchFocusRecoveryStorage,
): readonly WorkbenchAreaTabsEntry[] {
	try {
		const value = storage.getItem(WORKBENCH_AREA_TABS_STORAGE_KEY);
		if (value === null) return [];
		const result = workbenchAreaTabsRecordSchema.safeParse(JSON.parse(value));
		return result.success ? result.data.sessions : [];
	} catch {
		return [];
	}
}

/** The Tab each Area of Tabs last showed in `session`, which a later window opens at. */
export function readWorkbenchAreaTabs(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
): readonly WorkbenchAreaTab[] {
	return readAreaTabEntries(storage).find((entry) => sameSession(entry, session))?.areas ?? [];
}

/** Records the Tab each Area shows in `session`; false when storage refused. */
export function writeWorkbenchAreaTabs(
	storage: WorkbenchFocusRecoveryStorage,
	session: string,
	areas: readonly WorkbenchAreaTab[],
): boolean {
	const others = readAreaTabEntries(storage).filter((entry) => !sameSession(entry, session));
	const entry = { areas: areas.slice(0, MAXIMUM_REMEMBERED_AREAS), name: session };
	const sessions = [entry, ...others].slice(0, MAXIMUM_REMEMBERED_SESSIONS);
	try {
		storage.setItem(WORKBENCH_AREA_TABS_STORAGE_KEY, JSON.stringify({ sessions }));
		return true;
	} catch {
		return false;
	}
}

/** The default view with the Tab each Area last showed in front of it, where the Area still has it. */
export function createAreaTabsWorkbenchClientView(
	publication: WorkbenchPublication,
	areas: readonly WorkbenchAreaTab[],
): WorkbenchClientView {
	const defaultView = createDefaultWorkbenchClientView(publication);
	const shown = new Map(areas.map(({ tabId, terminalContextId }) => [terminalContextId, tabId]));
	return createWorkbenchClientView({
		...defaultView,
		terminalContexts: defaultView.terminalContexts.map((terminalContext) => {
			const tabId = shown.get(terminalContext.terminalContextId);
			return terminalContext.panelWorkspace.tabs.some((tab) => tab.tabId === tabId)
				? showingTab(terminalContext, tabId ?? null)
				: terminalContext;
		}),
	});
}

/** A view of an Area of Tabs with `tabId` in front, the only one selected. */
function showingTab(
	terminalContext: WorkbenchClientView['terminalContexts'][number],
	tabId: string | null,
): WorkbenchClientView['terminalContexts'][number] {
	return {
		...terminalContext,
		tabCollection: {
			...terminalContext.tabCollection,
			activeTabId: tabId,
			selectedTabIds: tabId === null ? [] : [tabId],
			selectionAnchorId: tabId,
		},
	};
}

/**
 * Opens the Workspace, Tab and Panel that show the terminal this window last focused, in the
 * Workspace's docked Area of Tabs or a floating one, while the publication still holds it, over
 * `areasView`, which says what every other Area shows.
 */
export function createFocusRecoveredWorkbenchClientView(
	publication: WorkbenchPublication,
	presentationId: TerminalPresentationId | null,
	areasView: WorkbenchClientView = createDefaultWorkbenchClientView(publication),
): WorkbenchClientView | undefined {
	if (presentationId === null) return undefined;
	const location = findPresentationLocation(publication, presentationId);
	if (location === null) return undefined;
	const workspace = publication.workspaces.find(
		(candidate) =>
			candidate.terminalContextId === location.terminalContextId ||
			candidate.floatingTerminalContextId === location.terminalContextId,
	);
	if (workspace === undefined) return undefined;
	return createWorkbenchClientView({
		activeLocation: { kind: 'workspace', workspaceId: workspace.id },
		expandedProjectIds:
			workspace.projectId === null
				? areasView.expandedProjectIds
				: [...new Set([...areasView.expandedProjectIds, workspace.projectId])],
		recentsExpanded: areasView.recentsExpanded,
		terminalContexts: areasView.terminalContexts.map((terminalContext) => {
			if (terminalContext.terminalContextId !== location.terminalContextId) {
				return terminalContext;
			}
			return {
				...showingTab(terminalContext, location.tabId),
				panelWorkspace: {
					tabs: terminalContext.panelWorkspace.tabs.map((tab) => {
						if (tab.tabId !== location.tabId) return tab;
						return {
							...tab,
							focusedPanelId: location.panelId,
							panels: tab.panels.map((panel) =>
								panel.panelId === location.panelId
									? {
											...panel,
											// A default view shows no child terminal anywhere.
											activeChildPresentationId: location.activeChildPresentationId,
										}
									: panel,
							),
						};
					}),
				},
			};
		}),
	});
}

function findPresentationLocation(
	publication: WorkbenchPublication,
	presentationId: TerminalPresentationId,
): WorkbenchPresentationLocation | null {
	for (const terminalContext of publication.terminalContexts) {
		for (const tab of terminalContext.tabs) {
			const panelLocation = findPresentationInPanelTree(tab.root, presentationId);
			if (panelLocation === null) continue;
			return {
				...panelLocation,
				tabId: tab.id,
				terminalContextId: terminalContext.terminalContextId,
			};
		}
	}
	return null;
}

function findPresentationInPanelTree(
	node: WorkbenchPublishedTab['root'],
	presentationId: TerminalPresentationId,
): Pick<WorkbenchPresentationLocation, 'activeChildPresentationId' | 'panelId'> | null {
	if (node.kind === 'panel') {
		const { content } = node;
		if (content.kind !== 'terminal') return null;
		if (content.primaryPresentation.presentationId === presentationId) {
			return { activeChildPresentationId: null, panelId: node.id };
		}
		if (
			content.childPresentations.some(
				(presentation) => presentation.presentationId === presentationId,
			)
		) {
			return { activeChildPresentationId: presentationId, panelId: node.id };
		}
		return null;
	}
	for (const child of node.children) {
		const location = findPresentationInPanelTree(child.node, presentationId);
		if (location !== null) return location;
	}
	return null;
}
