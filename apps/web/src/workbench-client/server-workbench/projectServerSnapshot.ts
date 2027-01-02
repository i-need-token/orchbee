import {
	processesPageMessages,
	usagePageMessages,
	webPageMessages,
	workbenchTabMessages,
	type IntlShape,
} from '@orchbee/i18n';
import { listDockedAreaContexts, type WorkbenchDockedArea } from '../../project-workspace';
import {
	type WorkbenchPublication,
	type WorkbenchPublishedTab,
	type WorkbenchPublishedTerminalContext,
	type WorkbenchTerminalPresentation,
} from '../../workbench';
import {
	panelContent,
	panelPresentations,
	panelTerminals,
	sameDirectorySpelling,
	workbenchContentId,
	type TerminalPresentationLifecycle,
	type WorkbenchPanelNode,
	type WorkbenchPresentation,
	type WorkbenchSnapshot,
	type WorkbenchTerminalContext,
	workspaceTerminalContexts,
} from '@orchbee/workbench-client-protocol';

import type { ServerLeavingView } from './ServerLeaving';
import { observedServerTerminalEnd, type ObservedServerTerminalEnds } from './server-terminal-ends';
import { inDisplayOrder } from './inDisplayOrder';
import { nameServerTerminalProgram } from './server-terminal-names';

type Navigation = WorkbenchSnapshot['navigation'];
type Directory = Navigation['directories'][number];
type Workspace = Navigation['workspaces'][number];
type AreaNode = NonNullable<Workspace['layout']>['root'];
type FloatingAreas = NonNullable<Workspace['layout']>['floating'];
type Tab = WorkbenchTerminalContext['tabs'][number];
type PanelNode = WorkbenchPublishedTab['root'];
type WorkbenchPanelContent = Extract<PanelNode, { readonly kind: 'panel' }>['content'];
type ServerPanelContent = ReturnType<typeof panelContent>;

/** A Tab the window shows, with its Server Panel tree after the Panels a close leaves out. */
interface ShownTab {
	readonly position: number;
	readonly root: WorkbenchPanelNode;
	readonly tab: Tab;
}

const NO_OBSERVED_ENDS: ObservedServerTerminalEnds = new Map();
const NONE_LEAVING: ServerLeavingView = {
	child: () => false,
	content: () => false,
	panel: () => false,
	tab: () => false,
	workspace: () => false,
};

/** What projecting one Tab's tree reads besides the tree. */
interface PanelProjection {
	readonly intl: IntlShape;
	readonly observedEnds: ObservedServerTerminalEnds;
	/** The name of each named browser profile of the Session, by its identity. */
	readonly profileNames: ReadonlyMap<string, string>;
	/** How a terminal of the Tab is named when it shows no title. */
	readonly tabTitle: string;
}

const EVEN_SPLIT_RATIO = 0.5;

/**
 * Projects what the Server published into the shapes the React Workbench's stores hold. Names
 * follow the TUI's: a terminal that shows no title takes the program the Server launched for it,
 * else its Tab's place, both in `intl`'s language. `observedEnds` holds, by Presentation, what this
 * window saw end. What `leaving` names is left out: a Workspace with its Areas of Tabs; a Tab, as
 * the TUI leaves out a Tab whose close is progressing; a Panel, as the Server removes it, its
 * sibling taking the split's place; and one child terminal of a Panel. A Tab left with no Panel
 * leaves too, and so does a group it leaves empty, and an Area of Tabs it leaves with none, as the
 * Server prunes it once the close commits.
 */
