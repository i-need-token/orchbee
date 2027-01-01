import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	gitGraphMessages,
	useOrchbeeIntl,
	webPageMessages,
	workbenchTabMessages,
} from '@orchbee/i18n';
import type { TabStripNewTabChoice, TabStripNewTabSection } from '@orchbee/tab-strip';
import type {
	UserLaunchProfile,
	WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import { AgentProviderMark } from '../../agent-provider-mark';
import { projectWorkbenchAgentLaunchChoices } from '../components/workbench-agent-start-dialog/model/projectWorkbenchAgentLaunchChoices';
import type {
	WorkbenchChildTerminalCreation,
	WorkbenchChildTerminalCreationSource,
} from '../types/workbench-child-terminal-creation';
import type { WorkbenchActionMenuCatalog } from '../types/workbench-action-menu';
import type {
	WorkbenchAgentCatalogSnapshot,
	WorkbenchAgentConversationStart,
	WorkbenchAgentsOn,
} from '../types/workbench-agent-start';
import type { WorkbenchLaunchProfiles } from '../types/workbench-authority';
import { THIS_COMPUTER } from '../utils/agent-catalogs';
import { newTabCatalog } from '../utils/new-tab-menu';
import { subscribeToNothing } from '../utils/subscribeToNothing';

interface WorkbenchNewTabChoices {
	/**
	 * How a Panel's new child terminal starts, as the bottom bar's + ⌄ and the New child terminal rows
	 * of the Panel menu and the terminal's right-click menu offer it; absent where the New Tab button
	 * offers no menu.
	 */
	readonly childTerminalCreation: (panelId: string) => WorkbenchChildTerminalCreation | undefined;
	/**
	 * Opens an earlier conversation of an Agent in a new Tab beside the one it is asked for in, for one
	 * of the machine new Tabs run on; absent while the Session starts no Agent there.
	 */
	readonly conversationStart: WorkbenchAgentConversationStart | undefined;
	/**
	 * The Agents a terminal of a Panel can start while it already runs, each starting in it, as the
	 * Start Agent in this terminal rows of the Panel menu and the terminal's right-click menu list
	 * them. Absent where the Session starts no Agent in a running terminal, starts none now, or found
	 * none installed on the terminal's machine.
	 */
	readonly terminalAgentStart: (
		panelId: string,
		presentationId: string,
	) => WorkbenchActionMenuCatalog | undefined;
	/**
	 * The New Tab menu of an Area of Tabs, whose choices start their Tab there. It ends with New File
	 * and Git Graph where the row can hold them.
	 */
	readonly newTabSections: (
		terminalContextId: string,
		newFile: WorkbenchRowViewChoice | undefined,
		gitGraph: WorkbenchRowViewChoice | undefined,
	) => readonly TabStripNewTabSection[] | undefined;
}

/**
 * How long ago a lookup may have ended for a Panel's menu to leave it at that as it opens. One runs the
 * person's login shell, and most of those menus open for something else, as to copy or paste.
 */
const RECENT_LOOKUP_MS = 60_000;

/**
 * A view a New Tab menu starts in the row of the Area it stands in: New File's file without a name,
 * and Git Graph's graph of the repository whose files the File Bar shows.
 */
type WorkbenchRowViewChoice = (terminalContextId: string) => void;

/**
 * The machine a new terminal runs on, `local` for this computer. Another one starts its System shell
 * and its Agents: the saved profiles name programs of this computer.
 */
export interface WorkbenchNewTerminalMachines {
	/** For a new child terminal of the Panel. */
	readonly child: (panelId: string) => string;
	/** For a new Tab of the current Workspace. */
	readonly tab: string;
}

interface UseWorkbenchNewTabChoicesOptions {
	readonly childTerminalActions: boolean;
	readonly agentsOn: WorkbenchAgentsOn;
	/**
	 * Creates a child terminal of a Panel, as `workbench.panel.child-terminal.create` does: with the
	 * default launch profile, or with the profile or Agent chosen.
	 */
	readonly createChildTerminal: (
		panelId: string,
		launch:
			| { readonly profile: UserLaunchProfile }
			| { readonly agentStart: WorkbenchAgentStartProvider }
			| null,
		source: WorkbenchChildTerminalCreationSource,
	) => void;
	/** Starts a Tab at the end of the Area of Tabs, with the profile or else the default one. */
	readonly createTabIn: (terminalContextId: string, profile: UserLaunchProfile | null) => void;
	/** Opens New Web Page in a new Tab at the end of the Area of Tabs, where this window opens pages. */
	readonly createWebPageIn: ((terminalContextId: string) => void) | undefined;
	readonly machines: WorkbenchNewTerminalMachines;
	readonly inWorkspace: boolean;
	readonly launchProfiles: WorkbenchLaunchProfiles | undefined;
	/** Asks for a new lookup of the Agents installed on a machine. */
	readonly lookForAgentsOn: (machine: string) => void;
	/** Runs `workbench.agent.start-provider` with the new-Tab place in the Area of Tabs. */
	readonly startAgentIn: (
		terminalContextId: string,
		providerId: WorkbenchAgentStartProvider,
	) => void;
	/**
	 * Runs `workbench.agent.start-in-terminal` for a terminal that already runs; absent where the
	 * Session starts no Agent in a running terminal.
	 */
	readonly startAgentInTerminal:
		| ((presentationId: string, providerId: WorkbenchAgentStartProvider) => void)
		| undefined;
	/** Runs `workbench.agent.start-provider` in a new Tab that goes to the earlier conversation. */
	readonly startConversation: WorkbenchAgentConversationStart;
}

/**
 * The New Tab button's menu, by the kind of Tab it starts: every saved launch profile, the default
 * first and marked Default, then, while the Session can start an Agent, every installed Agent by
 * product name under an Agents heading, the Recent then Installed rows of Start Agent; more than a few
 * stand behind one Agents row instead, whose submenu searches them. A profile starts one Tab with it
 * and never changes the default; an Agent starts in a new Tab without a question. Where this window
 * opens pages, New Web Page follows in a section of its own, which goes on with New File where the
 * window has file views and ends with Git Graph where the Session draws graphs. Without a Workspace
 * there is nowhere to put that Tab, so the button offers no menu. Where the new terminal runs on
 * another machine than this computer, that machine's System shell and its Agents take the place of the
 * profiles and Agents here.
 */
export function useWorkbenchNewTabChoices({
	agentsOn,
	childTerminalActions,
	createChildTerminal,
	createTabIn,
	createWebPageIn,
	machines,
	inWorkspace,
	launchProfiles,
	lookForAgentsOn,
	startAgentIn,
	startAgentInTerminal,
	startConversation,
}: UseWorkbenchNewTabChoicesOptions): WorkbenchNewTabChoices {
	const intl = useOrchbeeIntl();
	const markPrefix = React.useId();
	const readProfiles = () => launchProfiles?.getSnapshot();
	const profileCatalog = React.useSyncExternalStore(
		launchProfiles?.subscribe ?? subscribeToNothing,
		readProfiles,
		readProfiles,
	);
	const tabMachine = machines.tab;
	const tabAgents = agentsOn(tabMachine) ?? null;
	const askedAt = React.useRef(new Map<string, number>());
	const lookForAgents = useMemoizedFn((machine: string) => {
		askedAt.current.set(machine, Date.now());
		lookForAgentsOn(machine);
	});
	const lookedRecently = useMemoizedFn((machine: string) => {
		const now = Date.now();
		const recent = (at: number | null = null) =>
			at !== null && at <= now && now - at < RECENT_LOOKUP_MS;
		// A lookup that failed leaves no time of its own, and another machine's clock may be off.
		return recent(askedAt.current.get(machine)) || recent(agentsOn(machine)?.lookup.checkedAt);
	});
	const createIn = useMemoizedFn(createTabIn);
	const startIn = useMemoizedFn(startAgentIn);
	const openPageIn = useMemoizedFn((terminalContextId: string) =>
		createWebPageIn?.(terminalContextId),
	);
	const pagesOpen = createWebPageIn !== undefined;
	// A new identity whenever the Agents or launch profiles change, so the rows draw their menu again.
	const newTabSections = React.useMemo(() => {
		const known = new Map<
			string,
			{
				readonly gitGraph: WorkbenchRowViewChoice | undefined;
				readonly newFile: WorkbenchRowViewChoice | undefined;
				readonly sections: readonly TabStripNewTabSection[] | undefined;
			}
		>();
		return (
			terminalContextId: string,
			newFile: WorkbenchRowViewChoice | undefined,
			gitGraph: WorkbenchRowViewChoice | undefined,
		) => {
			const kept = known.get(terminalContextId);
			if (kept !== undefined && kept.newFile === newFile && kept.gitGraph === gitGraph) {
				return kept.sections;
			}
			const sections = buildNewTabSections(
				{
					agents: tabAgents,
					elsewhere: tabMachine !== THIS_COMPUTER,
					inWorkspace,
					intl,
					markPrefix,
					profileCatalog,
				},
				{
					chooseAgent: (providerId) => startIn(terminalContextId, providerId),
					chooseDefault: () => createIn(terminalContextId, null),
					chooseProfile: (profile) => createIn(terminalContextId, profile),
					lookForAgents: () => lookForAgents(tabMachine),
				},
			);
			const all = withOtherChoices(sections, [
				...(pagesOpen ? [webPageChoice(intl, () => openPageIn(terminalContextId))] : []),
				...(newFile === undefined ? [] : [newFileChoice(intl, () => newFile(terminalContextId))]),
				...(gitGraph === undefined
					? []
					: [gitGraphChoice(intl, () => gitGraph(terminalContextId))]),
			]);
			known.set(terminalContextId, { gitGraph, newFile, sections: all });
			return all;
		};
	}, [
		createIn,
		inWorkspace,
		intl,
		lookForAgents,
		markPrefix,
		openPageIn,
		pagesOpen,
		profileCatalog,
		startIn,
		tabAgents,
		tabMachine,
	]);
	const createChild = useMemoizedFn(createChildTerminal);
	// A new identity whenever the Agents or launch profiles change, so the memoized Panels that offer
	// these choices draw them again.
	const childTerminalCreation = React.useMemo(
		() =>
			(panelId: string): WorkbenchChildTerminalCreation | undefined => {
				const machine = machines.child(panelId);
				const agents = agentsOn(machine);
				const sections = buildNewTabSections(
					{
						agents: childTerminalActions ? (agents ?? null) : null,
						elsewhere: machine !== THIS_COMPUTER,
						inWorkspace,
						intl,
						markPrefix,
						profileCatalog,
					},
					{
						chooseAgent: (agentStart) => createChild(panelId, { agentStart }, 'menu'),
						chooseDefault: () => createChild(panelId, null, 'menu'),
						chooseProfile: (profile) => createChild(panelId, { profile }, 'menu'),
						lookForAgents: () => lookForAgents(machine),
					},
				);
				if (sections === undefined) return undefined;
				const create = (source: WorkbenchChildTerminalCreationSource) =>
					createChild(panelId, null, source);
				// The Panel's menus list the Agents its running terminal can start too.
				const lookAgain = (opened: 'list' | 'panel-menu') => {
					if (agents?.startable !== true) return;
					if (opened === 'list' || !lookedRecently(machine)) lookForAgents(machine);
				};
				// One choice is what the + already starts.
				if (sections.reduce((count, section) => count + section.choices.length, 0) < 2) {
					return { catalog: undefined, create, lookForAgents: lookAgain };
				}
				return { catalog: newTabCatalog(sections, intl), create, lookForAgents: lookAgain };
			},
		[
			agentsOn,
			childTerminalActions,
			createChild,
			inWorkspace,
			intl,
			lookedRecently,
			lookForAgents,
			machines,
			markPrefix,
			profileCatalog,
		],
	);
	const startInTerminal = useMemoizedFn(
		(presentationId: string, providerId: WorkbenchAgentStartProvider) =>
			startAgentInTerminal?.(presentationId, providerId),
	);
	const startsInTerminals = startAgentInTerminal !== undefined;
	// A new identity whenever the Agents change, so the memoized Panels that list them draw them again.
	const terminalAgentStart = React.useMemo(
		() =>
			(panelId: string, presentationId: string): WorkbenchActionMenuCatalog | undefined => {
				// A Panel's terminals run where its main terminal runs.
				const agents = agentsOn(machines.child(panelId));
				if (!startsInTerminals || agents?.startable !== true) return undefined;
				const choices = agentChoices(agents, markPrefix, (providerId) =>
					startInTerminal(presentationId, providerId),
				);
				// As the New Tab menu leaves its Agents out while none is installed.
				return choices.length === 0 ? undefined : newTabCatalog([{ choices, id: 'agents' }], intl);
			},
		[agentsOn, intl, machines, markPrefix, startInTerminal, startsInTerminals],
	);
	const startsConversations = tabAgents?.startable === true && inWorkspace;
	const conversationStart = startsConversations ? startConversation : undefined;
	return React.useMemo(
		() => ({ childTerminalCreation, conversationStart, newTabSections, terminalAgentStart }),
		[childTerminalCreation, conversationStart, newTabSections, terminalAgentStart],
	);
}

function webPageChoice(
	intl: ReturnType<typeof useOrchbeeIntl>,
	select: () => void,
): TabStripNewTabChoice {
	return {
		icon: 'globe',
		id: 'web-page',
		label: intl.formatMessage(webPageMessages.newWebPage),
		select,
	};
}

/** New File, which stands in the row its menu is in, so the row names no place for it. */
function newFileChoice(
	intl: ReturnType<typeof useOrchbeeIntl>,
	select: () => void,
): TabStripNewTabChoice {
	return {
		icon: 'new-file',
		id: 'new-file',
		label: intl.formatMessage(workbenchTabMessages.newTabFile),
		select,
	};
}

/** Git Graph, which stands in the row its menu is in, as New File does, and so names no place. */
function gitGraphChoice(
	intl: ReturnType<typeof useOrchbeeIntl>,
	select: () => void,
): TabStripNewTabChoice {
	return {
		icon: 'git-graph',
		id: 'git-graph',
		label: intl.formatMessage(gitGraphMessages.title),
		select,
	};
}

/** The menu's terminals, then what else a Tab can hold in a section of its own. */
function withOtherChoices(
	sections: readonly TabStripNewTabSection[] | undefined,
	choices: readonly TabStripNewTabChoice[],
): readonly TabStripNewTabSection[] | undefined {
	if (sections === undefined || choices.length === 0) return sections;
	return [...sections, { choices, id: 'pages' }];
}

interface NewTabChoiceSources {
	/** Those of the machine the new terminal runs on; null until they are known. */
	readonly agents: WorkbenchAgentCatalogSnapshot | null;
	/** The new terminal runs on another machine than this computer. */
	readonly elsewhere: boolean;
	readonly inWorkspace: boolean;
	readonly intl: ReturnType<typeof useOrchbeeIntl>;
	readonly markPrefix: string;
	readonly profileCatalog: ReturnType<WorkbenchLaunchProfiles['getSnapshot']> | undefined;
}

interface NewTabChoiceStarts {
	readonly chooseAgent: (providerId: WorkbenchAgentStartProvider) => void;
	/** Starts the default launch profile, which another machine starts as its own System shell. */
	readonly chooseDefault: () => void;
	readonly chooseProfile: (profile: UserLaunchProfile) => void;
	/** Asks for a new lookup of installed Agents, as a menu that lists them opens. */
	readonly lookForAgents: () => void;
}

/** The most Agents the New Tab menu lists itself; more stand in a submenu of their own. */
const MAXIMUM_LISTED_AGENTS = 5;

/**
 * The New Tab menu's sections, each choice starting what one of `starts` starts. On another machine
 * the only profile is that machine's System shell, its default there.
 */
function buildNewTabSections(
	{ agents, elsewhere, inWorkspace, intl, markPrefix, profileCatalog }: NewTabChoiceSources,
	{ chooseAgent, chooseDefault, chooseProfile, lookForAgents }: NewTabChoiceStarts,
): TabStripNewTabSection[] | undefined {
	if (profileCatalog === undefined || !inWorkspace) return undefined;
	const { defaultProfileId, profiles } = profileCatalog;
	const systemShell: TabStripNewTabChoice = {
		icon: 'terminal',
		id: defaultProfileId,
		label: intl.formatMessage(workbenchTabMessages.newTabProfileSystemShell),
		note: intl.formatMessage(workbenchTabMessages.newTabProfileDefault),
		select: chooseDefault,
	};
	const profileChoices = [
		...profiles.filter((profile) => profile.id === defaultProfileId),
		...profiles.filter((profile) => profile.id !== defaultProfileId),
	].map(
		(profile): TabStripNewTabChoice => ({
			icon: 'terminal',
			id: profile.id,
			// Settings lists an unnamed profile by what it runs, and so does this menu.
			label:
				profile.name ??
				intl.formatMessage(
					profile.command.kind === 'system-shell'
						? workbenchTabMessages.newTabProfileSystemShell
						: workbenchTabMessages.newTabProfileCustomExecutable,
				),
			...(profile.id === defaultProfileId
				? { note: intl.formatMessage(workbenchTabMessages.newTabProfileDefault) }
				: {}),
			select: () => chooseProfile(profile),
		}),
	);
	const sections: TabStripNewTabSection[] = [
		{ choices: elsewhere ? [systemShell] : profileChoices, id: 'profiles' },
	];
	if (agents?.startable !== true) return sections;
	const choices = agentChoices(agents, markPrefix, chooseAgent);
	sections.push({
		choices,
		id: 'agents',
		onMenuOpen: lookForAgents,
		label: intl.formatMessage(workbenchTabMessages.newTabAgentsHeading),
		...(choices.length > MAXIMUM_LISTED_AGENTS ? { submenuIcon: 'agent' } : {}),
	});
	return sections;
}

/**
 * The Agents a menu starts directly, the Recent then the Installed rows of Start Agent, each by its
 * product name and mark, and each starting what `choose` starts.
 */
function agentChoices(
	agents: WorkbenchAgentCatalogSnapshot,
	markPrefix: string,
	choose: (providerId: WorkbenchAgentStartProvider) => void,
): TabStripNewTabChoice[] {
	const productNames = new Map(
		agents.agents.map((entry) => [entry.providerId, entry.productName] as const),
	);
	return projectWorkbenchAgentLaunchChoices(agents).map(
		(providerId): TabStripNewTabChoice => ({
			icon: 'agent',
			id: `agent:${providerId}`,
			label: productNames.get(providerId) ?? providerId,
			leadingMark: (
				<AgentProviderMark gradientPrefix={`${markPrefix}-${providerId}`} providerId={providerId} />
			),
			select: () => choose(providerId),
		}),
	);
}
