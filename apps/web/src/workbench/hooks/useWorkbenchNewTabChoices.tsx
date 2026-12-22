import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileOverlayMessages,
	useOrchbeeIntl,
	webPageMessages,
	workbenchMessages,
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
import type { WorkbenchAgentCatalogSource } from '../types/workbench-agent-start';
import type { WorkbenchLaunchProfiles } from '../types/workbench-authority';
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
	 * The New Tab menu of a row whose Tabs start in the Area the keys act on, as every docked row's do,
	 * then New File where `newFile` opens one, which names the floating window as the place it opens in.
	 */
	readonly newTabSections: (
		newFile: (() => void) | undefined,
	) => readonly TabStripNewTabSection[] | undefined;
	/**
	 * The New Tab menu of an Area of Tabs other than the one the keys act on, such as the floating
	 * window's, whose choices start their Tab there, then New File where `newFile` opens one.
	 */
	readonly newTabSectionsIn: (
		terminalContextId: string,
		newFile: (() => void) | undefined,
	) => readonly TabStripNewTabSection[] | undefined;
}

/**
 * Where a new terminal runs on another machine than this computer, which starts only that machine's
 * System shell: the saved profiles and Agents name programs of this computer.
 */
export interface WorkbenchNewTerminalsElsewhere {
	/** Whether a new child terminal of the Panel runs elsewhere. */
	readonly child: (panelId: string) => boolean;
	/** Whether a new Tab of the current Workspace runs elsewhere. */
	readonly tab: boolean;
}

interface UseWorkbenchNewTabChoicesOptions {
	readonly childTerminalActions: boolean;
	/** Absent where no Server publishes the Session's Agent catalog. */
	readonly agentCatalog: WorkbenchAgentCatalogSource | undefined;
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
	/** Creates a Tab with the default launch profile, as the New Tab button does. */
	readonly createDefaultTab: () => void;
	readonly createTab: (profile: UserLaunchProfile) => void;
	/** Starts a Tab at the end of the Area of Tabs, with the profile or else the default one. */
	readonly createTabIn: (terminalContextId: string, profile: UserLaunchProfile | null) => void;
	/** Opens New Web Page in a new Tab; absent where this window opens no pages. */
	readonly createWebPage: (() => void) | undefined;
	/** Opens New Web Page in a new Tab at the end of the Area of Tabs, where this window opens pages. */
	readonly createWebPageIn: ((terminalContextId: string) => void) | undefined;
	readonly elsewhere: WorkbenchNewTerminalsElsewhere;
	readonly inWorkspace: boolean;
	readonly launchProfiles: WorkbenchLaunchProfiles | undefined;
	/** Runs `workbench.agent.start-provider` with the new-Tab place. */
	readonly startAgentInNewTab: (providerId: WorkbenchAgentStartProvider) => void;
	/** Runs `workbench.agent.start-provider` with the new-Tab place in the Area of Tabs. */
	readonly startAgentIn: (
		terminalContextId: string,
		providerId: WorkbenchAgentStartProvider,
	) => void;
}

/**
 * The New Tab button's menu, by the kind of Tab it starts: every saved launch profile, the default
 * first and marked Default, then, while the Session can start an Agent, an Agents row whose submenu
 * searches every installed Agent by product name, the Recent then Installed rows of Start Agent. A
 * profile starts one Tab with it and never changes the default; an Agent starts in a new Tab without
 * a question. Where this window opens pages, New Web Page follows in a section of its own, which ends
 * with New File where the window has file views. Without a Workspace there is nowhere to put that Tab,
 * so the button offers no menu. Where the new terminal runs on another machine than this computer, the
 * list holds only that machine's System shell.
 */