export function projectServerSnapshot(
	snapshot: WorkbenchSnapshot,
	intl: IntlShape,
	observedEnds = NO_OBSERVED_ENDS,
	leaving = NONE_LEAVING,
): WorkbenchPublication {
	const { navigation } = snapshot;
	const isLeaving = (workspace: Workspace): boolean => leaving.workspace(workspace.workspaceId);
	const leavingContextIds = new Set(
		navigation.workspaces.filter(isLeaving).flatMap(workspaceTerminalContexts),
	);
	const directories = new Map(
		navigation.directories.map((directory) => [directory.directoryId, directory]),
	);
	const profileNames = new Map(
		(navigation.browserProfiles ?? []).map(({ name, profileId }) => [profileId, name] as const),
	);
	const workspaces = inDisplayOrder(
		navigation.workspaces.filter((workspace) => !isLeaving(workspace)),
		navigation.workspaceOrder,
		(workspace) => workspace.workspaceId,
	);
	const terminalContexts = snapshot.terminalContexts
		.filter((context) => !leavingContextIds.has(context.terminalContextId))
		.map((context) =>
			projectTerminalContext(context, { intl, observedEnds, profileNames }, leaving),
		);
	const emptiedAreas = new Set(
		terminalContexts
			.filter((context) => context.tabs.length === 0 && context.withheldTabIds.length > 0)
			.map((context) => context.terminalContextId),
	);
	return {
		projects: inDisplayOrder(
			navigation.projects,
			navigation.projectOrder,
			(project) => project.projectId,
		).map((project) => ({
			folders: projectFolders(project.projectId, workspaces, directories),
			id: project.projectId,
			name: project.label,
		})),
		terminalContexts,
		workspaces: workspaces.map((workspace) => {
			const layout =
				workspace.layout === undefined
					? undefined
					: shownDockedLayout(projectDockedArea(workspace.layout.root), emptiedAreas);
			const floating = floatingAreaContext(workspace.layout?.floating, emptiedAreas);
			const place = workspacePlace(workspace, directories);
			return {
				directory: projectWorkspaceDirectory(workspace, directories),
				...(floating === undefined ? {} : { floatingTerminalContextId: floating }),
				id: workspace.workspaceId,
				...(layout === undefined ? {} : { layout }),
				name: workspace.label,
				...(place === undefined ? {} : { place }),
				projectId: workspace.projectId,
				// The first docked Area of Tabs the window shows.
				terminalContextId:
					(layout === undefined ? undefined : listDockedAreaContexts(layout)[0]) ??
					workspace.terminalContextId,
			};
		}),
	};
}

/**
 * A Workspace's docked split tree without the Areas of Tabs whose every Tab a close takes out, each
 * leaving as the Server prunes it, its sibling taking the split's place. The last docked Area of
 * Tabs stays, empty, as on the Server, and where every one would leave, the first one stays.
 */
function shownDockedLayout(
	layout: WorkbenchDockedArea,
	emptied: ReadonlySet<string>,
): WorkbenchDockedArea {
	const docked = listDockedAreaContexts(layout);
	const leaving = new Set(docked.filter((terminalContextId) => emptied.has(terminalContextId)));
	const [first] = docked;
	if (first !== undefined && leaving.size === docked.length) leaving.delete(first);
	return withoutDockedAreas(layout, leaving) ?? layout;
}

/** A docked split tree without the Areas of Tabs in `leaving`; null when nothing else is left. */
function withoutDockedAreas(
	node: WorkbenchDockedArea,
	leaving: ReadonlySet<string>,
): WorkbenchDockedArea | null {
	switch (node.kind) {
		case 'tabs':
			return leaving.has(node.terminalContextId) ? null : node;
		case 'file-bar':
			return node;
		case 'split': {
			const first = withoutDockedAreas(node.first, leaving);
			const second = withoutDockedAreas(node.second, leaving);
			return first === null || second === null ? (first ?? second) : { ...node, first, second };
		}
	}
}

/**
 * The Area of Tabs of a Workspace's floating window, which the Server keeps to one; absent while its
 * every Tab leaves in a close.
 */
function floatingAreaContext(
	floating: FloatingAreas,
	emptied: ReadonlySet<string>,
): string | undefined {
	for (const area of floating ?? []) {
		if (area.kind === 'tabs' && !emptied.has(area.terminalContextId)) return area.terminalContextId;
	}
	return undefined;
}

/** A Workspace's split tree, whose splits share their space evenly where they name no ratio. */
function projectDockedArea(node: AreaNode): WorkbenchDockedArea {
	switch (node.kind) {
		case 'tabs':
			return { kind: 'tabs', terminalContextId: node.terminalContextId };
		case 'file-bar':
			return { kind: 'file-bar' };
		case 'split':
			return {
				first: projectDockedArea(node.children[0].node),
				kind: 'split',
				orientation: node.orientation,
				ratio: node.ratio ?? 0.5,
				second: projectDockedArea(node.children[1].node),
				splitId: node.splitId,
			};
	}
}

/**
 * Where a Workspace stands: its first terminal's directory while that differs from its primary
 * Directory, else that one, on the machine whose folder it is.
 */
