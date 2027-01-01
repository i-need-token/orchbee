import { createOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import {
	TerminalPresentationIdSchema,
	type SettingChange,
	type SettingsSnapshot,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import type { ApplicationLocaleSource } from '../../../application-locale';
import {
	WorkbenchProjectWorkspaceRuntime,
	type WorkbenchAgentNavigationInput,
	type WorkbenchAgentNavigationSubscription,
	type WorkbenchClientView,
	type WorkbenchOtherMachines,
	type WorkbenchOtherMachinesSnapshot,
	type WorkbenchPublication,
	type WorkbenchWorkspaceLocation,
	type WorkbenchWorkspaceLocationSource,
} from '../../../workbench';
import {
	nameServerTerminalTitle,
	projectServerSnapshot,
	readServerTerminalTask,
	serverMachineMarks,
} from '../../server-workbench';
import { DEMO_MACHINES, type DemoMachine } from '../demo-machines';
import type { DemoClock } from '../DemoClock';
import { DemoIdentifiers } from '../DemoIdentifiers';
import { DemoStoryClock, DemoTicker, DemoTimeline } from '../demo-timeline';
import {
	DemoAgent,
	DemoShell,
	DemoTuiProgram,
	demoAgentLook,
	posixCommandLine,
	type DemoAgentList,
	type DemoAgentListing,
	type DemoAgentRead,
	type DemoAgentStartOutcome,
	type DemoAgentStartRequest,
	type DemoRepository,
	type DemoShellCommand,
	type DemoShellEnvironment,
	type DemoShellPlace,
	type DemoTerminalInterfaceModule,
	type DemoTuiPlace,
	type DemoTuiRouteStep,
	type DemoTuiSession,
} from '../programs';
import { DemoStyleTable, type DemoLine } from '../screen';
import {
	DemoFrameClock,
	DemoTerminal,
	DemoTerminalProjectionClient,
	type DemoAgentLabel,
	type DemoProgram,
	type DemoProgramFactory,
	type DemoProgramHost,
	type DemoRenderContext,
	type DemoTerminalInput,
} from '../terminal';
import { buildDemoSnapshot } from './buildDemoSnapshot';
import { DemoAgentConfirmations } from './DemoAgentConfirmations';
import { DemoAgentReports } from './DemoAgentReports';
import { DemoFiles } from './DemoFiles';
import { DemoTuiPage } from './DemoTuiPage';
import { demoTuiSidebarMoves } from './demoTuiSidebarMoves';
import {
	demoPanelsOf,
	demoParentOf,
	demoPresentationsOf,
	removeDemoPanel,
	replaceDemoNode,
	type DemoWorld,
	type DemoWorldCommit,
	type DemoWorldNode,
	type DemoWorldPanel,
	type DemoWorldPresentation,
	type DemoWorldProject,
	type DemoWorldRepository,
	type DemoWorldSplit,
	type DemoWorldTab,
	type DemoWorldWorkspace,
} from './demo-world';

/** A Tab the demo CLI fills to this many Panels takes no more, so each stays readable. */
const MAXIMUM_CLI_PANELS = 4;

type FrameView = Pick<Window, 'cancelAnimationFrame' | 'requestAnimationFrame'>;

export interface DemoSessionOptions {
	/** The Session's time, which every script of it waits on. */
	readonly clock: DemoClock;
	/** The home folder, which shells and Workspace rows show as `~`. */
	readonly homeDirectory: string;
	/** Whether terminals nobody shows keep their screens laid out as their programs change them. */
	readonly keepUnshownScreens: boolean;
	readonly locale: ApplicationLocaleSource;
	/** Whether the simulated user is still offered automatic replies to routine prompts. */
	readonly offerRoutineConfirmations: boolean;
	/** The `0xRRGGBB` background the windows paint the Session's terminals, as the theme sets it. */
	readonly terminalBackground: DemoTerminalBackgroundSource;
	/** The real terminal interface, which a bare `orchbee` runs outside the Session's Panels. */
	readonly terminalInterface: DemoTerminalInterfaceOptions;
	/** What times frames; null times them with a timeout. */
	readonly view: FrameView | null;
}

interface DemoTerminalBackgroundSource {
	current(): number;
	subscribe(listener: () => void): () => void;
}

/** The terminal interface as the page loads it, and the simulated machine's system it runs for. */
export interface DemoTerminalInterfaceOptions {
	/** Whether the simulated machine's keyboard is a Mac's, whose labels the interface then shows. */
	readonly macKeyboard: boolean;
	/** Settles once the page loaded the interface, with null where it could not. */
	readonly module: Promise<DemoTerminalInterfaceModule | null>;
	/**
	 * The Session's name, which the interface's Session switcher lists alone, as the Workbench's
	 * lists it; null where the Workbench lists no Session, and the interface offers no switcher.
	 */
	readonly sessionName: string | null;
	/** The Session's settings, which the Workbench reads and edits too. */
	readonly settings: DemoSessionSettings;
}

/**
 * The settings the simulated Session keeps, which every window of it reads and edits: an edit
 * settles at once and reaches every listener, as a Server's snapshot carries it to every Client.
 */
export interface DemoSessionSettings {
	current(): SettingsSnapshot;
	/** Makes `changes`, and returns the settings they leave. */
	edit(changes: readonly SettingChange[]): SettingsSnapshot;
	subscribe(listener: () => void): () => void;
}

/**
 * Runs a prompt the demo has a script for, as a scene's own Agents run theirs. The demo runs no
 * model, so an Agent answers no other prompt.
 */
export type DemoPromptHandler = (
	agent: DemoAgent,
	workspace: DemoWorldWorkspace,
	prompt: string,
) => void;

interface DemoWorkspaceSeed {
	readonly label: string;
	readonly path: string;
	readonly project: DemoWorldProject | null;
	readonly repository: DemoWorldRepository;
}

/** One terminal of the Session with what runs in it. */
interface DemoTerminalRecord {
	/** What the Workbench was last told of the terminal's title and directory, in which language. */
	applied: { readonly directory: string; readonly locale: string; readonly title: string } | null;
	readonly presentation: DemoWorldPresentation;
	readonly shell: DemoShell;
	readonly timeline: DemoTimeline;
	/** Null for a terminal outside every Workspace, such as a window of the person's own terminal. */
	readonly workspace: DemoWorldWorkspace | null;
}

/** Where a terminal stands in the Workbench. */
interface DemoLocated {
	readonly panel: DemoWorldPanel;
	readonly tab: DemoWorldTab;
	readonly workspace: DemoWorldWorkspace;
}

function trimmedHex(identifier: string): string {
	return identifier.replace(/^0+/u, '');
}

/**
 * The row at which Orchbee finds an Agent CLI's input area among its screen's rows, as the Server
 * does for `orchbee agent read`; -1 where none shows.
 */
function inputAreaRow(
	lines: readonly string[],
	area: NonNullable<DemoAgent['look']['inputArea']>,
): number {
	let first = lines.length - 1;
	while (first >= 0 && !area.anchor.test(lines[first] ?? '')) first -= 1;
	if (first === -1) return -1;
	while (first > 0 && area.above?.test(lines[first - 1] ?? '') === true) first -= 1;
	return first;
}

/** `lines` without the blank rows at their end, which a read leaves out. */
function withoutTrailingBlanks(lines: readonly string[]): string[] {
	let end = lines.length;
	while (end > 0 && lines[end - 1] === '') end -= 1;
	return lines.slice(0, end);
}

/**
 * The simulated Session: its Projects, Workspaces, Tabs and Panels, each terminal's programs, and
 * what the Server publishes of them. Every change commits here at once and reaches the Workbench as
 * a published snapshot, as a Server's would.
 */
export class DemoSession {
	public readonly agentReports = new DemoAgentReports();
	/** The Server's runs that answer the Agents' routine confirmations, or offer to. */
	public readonly agentConfirmations: DemoAgentConfirmations;
	/** Commands the story adds to every shell of the Session, such as its project's build tools. */
	public readonly commands = new Map<string, DemoShellCommand>();
	public readonly files = new DemoFiles();
	public readonly identifiers = new DemoIdentifiers();
	public readonly projectionClient: DemoTerminalProjectionClient;
	public readonly ticker: DemoTicker;
	public readonly timeline: DemoTimeline;
	public readonly world: DemoWorld;
	/**
	 * The story's time, which the Agents' clocks count their turns by: a story of hours plays in
	 * minutes.
	 */
	public readonly storyClock: DemoStoryClock;

	readonly #agents = new Map<string, DemoAgent>();
	readonly #clock: DemoFrameClock;
	readonly #fileListeners = new Set<(workspace: DemoWorldWorkspace, path: string) => void>();
	/** The Session as the terminal interface reaches it, through a page that plays its Server. */
	readonly #interface: DemoTuiSession;
	/** The terminal interface's runs, which hear when it loads and where the tour wants it. */
	readonly #interfaceListeners = new Set<() => void>();
	readonly #locationListeners = new Set<() => void>();
	readonly #navigators = new Set<(input: WorkbenchAgentNavigationInput) => void>();
	readonly #options: DemoSessionOptions;
	/** The pages the terminal interface reaches the Session through, which stream what changes. */
	readonly #pageListeners = new Set<() => void>();
	readonly #publicationListeners = new Set<() => void>();
	readonly #records = new Map<string, DemoTerminalRecord>();
	readonly #repositoryListeners = new Set<(workspace: DemoWorldWorkspace) => void>();
	/** Terminals no Workspace holds, which run on through every publication until the Session ends. */
	readonly #standalone = new Set<string>();
	readonly #statusListeners = new Set<() => void>();
	readonly #workspaceListeners = new Set<(workspace: DemoWorldWorkspace) => void>();
	readonly #styles = new DemoStyleTable();
	#index = new Map<string, DemoLocated>();
	#interfaceModule: DemoTerminalInterfaceModule | null = null;
	/** Where the tour wants the terminal interface; null leaves it where it stands. */
	#interfaceTarget: DemoTuiPlace | null = null;
	/** The main Agent rows the tour wants the terminal interface's Sidebar to unfold. */
	#interfaceUnfolded: readonly string[] = [];
	#intl: IntlShape;
	#background: number;
	readonly #stopBackground: () => void;
	#locations: ReadonlyMap<string, WorkbenchWorkspaceLocation> = new Map();
	#promptHandler: DemoPromptHandler | null = null;
	/** The last publication's snapshot as the Server serves it, in JSON, once a page reads it. */
	#publicationJson: { readonly json: string; readonly revision: string } | null = null;
	/** The revision of the Agents' reports, which every report the Workbench hears moves on. */
	#reportRevision = 1n;
	#revision = 0;
	#runtime: WorkbenchProjectWorkspaceRuntime | null = null;
	#snapshot: WorkbenchSnapshot | null = null;
	#stopLocale: (() => void) | null = null;
	readonly #stopSettings: () => void;

	#machines: WorkbenchOtherMachinesSnapshot = {
		marks: null,
		placement: null,
		workspacesOnDeletedMachines: [],
	};

	public readonly otherMachines: WorkbenchOtherMachines = {
		// No page runs in the tour, and nothing else there waits for a machine.
		connections: {
			act: () => undefined,
			read: () => null,
			subscribe: () => () => undefined,
		},
		getSnapshot: () => this.#machines,
		subscribe: (listener) => this.subscribePublications(listener),
		// Only machine marks are shown. The tour never opens a capacity picker.
		watchCapacity: () => undefined,
	};

	public readonly locations: WorkbenchWorkspaceLocationSource = {
		getSnapshot: () => this.#locations,
		isObserved: () => this.#locationListeners.size > 0,
		shortenFolder: (folder) => this.place(folder).display,
		subscribe: (listener) => {
			this.#locationListeners.add(listener);
			return () => {
				this.#locationListeners.delete(listener);
			};
		},
	};

	public readonly subscribeAgentNavigation: WorkbenchAgentNavigationSubscription = (navigate) => {
		this.#navigators.add(navigate);
		return () => {
			this.#navigators.delete(navigate);
		};
	};

	/** The Session as the terminal interface reaches it, through a page that plays its Server. */
	#interfaceSession(options: DemoSessionOptions): DemoTuiSession {
		return {
			homeFolder: options.homeDirectory,
			macKeyboard: options.terminalInterface.macKeyboard,
			module: () => this.#interfaceModule,
			sessionName: options.terminalInterface.sessionName,
			openPage: (wake) =>
				this.#snapshot === null
					? null
					: new DemoTuiPage(
							{
								agents: () => ({
									presentations: this.agentReports.observations.getSnapshot().presentations,
									revision: this.#reportRevision,
								}),
								clock: this.#clock,
								confirmations: () => this.agentConfirmations.getSnapshot(),
								editSettings: (changes) => options.terminalInterface.settings.edit(changes),
								git: (workspaceId) => this.#locations.get(workspaceId)?.git ?? null,
								place: (presentationId) => {
									const located = this.#index.get(presentationId);
									return located === undefined
										? null
										: { tabId: located.tab.tabId, workspaceId: located.workspace.workspaceId };
								},
								presentation: (presentationId) => {
									const record = this.#records.get(presentationId);
									if (record === undefined || !this.#index.has(presentationId)) return null;
									const { terminal, terminalId } = record.presentation;
									return { terminalId, title: terminal.status().title };
								},
								publication: () => this.#publication(),
								settings: () => options.terminalInterface.settings.current(),
								snapshot: () => this.#snapshot,
								styles: this.#styles,
								subscribe: (listener) => {
									this.#pageListeners.add(listener);
									const stopConfirmations = this.agentConfirmations.subscribe(listener);
									return () => {
										this.#pageListeners.delete(listener);
										stopConfirmations();
									};
								},
								terminal: (terminalId) => {
									for (const [presentationId, record] of this.#records) {
										if (record.presentation.terminalId !== terminalId) continue;
										return this.#index.has(presentationId)
											? { presentationId, terminal: record.presentation.terminal }
											: null;
									}
									return null;
								},
								workerId: this.world.workerId,
							},
							wake,
						),
			route: (shown, target) => this.#routeInterface(shown, target),
			sidebarMoves: (from, to, unfolded) =>
				demoTuiSidebarMoves(
					this.world,
					this.agentReports.observations.getSnapshot().presentations,
					from,
					to,
					unfolded,
				),
			subscribe: (listener) => {
				this.#interfaceListeners.add(listener);
				return () => {
					this.#interfaceListeners.delete(listener);
				};
			},
			target: () => this.#interfaceTarget,
			unfolded: () => this.#interfaceUnfolded,
		};
	}

	public constructor(options: DemoSessionOptions) {
		this.#options = options;
		this.#interface = this.#interfaceSession(options);
		this.#intl = createOrchbeeIntl(options.locale.current());
		this.#background = options.terminalBackground.current();
		this.#clock = new DemoFrameClock(options.view);
		this.timeline = new DemoTimeline(options.clock);
		this.storyClock = new DemoStoryClock(this.timeline);
		this.agentConfirmations = new DemoAgentConfirmations(
			this.agentReports.observations,
			options.offerRoutineConfirmations ? this.timeline : null,
		);
		this.ticker = new DemoTicker(this.timeline);
		this.world = {
			projects: [],
			sessionId: this.identifiers.next(),
			workerId: this.identifiers.next(),
			workspaces: [],
		};
		this.projectionClient = new DemoTerminalProjectionClient({
			clock: this.#clock,
			find: (presentationId) => {
				const record = this.#records.get(presentationId);
				return record === undefined
					? null
					: {
							terminal: record.presentation.terminal,
							terminalId: record.presentation.terminalId,
						};
			},
			identifiers: this.identifiers,
			styles: this.#styles,
		});
		void options.terminalInterface.module.then((module) => {
			this.#interfaceModule = module;
			this.#interfaceChanged();
		});
		// The terminal interface hears of each report the Workbench hears, as a change of the Session.
		this.agentReports.observations.subscribe(() => {
			this.#reportRevision += 1n;
			for (const listener of this.#pageListeners) listener();
		});
		this.#stopSettings = options.terminalInterface.settings.subscribe(() => {
			for (const listener of this.#pageListeners) listener();
		});
		this.#stopBackground = options.terminalBackground.subscribe(() => this.#backgroundChanged());
	}

	/** The Workbench's model of the Session; present once {@link start} ran. */
	public get runtime(): WorkbenchProjectWorkspaceRuntime {
		if (this.#runtime === null) throw new Error('The simulated Session has not started.');
		return this.#runtime;
	}

	public context(): DemoRenderContext {
		return { background: this.#background, intl: this.#intl };
	}

	/** The last publication's revision, which a command that changes the Workbench names as its base. */
	public get revision(): number {
		return this.#revision;
	}

	public addProject(label: string): DemoWorldProject {
		const project = { label, projectId: this.identifiers.next() };
		this.world.projects.push(project);
		return project;
	}

	public addWorkspace(seed: DemoWorkspaceSeed): DemoWorldWorkspace {
		const workspace: DemoWorldWorkspace = {
			directoryId: this.identifiers.next(),
			label: seed.label,
			path: seed.path,
			projectId: seed.project?.projectId ?? null,
			repository: seed.repository,
			tabs: [],
			terminalContextId: this.identifiers.next(),
			workspaceId: this.identifiers.next(),
		};
		for (const [path, content] of seed.repository.files) {
			this.files.write(`${seed.path}/${path}`, content);
		}
		this.world.workspaces.push(workspace);
		for (const listener of this.#workspaceListeners) listener(workspace);
		return workspace;
	}

	/** Hears every Workspace added after the File Bar first read the Session. */
	public subscribeWorkspaces(listener: (workspace: DemoWorldWorkspace) => void): () => void {
		this.#workspaceListeners.add(listener);
		return () => {
			this.#workspaceListeners.delete(listener);
		};
	}

	/** Hears every commit and push, which change a checkout's history rather than its files. */
	public subscribeRepositories(listener: (workspace: DemoWorldWorkspace) => void): () => void {
		this.#repositoryListeners.add(listener);
		return () => {
			this.#repositoryListeners.delete(listener);
		};
	}

	/**
	 * Commits `paths` of a Workspace's checkout as `subject`, as `git commit` does: they are no longer
	 * changed, and the branch is one commit ahead of its upstream.
	 */
	public commit(
		workspace: DemoWorldWorkspace,
		paths: readonly string[],
		commit: DemoWorldCommit,
	): void {
		const { repository } = workspace;
		const files = new Map(repository.files);
		const changed = new Map(repository.changed);
		for (const path of paths) {
			const content = this.files.read(`${workspace.path}/${path}`);
			if (content === null) files.delete(path);
			else files.set(path, content);
			changed.delete(path);
		}
		this.#replaceRepository(workspace, {
			...repository,
			ahead: repository.ahead + 1,
			changed,
			commits: [commit, ...repository.commits],
			files,
		});
	}

	/** Sends a Workspace's branch to its upstream, as `git push` does. */
	public push(workspace: DemoWorldWorkspace): void {
		this.#replaceRepository(workspace, { ...workspace.repository, ahead: 0 });
	}

	/**
	 * A Workspace for a folder that holds `repository`, with one Tab whose shell stands there, as
	 * `orchbee workspace create` or `orchbee worktree create` makes one.
	 */
	public createWorkspace(seed: DemoWorkspaceSeed): {
		readonly panel: DemoWorldPanel;
		readonly tab: DemoWorldTab;
		readonly workspace: DemoWorldWorkspace;
	} {
		const workspace = this.addWorkspace(seed);
		const panel = this.panel(this.shellTerminal(workspace));
		const tab = this.addTab(workspace, panel);
		this.publish();
		return { panel, tab, workspace };
	}

	/** A terminal running the login shell in `workspace`. */
	public shellTerminal(workspace: DemoWorldWorkspace): DemoWorldPresentation {
		return this.#createTerminal(workspace, workspace.path);
	}

	/** A terminal where someone started `label`'s CLI from the shell, which now shows its welcome. */
	public agentTerminal(
		workspace: DemoWorldWorkspace,
		label: DemoAgentLabel,
		directory = workspace.path,
	): { readonly agent: DemoAgent; readonly presentation: DemoWorldPresentation } {
		const started = this.#startAgentTerminal(workspace, label, directory);
		started.agent.finishOpening();
		return started;
	}

	/**
	 * A new terminal where the shell starts `label`'s CLI with `args`, which opens before its first
	 * screen.
	 */
	#startAgentTerminal(
		workspace: DemoWorldWorkspace,
		label: DemoAgentLabel,
		directory: string,
		args: readonly string[] = [],
	): { readonly agent: DemoAgent; readonly presentation: DemoWorldPresentation } {
		const presentation = this.#createTerminal(workspace, directory);
		this.shellIn(presentation.presentationId)?.run(
			posixCommandLine(demoAgentLook(label).command, args),
		);
		const agent = this.agentIn(presentation.presentationId);
		if (agent === null) throw new Error(`The demo shell did not start ${label}.`);
		return { agent, presentation };
	}

	public panel(
		primary: DemoWorldPresentation,
		children: readonly DemoWorldPresentation[] = [],
	): DemoWorldPanel {
		return { children: [...children], kind: 'panel', panelId: this.identifiers.next(), primary };
	}

	public split(
		orientation: DemoWorldSplit['orientation'],
		first: DemoWorldNode,
		second: DemoWorldNode,
		ratio = 0.5,
	): DemoWorldSplit {
		return {
			first: { node: first, slotId: this.identifiers.next() },
			kind: 'split',
			orientation,
			ratio,
			second: { node: second, slotId: this.identifiers.next() },
			splitId: this.identifiers.next(),
		};
	}

	/**
	 * Adds a Tab after `after`, or last. A Tab with a name gives it to its main terminal as well, as
	 * `orchbee tab create --label` does; the other terminals are numbered as the Server numbers them.
	 */
	public addTab(
		workspace: DemoWorldWorkspace,
		root: DemoWorldNode,
		options: {
			readonly after?: DemoWorldTab | undefined;
			readonly label?: string | null;
			readonly machine?: DemoMachine | undefined;
		} = {},
	): DemoWorldTab {
		const tab: DemoWorldTab = {
			label: options.label ?? null,
			machine: options.machine,
			root,
			tabId: this.identifiers.next(),
		};
		for (const [index, panel] of demoPanelsOf(root).entries()) {
			panel.primary.label = index === 0 && tab.label !== null ? tab.label : `${index + 1}`;
			for (const [childIndex, child] of panel.children.entries()) child.label = `${childIndex + 2}`;
		}
		const at = options.after === undefined ? -1 : workspace.tabs.indexOf(options.after);
		if (at === -1) workspace.tabs.push(tab);
		else workspace.tabs.splice(at + 1, 0, tab);
		return tab;
	}

	/** The Agent in a terminal's foreground, if one runs there. */
	public agentIn(presentationId: string): DemoAgent | null {
		const agent = this.#agents.get(presentationId);
		const record = this.#records.get(presentationId);
		return agent !== undefined && record?.presentation.terminal.foreground === agent ? agent : null;
	}

	public shellIn(presentationId: string): DemoShell | null {
		return this.#records.get(presentationId)?.shell ?? null;
	}

	/** Where a Presentation stands in the Workbench, while it is there. */
	public locate(presentationId: string): DemoLocated | null {
		return this.#index.get(presentationId) ?? null;
	}

	/** Sends a keystroke or typed text to a terminal's foreground program, as the person would. */
	public input(presentationId: string, input: DemoTerminalInput): void {
		this.#records.get(presentationId)?.presentation.terminal.input(input);
	}

	/** The handle `orchbee` commands name a Panel by, such as `panel:0x9`. */
	public panelHandle(panel: DemoWorldPanel): string {
		return `panel:0x${trimmedHex(panel.panelId)}`;
	}

	/** The handle `orchbee` commands name a child terminal by, such as `terminal:0x1f`. */
	public terminalHandle(presentationId: string): string {
		return `terminal:0x${trimmedHex(presentationId)}`;
	}

	/** Whether the program in a terminal's foreground is busy, so a close would end something. */
	public busy(presentationId: string): boolean {
		const record = this.#records.get(presentationId);
		if (record === undefined) return false;
		return record.presentation.terminal.foreground !== record.shell || record.shell.running;
	}

	/**
	 * Starts `label`'s CLI in a terminal that already runs, as the Session types an Agent's start at
	 * its shell's idle prompt. False, with nothing typed, where no shell waits at its prompt there.
	 */
	public startAgentInTerminal(presentationId: string, label: DemoAgentLabel): boolean {
		const shell = this.shellIn(presentationId);
		if (shell === null || this.busy(presentationId)) return false;
		shell.run(posixCommandLine(demoAgentLook(label).command, []));
		return true;
	}

	/**
	 * Publishes the Session to a new Workbench model. `view` chooses what this Client first shows
	 * from the publication; the Workbench's default otherwise.
	 */
	public start(
		view?: (publication: WorkbenchPublication) => WorkbenchClientView | undefined,
	): WorkbenchProjectWorkspaceRuntime {
		if (this.#runtime !== null) return this.#runtime;
		const publication = this.#nextPublication();
		this.#runtime = new WorkbenchProjectWorkspaceRuntime({
			initialClientView: view?.(publication),
			initialPublication: publication,
		});
		this.#afterPublication();
		this.#stopLocale = this.#options.locale.subscribe(() => this.#localeChanged());
		return this.#runtime;
	}

	/**
	 * Publishes what changed since the last publication, which the Workbench then shows. Before
	 * {@link start}, it only settles where every terminal stands, as a story played ahead needs.
	 */
	public publish(): void {
		if (this.#runtime !== null) this.#runtime.applyPublishedWorkbench(this.#nextPublication());
		this.#afterPublication();
	}

	/** Gives every prompt an Agent is sent, typed or sent with `orchbee agent`, to `handler` first. */
	public handlePrompts(handler: DemoPromptHandler): void {
		this.#promptHandler = handler;
	}

	/** Hears every publication once the Workbench holds it. */
	public subscribePublications(listener: () => void): () => void {
		this.#publicationListeners.add(listener);
		return () => {
			this.#publicationListeners.delete(listener);
		};
	}

	/** Opens a terminal's Workspace, Tab and Panel, as a notification click opens an Agent. */
	public reveal(presentationId: string): void {
		const located = this.#index.get(presentationId);
		if (located === undefined) return;
		const { panel, workspace } = located;
		const presentation = [panel.primary, ...panel.children].find(
			(each) => each.presentationId === presentationId,
		);
		if (presentation === undefined) return;
		const input: WorkbenchAgentNavigationInput = {
			presentationId: presentation.presentationId,
			terminal: true,
			workspaceId: workspace.workspaceId,
		};
		for (const navigate of this.#navigators) navigate(input);
	}

	/** Opens a Workspace at the main terminal of its first Tab's first Panel. */
	public revealWorkspace(workspaceId: string): void {
		const workspace = this.world.workspaces.find((each) => each.workspaceId === workspaceId);
		const tab = workspace?.tabs[0];
		if (tab === undefined) return;
		const [panel] = demoPanelsOf(tab.root);
		if (panel !== undefined) this.reveal(panel.primary.presentationId);
	}

	/** Ends a terminal and its programs; the Workbench learns of it with the next publication. */
	public endTerminal(presentationId: string): void {
		const record = this.#records.get(presentationId);
		if (record === undefined) return;
		this.#records.delete(presentationId);
		this.#agents.delete(presentationId);
		record.timeline.dispose();
		record.presentation.terminal.dispose();
	}

	/**
	 * A terminal outside every Workspace, as a window of the person's own terminal app is: its shell
	 * reaches the Session with `orchbee`, and a bare `orchbee` there opens the terminal interface.
	 */
	public standaloneShell(directory: string): DemoWorldPresentation {
		const presentation = this.#createTerminal(null, directory);
		this.#standalone.add(presentation.presentationId);
		return presentation;
	}

	/** Has the terminal interface show a Workspace's Tab, as a person would take it there. */
	public focusInterface(place: DemoTuiPlace): void {
		this.#interfaceTarget = place;
		this.#interfaceChanged();
	}

	/**
	 * Has the terminal interface's Sidebar show the sub-Agent rows of the main Agent row whose main
	 * terminal is `presentationId`, as a person unfolds it there from the keyboard.
	 */
	public unfoldInterfaceAgents(presentationId: string): void {
		if (this.#interfaceUnfolded.includes(presentationId)) return;
		this.#interfaceUnfolded = [...this.#interfaceUnfolded, presentationId];
		this.#interfaceChanged();
	}

	/** The title a terminal's program gives it, as a terminal app's title bar shows it. */
	public terminalTitle(presentationId: string): string | null {
		return this.#records.get(presentationId)?.presentation.terminal.status().title ?? null;
	}

	/** The `0xRRGGBB` background the windows paint the Session's terminals. */
	public terminalBackground(): number {
		return this.#background;
	}

	/** Hears whenever a terminal's program, folder or title changes, or the terminals' background. */
	public readonly subscribeTerminalStatus = (listener: () => void): (() => void) => {
		this.#statusListeners.add(listener);
		return () => {
			this.#statusListeners.delete(listener);
		};
	};

	/** The product name of an Agent that waits for the person, in Sidebar order; null when none does. */
	public waitingProduct(): string | null {
		for (const presentationId of this.#index.keys()) {
			const agent = this.agentIn(presentationId);
			if (agent?.state === 'blocked') return agent.look.productName;
		}
		return null;
	}

	/**
	 * The last `count` rows the Agent in `handle` shows now, as plain text, as `orchbee agent read`
	 * prints them: they end above its input area where Orchbee finds one.
	 */
	public readAgent(handle: string, count: number): DemoAgentRead {
		const found = this.#presentationByHandle(handle);
		if (found === null) return { kind: 'no-target' };
		const agent = this.agentIn(found.presentationId);
		const lines = this.#screenText(found.presentationId);
		if (agent === null || lines === null) return { kind: 'no-agent' };
		const { inputArea } = agent.look;
		const input = inputArea === undefined ? -1 : inputAreaRow(lines, inputArea);
		const last = (rows: readonly string[]): string[] => (count === 0 ? [] : rows.slice(-count));
		if (input === -1) return { kind: 'read', lines: last(withoutTrailingBlanks(lines)) };
		// Above an input area, the read ends after its last row with text, or at the area when none has.
		const above = lines.slice(0, input);
		const ended = withoutTrailingBlanks(above);
		return { kind: 'read', lines: last(ended.length === 0 ? above : ended) };
	}

	/** The last `count` rows a terminal shows now, as plain text, as `orchbee terminal read` prints them. */
	public readTerminal(presentationId: string, count: number): string[] | null {
		const lines = this.#screenText(presentationId);
		if (lines === null) return null;
		return count === 0 ? [] : withoutTrailingBlanks(lines).slice(-count);
	}

	/** Every row a terminal shows now, as plain text. */
	#screenText(presentationId: string): string[] | null {
		const record = this.#records.get(presentationId);
		if (record === undefined) return null;
		const { terminal } = record.presentation;
		return terminal.foreground.render(terminal.size, this.context()).lines.map((line) =>
			line
				.map((part) => part.text)
				.join('')
				.trimEnd(),
		);
	}

	/** A new terminal running the shell, as a new Tab, split or child terminal gets. */
	public newShell(
		workspace: DemoWorldWorkspace,
		directory: string,
		machine?: DemoMachine,
	): DemoWorldPresentation {
		return this.#createTerminal(workspace, directory, machine);
	}

	/**
	 * A new terminal where the shell started `label` right away with `args`, as `orchbee agent start`
	 * does.
	 */
	public newAgent(
		workspace: DemoWorldWorkspace,
		directory: string,
		label: DemoAgentLabel,
		args: readonly string[] = [],
	): DemoWorldPresentation {
		return this.#startAgentTerminal(workspace, label, directory, args).presentation;
	}

	/** The directory a Panel's main terminal stands in now. */
	public directoryOf(presentation: DemoWorldPresentation): string {
		return presentation.terminal.status().directory;
	}

	public dispose(): void {
		this.#stopLocale?.();
		this.#stopSettings();
		this.#stopBackground();
		for (const presentationId of this.#records.keys()) this.endTerminal(presentationId);
		this.projectionClient.dispose();
		this.#clock.dispose();
		this.timeline.dispose();
		this.agentConfirmations.dispose();
		this.agentReports.dispose();
		this.#publicationListeners.clear();
		this.#interfaceListeners.clear();
		this.#pageListeners.clear();
		this.#fileListeners.clear();
		this.#repositoryListeners.clear();
		this.#workspaceListeners.clear();
		this.#locationListeners.clear();
		this.#navigators.clear();
	}

	/** A folder as a shell shows and uses it, with its repository as it is whenever it is read. */
	public place(path: string, machine?: DemoMachine): DemoShellPlace {
		const home = this.#options.homeDirectory;
		let display = path;
		if (path === home) display = '~';
		else if (path.startsWith(`${home}/`)) display = `~${path.slice(home.length)}`;
		let owner: DemoWorldWorkspace | null = null;
		for (const workspace of this.world.workspaces) {
			const inside = path === workspace.path || path.startsWith(`${workspace.path}/`);
			if (inside && (owner === null || workspace.path.length > owner.path.length))
				owner = workspace;
		}
		return {
			display,
			machine,
			path,
			get repository(): DemoRepository | null {
				return owner?.repository ?? null;
			},
		};
	}

	/**
	 * Changes a file of a Workspace's checkout, as an Agent's edit does: the shells and the File Bar
	 * see the new text, and Git counts the file as changed. `change` answers null to leave it be.
	 */
	public editFile(
		workspace: DemoWorldWorkspace,
		path: string,
		change: (content: string | null) => string | null,
	): void {
		const absolute = `${workspace.path}/${path}`;
		const before = this.files.read(absolute);
		const after = change(before);
		if (after === null || after === before) return;
		const { changed, files } = workspace.repository;
		if (!changed.has(path)) changed.set(path, files.get(path) ?? null);
		if (changed.get(path) === after) changed.delete(path);
		this.files.write(absolute, after);
		for (const listener of this.#fileListeners) listener(workspace, path);
	}

	/** Hears every file an edit changed, with the Workspace whose checkout holds it. */
	public subscribeFiles(
		listener: (workspace: DemoWorldWorkspace, path: string) => void,
	): () => void {
		this.#fileListeners.add(listener);
		return () => {
			this.#fileListeners.delete(listener);
		};
	}

	#createTerminal(
		workspace: DemoWorldWorkspace | null,
		directory: string,
		machine?: DemoMachine,
	): DemoWorldPresentation {
		const presentationId = TerminalPresentationIdSchema.parse(this.identifiers.next());
		const terminalId = this.identifiers.next();
		const timeline = this.timeline.scope();
		const shellHolder: { shell?: DemoShell } = {};
		const terminal = new DemoTerminal({
			clock: this.#clock,
			context: () => this.context(),
			keepUnshownScreens: this.#options.keepUnshownScreens,
			// Typing into an Agent that finished its turn marks the turn seen.
			onInput: () => this.agentReports.acknowledge(presentationId),
			onStatusChanged: () => this.#statusChanged(presentationId),
			program: (host) => {
				const shell = new DemoShell({
					commands: this.commands,
					environment: this.#environment(presentationId, workspace, timeline),
					host,
					place: this.place(directory, machine),
					timeline,
				});
				shellHolder.shell = shell;
				return shell;
			},
			styles: this.#styles,
		});
		const { shell } = shellHolder;
		if (shell === undefined) throw new Error('The demo terminal started no shell.');
		const presentation: DemoWorldPresentation = {
			customLabel: null,
			directory,
			label: '1',
			machine,
			presentationId,
			terminal,
			terminalId,
		};
		this.#records.set(presentationId, { applied: null, presentation, shell, timeline, workspace });
		this.#statusChanged(presentationId);
		return presentation;
	}

	#environment(
		presentationId: string,
		workspace: DemoWorldWorkspace | null,
		timeline: DemoTimeline,
	): DemoShellEnvironment {
		return {
			agentProgram:
				(label, preamble, place) =>
				(host): DemoProgram =>
					this.#createAgent(presentationId, label, preamble, place, host, timeline),
			listAgents: () => this.#listAgents(),
			readAgent: (handle, lines) => this.readAgent(handle, lines),
			readPanel: (handle, lines) => {
				const found = this.#presentationByHandle(handle);
				if (found === null || found.located.panel.primary.presentationId !== found.presentationId)
					return null;
				return this.readTerminal(found.presentationId, lines);
			},
			terminalInterface: () =>
				workspace === null ? this.#terminalInterface(presentationId) : null,
		};
	}

	#createAgent(
		presentationId: string,
		label: DemoAgentLabel,
		preamble: readonly DemoLine[],
		place: DemoShellPlace,
		host: DemoProgramHost,
		timeline: DemoTimeline,
	): DemoAgent {
		const look = demoAgentLook(label);
		const agent = new DemoAgent({
			context: () => this.context(),
			directory: place.display,
			host,
			look,
			onPrompt: (prompting, prompt) => {
				const workspace = this.#records.get(presentationId)?.workspace ?? null;
				if (workspace !== null) this.#promptHandler?.(prompting, workspace, prompt);
			},
			path: place.path,
			preamble,
			ticker: this.ticker,
			timeline,
			clock: this.storyClock,
		});
		this.#agents.set(presentationId, agent);
		return agent;
	}

	#statusChanged(presentationId: string): void {
		const record = this.#records.get(presentationId);
		if (record === undefined) return;
		const status = record.presentation.terminal.status();
		record.presentation.directory = status.directory;
		this.agentReports.report(
			presentationId,
			`${this.world.workerId}:${record.presentation.terminalId}`,
			status.agent,
			status.agent === null ? null : readServerTerminalTask(status.title),
		);
		this.#applyMetadata(record);
		for (const listener of this.#pageListeners) listener();
		for (const listener of this.#statusListeners) listener();
	}

	/** The terminal interface over this Session, as a bare `orchbee` opens it in a terminal. */
	#terminalInterface(presentationId: string): DemoProgramFactory {
		const terminal = this.#records.get(presentationId)?.presentation.terminal;
		const directory = terminal?.status().directory ?? this.#options.homeDirectory;
		return (host) => new DemoTuiProgram(host, this.#interface, directory);
	}

	#interfaceChanged(): void {
		for (const listener of this.#interfaceListeners) listener();
	}

	/** The last publication as the Server serves it, in JSON. */
	#publication(): { readonly json: string; readonly revision: string } | null {
		const snapshot = this.#snapshot;
		if (snapshot === null) return null;
		if (this.#publicationJson?.revision !== snapshot.revision) {
			this.#publicationJson = { json: JSON.stringify(snapshot), revision: snapshot.revision };
		}
		return this.#publicationJson;
	}

	/**
	 * The key that takes the terminal interface from the Tab it shows one step toward `target`: on
	 * to the next Workspace, which comes round to the first after the last, then to the Tab.
	 */
	#routeInterface(shown: DemoTuiPlace, target: DemoTuiPlace): DemoTuiRouteStep {
		const workspace = this.world.workspaces.find((each) => each.workspaceId === target.workspaceId);
		const index = workspace?.tabs.findIndex((tab) => tab.tabId === target.tabId) ?? -1;
		if (index === -1) return { kind: 'lost' };
		if (shown.workspaceId !== target.workspaceId) return { key: ']', kind: 'key' };
		if (shown.tabId === target.tabId) return { kind: 'arrived' };
		const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
		return { key: keys[index] ?? 'n', kind: 'key' };
	}

	/** Tells the Workbench a terminal's title and directory, as its surface's metadata would. */
	#applyMetadata(record: DemoTerminalRecord): void {
		const runtime = this.#runtime;
		const { presentationId, terminal } = record.presentation;
		if (runtime === null || !this.#index.has(presentationId)) return;
		const { directory, title } = terminal.status();
		const locale = this.#intl.locale;
		const applied = record.applied;
		if (applied?.title === title && applied.directory === directory && applied.locale === locale) {
			return;
		}
		record.applied = { directory, locale, title };
		runtime.applyTerminalMetadataObservation(presentationId, {
			currentDirectory: { currentCwd: directory, kind: 'reported' },
			naturalTask: readServerTerminalTask(title),
			naturalTitle: nameServerTerminalTitle(title, this.#intl),
		});
	}

	#nextPublication(): WorkbenchPublication {
		this.#revision += 1;
		this.#snapshot = buildDemoSnapshot(this.world, this.#revision);
		this.#machines = {
			...this.#machines,
			marks: serverMachineMarks(this.#snapshot, DEMO_MACHINES, 'local', true),
		};
		return projectServerSnapshot(this.#snapshot, this.#intl);
	}

	#afterPublication(): void {
		const index = new Map<string, DemoLocated>();
		for (const workspace of this.world.workspaces) {
			for (const tab of workspace.tabs) {
				for (const panel of demoPanelsOf(tab.root)) {
					for (const presentation of [panel.primary, ...panel.children]) {
						index.set(presentation.presentationId, { panel, tab, workspace });
					}
				}
			}
		}
		this.#index = index;
		// A terminal the Workbench no longer holds ends, as closing its Panel ends it.
		for (const presentationId of this.#records.keys()) {
			if (!index.has(presentationId) && !this.#standalone.has(presentationId)) {
				this.endTerminal(presentationId);
			}
		}
		this.agentReports.retain(new Set(index.keys()));
		for (const record of this.#records.values()) {
			// A publication drops what a Presentation reported, so a returning one reports again.
			if (record.applied === null) this.#applyMetadata(record);
		}
		this.#refreshLocations();
		for (const listener of this.#publicationListeners) listener();
		for (const listener of this.#pageListeners) listener();
		this.#interfaceChanged();
	}

	/** The theme gave the terminals another background, so each CLI looks again at what it finds. */
	#backgroundChanged(): void {
		const background = this.#options.terminalBackground.current();
		if (background === this.#background) return;
		this.#background = background;
		for (const record of this.#records.values()) record.presentation.terminal.refresh();
		for (const listener of this.#statusListeners) listener();
	}

	#localeChanged(): void {
		const locale = this.#options.locale.current();
		if (locale === this.#intl.locale) return;
		this.#intl = createOrchbeeIntl(locale);
		this.publish();
		for (const record of this.#records.values()) record.presentation.terminal.refresh();
	}

	#refreshLocations(): void {
		const next = new Map<string, WorkbenchWorkspaceLocation>();
		let changed = this.#locations.size !== this.world.workspaces.length;
		for (const workspace of this.world.workspaces) {
			const { ahead, behind, branch } = workspace.repository;
			const folder = this.place(workspace.path).display;
			const previous = this.#locations.get(workspace.workspaceId);
			if (
				previous !== undefined &&
				previous.folder === folder &&
				previous.git?.branch === branch &&
				previous.git.divergence?.ahead === ahead &&
				previous.git.divergence.behind === behind
			) {
				next.set(workspace.workspaceId, previous);
				continue;
			}
			changed = true;
			next.set(workspace.workspaceId, {
				folder,
				git: { branch, changes: null, divergence: { ahead, behind } },
				heldName: null,
			});
		}
		if (!changed) return;
		this.#locations = next;
		for (const listener of this.#locationListeners) listener();
	}

	/** The Workspaces in Sidebar order: the Projects' first, then those outside any Project. */
	#sidebarOrder(): DemoWorldWorkspace[] {
		return [
			...this.world.projects.flatMap((project) =>
				this.world.workspaces.filter((workspace) => workspace.projectId === project.projectId),
			),
			...this.world.workspaces.filter((workspace) => workspace.projectId === null),
		];
	}

	/** The Agents in Sidebar order, and what a cursor into their list records of the read. */
	#listAgents(): DemoAgentList {
		const agents: DemoAgentListing[] = [];
		for (const workspace of this.#sidebarOrder()) {
			for (const tab of workspace.tabs) {
				for (const panel of demoPanelsOf(tab.root)) {
					const handle = `panel:0x${trimmedHex(panel.panelId)}`;
					for (const presentation of [panel.primary, ...panel.children]) {
						const agent = this.agentIn(presentation.presentationId);
						if (agent === null) continue;
						const status = presentation.terminal.status();
						const report = status.agent;
						if (report === null) continue;
						agents.push({
							agent: report.label,
							directory: status.directory,
							handle,
							state: agent.reportedState,
							target:
								presentation === panel.primary
									? handle
									: `terminal:0x${trimmedHex(presentation.presentationId)}`,
						});
					}
				}
			}
		}
		return {
			agents,
			basis: {
				reports: String(this.#reportRevision),
				session: this.world.sessionId,
				workbench: String(this.revision),
			},
		};
	}

	/**
	 * The terminal a `panel:0x…` or `terminal:0x…` handle names, with where it stands. A leading `@`,
	 * which earlier versions printed, is accepted too.
	 */
	#presentationByHandle(
		target: string,
	): { readonly located: DemoLocated; readonly presentationId: string } | null {
		const handle = target.replace(/^@/u, '');
		for (const [presentationId, located] of this.#index) {
			const { panel } = located;
			const matches =
				presentationId === panel.primary.presentationId
					? handle === `panel:0x${trimmedHex(panel.panelId)}`
					: handle === `terminal:0x${trimmedHex(presentationId)}`;
			if (matches) return { located, presentationId };
		}
		return null;
	}

	/**
	 * Starts an Agent beside a reference Panel, as `orchbee agent start` does: the Panel a handle
	 * names, or else the one whose terminal `caller` is.
	 */
	public startAgent(request: DemoAgentStartRequest, caller: string | null): DemoAgentStartOutcome {
		const callerPanel = caller === null ? undefined : this.#index.get(caller);
		let located: DemoLocated | undefined;
		if (request.panel === null) {
			located = callerPanel;
		} else {
			const found = this.#presentationByHandle(request.panel);
			located =
				found === null || found.presentationId !== found.located.panel.primary.presentationId
					? undefined
					: found.located;
		}
		if (located === undefined) return { kind: 'no-panel' };
		const { panel, tab, workspace } = located;
		const panelHandle = `panel:0x${trimmedHex(panel.panelId)}`;
		const directory = this.directoryOf(panel.primary);
		if (request.place === 'here') {
			if (callerPanel?.panel === panel) return { kind: 'own-panel' };
			const shell = this.shellIn(panel.primary.presentationId);
			if (shell === null || this.busy(panel.primary.presentationId)) {
				return { kind: 'busy', panel: panelHandle };
			}
			shell.run(posixCommandLine(demoAgentLook(request.label).command, request.arguments));
			if (request.focus) this.reveal(panel.primary.presentationId);
			return {
				kind: 'started',
				panel: panelHandle,
				presentationId: panel.primary.presentationId,
				terminal: null,
			};
		}
		if (
			(request.place === 'split-right' || request.place === 'split-down') &&
			demoPanelsOf(tab.root).length >= MAXIMUM_CLI_PANELS
		) {
			return { kind: 'no-room' };
		}
		const started = this.newAgent(workspace, directory, request.label, request.arguments);
		let outcome: DemoAgentStartOutcome;
		if (request.place === 'child') {
			this.addChild(panel, started);
			outcome = {
				kind: 'started',
				panel: panelHandle,
				presentationId: started.presentationId,
				terminal: `terminal:0x${trimmedHex(started.presentationId)}`,
			};
		} else if (request.place === 'new-tab') {
			// The Server adds the Tab after the Workspace's last one, whichever Panel the start names.
			const added = this.addTab(workspace, this.panel(started));
			outcome = {
				kind: 'started',
				panel: `panel:0x${trimmedHex(demoPanelsOf(added.root)[0]?.panelId ?? '')}`,
				presentationId: started.presentationId,
				terminal: null,
			};
		} else {
			const created = this.splitPanel(
				tab,
				panel,
				request.place === 'split-right' ? 'right' : 'below',
				started,
			);
			outcome = {
				kind: 'started',
				panel: `panel:0x${trimmedHex(created.panelId)}`,
				presentationId: started.presentationId,
				terminal: null,
			};
		}
		this.publish();
		if (request.focus) this.reveal(started.presentationId);
		return outcome;
	}

	#replaceRepository(workspace: DemoWorldWorkspace, repository: DemoWorldRepository): void {
		workspace.repository = repository;
		for (const listener of this.#repositoryListeners) listener(workspace);
		this.#refreshLocations();
	}

	/** Splits `panel`, putting a new Panel with `presentation` on the `direction` side of it. */
	public splitPanel(
		tab: DemoWorldTab,
		panel: DemoWorldPanel,
		direction: 'above' | 'below' | 'left' | 'right',
		presentation: DemoWorldPresentation,
	): DemoWorldPanel {
		presentation.label = `${demoPanelsOf(tab.root).length + 1}`;
		const created = this.panel(presentation);
		const orientation = direction === 'left' || direction === 'right' ? 'horizontal' : 'vertical';
		const leading = direction === 'left' || direction === 'above';
		const split = this.split(orientation, leading ? created : panel, leading ? panel : created);
		tab.root = replaceDemoNode(tab.root, panel, split);
		return created;
	}

	/** Adds `presentation` as `panel`'s last child terminal, numbered as the CLI numbers one. */
	public addChild(panel: DemoWorldPanel, presentation: DemoWorldPresentation): void {
		const taken = new Set(
			[panel.primary, ...panel.children]
				.map((each) => each.label)
				.filter((label) => /^[0-9]+$/u.test(label))
				.map(Number),
		);
		let label = 2;
		while (taken.has(label)) label += 1;
		presentation.label = `${label}`;
		panel.children.push(presentation);
	}

	/** Takes a Panel out of its Tab, and the Tab out of its Workspace with its last Panel. */
	public removePanel(
		workspace: DemoWorldWorkspace,
		tab: DemoWorldTab,
		panel: DemoWorldPanel,
	): void {
		const root = removeDemoPanel(tab.root, panel);
		if (root === null) {
			workspace.tabs.splice(workspace.tabs.indexOf(tab), 1);
		} else {
			tab.root = root;
		}
	}

	/** The Split that holds `node`, with the side it holds it on. */
	public parentOf(tab: DemoWorldTab, node: DemoWorldNode): ReturnType<typeof demoParentOf> {
		return demoParentOf(tab.root, node);
	}

	/** The Panels of a Tab, in the order it lays them out. */
	public panelsOf(tab: DemoWorldTab): DemoWorldPanel[] {
		return demoPanelsOf(tab.root);
	}

	/** Every terminal of a Tab, main terminals and children. */
	public presentationsOf(tab: DemoWorldTab): DemoWorldPresentation[] {
		return demoPresentationsOf(tab.root);
	}
}
