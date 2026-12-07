import { websiteDemoMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { DemoAgent } from '../programs';
import { demoTextWidth } from '../screen';
import {
	diffDemoLines,
	type DemoSession,
	type DemoWorldPanel,
	type DemoWorldPresentation,
	type DemoWorldTab,
	type DemoWorldWorkspace,
} from '../session';
import { DEMO_AGENT_PROVIDERS, type DemoAgentLabel } from '../terminal';
import type { DemoCues, DemoTarget } from './demo-cues';
import { DemoStoryView } from './demo-cues';
import { demoCheckout } from './demoCheckout';
import { DemoWorker, demoWorkPlace, type DemoPace, type DemoWorkPlace } from './demo-work';
import { cargoDuration, TolvaBuild, type TolvaBuildError } from './tolva-build';
import {
	ALIGNED_ALLOCATOR,
	DEMO_FEATURED_MODULE,
	DEMO_PORT_MODULES,
	DEMO_PORT_TESTS,
	DEMO_PORT_ZIG_LINES,
	DEMO_SHARED_MODULE,
	demoPortCrate,
	demoPortFixes,
	demoPortPlan,
	demoPortRustPath,
	demoPortWrite,
	demoPortZigPath,
	TOLVA,
	type DemoPortModule,
} from './tolva-port';

/** One step of the tour: a short scene that ends standing still, in one of the chapters. */
interface DemoStep {
	/** Its chapter, from 0. */
	readonly chapter: number;
	/** Whether it opens a file in the code editor, which then starts while the step before stands. */
	readonly codeEditor?: boolean;
	play(cues: DemoCues): Promise<void>;
}

/** The Session's story, told in steps over one simulated machine. */
export interface DemoStory {
	/** The chapters' names; the steps fall into them in order. */
	readonly chapters: readonly MessageDescriptor[];
	/** The shell the command line window shows, outside every Workspace. */
	readonly cli: TerminalPresentationId;
	readonly steps: readonly DemoStep[];
	/** The terminal the terminal interface window shows, running `orchbee`. */
	readonly tui: TerminalPresentationId;
	/** What the window shows as the steps played so far left it. */
	readonly view: DemoStoryView;
}

type DemoPart = DemoPortModule['part'];

/** The Build & test Tab's Panels, by what each runs. */
interface DemoChecks {
	readonly baseline: DemoWorldPanel;
	readonly bench: DemoWorldPanel;
	readonly release: DemoWorldPanel;
	readonly suite: DemoWorldPanel;
	readonly tab: DemoWorldTab;
}

/** How the story is shown. */
export interface DemoStoryOptions {
	/**
	 * Whether the terminal interface's window stands beside the Desktop window from the start: the
	 * Desktop window then closes while the Agents work on, and the person approves from the terminal.
	 */
	readonly paired: boolean;
}

/** One field of an `orchbee` receipt: its localized name, and its value. */
interface DemoReceiptRow {
	readonly field: MessageDescriptor;
	readonly value: string;
}

const PARTS: readonly DemoPart[] = ['a', 'b', 'c'];
/** Brisk, so the port fills the window within seconds of the prompt. */
const PACE: DemoPace = { answerAfter: 30_000, beat: 350 };
/** A sub-Agent's pace: slower, so the Sidebar shows them all at work before they finish. */
const SUB_PACE: DemoPace = { answerAfter: 12_000, beat: 480 };
/** How long the question the tour answers itself waits, should the tour stop before it does. */
const TOUR_ANSWER_AFTER = 40_000;
/** Between two sub-Agents a lead starts. */
const CHILD_START_MILLISECONDS = 100;
/** How often a script waiting on other Agents looks at them again. */
const POLL_MILLISECONDS = 250;
/** The port takes hours; the Agents' clocks count five minutes for every second the demo plays. */
const TIME_SCALE = 300;
/** How much faster the Session's time runs while the tour lets the last hours of the port pass. */
const LAPSE_RATE = 6;
/**
 * The leads. Claude Code would run its long `orchbee agent wait` in the background and rest idle
 * meanwhile, so the coordinator's own wait for an idle lead would end at once: the leads are the
 * CLIs that wait in the foreground.
 */
const PART_LEADS: Readonly<Record<DemoPart, DemoAgentLabel>> = {
	a: 'opencode',
	b: 'codex',
	c: 'agy',
};
const PRODUCT_NAMES: Readonly<Record<DemoAgentLabel, string>> = {
	agy: 'Antigravity CLI',
	claude: 'Claude Code',
	codex: 'Codex',
	opencode: 'opencode',
};
/** The branch Claude Code makes its worktree on. */
const PORT_BRANCH = 'port/rust';
/** Where `orchbee worktree create` puts it with no `--path`: beside the repository, in a folder named after it. */
const PORT_WORKTREE = '../tolva-worktrees/port-rust';
/** The identity `orchbee worktree create` gives its operation: 16 random bytes in hexadecimal. */
const WORKTREE_OPERATION = '6f1c9e2a4b7d4c08a3e5f17b92d0c4e6';
/** The identity `orchbee layout set-split-ratio` gives its request, made the same way. */
const RATIO_REQUEST = 'b84e0d3f9a2c47e1865f3c0a7d19e2b5';
/** The outer split's share in the worktree's Tab: three columns of a third each. */
const LEAD_RATIO = 0.333;
const COMMIT = { hash: '3e8b1c4', subject: 'Port the runtime from Zig to Rust' } as const;
const PULL_REQUEST = '1874';
const FEATURED = DEMO_PORT_MODULES.find((module) => module.name === DEMO_FEATURED_MODULE);
/** The FFI crate's error until the allocator every module shares can give it aligned memory. */
const ALIGNED_ERROR: TolvaBuildError = {
	code: 'E0599',
	message: 'no method named `zeroed_aligned` found for struct `Allocator` in the current scope',
};
/**
 * What the Build & test Tab runs: the jobs of the repository's `bacon.toml`, which build the release
 * binary on every change and run the whole suite and the benchmarks on every binary it makes; and
 * the suite once on the Zig build, the baseline.
 */
const CHECK_COMMANDS = {
	baseline: 'zig build -Doptimize=ReleaseFast && ./zig-out/bin/tolva test test/js',
	bench: 'bacon bench',
	release: 'bacon release',
	suite: 'bacon suite',
} as const;
/** How Claude Code describes its background wait, which it names again when the wait ends. */
const LEADS_WAIT = 'Wait for the three leads to finish';

/** The same prompt typed again, however its spaces and closing stop fell. */
function normalizePrompt(prompt: string): string {
	return prompt
		.replaceAll(/\s+/gu, ' ')
		.trim()
		.replace(/[.。]$/u, '');
}

/** The first lines of a long result, then how many more there are, as an Agent CLI folds output. */
function folded(lines: readonly string[], shown = 2): string {
	const hidden = lines.length - shown;
	return hidden <= 0
		? lines.join('\n')
		: [...lines.slice(0, shown), `… +${hidden} lines`].join('\n');
}

function lineCount(text: string): number {
	return text.replace(/\n$/u, '').split('\n').length;
}

/** What `cargo build -p` prints once a module's crate compiles. */
function compiled(module: DemoPortModule): string {
	return `   Compiling ${demoPortCrate(module)} v0.1.0 (crates/${module.name})
    Finished \`dev\` profile [unoptimized + debuginfo] target(s) in ${cargoDuration(9 + module.zigLines / 90)}`;
}

/** What the runtime's test runner prints for a module's existing tests. */
function testRun(module: DemoPortModule, failing: number): string {
	const seconds = (1.4 + module.tests / 120).toFixed(1);
	return `${module.tests} tests: ${module.tests - failing} passed, ${failing} failed (${seconds}s)`;
}

/** The handle `orchbee` commands name a Tab or a Workspace by: its ID without leading zeros. */
function resourceHandle(kind: 'tab' | 'workspace', id: string): string {
	return `@${kind}:0x${id.replace(/^0+/u, '')}`;
}

/** A label as a command line passes it: bare when a shell reads it as one word, quoted otherwise. */
function shellWord(word: string): string {
	return /^[\p{L}\p{N}_./:@-]+$/u.test(word) ? word : `"${word}"`;
}

/**
 * The tour's story over Tolva, a JavaScript runtime written in Zig: one prompt to Claude Code ports
 * it to Rust in a worktree through three lead Agents and their 48 sub-Agents, while a Tab of its own
 * builds, tests and benchmarks every change; one sub-Agent needs the person; then the review and the
 * pull request, and the same Session in the terminal interface and on the command line.
 */
export function buildDemoStory(
	session: DemoSession,
	homeDirectory: string,
	{ paired }: DemoStoryOptions,
): DemoStory {
	const code = `${homeDirectory}/code`;
	const worktreePath = `${code}/tolva-worktrees/port-rust`;
	const { timeline } = session;
	const intl = (): IntlShape => session.context().intl;
	session.timeScale = TIME_SCALE;
	const build = new TolvaBuild({ path: worktreePath, timeScale: () => session.timeScale });
	for (const [name, command] of build.commands()) session.commands.set(name, command);
	const main = session.addWorkspace({
		label: 'tolva',
		path: `${code}/tolva`,
		project: null,
		repository: demoCheckout(TOLVA, 'main', { ahead: 0, behind: 0 }),
	});
	const claude = session.agentTerminal(main, 'claude');
	const claudePanel = session.panel(claude.presentation);
	const mainTab = session.addTab(main, claudePanel);
	// The prompt waits in Claude Code's composer for the tour to send it.
	session.input(claude.presentation.presentationId, {
		kind: 'text',
		text: intl().formatMessage(websiteDemoMessages.storyCoordinatorPrompt),
	});

	// The terminal interface and the command line run in the person's own terminal, beside the app.
	const tui = session.standaloneShell(main.path);
	session.shellIn(tui.presentationId)?.run('orchbee');
	const cli = session.standaloneShell(main.path);

	const view = new DemoStoryView(main.workspaceId);
	view.activeTabs.set(main.terminalContextId, mainTab.tabId);
	view.focusedPanels.set(mainTab.tabId, claudePanel.panelId);

	/** The worktree's Workspace, once Claude Code made it. */
	let port: {
		readonly leadPanel: DemoWorldPanel;
		readonly tab: DemoWorldTab;
		readonly workspace: DemoWorldWorkspace;
	} | null = null;
	let checks: DemoChecks | null = null;
	const leads = new Map<DemoPart, DemoWorldPanel>();
	/** When each lead, and each module's sub-Agent, finished. */
	const leadsDone = new Map<DemoPart, number>();
	const modulesDone = new Map<string, number>();
	const subAgents = new Map<string, string>();
	let coordinator: DemoAgent | null = null;
	let coordinatorDone = false;
	let allocatorChanged = false;

	const until = async (test: () => boolean): Promise<void> => {
		while (!test()) await timeline.wait(POLL_MILLISECONDS);
	};
	const portPlace = (): DemoWorkPlace | null =>
		port === null ? null : demoWorkPlace(session, port.workspace);

	/**
	 * What `orchbee agent wait` prints for each of `handles`, waited on one after another from
	 * `started`: each matches once its Agent finished, or at once when it already had.
	 */
	const waitReceipts = (
		handles: readonly string[],
		finishedAt: readonly (number | undefined)[],
		started: number,
	): string[] => {
		let from = started;
		return handles.map((handle, index) => {
			const matched = Math.max(from, finishedAt[index] ?? from);
			const elapsed =
				matched > from ? Math.round((matched - from) * TIME_SCALE) : 2 + ((index * 3) % 7);
			from = matched;
			return intl().formatMessage(websiteDemoMessages.cliWaitMatched, {
				conditions: 'idle',
				elapsed: String(elapsed),
				handle,
				sequence: String(7 + ((index * 5) % 9)),
			});
		});
	};

	/**
	 * An `orchbee` receipt as the real command prints it: what happened, each resource's field
	 * aligned under it, and what to run next once it started a terminal.
	 */
	const receipt = (
		summary: string,
		rows: readonly DemoReceiptRow[],
		started: DemoWorldPanel | null,
	): string[] => {
		const named = rows.map((row) => ({ field: intl().formatMessage(row.field), value: row.value }));
		const width = Math.max(0, ...named.map((row) => demoTextWidth(row.field)));
		const lines = [
			summary,
			...named.map(
				(row) => `${row.field}${' '.repeat(width - demoTextWidth(row.field) + 2)}${row.value}`,
			),
		];
		if (started !== null) {
			lines.push(
				intl().formatMessage(websiteDemoMessages.cliReceiptNext, {
					panel: session.panelHandle(started),
				}),
			);
		}
		return lines;
	};

	/** How a receipt reports the terminal a new Tab or Panel started. */
	const startedTerminal = (presentation: DemoWorldPresentation): DemoReceiptRow => ({
		field: websiteDemoMessages.cliReceiptTerminal,
		value: intl().formatMessage(websiteDemoMessages.cliReceiptStarted, {
			columns: presentation.terminal.size.columns,
			rows: presentation.terminal.size.rows,
		}),
	});

	const runSubAgent = async (
		agent: DemoAgent,
		module: DemoPortModule,
		index: number,
		prompt: string,
	): Promise<void> => {
		const place = portPlace();
		if (place === null) return;
		const worker = new DemoWorker(agent, place, SUB_PACE, {
			prompt,
			task: { message: websiteDemoMessages.storySubTask, values: { module: module.name } },
		});
		const crate = demoPortCrate(module);
		const buildCommand = `cargo build -p ${crate}`;
		const buildBeats = 4 + Math.round(module.zigLines / 500);
		const tests = `cargo run -q -- test test/js/${module.name}`;
		const testBeats = 3 + Math.round(module.tests / 200);
		const shared = module.name === DEMO_SHARED_MODULE;
		try {
			await worker.think(2 + ((index * 5) % 7));
			await worker.read(demoPortZigPath(module), module.zigLines);
			await worker.edit(demoPortWrite(module));
			build.change(module, {
				error: shared ? ALIGNED_ERROR : null,
				failing: module.failing[0] ?? 0,
			});
			if (shared) {
				await worker.run(
					buildCommand,
					`   Compiling ${crate} v0.1.0 (crates/${module.name})
error[${ALIGNED_ERROR.code}]: ${ALIGNED_ERROR.message}
error: could not compile \`${crate}\` (lib) due to 1 previous error`,
					{ beats: buildBeats },
				);
				await worker.say({ message: websiteDemoMessages.storySubShared });
				if (!(await worker.edit(ALIGNED_ALLOCATOR, { answerAfter: TOUR_ANSWER_AFTER }))) return;
				allocatorChanged = true;
				build.touch('tolva-bridge');
				build.change(module, { error: null, failing: module.failing[0] ?? 0 });
			}
			await worker.run(buildCommand, compiled(module), { beats: buildBeats });
			for (const [round, fix] of demoPortFixes(module).entries()) {
				await worker.run(tests, testRun(module, module.failing[round] ?? 0), { beats: testBeats });
				await worker.think(1);
				await worker.edit(fix);
				build.change(module, { error: null, failing: module.failing[round + 1] ?? 0 });
			}
			await worker.run(tests, testRun(module, 0), { beats: testBeats });
			await worker.say({
				message: websiteDemoMessages.storySubDone,
				values: { module: module.name, tests: module.tests },
			});
			worker.finish();
		} finally {
			modulesDone.set(module.name, timeline.now());
		}
	};

	const runLead = async (
		agent: DemoAgent,
		part: DemoPart,
		panel: DemoWorldPanel,
		prompt: string,
	): Promise<void> => {
		const place = portPlace();
		if (place === null) return;
		const label = PART_LEADS[part];
		const modules = DEMO_PORT_MODULES.filter((module) => module.part === part);
		const partName = part.toUpperCase();
		const worker = new DemoWorker(agent, place, PACE, {
			prompt,
			task: { message: websiteDemoMessages.storyLeadTask, values: { part: partName } },
		});
		try {
			await worker.think(1);
			await worker.read(`port/${part}.txt`);
			await worker.say({
				message: websiteDemoMessages.storyLeadPlan,
				values: { count: modules.length },
			});
			const panelHandle = session.panelHandle(panel);
			const children: string[] = [];
			const loopPrompt = intl().formatMessage(websiteDemoMessages.storySubPrompt, {
				module: '$m',
			});
			await worker.run(
				`for m in $(cat port/${part}.txt); do orchbee agent start ${DEMO_AGENT_PROVIDERS[label]} --child --panel ${panelHandle} -- "${loopPrompt}"; done`,
				async () => {
					const started: string[] = [];
					for (const [index, module] of modules.entries()) {
						if (index > 0) await timeline.wait(CHILD_START_MILLISECONDS);
						const outcome = session.startAgent(
							{ focus: false, label, panel: panelHandle, place: 'child' },
							null,
						);
						if (outcome.kind !== 'started' || outcome.terminal === null) continue;
						const subAgent = session.agentIn(outcome.presentationId);
						if (subAgent !== null) {
							const subPrompt = intl().formatMessage(websiteDemoMessages.storySubPrompt, {
								module: module.name,
							});
							void runSubAgent(subAgent, module, index, subPrompt);
						}
						subAgents.set(module.name, outcome.presentationId);
						children.push(outcome.terminal);
						started.push(
							intl().formatMessage(websiteDemoMessages.cliStartedChild, {
								panel: panelHandle,
								product: PRODUCT_NAMES[label],
								terminal: outcome.terminal,
							}),
						);
					}
					return folded(started);
				},
				{ beats: 1 },
			);
			await worker.say({ message: websiteDemoMessages.storyLeadWaiting });
			const waitStarted = timeline.now();
			await worker.run(
				`for t in ${children.join(' ')}; do orchbee agent wait --terminal $t --until idle; done`,
				async () => {
					await until(() => modules.every((module) => modulesDone.has(module.name)));
					const finishedAt = modules.map((module) => modulesDone.get(module.name));
					return folded(waitReceipts(children, finishedAt, waitStarted));
				},
				{ beats: 2 },
			);
			await worker.say({
				message: websiteDemoMessages.storyLeadDone,
				values: {
					count: modules.length,
					part: partName,
					tests: modules.reduce((total, module) => total + module.tests, 0),
				},
			});
			worker.finish();
		} finally {
			leadsDone.set(part, timeline.now());
		}
	};

	const leadPrompt = (part: DemoPart): string =>
		intl().formatMessage(websiteDemoMessages.storyLeadPrompt, {
			count: DEMO_PORT_MODULES.filter((module) => module.part === part).length,
			file: `port/${part}.txt`,
		});

	/** Starts a part's lead, as Claude Code does with `orchbee agent start`. */
	const startLead = (
		part: DemoPart,
		place: 'here' | 'split-right',
		beside: DemoWorldPanel,
	): string => {
		const label = PART_LEADS[part];
		const outcome = session.startAgent(
			{ focus: false, label, panel: session.panelHandle(beside), place },
			null,
		);
		if (outcome.kind !== 'started') return '';
		const located = session.locate(outcome.presentationId);
		const agent = session.agentIn(outcome.presentationId);
		if (located !== null && agent !== null) {
			leads.set(part, located.panel);
			void runLead(agent, part, located.panel, leadPrompt(part));
		}
		const message =
			place === 'here'
				? websiteDemoMessages.cliStartedHere
				: websiteDemoMessages.cliStartedSplitRight;
		return [
			intl().formatMessage(message, { panel: outcome.panel, product: PRODUCT_NAMES[label] }),
			intl().formatMessage(websiteDemoMessages.cliNext, {
				target: `--panel ${outcome.panel}`,
			}),
		].join('\n');
	};

	const leadCommand = (part: DemoPart, where: string): string =>
		`orchbee agent start ${DEMO_AGENT_PROVIDERS[PART_LEADS[part]]} ${where} -- "${leadPrompt(part)}"`;

	/** The commit's summary: each module's forward to Zig for its whole Rust, and the allocator's change. */
	const commitSummary = (workspace: DemoWorldWorkspace, paths: readonly string[]): string => {
		let insertions = 0;
		let deletions = 0;
		for (const module of DEMO_PORT_MODULES) {
			const written = demoPortWrite(module);
			if (!paths.includes(written.path)) continue;
			const kept = session.files.read(`${workspace.path}/${written.path}`) ?? written.replace;
			insertions += module.rustLines + lineCount(kept) - lineCount(written.replace);
			deletions += lineCount(written.find);
		}
		if (paths.includes(ALIGNED_ALLOCATOR.path)) {
			const diff = diffDemoLines(ALIGNED_ALLOCATOR.find, ALIGNED_ALLOCATOR.replace, 1);
			insertions += diff.filter((line) => line.sign === '+').length;
			deletions += diff.filter((line) => line.sign === '-').length;
		}
		const deleted = deletions === 1 ? '1 deletion(-)' : `${deletions} deletions(-)`;
		return ` ${paths.length} files changed, ${insertions} insertions(+), ${deleted}`;
	};

	/**
	 * Splits `panel` of the Build & test Tab, as `orchbee panel split` does: the new Panel's shell
	 * starts in the worktree.
	 */
	const splitCheck = (
		workspace: DemoWorldWorkspace,
		tab: DemoWorldTab,
		panel: DemoWorldPanel,
		direction: 'down' | 'right',
	): { readonly created: DemoWorldPanel; readonly receipt: string[] } => {
		const shell = session.newShell(workspace, workspace.path);
		const created = session.splitPanel(
			tab,
			panel,
			direction === 'right' ? 'right' : 'below',
			shell,
		);
		session.publish();
		return {
			created,
			receipt: receipt(
				intl().formatMessage(websiteDemoMessages.cliPanelSplit),
				[
					{ field: websiteDemoMessages.cliReceiptNewPanel, value: session.panelHandle(created) },
					{ field: websiteDemoMessages.cliReceiptPanel, value: session.panelHandle(panel) },
					{ field: websiteDemoMessages.cliReceiptDirection, value: direction },
					startedTerminal(shell),
				],
				created,
			),
		};
	};

	/**
	 * Names the leads' Tab and opens the Build & test Tab beside it, two by two, with what each of
	 * its terminals runs: as Claude Code does it, with `orchbee` commands alone.
	 */
	const openChecks = async (
		worker: DemoWorker,
		worktree: NonNullable<typeof port>,
	): Promise<void> => {
		const { workspace } = worktree;
		const portLabel = intl().formatMessage(websiteDemoMessages.storyTabPort);
		const buildLabel = intl().formatMessage(websiteDemoMessages.storyTabBuild);
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorTabs,
			values: { build: buildLabel, port: portLabel },
		});
		// What each command made, once it ran.
		const made: {
			baseline: DemoWorldPanel | null;
			bench: DemoWorldPanel | null;
			opened: { readonly panel: DemoWorldPanel; readonly tab: DemoWorldTab } | null;
			suite: DemoWorldPanel | null;
		} = { baseline: null, bench: null, opened: null, suite: null };
		await worker.run(
			`orchbee tab rename ${resourceHandle('tab', worktree.tab.tabId)} --label ${shellWord(portLabel)} && orchbee tab create --workspace ${resourceHandle('workspace', workspace.workspaceId)} --label ${shellWord(buildLabel)}`,
			() => {
				worktree.tab.label = portLabel;
				const shell = session.newShell(workspace, workspace.path);
				const panel = session.panel(shell);
				const tab = session.addTab(workspace, panel, { after: worktree.tab, label: buildLabel });
				session.publish();
				made.opened = { panel, tab };
				const quoted = (label: string): string => `"${label}"`;
				return folded(
					[
						...receipt(
							intl().formatMessage(websiteDemoMessages.cliTabRenamed, { label: portLabel }),
							[
								{
									field: websiteDemoMessages.cliReceiptTab,
									value: resourceHandle('tab', worktree.tab.tabId),
								},
								{ field: websiteDemoMessages.cliReceiptLabel, value: quoted(portLabel) },
							],
							null,
						),
						...receipt(
							intl().formatMessage(websiteDemoMessages.cliTabCreated, { label: buildLabel }),
							[
								{
									field: websiteDemoMessages.cliReceiptTab,
									value: resourceHandle('tab', tab.tabId),
								},
								{ field: websiteDemoMessages.cliReceiptPanel, value: session.panelHandle(panel) },
								{ field: websiteDemoMessages.cliReceiptLabel, value: quoted(buildLabel) },
								startedTerminal(shell),
							],
							panel,
						),
					],
					2,
				);
			},
			{ beats: 1 },
		);
		if (made.opened === null) return;
		const { tab } = made.opened;
		const release = made.opened.panel;
		await worker.run(
			`orchbee panel split ${session.panelHandle(release)} --direction right`,
			() => {
				const split = splitCheck(workspace, tab, release, 'right');
				made.suite = split.created;
				return folded(split.receipt, 2);
			},
			{ beats: 1 },
		);
		const right = made.suite;
		if (right === null) return;
		await worker.run(
			`orchbee panel split ${session.panelHandle(release)} --direction down && orchbee panel split ${session.panelHandle(right)} --direction down`,
			() => {
				const baseline = splitCheck(workspace, tab, release, 'down');
				const bench = splitCheck(workspace, tab, right, 'down');
				made.baseline = baseline.created;
				made.bench = bench.created;
				return folded([...baseline.receipt, ...bench.receipt], 2);
			},
			{ beats: 1 },
		);
		const { baseline, bench } = made;
		if (baseline === null || bench === null) return;
		const placed: DemoChecks = { baseline, bench, release, suite: right, tab };
		const runs = (['release', 'suite', 'baseline', 'bench'] as const).map((role) => ({
			command: CHECK_COMMANDS[role],
			panel: placed[role],
		}));
		await worker.run(
			runs
				.map(
					({ command, panel }) =>
						`orchbee terminal send ${session.panelHandle(panel)} --text "${command}" --enter`,
				)
				.join(' && '),
			() => {
				for (const { command, panel } of runs) {
					session.shellIn(panel.primary.presentationId)?.run(command);
				}
				checks = placed;
				return folded(
					runs.map(({ panel }) =>
						intl().formatMessage(websiteDemoMessages.cliTerminalSent, {
							terminal: panel.primary.presentationId,
						}),
					),
				);
			},
			{ beats: 1 },
		);
	};

	const coordinate = async (agent: DemoAgent, prompt: string): Promise<void> => {
		coordinator = agent;
		const worker = new DemoWorker(agent, demoWorkPlace(session, main), PACE, {
			prompt,
			task: { message: websiteDemoMessages.storyCoordinatorTask },
		});
		await worker.think(1);
		await worker.run(
			`orchbee worktree create --branch ${PORT_BRANCH}`,
			() => {
				// The command's own Workspace is the source, which the Server groups with the new one: in
				// a new Project named after the repository, since tolva belongs to none yet.
				const project = session.addProject('tolva');
				main.projectId = project.projectId;
				view.expandedProjectIds.push(project.projectId);
				const created = session.createWorkspace({
					label: PORT_BRANCH,
					path: worktreePath,
					project,
					repository: {
						ahead: 0,
						behind: 0,
						branch: PORT_BRANCH,
						changed: new Map(),
						commits: main.repository.commits,
						commonDirectory: `${main.path}/.git`,
						files: main.repository.files,
					},
				});
				port = { leadPanel: created.panel, tab: created.tab, workspace: created.workspace };
				return intl().formatMessage(websiteDemoMessages.cliWorktreeOpened, {
					branch: PORT_BRANCH,
					operation: WORKTREE_OPERATION,
					path: worktreePath,
					workspace: resourceHandle('workspace', created.workspace.workspaceId),
				});
			},
			{ beats: 2 },
		);
		const worktree = port;
		if (worktree === null) return;
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorPlan,
			values: { lines: DEMO_PORT_ZIG_LINES, modules: DEMO_PORT_MODULES.length },
		});
		await worker.run(
			`scripts/modules.sh --split 3 --out ${PORT_WORKTREE}/port`,
			() =>
				PARTS.map((part) => {
					session.editFile(worktree.workspace, `port/${part}.txt`, () => demoPortPlan(part));
					const modules = DEMO_PORT_MODULES.filter((module) => module.part === part);
					const lines = modules.reduce((total, module) => total + module.zigLines, 0);
					return `${part}.txt  ${modules.length} modules  ${lines} lines`;
				}).join('\n'),
			{ beats: 1 },
		);
		const first = worktree.leadPanel;
		await worker.run(
			leadCommand('a', `--here --panel ${session.panelHandle(first)}`),
			() => startLead('a', 'here', first),
			{ beats: 1 },
		);
		await worker.run(
			leadCommand('b', `--split right --panel ${session.panelHandle(first)}`),
			() => startLead('b', 'split-right', first),
			{ beats: 1 },
		);
		const second = leads.get('b') ?? first;
		await worker.run(
			leadCommand('c', `--split right --panel ${session.panelHandle(second)}`),
			() => startLead('c', 'split-right', second),
			{ beats: 1 },
		);
		await worker.run(
			`orchbee layout set-split-ratio --panel ${session.panelHandle(first)} --path root --ratio ${LEAD_RATIO}`,
			() => {
				const { root } = worktree.tab;
				if (root.kind !== 'split') return '';
				const baseRevision = String(session.revision);
				const previousRatio = root.ratio;
				root.ratio = LEAD_RATIO;
				session.publish();
				// The command's text is a heading over its JSON result, each object's keys in order, which
				// Claude Code folds after its first lines.
				const result = {
					effect: {
						action: 'layout.set-split-ratio',
						baseRevision,
						previousRatio,
						ratio: LEAD_RATIO,
						requestId: RATIO_REQUEST,
						result: { kind: 'configured', revision: String(session.revision) },
						sessionId: session.world.sessionId,
						split: {
							firstSlotId: root.first.slotId,
							secondSlotId: root.second.slotId,
							splitId: root.splitId,
						},
						tabId: worktree.tab.tabId,
						terminalContextId: worktree.workspace.terminalContextId,
					},
					observerFailure: null,
					scope: 'shared',
				};
				const heading = intl().formatMessage(websiteDemoMessages.cliSharedLayout);
				return folded([heading, ...JSON.stringify(result, null, 2).split('\n')], 4);
			},
			{ beats: 1 },
		);
		await openChecks(worker, worktree);
		const leadHandles = PARTS.map((part) => {
			const panel = leads.get(part);
			return panel === undefined ? '' : session.panelHandle(panel);
		});
		// Hours long, the wait runs in the background, as Claude Code runs a long command, and its end
		// starts the next turn.
		await worker.background(
			`for p in ${leadHandles.join(' ')}; do orchbee agent wait --panel $p --until idle; done`,
			{
				description: LEADS_WAIT,
				job: () => until(() => leadsDone.size === PARTS.length),
				waiting: { message: websiteDemoMessages.storyCoordinatorWaiting },
			},
		);
		const buildLabel = intl().formatMessage(websiteDemoMessages.storyTabBuild);
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorSuite,
			values: { build: buildLabel },
		});
		const checked: DemoChecks | null = checks;
		if (checked !== null) {
			await worker.run(
				`orchbee terminal read --panel ${session.panelHandle(checked.suite)} && orchbee terminal read --panel ${session.panelHandle(checked.bench)}`,
				async () => {
					await until(() => build.verified());
					// Each read prints bacon's whole screen, its badges and the run's output at the top.
					const screen = (panel: DemoWorldPanel): string[] =>
						session.readTerminal(panel.primary.presentationId, Number.MAX_SAFE_INTEGER) ?? [];
					return folded([...screen(checked.suite), ...screen(checked.bench)], 3);
				},
				{ beats: 1 },
			);
		}
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorCommit,
			values: { tests: DEMO_PORT_TESTS },
		});
		const committed = await worker.run(
			`git -C ${PORT_WORKTREE} add crates && git -C ${PORT_WORKTREE} commit -m "${COMMIT.subject}"`,
			() => {
				const paths = [...worktree.workspace.repository.changed.keys()].filter((path) =>
					path.startsWith('crates/'),
				);
				const summary = commitSummary(worktree.workspace, paths);
				session.commit(worktree.workspace, paths, COMMIT);
				return `[${PORT_BRANCH} ${COMMIT.hash}] ${COMMIT.subject}\n${summary}`;
			},
			{ ask: { answerAfter: null }, beats: 3 },
		);
		if (!committed) return;
		await worker.run(
			`git -C ${PORT_WORKTREE} push -u origin ${PORT_BRANCH}`,
			() => {
				session.push(worktree.workspace);
				return `To github.com:acme/tolva.git\n * [new branch]      ${PORT_BRANCH} -> ${PORT_BRANCH}\nbranch '${PORT_BRANCH}' set up to track 'origin/${PORT_BRANCH}'.`;
			},
			{ beats: 3 },
		);
		await worker.run(
			`gh pr create --base main --head ${PORT_BRANCH} --title "${COMMIT.subject}" --fill`,
			`https://github.com/acme/tolva/pull/${PULL_REQUEST}`,
			{ beats: 3 },
		);
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorDone,
			values: { pr: PULL_REQUEST, tests: DEMO_PORT_TESTS },
		});
		worker.finish();
		coordinatorDone = true;
	};

	const coordinatorPrompts = (): string[] =>
		[
			intl().formatMessage(websiteDemoMessages.storyCoordinatorPrompt),
			websiteDemoMessages.storyCoordinatorPrompt.defaultMessage,
		].map(normalizePrompt);

	session.handlePrompts((agent, workspace, prompt) => {
		if (
			workspace === main &&
			coordinator === null &&
			agent === claude.agent &&
			coordinatorPrompts().includes(normalizePrompt(prompt))
		) {
			void coordinate(agent, prompt);
		}
	});

	/** The sub-Agent a part's lead started first, which the tour opens in its child terminal. */
	const firstChild = (part: DemoPart): string | null =>
		leads.get(part)?.children[0]?.presentationId ?? null;
	const childCount = (part: DemoPart): number => leads.get(part)?.children.length ?? 0;
	const lead = claude.presentation.presentationId;
	/** The window the terminal interface and the shell show in. */
	const shownWindow: DemoTarget = paired ? { kind: 'interface' } : { kind: 'window' };

	const steps: DemoStep[] = [
		{
			// One prompt starts three leads in a worktree, and they start 48 sub-Agents.
			chapter: 0,
			play: async (cues) => {
				await cues.wait(300);
				await cues.note(
					websiteDemoMessages.noteOnePrompt,
					{ kind: 'panel', presentationId: lead },
					1_800,
				);
				await cues.press(lead, 'enter');
				await cues.until(() => port !== null);
				const worktree = port;
				if (worktree === null) return;
				const { workspaceId } = worktree.workspace;
				await cues.click(
					{ kind: 'sidebar-workspace', workspaceId },
					{ kind: 'workspace', workspaceId },
				);
				await cues.note(websiteDemoMessages.noteLeads, { kind: 'panels' }, 2_400);
				await cues.until(() =>
					PARTS.every(
						(part) =>
							childCount(part) ===
							DEMO_PORT_MODULES.filter((module) => module.part === part).length,
					),
				);
				await cues.note(
					websiteDemoMessages.noteChildren,
					{ kind: 'child-strip', presentationId: worktree.leadPanel.primary.presentationId },
					2_600,
				);
			},
		},
		{
			// A sub-Agent at work, in the child terminal its lead started: in the first part, whose
			// Panel stands first and shows whole beside the Sidebar.
			chapter: 0,
			play: async (cues) => {
				const working = firstChild('a');
				if (working === null) return;
				await cues.click(
					{ kind: 'child-item', presentationId: working },
					{ kind: 'terminal', presentationId: working },
				);
				await cues.note(
					websiteDemoMessages.noteWork,
					{ kind: 'panel', presentationId: working },
					3_500,
				);
			},
		},
		{
			// Folded away: the lead is back, and its strip and the Sidebar follow the rest. The last
			// part's sub-Agents are still starting, and its row unfolds in both Sidebars, under the
			// cursor in the Desktop window and from the keyboard in the terminal interface, so they go
			// from Starting to working there as rows.
			chapter: 0,
			play: async (cues) => {
				const working = firstChild('a');
				const worktree = port;
				const leadPanel = leads.get('a');
				const lastPanel = leads.get('c');
				if (
					working === null ||
					worktree === null ||
					leadPanel === undefined ||
					lastPanel === undefined
				) {
					return;
				}
				const leadTerminal = leadPanel.primary.presentationId;
				const lastLead = lastPanel.primary.presentationId;
				await cues.click(
					{ kind: 'child-item', presentationId: working },
					{ kind: 'terminal', presentationId: leadTerminal },
				);
				await cues.click(
					{ kind: 'sidebar-agent-fold', presentationId: lastLead },
					{ kind: 'sub-agents', presentationId: lastLead, shown: true },
				);
				session.unfoldInterfaceAgents(lastLead);
				await cues.note(
					websiteDemoMessages.noteSubAgents,
					{ kind: 'sidebar-agents', workspaceId: worktree.workspace.workspaceId },
					3_000,
				);
			},
		},
		{
			// The Build & test Tab builds, tests and benchmarks every change.
			chapter: 0,
			play: async (cues) => {
				await cues.until(() => checks !== null);
				const opened: DemoChecks | null = checks;
				if (opened === null) return;
				await cues.click(
					{ kind: 'tab', tabId: opened.tab.tabId },
					{ kind: 'tab', tabId: opened.tab.tabId },
				);
				await cues.note(websiteDemoMessages.noteBuild, { kind: 'panels' }, 3_500);
			},
		},
		{
			// A sub-Agent needs the person: the Port Tab says so, and they approve it in place.
			chapter: 1,
			play: async (cues) => {
				const worktree = port;
				const asking = (): string | null => subAgents.get(DEMO_SHARED_MODULE) ?? null;
				if (worktree === null) return;
				await cues.until(() => {
					const presentationId = asking();
					return (
						allocatorChanged ||
						(presentationId !== null && session.agentIn(presentationId)?.state === 'blocked')
					);
				});
				const waiting = asking();
				if (waiting === null) return;
				const portTab = { kind: 'tab', tabId: worktree.tab.tabId } as const;
				if (!allocatorChanged) {
					await cues.wait(400);
					await cues.note(websiteDemoMessages.noteNeedsYou, portTab, 2_600);
				}
				await cues.click(portTab, portTab);
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: waiting },
					{ kind: 'terminal', presentationId: waiting },
				);
				if (allocatorChanged) return;
				await cues.note(
					websiteDemoMessages.noteApprove,
					{ kind: 'panel', presentationId: waiting },
					2_200,
				);
				await cues.press(waiting, 'enter');
				await cues.wait(1_800);
			},
		},
		{
			// Hours pass: every part is done, and the whole suite passes on the Rust build. Beside the
			// terminal interface, the Desktop window closes meanwhile, leaving it the whole stage; the
			// cursor goes over to it, and the Agents work on.
			chapter: 2,
			play: async (cues) => {
				const opened: DemoChecks | null = checks;
				const worktree = port;
				if (opened === null || worktree === null) return;
				session.focusInterface({
					tabId: opened.tab.tabId,
					workspaceId: worktree.workspace.workspaceId,
				});
				if (paired) {
					await cues.show({ kind: 'desk', place: 'closed' });
					await cues.point({ kind: 'interface' });
				} else {
					await cues.click(
						{ kind: 'tab', tabId: opened.tab.tabId },
						{ kind: 'tab', tabId: opened.tab.tabId },
					);
				}
				await cues.lapse(() => claude.agent.state === 'blocked' || coordinatorDone, LAPSE_RATE);
				await cues.note(
					websiteDemoMessages.noteVerified,
					paired ? { kind: 'interface' } : { kind: 'panels' },
					3_000,
				);
			},
		},
		{
			// The review: Source Control lists every ported module, and a diff opens over the Panels.
			// Beside the terminal interface, the closed Desktop window opens again first, on the work
			// done, then takes the whole stage and hides its Sidebar, so however narrow the stage, the
			// File Bar has the room to stand beside the Panels.
			chapter: 2,
			codeEditor: true,
			play: async (cues) => {
				if (paired) {
					await cues.show({ kind: 'desk', place: 'focus' });
					await cues.show({ kind: 'desk', place: 'wide' });
					await cues.click({ kind: 'sidebar-toggle' }, { kind: 'sidebar', shown: false });
				}
				await cues.click({ kind: 'file-bar-toggle' }, { files: { open: true }, kind: 'files' });
				await cues.click(
					{ kind: 'file-bar-view', view: 'source-control' },
					{ files: { view: 'source-control' }, kind: 'files' },
				);
				await cues.note(websiteDemoMessages.noteSourceControl, { kind: 'file-bar-content' }, 2_600);
				if (FEATURED === undefined) return;
				const path = demoPortRustPath(FEATURED);
				await cues.click({ kind: 'scm-file', path }, { files: { diff: path }, kind: 'files' });
				await cues.note(websiteDemoMessages.noteDiff, { kind: 'diff' }, 3_500);
			},
		},
		{
			// The commit the person approves, and the one pull request. Beside the terminal interface,
			// the person opens Claude Code in the Desktop window and approves from the terminal.
			chapter: 2,
			play: async (cues) => {
				await cues.click({ kind: 'file-overlay-close' }, { files: { diff: null }, kind: 'files' });
				await cues.click({ kind: 'file-bar-toggle' }, { files: { open: false }, kind: 'files' });
				// With its Sidebar back and in its two thirds again, the Desktop window stands beside the
				// terminal window.
				if (paired) {
					await cues.click({ kind: 'sidebar-toggle' }, { kind: 'sidebar', shown: true });
					await cues.show({ kind: 'desk', place: 'focus' });
				}
				session.focusInterface({ tabId: mainTab.tabId, workspaceId: main.workspaceId });
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: lead },
					{ kind: 'terminal', presentationId: lead },
				);
				await cues.until(() => claude.agent.state === 'blocked' || coordinatorDone);
				// As the cursor crosses to it, the terminal interface's window takes two thirds.
				if (paired) await cues.show({ kind: 'desk', place: 'aside' });
				const approving: DemoTarget = paired
					? { kind: 'interface' }
					: { kind: 'panel', presentationId: lead };
				if (!coordinatorDone) {
					if (paired) await cues.point(approving);
					await cues.note(websiteDemoMessages.noteApproveCommit, approving, 2_600);
					await cues.press(lead, 'enter', approving);
					await cues.until(() => coordinatorDone);
				}
				await cues.note(websiteDemoMessages.notePr, approving, 2_600);
			},
		},
		{
			// The same Session in the terminal interface.
			chapter: 3,
			play: async (cues) => {
				const worktree = port;
				if (worktree !== null) {
					session.focusInterface({
						tabId: worktree.tab.tabId,
						workspaceId: worktree.workspace.workspaceId,
					});
				}
				await cues.show({ kind: 'window', mode: 'tui' });
				await cues.point(shownWindow);
				await cues.note(websiteDemoMessages.noteTui, shownWindow, 3_500);
			},
		},
		{
			// And on the command line, where scripts and other Agents reach every Agent.
			chapter: 3,
			play: async (cues) => {
				await cues.show({ kind: 'window', mode: 'cli' });
				await cues.point(shownWindow);
				await cues.type(cli.presentationId, 'orchbee agent list --limit 6');
				await cues.wait(800);
				await cues.note(websiteDemoMessages.noteCli, shownWindow, 3_000);
				await cues.type(
					cli.presentationId,
					`orchbee agent read --panel ${session.panelHandle(claudePanel)} --lines 10`,
				);
				await cues.wait(1_500);
			},
		},
	];

	return {
		chapters: [
			websiteDemoMessages.chapterOnePrompt,
			websiteDemoMessages.chapterNeedsYou,
			websiteDemoMessages.chapterReview,
			websiteDemoMessages.chapterInterfaces,
		],
		cli: cli.presentationId,
		steps,
		tui: tui.presentationId,
		view,
	};
}