function workspacePlace(
	{ primaryDirectoryId, terminalDirectory }: Workspace,
	directories: ReadonlyMap<string, Directory>,
): WorkbenchPublication['workspaces'][number]['place'] {
	const primary = primaryDirectoryId === null ? undefined : directories.get(primaryDirectoryId);
	if (primary === undefined) return undefined;
	const path = terminalDirectory ?? primary.path;
	return primary.machine === undefined ? { path } : { machine: primary.machine, path };
}

/**
 * A Project's folders: where each member Workspace stands, in display order, each directory
 * spelling once on each machine, since a folder is a place on one machine. Mirrors
 * `Navigation::project_folders` in the Rust Workbench protocol.
 */
function projectFolders(
	projectId: string,
	workspaces: readonly Workspace[],
	directories: ReadonlyMap<string, Directory>,
): WorkbenchPublication['projects'][number]['folders'] {
	const folders: WorkbenchPublication['projects'][number]['folders'][number][] = [];
	for (const workspace of workspaces) {
		if (workspace.projectId !== projectId) continue;
		const place = workspacePlace(workspace, directories);
		if (
			place !== undefined &&
			!folders.some(
				(folder) =>
					folder.machine === place.machine && sameDirectorySpelling(folder.path, place.path),
			)
		) {
			folders.push({ ...place, workspaceId: workspace.workspaceId });
		}
	}
	return folders;
}

function projectWorkspaceDirectory(
	workspace: Workspace,
	directories: ReadonlyMap<string, Directory>,
): WorkbenchPublication['workspaces'][number]['directory'] {
	if (workspace.primaryDirectoryId === null) return null;
	const directory = directories.get(workspace.primaryDirectoryId);
	if (directory === undefined) {
		throw new Error(`Workspace ${workspace.workspaceId} names a missing directory.`);
	}
	return { id: directory.directoryId, path: directory.path };
}

function projectTerminalContext(
	context: WorkbenchTerminalContext,
	{ intl, observedEnds, profileNames }: Omit<PanelProjection, 'tabTitle'>,
	leaving: ServerLeavingView,
): WorkbenchPublishedTerminalContext {
	const { terminalContextId } = context;
	// A Tab keeps its place among all the Server holds, so no other Tab is renumbered while it leaves.
	const shownTabs = context.tabs.flatMap((tab, position): ShownTab[] => {
		if (leaving.tab(terminalContextId, tab.tabId)) return [];
		const root = withholdPanels(tab.root, (panel) =>
			leaving.panel(terminalContextId, tab.tabId, panel.panelId),
		);
		return root === null
			? []
			: [
					{
						position,
						root: withholdMembers(root, {
							child: (panelId, presentationId) =>
								leaving.child(terminalContextId, tab.tabId, panelId, presentationId),
							content: (panelId, contentId) =>
								leaving.content(terminalContextId, tab.tabId, panelId, contentId),
						}),
						tab,
					},
				];
	});
	const shownTabIds = new Set(shownTabs.map(({ tab }) => tab.tabId));
	const withheldTabIds = context.tabs
		.filter((tab) => !shownTabIds.has(tab.tabId))
		.map((tab) => tab.tabId);
	const shownGroups = new Set(shownTabs.map(({ tab }) => tab.groupId));
	const heldGroups = new Set(context.tabs.map((tab) => tab.groupId));
	return {
		// A projected context holds names in one language, the ends this window saw, the names of the
		// browser profiles its pages use, and the Tabs and Panels it shows, so another language,
		// another end, a renamed profile or a leaving member replaces it.
		fingerprint: JSON.stringify([
			intl.locale,
			context,
			[...profileNames],
			context.tabs.flatMap((tab) =>
				presentationsOf(tab.root).map((presentation) =>
					observedServerTerminalEnd(presentation, observedEnds),
				),
			),
			shownTabs.map(({ root, tab }) => [tab.tabId, shownPanelsOf(root)]),
		]),
		groups: context.groups
			.filter((group) => shownGroups.has(group.groupId) || !heldGroups.has(group.groupId))
			.map((group) => ({
				color: group.color,
				id: group.groupId,
				title: group.label,
			})),
		tabs: shownTabs.map(({ position, root, tab }) => {
			const tabTitle = tabPositionTitle(position, intl);
			return {
				customTitle: customTabTitle(tab),
				group: tab.groupId,
				id: tab.tabId,
				pinned: tab.pinned,
				root: projectPanelNode(root, { intl, observedEnds, profileNames, tabTitle }),
				title: tab.automaticLabel === true ? tabTitle : tab.label,
			};
		}),
		terminalContextId: context.terminalContextId,
		withheldTabIds,
	};
}