export function useWorkbenchNewTabChoices({
	agentCatalog,
	childTerminalActions,
	createChildTerminal,
	createDefaultTab,
	createTab,
	createTabIn,
	createWebPage,
	createWebPageIn,
	elsewhere,
	inWorkspace,
	launchProfiles,
	startAgentIn,
	startAgentInNewTab,
}: UseWorkbenchNewTabChoicesOptions): WorkbenchNewTabChoices {
	const intl = useOrchbeeIntl();
	const markPrefix = React.useId();
	const readProfiles = () => launchProfiles?.getSnapshot();
	const profileCatalog = React.useSyncExternalStore(
		launchProfiles?.subscribe ?? subscribeToNothing,
		readProfiles,
		readProfiles,
	);
	const readAgents = () => agentCatalog?.getSnapshot() ?? null;
	const agents = React.useSyncExternalStore(
		agentCatalog?.subscribe ?? subscribeToNothing,
		readAgents,
		readAgents,
	);
	const newTabSections = React.useMemo(() => {
		const sections = buildNewTabSections(
			{ agents, elsewhere: elsewhere.tab, inWorkspace, intl, markPrefix, profileCatalog },
			{
				chooseAgent: startAgentInNewTab,
				chooseDefault: createDefaultTab,
				chooseProfile: createTab,
			},
		);
		const pages = createWebPage === undefined ? [] : [webPageChoice(intl, createWebPage)];
		const place = intl.formatMessage(workbenchMessages.floatingWindowLabel);
		const known = new Map<(() => void) | undefined, readonly TabStripNewTabSection[] | undefined>();
		return (newFile: (() => void) | undefined) => {
			if (!known.has(newFile)) {
				const files = newFile === undefined ? [] : [newFileChoice(intl, newFile, place)];
				known.set(newFile, withOtherChoices(sections, [...pages, ...files]));
			}
			return known.get(newFile);
		};
	}, [
		agents,
		createDefaultTab,
		createTab,
		createWebPage,
		elsewhere.tab,
		inWorkspace,
		intl,
		markPrefix,
		profileCatalog,
		startAgentInNewTab,
	]);
	const createIn = useMemoizedFn(createTabIn);
	const startIn = useMemoizedFn(startAgentIn);
	const openPageIn = useMemoizedFn((terminalContextId: string) =>
		createWebPageIn?.(terminalContextId),
	);
	const pagesOpen = createWebPageIn !== undefined;
	// A new identity whenever the Agents or launch profiles change, as the docked rows' menu has.
	const newTabSectionsIn = React.useMemo(() => {
		const known = new Map<
			string,
			{
				readonly newFile: (() => void) | undefined;
				readonly sections: readonly TabStripNewTabSection[] | undefined;
			}
		>();
		return (terminalContextId: string, newFile: (() => void) | undefined) => {
			const kept = known.get(terminalContextId);
			if (kept !== undefined && kept.newFile === newFile) return kept.sections;
			const sections = buildNewTabSections(
				{ agents, elsewhere: elsewhere.tab, inWorkspace, intl, markPrefix, profileCatalog },
				{
					chooseAgent: (providerId) => startIn(terminalContextId, providerId),
					chooseDefault: () => createIn(terminalContextId, null),
					chooseProfile: (profile) => createIn(terminalContextId, profile),
				},
			);
			const all = withOtherChoices(sections, [
				...(pagesOpen ? [webPageChoice(intl, () => openPageIn(terminalContextId))] : []),
				...(newFile === undefined ? [] : [newFileChoice(intl, newFile)]),
			]);
			known.set(terminalContextId, { newFile, sections: all });
			return all;
		};
	}, [
		agents,
		createIn,
		elsewhere.tab,
		inWorkspace,
		intl,
		markPrefix,
		openPageIn,
		pagesOpen,
		profileCatalog,
		startIn,
	]);
	const createChild = useMemoizedFn(createChildTerminal);
	// A new identity whenever the Agents or launch profiles change, so the memoized Panels that offer
	// these choices draw them again.
	const childTerminalCreation = React.useMemo(
		() =>
			(panelId: string): WorkbenchChildTerminalCreation | undefined => {
				const sections = buildNewTabSections(
					{
						agents: childTerminalActions ? agents : null,
						elsewhere: elsewhere.child(panelId),
						inWorkspace,
						intl,
						markPrefix,
						profileCatalog,
					},
					{
						chooseAgent: (agentStart) => createChild(panelId, { agentStart }, 'menu'),
						chooseDefault: () => createChild(panelId, null, 'menu'),
						chooseProfile: (profile) => createChild(panelId, { profile }, 'menu'),
					},
				);
				if (sections === undefined) return undefined;
				const create = (source: WorkbenchChildTerminalCreationSource) =>
					createChild(panelId, null, source);
				// One choice is what the + already starts.
				if (sections.reduce((count, section) => count + section.choices.length, 0) < 2) {
					return { catalog: undefined, create };
				}
				return { catalog: newTabCatalog(sections, intl), create };
			},
		[
			agents,
			childTerminalActions,
			createChild,
			elsewhere,
			inWorkspace,
			intl,
			markPrefix,
			profileCatalog,
		],
	);
	return React.useMemo(
		() => ({ childTerminalCreation, newTabSections, newTabSectionsIn }),
		[childTerminalCreation, newTabSections, newTabSectionsIn],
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

/** New File, with the place it opens in where that is not where the menu stands. */
function newFileChoice(
	intl: ReturnType<typeof useOrchbeeIntl>,
	select: () => void,
	place?: string,
): TabStripNewTabChoice {
	return {
		icon: 'new-file',
		id: 'new-file',
		label: intl.formatMessage(fileOverlayMessages.newUntitledFile),
		note: place,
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
	readonly agents: ReturnType<WorkbenchAgentCatalogSource['getSnapshot']> | null;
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
}

/**
 * The New Tab menu's sections, each choice starting what one of `starts` starts. On another machine
 * the only choice is that machine's System shell, its default there.
 */
function buildNewTabSections(
	{ agents, elsewhere, inWorkspace, intl, markPrefix, profileCatalog }: NewTabChoiceSources,
	{ chooseAgent, chooseDefault, chooseProfile }: NewTabChoiceStarts,
): TabStripNewTabSection[] | undefined {
	if (profileCatalog === undefined || !inWorkspace) return undefined;
	const { defaultProfileId, profiles } = profileCatalog;
	if (elsewhere) {
		const systemShell: TabStripNewTabChoice = {
			icon: 'terminal',
			id: defaultProfileId,
			label: intl.formatMessage(workbenchTabMessages.newTabProfileSystemShell),
			note: intl.formatMessage(workbenchTabMessages.newTabProfileDefault),
			select: chooseDefault,
		};
		return [{ choices: [systemShell], id: 'profiles' }];
	}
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
	const sections: TabStripNewTabSection[] = [{ choices: profileChoices, id: 'profiles' }];
	if (agents?.startable !== true) return sections;
	const productNames = new Map(
		agents.agents.map((entry) => [entry.providerId, entry.productName] as const),
	);
	const agentChoices = projectWorkbenchAgentLaunchChoices(agents).map(
		(providerId): TabStripNewTabChoice => ({
			icon: 'agent',
			id: `agent:${providerId}`,
			label: productNames.get(providerId) ?? providerId,
			leadingMark: (
				<AgentProviderMark gradientPrefix={`${markPrefix}-${providerId}`} providerId={providerId} />
			),
			select: () => chooseAgent(providerId),
		}),
	);
	sections.push({
		choices: agentChoices,
		id: 'agents',
		label: intl.formatMessage(workbenchTabMessages.newTabAgentsHeading),
		submenuIcon: 'agent',
	});
	return sections;
}
