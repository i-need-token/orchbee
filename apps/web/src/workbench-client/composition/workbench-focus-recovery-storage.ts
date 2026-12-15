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
/** How many Sessions keep the terminal the window last focused in them, most recent first. */
const MAXIMUM_REMEMBERED_SESSIONS = 32;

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

export type WorkbenchFocusRecoveryStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Where the window keeps the terminal it last focused in the Session it shows. */
export interface WorkbenchFocusRecovery {
	/** The Session the window shows, as its Client named it. */
	readonly session: string;
	readonly storage: WorkbenchFocusRecoveryStorage;
}

interface WorkbenchPresentationLocation {
	readonly activeChildPresentationId: TerminalPresentationId | null;
	/** The terminal content that holds it, by its main terminal. */
	readonly contentId: TerminalPresentationId;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** Letter case does not tell Sessions apart. */
function sameSession(entry: WorkbenchFocusRecoveryEntry, session: string): boolean {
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

/**
 * Opens the Workspace, Tab and Panel that show the terminal this window last focused, in the
 * Workspace's docked Area of Tabs or a floating one, while the publication still holds it.
 */
export function createFocusRecoveredWorkbenchClientView(
	publication: WorkbenchPublication,
	presentationId: TerminalPresentationId | null,
): WorkbenchClientView | undefined {
	if (presentationId === null) return undefined;
	const location = findPresentationLocation(publication, presentationId);
	if (location === null) return undefined;
	const workspace = publication.workspaces.find(
		(candidate) =>
			candidate.terminalContextId === location.terminalContextId ||
			candidate.floatingTerminalContextIds?.includes(location.terminalContextId) === true,
	);
	if (workspace === undefined) return undefined;
	const defaultView = createDefaultWorkbenchClientView(publication);
	return createWorkbenchClientView({
		activeLocation: { kind: 'workspace', workspaceId: workspace.id },
		expandedProjectIds:
			workspace.projectId === null
				? defaultView.expandedProjectIds
				: [...new Set([...defaultView.expandedProjectIds, workspace.projectId])],
		recentsExpanded: defaultView.recentsExpanded,
		terminalContexts: defaultView.terminalContexts.map((terminalContext) => {
			if (terminalContext.terminalContextId !== location.terminalContextId) {
				return terminalContext;
			}
			return {
				...terminalContext,
				tabCollection: {
					...terminalContext.tabCollection,
					activeTabId: location.tabId,
					selectedTabIds: [location.tabId],
					selectionAnchorId: location.tabId,
				},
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
											activeChildPresentationIds:
												location.activeChildPresentationId === null
													? []
													: [location.activeChildPresentationId],
											shownContentId: location.contentId,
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
): Pick<
	WorkbenchPresentationLocation,
	'activeChildPresentationId' | 'contentId' | 'panelId'
> | null {
	if (node.kind === 'panel') {
		for (const content of node.contents) {
			if (content.kind !== 'terminal') continue;
			if (content.primaryPresentation.presentationId === presentationId) {
				return { activeChildPresentationId: null, contentId: presentationId, panelId: node.id };
			}
			if (
				content.childPresentations.some(
					(presentation) => presentation.presentationId === presentationId,
				)
			) {
				return {
					activeChildPresentationId: presentationId,
					contentId: content.primaryPresentation.presentationId,
					panelId: node.id,
				};
			}
		}
		return null;
	}
	for (const child of node.children) {
		const location = findPresentationInPanelTree(child.node, presentationId);
		if (location !== null) return location;
	}
	return null;
}