/**
 * The Server's Panel tree without the Panels a close leaves out, each removed as the Server removes
 * it: its parent Split gives way to the sibling subtree. Null when every Panel of the tree is left out.
 */
function withholdPanels(
	node: WorkbenchPanelNode,
	isWithheld: (panel: Extract<WorkbenchPanelNode, { readonly kind: 'panel' }>) => boolean,
): WorkbenchPanelNode | null {
	if (node.kind === 'panel') return isWithheld(node) ? null : node;
	const [first, second] = node.children;
	const shownFirst = withholdPanels(first.node, isWithheld);
	const shownSecond = withholdPanels(second.node, isWithheld);
	if (shownFirst === null) return shownSecond;
	if (shownSecond === null) return shownFirst;
	if (shownFirst === first.node && shownSecond === second.node) return node;
	return {
		...node,
		children: [
			{ ...first, node: shownFirst },
			{ ...second, node: shownSecond },
		],
	};
}

/** Which contents and child terminals of a Tab's Panels a close leaves out. */
interface WithheldMembers {
	readonly child: (panelId: string, presentationId: string) => boolean;
	readonly content: (panelId: string, contentId: string) => boolean;
}

/**
 * The Server's Panel tree without the child terminals a close leaves out. A Panel keeps its one
 * content, which leaves only with the Panel.
 */
function withholdMembers(node: WorkbenchPanelNode, withheld: WithheldMembers): WorkbenchPanelNode {
	if (node.kind === 'panel') {
		const shown = <
			Terminal extends { readonly childPresentations: readonly WorkbenchPresentation[] },
		>(
			terminal: Terminal,
		): Terminal => {
			const childPresentations = terminal.childPresentations.filter(
				(child) => !withheld.child(node.panelId, child.presentationId),
			);
			return childPresentations.length === terminal.childPresentations.length
				? terminal
				: { ...terminal, childPresentations };
		};
		return 'content' in node ? node : shown(node);
	}
	const [first, second] = node.children;
	const shownFirst = withholdMembers(first.node, withheld);
	const shownSecond = withholdMembers(second.node, withheld);
	if (shownFirst === first.node && shownSecond === second.node) return node;
	return {
		...node,
		children: [
			{ ...first, node: shownFirst },
			{ ...second, node: shownSecond },
		],
	};
}

/**
 * The Panels a Tab's tree shows with the contents and child terminals each shows, so a context's
 * fingerprint changes as its Panels, their contents or their children leave or return.
 */
function shownPanelsOf(
	node: WorkbenchPanelNode,
): readonly (readonly [string, readonly string[], readonly string[]])[] {
	return node.kind === 'panel'
		? [
				[
					node.panelId,
					[workbenchContentId(panelContent(node))],
					panelTerminals(node).flatMap((terminal) =>
						terminal.childPresentations.map((child) => child.presentationId),
					),
				],
			]
		: node.children.flatMap((slot) => shownPanelsOf(slot.node));
}

/** Each Client numbers a Tab by its current place, so moving or closing a Tab renumbers others. */
function tabPositionTitle(position: number, intl: IntlShape): string {
	return intl.formatMessage(workbenchTabMessages.positionTitle, { position: `${position + 1}` });
}

/** A Tab without a chosen name follows its focused terminal, so a blank label chooses nothing. */
function customTabTitle(tab: Tab): string | null {
	if (tab.automaticLabel === true) return null;
	const title = tab.label.trim();
	return title.length === 0 ? null : title;
}

function projectPanelNode(node: WorkbenchPanelNode, projection: PanelProjection): PanelNode {
	if (node.kind === 'panel') {
		return {
			content: projectPanelContent(panelContent(node), projection),
			id: node.panelId,
			kind: 'panel',
		};
	}
	const [first, second] = node.children;
	const firstWeight = (node.ratio ?? EVEN_SPLIT_RATIO) * 100;
	return {
		children: [
			{ id: first.slotId, node: projectPanelNode(first.node, projection), weight: firstWeight },
			{
				id: second.slotId,
				node: projectPanelNode(second.node, projection),
				weight: 100 - firstWeight,
			},
		],
		id: node.splitId,
		kind: 'split',
		orientation: node.orientation,
	};
}

