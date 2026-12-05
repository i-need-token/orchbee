import { createOrchbeeIntl, websiteDemoMessages, type IntlShape } from '@orchbee/i18n';
import {
	TerminalPresentationIdSchema,
	type TerminalPresentationId,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import type { ApplicationLocaleSource } from '../../../application-locale';
import {
	WorkbenchProjectWorkspaceRuntime,
	type WorkbenchAgentNavigationInput,
	type WorkbenchAgentNavigationSubscription,
	type WorkbenchClientView,
	type WorkbenchPublication,
	type WorkbenchWorkspaceLocation,
	type WorkbenchWorkspaceLocationSource,
} from '../../../workbench';
import {
	nameServerTerminalTitle,
	projectServerSnapshot,
	readServerTerminalTask,
} from '../../server-workbench';
import type { DemoClock } from '../DemoClock';
import { DemoIdentifiers } from '../DemoIdentifiers';
import { DemoTicker, DemoTimeline } from '../demo-timeline';
import {
	DemoAgent,
	DemoShell,
	demoAgentLook,
	type DemoAgentListing,
	type DemoAgentPromptOutcome,
	type DemoAgentStartOutcome,
	type DemoAgentStartRequest,
	type DemoRepository,
	type DemoShellEnvironment,
	type DemoShellPlace,
} from '../programs';
import { DemoStyleTable, type DemoLine } from '../screen';
import {
	DemoFrameClock,
	DemoTerminal,
	DemoTerminalProjectionClient,
	type DemoAgentLabel,
	type DemoProgram,
	type DemoProgramHost,
	type DemoRenderContext,
} from '../terminal';
import { buildDemoSnapshot } from './buildDemoSnapshot';
import { DemoAgentReports } from './DemoAgentReports';
import { DemoFiles } from './DemoFiles';
import {
	demoPanelsOf,
	demoParentOf,
	demoPresentationsOf,
	removeDemoPanel,
	replaceDemoNode,
	type DemoWorld,
	type DemoWorldNode,
	type DemoWorldPanel,
	type DemoWorldPresentation,
	type DemoWorldProject,
	type DemoWorldRepository,
	type DemoWorldSplit,
	type DemoWorldTab,
	type DemoWorldWorkspace,
} from './demo-world';
import { diffDemoText } from './demo-diff';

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
	/** What times frames; null times them with a timeout. */
	readonly view: FrameView | null;
}

/**
 * Runs a prompt the demo has a script for, as a scene's own Agents run theirs; false leaves the
 * Agent to answer it as a demo answers any prompt.
 */
export type DemoPromptHandler = (
	agent: DemoAgent,
	workspace: DemoWorldWorkspace,
	prompt: string,
) => boolean;

export interface DemoWorkspaceSeed {
	readonly label: string;
	readonly path: string;
	readonly project: DemoWorldProject | null;
	readonly repository: DemoWorldRepository;
}

export interface DemoShellSeed {
	/** Where the shell starts; the Workspace's folder by default. */
	readonly directory?: string | undefined;
	/** Whether it first says it is a demo and how to see its commands. */
	readonly greet?: boolean | undefined;
	readonly suggestions?: readonly string[] | undefined;
}

/** One terminal of the Session with what runs in it. */
interface DemoTerminalRecord {
	/** What the Workbench was last told of the terminal's title and directory, in which language. */
	applied: { readonly directory: string; readonly locale: string; readonly title: string } | null;
	readonly presentation: DemoWorldPresentation;
	readonly shell: DemoShell;
	readonly timeline: DemoTimeline;
	readonly workspace: DemoWorldWorkspace;
}

interface DemoLocated {
	readonly panel: DemoWorldPanel;
	readonly tab: DemoWorldTab;
	readonly workspace: DemoWorldWorkspace;
}

function trimmedHex(identifier: string): string {
	return identifier.replace(/^0+/u, '');
}

/**
 * The simulated Session: its Projects, Workspaces, Tabs and Panels, each terminal's programs, and
 * what the Server publishes of them. Every change commits here at once and reaches the Workbench as
 * a published snapshot, as a Server's would.
 */
export class DemoSession {
	public readonly agentReports = new DemoAgentReports();
	public readonly files = new DemoFiles();
	public readonly identifiers = new DemoIdentifiers();
	public readonly projectionClient: DemoTerminalProjectionClient;
	public readonly ticker: DemoTicker;
	public readonly timeline: DemoTimeline;
	public readonly world: DemoWorld;

