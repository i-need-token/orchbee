import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchTabMessages } from '@orchbee/i18n';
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
import { subscribeToNothing } from '../utils/subscribeToNothing';

interface WorkbenchNewTabChoices {
	/**
	 * How a Panel's new child terminal starts, as the bottom bar's + ⌄, the + Child terminal ⌄ beside
	 * a lone Tab and the Panel menu's New child terminal offer it; absent where the New Tab button
	 * offers no menu.
	 */
	readonly childTerminalCreation: (panelId: string) => WorkbenchChildTerminalCreation | undefined;
	readonly newTabSections: readonly TabStripNewTabSection[] | undefined;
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
	readonly createTab: (profile: UserLaunchProfile) => void;
	readonly inWorkspace: boolean;
	readonly launchProfiles: WorkbenchLaunchProfiles | undefined;
	/** Runs `workbench.agent.start-provider` with the new-Tab place. */
	readonly startAgentInNewTab: (providerId: WorkbenchAgentStartProvider) => void;
}

/**
 * The New Tab button's menu, as in the TUI: every saved launch profile, the default first and marked
 * Default, then, while the Session can start an Agent, an Agents section with every installed Agent
 * by product name, the Recent then Installed rows of Start Agent. A profile starts one Tab with it
 * and never changes the default; an Agent starts in a new Tab without a question. Without a
 * Workspace there is nowhere to put that Tab, so the button offers no menu.
 */
export function useWorkbenchNewTabChoices({
	agentCatalog,
	childTerminalActions,
	createChildTerminal,
	createTab,
	inWorkspace,
	launchProfiles,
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
	const newTabSections = React.useMemo(
		() =>
			buildNewTabSections(
				{ agents, inWorkspace, intl, markPrefix, profileCatalog },
				createTab,
				startAgentInNewTab,
			),
		[agents, createTab, inWorkspace, intl, markPrefix, profileCatalog, startAgentInNewTab],
	);
	const createChild = useMemoizedFn(createChildTerminal);
	// A new identity whenever the Agents or launch profiles change, so the memoized Panels that offer
	// these choices draw them again.
	const childTerminalCreation = React.useMemo(
		() =>
			(panelId: string): WorkbenchChildTerminalCreation | undefined => {
				const sections = buildNewTabSections(
					{
						agents: childTerminalActions ? agents : null,
						inWorkspace,
						intl,
						markPrefix,
						profileCatalog,
					},
					(profile) => createChild(panelId, { profile }, 'menu'),
					(agentStart) => createChild(panelId, { agentStart }, 'menu'),
				);
				if (sections === undefined) return undefined;
				const create = (source: WorkbenchChildTerminalCreationSource) =>
					createChild(panelId, null, source);
				// One choice is what the + already starts.
				if (sections.reduce((count, section) => count + section.choices.length, 0) < 2) {
					return { catalog: undefined, create };
				}
				return {
					catalog: {
						emptyLabel: () => intl.formatMessage(workbenchTabMessages.newTabMenuNoMatch),
						groups: (query) => {
							// As the New Tab menu matches its choices: by name, ignoring case.
							const needle = query.trim().toLocaleLowerCase();
							return sections.map((section) => ({
								commands: section.choices
									.filter((choice) => choice.label.toLocaleLowerCase().includes(needle))
									.map((choice) => ({
										icon: choice.icon,
										id: choice.id,
										kind: 'command',
										label: choice.label,
										...(choice.leadingMark === undefined
											? {}
											: { leadingMark: choice.leadingMark }),
										onSelect: choice.select,
										detail: choice.note,
									})),
								id: section.id,
								label: section.label,
							}));
						},
						searchLabel: intl.formatMessage(workbenchTabMessages.newTabMenuSearch),
					},
					create,
				};
			},
		[agents, childTerminalActions, createChild, inWorkspace, intl, markPrefix, profileCatalog],
	);
	return React.useMemo(
		() => ({ childTerminalCreation, newTabSections }),
		[childTerminalCreation, newTabSections],
	);
}

interface NewTabChoiceSources {
	readonly agents: ReturnType<WorkbenchAgentCatalogSource['getSnapshot']> | null;
	readonly inWorkspace: boolean;
	readonly intl: ReturnType<typeof useOrchbeeIntl>;
	readonly markPrefix: string;
	readonly profileCatalog: ReturnType<WorkbenchLaunchProfiles['getSnapshot']> | undefined;
}

/** The New Tab menu's sections, each choice starting what `chooseProfile` or `chooseAgent` starts. */
function buildNewTabSections(
	{ agents, inWorkspace, intl, markPrefix, profileCatalog }: NewTabChoiceSources,
	chooseProfile: (profile: UserLaunchProfile) => void,
	chooseAgent: (providerId: WorkbenchAgentStartProvider) => void,
): TabStripNewTabSection[] | undefined {
	if (profileCatalog === undefined || !inWorkspace) return undefined;
	const { defaultProfileId, profiles } = profileCatalog;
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
	});
	return sections;
}