function projectPanelContent(
	content: ServerPanelContent,
	projection: PanelProjection,
): WorkbenchPanelContent {
	switch (content.kind) {
		case 'terminal':
			return {
				activeChildPresentationId: null,
				childPresentations: content.childPresentations.map((presentation) =>
					projectPresentation(presentation, projection),
				),
				kind: 'terminal',
				primaryPresentation: projectPresentation(content.primaryPresentation, projection),
			};
		case 'file':
			return {
				contentId: content.contentId,
				editor: content.editor ?? null,
				kind: 'file',
				label: content.label,
				machine: content.machine,
				path: content.path ?? null,
			};
		case 'web': {
			const { profile } = content;
			const url = content.url ?? content.fileUrl ?? null;
			return {
				contentId: content.contentId,
				kind: 'web',
				machine: content.machine,
				profile:
					profile.kind === 'named'
						? {
								kind: 'named',
								// The Server's catalog holds every named profile a page uses.
								name: projection.profileNames.get(profile.profileId) ?? '',
								profileId: profile.profileId,
							}
						: profile,
				title:
					content.title === '' && url === null
						? projection.intl.formatMessage(webPageMessages.newWebPageTitle)
						: content.title,
				url,
			};
		}
		case 'processes':
			return {
				contentId: content.contentId,
				kind: 'processes',
				title: projection.intl.formatMessage(processesPageMessages.title),
				view: content.view,
			};
		case 'usage':
			return {
				contentId: content.contentId,
				kind: 'usage',
				title: projection.intl.formatMessage(usagePageMessages.title),
			};
	}
}

/**
 * The program comes from the Server's launch of the current binding, else from its failed launch;
 * the Server's raw label is not a name a person chose, so it names only an Agent row. A draft, and
 * then the Agent its start runs, name the Presentation a new conversation, and the title of the
 * conversation its Agent holds names it ahead of them.
 */
function projectPresentation(
	presentation: WorkbenchPresentation,
	{ intl, observedEnds, tabTitle }: PanelProjection,
): WorkbenchTerminalPresentation {
	const launched = presentation.launchProgram ?? presentation.launchFailure?.executable ?? null;
	const { agentDraft } = presentation;
	return {
		...(agentDraft === undefined ? {} : { agentDraft }),
		...(presentation.conversationTitle === undefined
			? {}
			: { conversationTitle: presentation.conversationTitle }),
		...(agentDraft === undefined && presentation.newConversation === undefined
			? {}
			: {
					newConversationTitle: intl.formatMessage(workbenchTabMessages.newConversationTitle),
				}),
		creationLabel: presentation.label,
		currentCwd: null,
		...(presentation.customLabel === null ? {} : { customTitle: presentation.customLabel }),
		lifecycle: projectTerminalLifecycle(presentation, observedEnds),
		naturalTitle: null,
		presentationId: presentation.presentationId,
		title: (launched === null ? null : nameServerTerminalProgram(launched, intl)) ?? tabTitle,
	};
}

/**
 * A launched terminal runs until this window sees the Host settle that same binding, and then keeps
 * its end and its output, as the Server keeps the Presentation until a person closes it. A failed
 * launch keeps its binding, yet every Client leaves it unattached, and a member with no binding
 * never launches by itself, since the Server binds one only when a command or a restore starts its
 * terminal. Neither is `running` or `failed`, which a surface would try to attach to. Nothing
 * retries either: a person creates another terminal or closes this one.
 */
function projectTerminalLifecycle(
	presentation: WorkbenchPresentation,
	observedEnds: ObservedServerTerminalEnds,
): TerminalPresentationLifecycle {
	// A restore's hold, for an unavailable directory or a terminal that had ended before the
	// restart, has no binding, so it shows as unbound and held.
	if (presentation.launchFailure?.reason === 'terminal-create-failed') {
		return { failure: { code: presentation.launchFailure.reason }, kind: 'launch-failed' };
	}
	if (presentation.binding === null) {
		const { launchFailure } = presentation;
		return {
			...(launchFailure?.agentResume === true ? { agentWaits: true } : {}),
			held: launchFailure !== undefined,
			kind: 'unbound',
		};
	}
	return observedServerTerminalEnd(presentation, observedEnds) ?? { kind: 'running' };
}

function presentationsOf(node: WorkbenchPanelNode): readonly WorkbenchPresentation[] {
	return node.kind === 'panel'
		? panelPresentations(node)
		: node.children.flatMap((slot) => presentationsOf(slot.node));
}