	readonly #agents = new Map<string, DemoAgent>();
	readonly #clock: DemoFrameClock;
	readonly #fileListeners = new Set<(workspace: DemoWorldWorkspace, path: string) => void>();
	readonly #locationListeners = new Set<() => void>();
	readonly #navigators = new Set<(input: WorkbenchAgentNavigationInput) => void>();
	readonly #options: DemoSessionOptions;
	readonly #publicationListeners = new Set<() => void>();
	readonly #records = new Map<string, DemoTerminalRecord>();
	readonly #repositories = new WeakMap<DemoWorldWorkspace, DemoRepository>();
	readonly #styles = new DemoStyleTable();
	#index = new Map<string, DemoLocated>();
	#intl: IntlShape;
	#locations: ReadonlyMap<string, WorkbenchWorkspaceLocation> = new Map();
	#promptHandler: DemoPromptHandler | null = null;
	#revision = 0;
	#runtime: WorkbenchProjectWorkspaceRuntime | null = null;
	#snapshot: WorkbenchSnapshot | null = null;
	#stopLocale: (() => void) | null = null;

	public readonly locations: WorkbenchWorkspaceLocationSource = {
		getSnapshot: () => this.#locations,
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

	public constructor(options: DemoSessionOptions) {
		this.#options = options;
		this.#intl = createOrchbeeIntl(options.locale.current());
		this.#clock = new DemoFrameClock(options.view);
		this.timeline = new DemoTimeline(options.clock);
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
	}

	/** The Workbench's model of the Session; present once {@link start} ran. */
	public get runtime(): WorkbenchProjectWorkspaceRuntime {
		if (this.#runtime === null) throw new Error('The simulated Session has not started.');
		return this.#runtime;
	}

	public context(): DemoRenderContext {
		return { intl: this.#intl };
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
		return workspace;
	}

	/** A terminal running the login shell in `workspace`. */
	public shellTerminal(
		workspace: DemoWorldWorkspace,
		seed: DemoShellSeed = {},
	): DemoWorldPresentation {
		return this.#createTerminal(workspace, seed.directory ?? workspace.path, seed);
	}

	/** A terminal where someone started `label`'s CLI from the shell, which now shows its welcome. */
	public agentTerminal(
		workspace: DemoWorldWorkspace,
		label: DemoAgentLabel,
		directory = workspace.path,
	): { readonly agent: DemoAgent; readonly presentation: DemoWorldPresentation } {
		const presentation = this.#createTerminal(workspace, directory, {});
		this.shellIn(presentation.presentationId)?.run(demoAgentLook(label).command);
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

	/** Adds a Tab after `after`, or last; its terminals are numbered as the Server numbers them. */
	public addTab(
		workspace: DemoWorldWorkspace,
		root: DemoWorldNode,
		options: { readonly after?: DemoWorldTab | undefined; readonly label?: string | null } = {},
	): DemoWorldTab {
		const tab: DemoWorldTab = {
			label: options.label ?? null,
			root,
			tabId: this.identifiers.next(),
		};
		for (const [index, panel] of demoPanelsOf(root).entries()) {
			panel.primary.label = `${index + 1}`;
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

	/** Whether the program in a terminal's foreground is busy, so a close would end something. */
	public busy(presentationId: string): boolean {
		const record = this.#records.get(presentationId);
		if (record === undefined) return false;
		return record.presentation.terminal.foreground !== record.shell || record.shell.running;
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

	/** Gives the prompts a person sends with `orchbee agent` to `handler` first. */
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
	public reveal(presentationId: TerminalPresentationId): void {
		const located = this.#index.get(presentationId);
		if (located === undefined) return;
		const input: WorkbenchAgentNavigationInput = {
			presentationId,
			terminal: true,
			workspaceId: located.workspace.workspaceId,
		};
		for (const navigate of this.#navigators) navigate(input);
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

	/** A new terminal running the shell, as a new Tab, split or child terminal gets. */
	public newShell(workspace: DemoWorldWorkspace, directory: string): DemoWorldPresentation {
		return this.#createTerminal(workspace, directory, { greet: true });
	}

	/** A new terminal where the shell started `label` right away, as `orchbee agent start` does. */
	public newAgent(
		workspace: DemoWorldWorkspace,
		directory: string,
		label: DemoAgentLabel,
	): DemoWorldPresentation {
		return this.agentTerminal(workspace, label, directory).presentation;
	}

	/** The directory a Panel's main terminal stands in now. */
	public directoryOf(presentation: DemoWorldPresentation): string {
		return presentation.terminal.status().directory;
	}

	public dispose(): void {
		this.#stopLocale?.();
		for (const presentationId of this.#records.keys()) this.endTerminal(presentationId);
		this.projectionClient.dispose();
		this.#clock.dispose();
		this.timeline.dispose();
		this.agentReports.dispose();
		this.#publicationListeners.clear();
		this.#fileListeners.clear();
		this.#locationListeners.clear();
		this.#navigators.clear();
	}

	/** A folder as a shell shows and uses it, with its repository as it is whenever it is read. */
	public place(path: string): DemoShellPlace {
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
		const repositoryOf = (): DemoRepository | null =>
			owner === null ? null : this.#repositoryOf(owner);
		return {
			display,
			path,
			get repository(): DemoRepository | null {
				return repositoryOf();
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
		this.#repositories.delete(workspace);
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
		workspace: DemoWorldWorkspace,
		directory: string,
		seed: DemoShellSeed,
	): DemoWorldPresentation {
		const presentationId = TerminalPresentationIdSchema.parse(this.identifiers.next());
		const terminalId = this.identifiers.next();
		const timeline = this.timeline.scope();
		const shellHolder: { shell?: DemoShell } = {};
		const terminal = new DemoTerminal({
			clock: this.#clock,
			context: () => this.context(),
			keepUnshownScreens: this.#options.keepUnshownScreens,
			onStatusChanged: () => this.#statusChanged(presentationId),
			program: (host) => {
				const shell = new DemoShell({
					environment: this.#environment(presentationId, workspace, timeline),
					greet: seed.greet ?? false,
					host,
					place: this.place(directory),
					suggestions: seed.suggestions,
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
		workspace: DemoWorldWorkspace,
		timeline: DemoTimeline,
	): DemoShellEnvironment {
		return {
			agentProgram:
				(label, preamble, place) =>
				(host): DemoProgram =>
					this.#createAgent(presentationId, label, preamble, place, host, timeline),
			listAgents: () => this.#listAgents(),
			listDirectory: (path) => this.files.list(path),
			promptAgent: (handle, text) => this.#promptAgent(handle, text),
			readFile: (path) => this.files.read(path),
			resolveDirectory: (from, target) => this.#resolveDirectory(from, target),
			startAgent: (request) => this.#startAgent(presentationId, workspace, request),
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
			path: place.path,
			preamble,
			reply: () => ({
				message: {
					message: websiteDemoMessages.agentReply,
					values: { product: look.productName },
				},
				read: place.repository === null ? 'README.md' : 'package.json',
			}),
			ticker: this.ticker,
			timeline,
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
			if (!index.has(presentationId)) this.endTerminal(presentationId);
		}
		this.agentReports.retain(new Set(index.keys()));
		for (const record of this.#records.values()) {
			// A publication drops what a Presentation reported, so a returning one reports again.
			if (record.applied === null) this.#applyMetadata(record);
		}
		this.#refreshLocations();
		for (const listener of this.#publicationListeners) listener();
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
				git: { branch, divergence: { ahead, behind } },
				heldName: null,
			});
		}
		if (!changed) return;
		this.#locations = next;
		for (const listener of this.#locationListeners) listener();
	}

	#repositoryOf(workspace: DemoWorldWorkspace): DemoRepository {
		const known = this.#repositories.get(workspace);
		if (known !== undefined) return known;
		const { ahead, branch, changed, commits, files } = workspace.repository;
		const changes = [...changed]
			.map(([path, before]) => ({
				path,
				state: before === null ? ('added' as const) : ('modified' as const),
			}))
			.sort((left, right) => left.path.localeCompare(right.path, 'en'));
		const repository: DemoRepository = {
			ahead,
			branch,
			changes,
			diff: changes.flatMap(({ path }) =>
				diffDemoText(path, changed.get(path) ?? null, files.get(path) ?? ''),
			),
			log: commits.map((commit, index) => {
				let refs: string | null = null;
				if (index === 0)
					refs = ahead === 0 ? `HEAD -> ${branch}, origin/${branch}` : `HEAD -> ${branch}`;
				else if (index === ahead) refs = `origin/${branch}`;
				return { hash: commit.hash, refs, subject: commit.subject };
			}),
		};
		this.#repositories.set(workspace, repository);
		return repository;
	}

	#resolveDirectory(from: DemoShellPlace, target: string): DemoShellPlace | null {
		const home = this.#options.homeDirectory;
		let base: string;
		let rest: string;
		if (target === '' || target === '~') {
			base = home;
			rest = '';
		} else if (target.startsWith('~/')) {
			base = home;
			rest = target.slice(2);
		} else if (target.startsWith('/')) {
			base = '/';
			rest = target.slice(1);
		} else {
			base = from.path;
			rest = target;
		}
		const parts = base.split('/').filter((part) => part.length > 0);
		for (const part of rest.split('/')) {
			if (part === '' || part === '.') continue;
			if (part === '..') parts.pop();
			else parts.push(part);
		}
		const path = `/${parts.join('/')}`;
		return this.files.isFolder(path) ? this.place(path) : null;
	}

	/** The Agents in Sidebar order: Projects' Workspaces first, then those outside any Project. */
	#listAgents(): DemoAgentListing[] {
		const ordered = [
			...this.world.projects.flatMap((project) =>
				this.world.workspaces.filter((workspace) => workspace.projectId === project.projectId),
			),
			...this.world.workspaces.filter((workspace) => workspace.projectId === null),
		];
		const listings: DemoAgentListing[] = [];
		for (const workspace of ordered) {
			for (const tab of workspace.tabs) {
				for (const panel of demoPanelsOf(tab.root)) {
					for (const presentation of [panel.primary, ...panel.children]) {
						const agent = this.agentIn(presentation.presentationId);
						if (agent === null) continue;
						const status = presentation.terminal.status();
						const report = status.agent;
						if (report === null) continue;
						listings.push({
							agent: report.label,
							directory: this.place(status.directory).display,
							handle:
								presentation === panel.primary
									? `@panel:0x${trimmedHex(panel.panelId)}`
									: `@terminal:0x${trimmedHex(presentation.presentationId)}`,
							name:
								(agent.look.titleNamesTask ? readServerTerminalTask(status.title) : null) ??
								agent.look.productName,
							state: report.state,
						});
					}
				}
			}
		}
		return listings;
	}

	#promptAgent(handle: string, text: string): DemoAgentPromptOutcome {
		for (const [presentationId, located] of this.#index) {
			const { panel } = located;
			const panelHandle = `@panel:0x${trimmedHex(panel.panelId)}`;
			const matches =
				presentationId === panel.primary.presentationId
					? handle === panelHandle
					: handle === `@terminal:0x${trimmedHex(presentationId)}`;
			if (!matches) continue;
			const agent = this.agentIn(presentationId);
			if (agent === null) return { kind: 'missing' };
			this.#prompt(agent, located.workspace, text);
			return { kind: 'sent', panel: panelHandle };
		}
		return { kind: 'missing' };
	}

	#prompt(agent: DemoAgent, workspace: DemoWorldWorkspace, prompt: string): void {
		if (this.#promptHandler?.(agent, workspace, prompt) !== true) agent.submit(prompt);
	}

	#startAgent(
		presentationId: string,
		workspace: DemoWorldWorkspace,
		request: DemoAgentStartRequest,
	): DemoAgentStartOutcome {
		const located = this.#index.get(presentationId);
		const record = this.#records.get(presentationId);
		if (located === undefined || record === undefined) return { kind: 'no-room' };
		const directory = record.shell.place.path;
		const { panel, tab } = located;
		if (
			(request.place === 'split-right' || request.place === 'split-down') &&
			demoPanelsOf(tab.root).length >= MAXIMUM_CLI_PANELS
		) {
			return { kind: 'no-room' };
		}
		const started = this.newAgent(workspace, directory, request.label);
		let outcome: DemoAgentStartOutcome;
		if (request.place === 'child') {
			this.addChild(panel, started);
			outcome = {
				kind: 'started',
				panel: `@panel:0x${trimmedHex(panel.panelId)}`,
				terminal: `@terminal:0x${trimmedHex(started.presentationId)}`,
			};
		} else if (request.place === 'new-tab') {
			const added = this.addTab(workspace, this.panel(started), { after: tab });
			outcome = {
				kind: 'started',
				panel: `@panel:0x${trimmedHex(demoPanelsOf(added.root)[0]?.panelId ?? '')}`,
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
				panel: `@panel:0x${trimmedHex(created.panelId)}`,
				terminal: null,
			};
		}
		this.publish();
		const agent = this.agentIn(started.presentationId);
		if (request.prompt !== null && agent !== null) this.#prompt(agent, workspace, request.prompt);
		this.reveal(started.presentationId);
		return outcome;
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

	/** Every terminal of a Tab, main terminals and children. */
	public presentationsOf(tab: DemoWorldTab): DemoWorldPresentation[] {
		return demoPresentationsOf(tab.root);
	}
}
