import { websiteDemoMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { GitComparedChange } from '../../../file-session';
import { BUILD_BOX, MAC_MINI, type DemoMachine } from '../demo-machines';
import { demoAgentLook, type DemoAgent } from '../programs';
import { demoTextWidth } from '../screen';
import {
	diffDemoLines,
	type DemoSession,
	type DemoWorldPanel,
	type DemoWorldPresentation,
	type DemoWorldTab,
	type DemoWorldWorkspace,
} from '../session';
import { DEMO_AGENT_PROVIDERS, type DemoAgentLabel, type DemoText } from '../terminal';
import type { DemoCues, DemoTarget } from './demo-cues';
import { DemoStoryView } from './demo-cues';
import { demoCheckout } from './demoCheckout';
import { DemoWorker, demoWorkPlace, type DemoPace, type DemoWorkPlace } from './demo-work';
import { cargoBuildOutput, cargoDuration, DEMO_BENCH_COMMAND, TolvaBuild } from './tolva-build';
import {
	ALIGNED_ALLOCATOR,
	DEMO_PORT_MODULES,
	DEMO_PORT_PARTS,
	DEMO_PORT_TESTS,
	DEMO_PORT_ZIG_LINES,
	DEMO_SHARED_MODULE,
	demoPartModules,
	demoPortCompileError,
	demoPortCrate,
	demoPortFixes,
	demoPortPlan,
	demoPortWrites,
	demoPortZigPath,
	TOLVA,
	type DemoPortCompileError,
	type DemoPortModule,
} from './tolva-port';
import { tolvaHistory } from './tolvaHistory';

/** One step of the tour: a short scene that ends standing still, in one of the chapters. */
interface DemoStep {
	/** Its chapter, from 0. */
	readonly chapter: number;
	/** Whether it opens a file in the code editor, which then starts while the step before stands. */
	readonly codeEditor?: boolean;
	play(cues: DemoCues): Promise<void>;
	/**
	 * Whether it plays to its end, faster, when a page that scrolls the story asks for a later step
	 * while it plays, rather than stopping at once: the opening, which a visitor who scrolls down to
	 * the demo in one go would otherwise never see.
	 */
	readonly whole?: boolean;
}

/** The story of one simulated Session across local and remote terminals. */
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

/** The worktree's Workspace, once Claude Code made it, with the Tab and shell it opened with. */
interface DemoPort {
	readonly panel: DemoWorldPanel;
	readonly tab: DemoWorldTab;
	readonly workspace: DemoWorldWorkspace;
}

/** The Build & test Tab's Panels, by what each runs. */
interface DemoChecks {
	readonly baseline: DemoWorldPanel;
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
/** The port takes hours: the story counts five minutes for every second the demo plays. */
const TIME_SCALE = 300;
/** A turn of Claude Code's takes minutes, so the story slows while one runs. */
const CLAUDE_SCALE = 18;
/** The story starts at twenty past nine in the morning, in seconds after midnight. */
const START_OF_DAY = 9 * 3_600 + 20 * 60;
/** How much faster the Session's time runs while the tour lets the last hours of the port pass. */
const LAPSE_RATE = 6;
/** Each part's lead, which waits for its sub-Agents as its CLI waits on a long command. */
const PART_LEADS: Readonly<Record<DemoPart, DemoAgentLabel>> = {
	a: 'opencode',
	b: 'agy',
	c: 'codex',
};
/** The flag each CLI takes the prompt it starts on behind; none takes it as its argument. */
const PROMPT_FLAGS: Readonly<Record<DemoAgentLabel, string | null>> = {
	agy: '-i',
	claude: null,
	codex: null,
	opencode: '--prompt',
};
/** The branch Claude Code makes its worktree on. */
const PORT_BRANCH = 'port/rust';
/** Where `orchbee worktree create` puts it with no `--path`: beside the repository, in a folder named after it. */
const PORT_WORKTREE = '../tolva-worktrees/port-rust';
/** The identity `orchbee worktree create` gives its operation: 16 random bytes in hexadecimal. */
const WORKTREE_OPERATION = '6f1c9e2a4b7d4c08a3e5f17b92d0c4e6';
const REPOSITORY = 'acme/tolva';
/** The two SSH hosts mount the same sources, with build directories local to each host. */
const CHECKOUT = '/work/tolva';
const COMMIT = { hash: '3e8b1c4', subject: 'Port the runtime from Zig to Rust' } as const;
const PULL_REQUEST = '1874';
/**
 * What the Build & test Tab runs: the jobs of the repository's `bacon.toml`, which build the release
 * binary on every change and run the whole suite on every binary it makes; and the suite once on
 * the Zig build, the baseline.
 */
const CHECK_COMMANDS = {
	baseline: 'zig build -Doptimize=ReleaseFast && ./zig-out/bin/tolva test test/js',
	release: 'bacon release',
	suite: 'bacon suite',
} as const;
/** What the suite prints on a binary that passes every test, which Claude Code waits to see. */
const SUITE_PASSED = ', 0 failed';
/**
 * The prefixes Claude Code offers never to ask again for, from the one command that commits,
 * pushes and opens the pull request; the `cd` into a folder it may work in needs no approval.
 */
const COMMIT_PREFIXES = ['git add', 'git commit', 'git push', 'gh pr create'];
/** The crates every module's crate builds on, and the registry crates the FFI module's also needs. */
const SHARED_DEPENDENCIES = ['tolva-core', 'tolva-bridge'] as const;
const FFI_DEPENDENCIES = ['cfg-if', 'libloading'] as const;

/** The same prompt typed again, however its spaces and closing stop fell. */
function normalizePrompt(prompt: string): string {
	return prompt
		.replaceAll(/\s+/gu, ' ')
		.trim()
		.replace(/[.。]$/u, '');
}

function lineCount(text: string): number {
	return text.replace(/\n$/u, '').split('\n').length;
}

/** What the runtime's test runner prints for a module's existing tests. */
function testRun(module: DemoPortModule, failing: number): string {
	const seconds = 1.4 + module.tests / 120;
	return `${module.tests} tests: ${module.tests - failing} passed, ${failing} failed (${cargoDuration(seconds)})`;
}

/** What BSD `wc -l` prints for every module's Zig source: each file's lines, then the total. */
function zigLineCounts(): string {
	const counted = DEMO_PORT_MODULES.map((module) => ({
		lines: module.zigLines,
		path: demoPortZigPath(module),
	})).sort((first, second) => (first.path < second.path ? -1 : 1));
	return [
		...counted.map(({ lines, path }) => `${String(lines).padStart(8)} ${path}`),
		`${String(DEMO_PORT_ZIG_LINES).padStart(8)} total`,
	].join('\n');
}

/** The handle `orchbee` commands name a Tab or a Workspace by: its ID without leading zeros. */
function resourceHandle(kind: 'tab' | 'workspace', id: string): string {
	return `@${kind}:0x${id.replace(/^0+/u, '')}`;
}

/**
 * A word as an Agent writes it on a command line: bare when a shell reads it as one word, in double
 * quotes, or in single quotes when it holds what double quotes would expand or end at.
 */
function shellWord(word: string): string {
	if (/^[\p{L}\p{N}_./:@=-]+$/u.test(word)) return word;
	return /["$`\\]/u.test(word) ? `'${word.replaceAll("'", "'\\''")}'` : `"${word}"`;
}

/** What `orchbee agent start` passes a CLI after `--` to start it on `prompt`. */
function promptArguments(label: DemoAgentLabel, prompt: string): readonly string[] {
	const flag = PROMPT_FLAGS[label];
	return flag === null ? [prompt] : [flag, prompt];
}

/**
 * The tour's story over Tolva, a JavaScript runtime written in Zig: one prompt to Claude Code ports
 * it to Rust in a worktree through three lead Agents, a Tab each, and their 48 sub-Agents, while a
 * Tab of its own builds and tests every change; one sub-Agent needs the person; each lead reports
 * back to Claude Code, which runs the benchmarks once and opens the pull request after the last;
 * then the review, and the same Session in the terminal interface and on the command line.
 */
export function buildDemoStory(
	session: DemoSession,
	homeDirectory: string,
	{ paired }: DemoStoryOptions,
): DemoStory {
	const code = `${homeDirectory}/code`;
	const worktreePath = `${code}/tolva-worktrees/port-rust`;
	const { storyClock, timeline } = session;
	const intl = (): IntlShape => session.context().intl;
	storyClock.scale = TIME_SCALE;
	storyClock.startOfDay = START_OF_DAY;
	const build = new TolvaBuild([worktreePath, CHECKOUT]);
	for (const [name, command] of build.commands()) session.commands.set(name, command);
	const main = session.addWorkspace({
		label: 'tolva',
		path: `${code}/tolva`,
		project: null,
		repository: demoCheckout({ ...TOLVA, history: tolvaHistory }, 'main', { ahead: 0, behind: 0 }),
	});
	const claude = session.agentTerminal(main, 'claude');
	const claudePanel = session.panel(claude.presentation);
	const mainTab = session.addTab(main, claudePanel);
	// In the paired tour the visitor sees the last clause typed into the real composer.
	const request = intl().formatMessage(websiteDemoMessages.storyCoordinatorPrompt);
	const typedAt = paired
		? Math.max(request.lastIndexOf(','), request.lastIndexOf('，')) + 1
		: request.length;
	session.input(claude.presentation.presentationId, {
		kind: 'text',
		text: request.slice(0, typedAt),
	});

	// The terminal interface and the command line run in the person's own terminal, beside the app.
	const tui = session.standaloneShell(main.path);
	session.shellIn(tui.presentationId)?.run('orchbee');
	const cli = session.standaloneShell(main.path);

	const view = new DemoStoryView(main.workspaceId);
	view.activeTabs.set(main.terminalContextId, mainTab.tabId);
	view.focusedPanels.set(mainTab.tabId, claudePanel.panelId);

	let port: DemoPort | null = null;
	let checks: DemoChecks | null = null;
	/** Each part's Tab, and the Panel its lead runs in. */
	const partTabs = new Map<DemoPart, DemoWorldTab>();
	const leads = new Map<DemoPart, DemoWorldPanel>();
	/** When each module's sub-Agent finished, in the story's time, and the terminal it ran in. */
	const modulesDone = new Map<string, number>();
	const subAgents = new Map<string, string>();
	/** The crates the worktree's shared debug build directory holds so far. */
	const debugBuilt = new Set<string>();
	/** The parts whose lead reported to Claude Code, in order. */
	const reported: DemoPart[] = [];
	/** Claude Code's turns, one after another, as it takes each prompt once the last turn ended. */
	let coordinatorTurns: Promise<void> = Promise.resolve();
	let coordinator: DemoAgent | null = null;
	let coordinatorDone = false;
	let allocatorChanged = false;

	const until = async (test: () => boolean): Promise<void> => {
		while (!test()) await timeline.wait(POLL_MILLISECONDS);
	};
	const portPlace = (): DemoWorkPlace | null =>
		port === null ? null : demoWorkPlace(session, port.workspace);
	const partName = (part: DemoPart): string => part.toUpperCase();
	const productName = (label: DemoAgentLabel): string => demoAgentLook(label).productName;

	/** Runs one of Claude Code's turns on its own clock, after any turn it is still in. */
	const claudeTurn = (turn: () => Promise<void>): void => {
		coordinatorTurns = coordinatorTurns.then(async () => {
			storyClock.scale = CLAUDE_SCALE;
			try {
				await turn();
			} finally {
				storyClock.scale = TIME_SCALE;
			}
		});
	};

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
			const elapsed = matched > from ? Math.round(matched - from) : 2 + ((index * 3) % 7);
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
	): string => {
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
		return lines.join('\n');
	};

	/** How a receipt reports the terminal a new Tab or Panel started. */
	const startedTerminal = (presentation: DemoWorldPresentation): DemoReceiptRow => ({
		field: websiteDemoMessages.cliReceiptTerminal,
		value: intl().formatMessage(websiteDemoMessages.cliReceiptStarted, {
			columns: presentation.terminal.size.columns,
			rows: presentation.terminal.size.rows,
		}),
	});

	/** Opens a Tab in the worktree with a shell, as `orchbee tab create` does, and its receipt. */
	const createTab = (
		workspace: DemoWorldWorkspace,
		label: string,
		machine?: DemoMachine,
	): { readonly panel: DemoWorldPanel; readonly receipt: string; readonly tab: DemoWorldTab } => {
		const shell = session.newShell(
			workspace,
			machine === undefined ? workspace.path : CHECKOUT,
			machine,
		);
		const panel = session.panel(shell);
		const tab = session.addTab(workspace, panel, { label, machine });
		session.publish();
		return {
			panel,
			receipt: receipt(
				intl().formatMessage(websiteDemoMessages.cliTabCreated, { label }),
				[
					{ field: websiteDemoMessages.cliReceiptTab, value: resourceHandle('tab', tab.tabId) },
					{ field: websiteDemoMessages.cliReceiptPanel, value: session.panelHandle(panel) },
					{ field: websiteDemoMessages.cliReceiptLabel, value: `"${label}"` },
					startedTerminal(shell),
				],
				panel,
			),
			tab,
		};
	};

	/** Splits `panel` of the Build & test Tab, as `orchbee panel split` does, and its receipt. */
	const splitCheck = (
		workspace: DemoWorldWorkspace,
		tab: DemoWorldTab,
		panel: DemoWorldPanel,
		direction: 'up' | 'right',
	): { readonly created: DemoWorldPanel; readonly receipt: string } => {
		const shell = session.newShell(workspace, CHECKOUT, MAC_MINI);
		const created = session.splitPanel(
			tab,
			panel,
			direction === 'right' ? 'right' : 'above',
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

	/** What the commit changes: each module's new Rust where it forwarded to Zig, and the allocator. */
	const commitChanges = (
		workspace: DemoWorldWorkspace,
		paths: readonly string[],
	): GitComparedChange[] => {
		const changes: GitComparedChange[] = [];
		const change = (path: string, insertions: number, deletions: number): void => {
			if (paths.includes(path)) {
				changes.push({ deletions, insertions, original: null, path, type: 'modified' });
			}
		};
		for (const written of DEMO_PORT_MODULES.flatMap(demoPortWrites)) {
			const kept = session.files.read(`${workspace.path}/${written.path}`) ?? written.replace;
			const claimed = written.lines ?? lineCount(written.replace);
			const insertions = claimed + lineCount(kept) - lineCount(written.replace);
			change(written.path, insertions, lineCount(written.find));
		}
		const { find, path, replace } = ALIGNED_ALLOCATOR;
		const signs = diffDemoLines(find, replace, 1).map(({ sign }) => sign);
		const [insertions, deletions] = ['+', '-'].map((side) => signs.filter((sign) => sign === side));
		change(path, insertions?.length ?? 0, deletions?.length ?? 0);
		return changes;
	};

	const commitSummary = (changes: readonly GitComparedChange[]): string => {
		const insertions = changes.reduce((total, change) => total + (change.insertions ?? 0), 0);
		const deletions = changes.reduce((total, change) => total + (change.deletions ?? 0), 0);
		const deleted = deletions === 1 ? '1 deletion(-)' : `${deletions} deletions(-)`;
		return ` ${changes.length} files changed, ${insertions} insertions(+), ${deleted}`;
	};

	/**
	 * Claude Code's last turn, once every lead reported: it waits for the whole suite to pass on the
	 * last build, runs the benchmarks once, and asks once to commit, push and open the pull request.
	 */
	const finishPort = async (worker: DemoWorker): Promise<void> => {
		const worktree: DemoPort | null = port;
		const checked: DemoChecks | null = checks;
		if (worktree === null || checked === null) return;
		await worker.think(1);
		await worker.say({ message: websiteDemoMessages.storyCoordinatorSuite });
		const suite = checked.suite.primary.presentationId;
		await worker.run(
			`orchbee terminal wait-output --panel ${session.panelHandle(checked.suite)} --match "${SUITE_PASSED}" --timeout 600000`,
			async () => {
				await until(() => build.verified());
				const screen = session.readTerminal(suite, Number.MAX_SAFE_INTEGER) ?? [];
				return screen.find((line) => line.includes(SUITE_PASSED))?.trim() ?? '';
			},
			{ beats: 1 },
		);
		const baseline = checked.baseline.primary;
		const baselineHandle = session.panelHandle(checked.baseline);
		await worker.run(
			`orchbee terminal run --panel ${baselineHandle} ${DEMO_BENCH_COMMAND} --wait && orchbee terminal read --panel ${baselineHandle} --lines 7`,
			async () => {
				const shell = session.shellIn(baseline.presentationId);
				if (shell === null) return '';
				await until(() => !shell.running);
				shell.run(DEMO_BENCH_COMMAND);
				await until(() => !shell.running);
				return [
					intl().formatMessage(websiteDemoMessages.cliCommandCompleted, {
						terminal: baseline.terminalId,
					}),
					...(session.readTerminal(baseline.presentationId, 7) ?? []),
				].join('\n');
			},
			{ beats: 1 },
		);
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorCommit,
			values: { tests: DEMO_PORT_TESTS },
		});
		const committed = await worker.run(
			`cd ${PORT_WORKTREE} && git add crates && git commit -m "${COMMIT.subject}" && git push -u origin ${PORT_BRANCH} && gh pr create --base main --fill`,
			() => {
				const paths = [...worktree.workspace.repository.changed.keys()].filter((path) =>
					path.startsWith('crates/'),
				);
				const changes = commitChanges(worktree.workspace, paths);
				session.commit(worktree.workspace, paths, { ...COMMIT, changes });
				session.push(worktree.workspace);
				return [
					`[${PORT_BRANCH} ${COMMIT.hash}] ${COMMIT.subject}`,
					commitSummary(changes),
					'remote: ',
					`remote: Create a pull request for '${PORT_BRANCH}' on GitHub by visiting:`,
					`remote:      https://github.com/${REPOSITORY}/pull/new/${PORT_BRANCH}`,
					'remote: ',
					`To github.com:${REPOSITORY}.git`,
					` * [new branch]      ${PORT_BRANCH} -> ${PORT_BRANCH}`,
					`branch '${PORT_BRANCH}' set up to track 'origin/${PORT_BRANCH}'.`,
					'',
					`Creating pull request for ${PORT_BRANCH} into main in ${REPOSITORY}`,
					'',
					`https://github.com/${REPOSITORY}/pull/${PULL_REQUEST}`,
				].join('\n');
			},
			{
				ask: { answerAfter: null },
				beats: 8,
				question: {
					description: { message: websiteDemoMessages.storyCoordinatorCommitDescription },
					prefixes: COMMIT_PREFIXES,
				},
			},
		);
		if (!committed) return;
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorDone,
			values: { pr: PULL_REQUEST, tests: DEMO_PORT_TESTS },
		});
		worker.finish();
		coordinatorDone = true;
	};

	/**
	 * A lead's report reaches Claude Code as a prompt: it notes the part, and after the last one it
	 * finishes the port.
	 */
	const answerReport = (part: DemoPart, report: DemoText): void => {
		claudeTurn(async () => {
			reported.push(part);
			const worker = new DemoWorker(claude.agent, demoWorkPlace(session, main), PACE, {
				prompt: report,
				task: { message: websiteDemoMessages.storyCoordinatorTask },
			});
			if (reported.length < DEMO_PORT_PARTS.length) {
				await worker.think(1);
				await worker.say({
					message: websiteDemoMessages.storyCoordinatorAck,
					values: { left: DEMO_PORT_PARTS.length - reported.length, part: partName(part) },
				});
				worker.rest();
				return;
			}
			await finishPort(worker);
		});
	};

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
		let builds = 0;
		/** One debug build of the crate: the shared build directory compiles what it lacks first. */
		const cargoBuild = async (error: DemoPortCompileError | null): Promise<void> => {
			builds += 1;
			const needed: readonly string[] =
				module.name === DEMO_SHARED_MODULE
					? [...FFI_DEPENDENCIES, ...SHARED_DEPENDENCIES]
					: SHARED_DEPENDENCIES;
			const dependencies = needed.filter((each) => !debugBuilt.has(each));
			for (const each of dependencies) debugBuilt.add(each);
			const seconds =
				builds === 1
					? 3 + module.rustLines / 400 + dependencies.length * 2.1
					: 1.2 + module.rustLines / 1_500;
			await worker.run(
				buildCommand,
				cargoBuildOutput(crate, worktreePath, {
					blocked: (index + builds) % 4 === 0,
					dependencies,
					error,
					seconds,
				}),
				{ beats: buildBeats },
			);
		};
		try {
			await worker.think(2 + ((index * 5) % 7));
			await worker.read(demoPortZigPath(module), module.zigLines);
			const writes = demoPortWrites(module);
			for (const written of writes) await worker.read(written.path);
			for (const written of writes) await worker.edit(written);
			const compile = demoPortCompileError(module);
			build.change(module, { error: compile?.error ?? null, failing: module.failing[0] ?? 0 });
			if (compile !== null) {
				await cargoBuild(compile.error);
				if (compile.fix === null) {
					// The allocator every module shares, which a rule of the repository asks about.
					await worker.say({ message: websiteDemoMessages.storySubShared });
					if (
						!(await worker.edit(ALIGNED_ALLOCATOR, { ask: { answerAfter: TOUR_ANSWER_AFTER } }))
					) {
						return;
					}
					allocatorChanged = true;
					debugBuilt.delete('tolva-bridge');
					build.touch('tolva-bridge');
				} else {
					await worker.think(1);
					await worker.edit(compile.fix);
				}
				build.change(module, { error: null, failing: module.failing[0] ?? 0 });
			}
			await cargoBuild(null);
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
			modulesDone.set(module.name, storyClock.now());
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
		const modules = demoPartModules(part);
		const worker = new DemoWorker(agent, place, PACE, {
			prompt,
			task: { message: websiteDemoMessages.storyLeadTask, values: { part: partName(part) } },
		});
		await worker.think(1);
		await worker.read(`port/${part}.txt`);
		await worker.say({
			message: websiteDemoMessages.storyLeadPlan,
			values: { count: modules.length },
		});
		const subPrompt = (module: string): string =>
			intl().formatMessage(websiteDemoMessages.storySubPrompt, { module });
		// The loop's prompt names its module through the shell, so it stands in double quotes.
		const loopArguments = promptArguments(label, subPrompt('$m')).map((word) =>
			word.includes('$m') ? `"${word}"` : shellWord(word),
		);
		const children: string[] = [];
		await worker.run(
			`for m in $(cat port/${part}.txt); do orchbee agent start ${DEMO_AGENT_PROVIDERS[label]} --child -- ${loopArguments.join(' ')}; done`,
			async () => {
				const printed: string[] = [];
				for (const [index, module] of modules.entries()) {
					if (index > 0) await timeline.wait(CHILD_START_MILLISECONDS);
					const text = subPrompt(module.name);
					const outcome = session.startAgent(
						{
							arguments: promptArguments(label, text),
							focus: false,
							label,
							panel: null,
							place: 'child',
						},
						panel.primary.presentationId,
					);
					if (outcome.kind !== 'started' || outcome.terminal === null) continue;
					const subAgent = session.agentIn(outcome.presentationId);
					if (subAgent !== null) void runSubAgent(subAgent, module, index, text);
					subAgents.set(module.name, outcome.presentationId);
					children.push(outcome.terminal);
					printed.push(
						intl().formatMessage(websiteDemoMessages.cliStartedChild, {
							panel: outcome.panel,
							product: productName(label),
							terminal: outcome.terminal,
						}),
						intl().formatMessage(websiteDemoMessages.cliNext, {
							target: `--terminal ${outcome.terminal}`,
						}),
					);
				}
				return printed.join('\n');
			},
			{ beats: 1 },
		);
		await worker.say({ message: websiteDemoMessages.storyLeadWaiting });
		const waitStarted = storyClock.now();
		await worker.waitOn(
			`for t in ${children.join(' ')}; do orchbee agent wait --terminal $t --until idle; done`,
			async () => {
				await until(() => modules.every((module) => modulesDone.has(module.name)));
				const finishedAt = modules.map((module) => modulesDone.get(module.name));
				return waitReceipts(children, finishedAt, waitStarted).join('\n');
			},
			{ message: websiteDemoMessages.storyLeadBackground },
		);
		const values = {
			count: modules.length,
			part: partName(part),
			tests: modules.reduce((total, module) => total + module.tests, 0),
		};
		const reportText = intl().formatMessage(websiteDemoMessages.storyLeadReport, values);
		await worker.run(
			`orchbee agent prompt agent:claude ${shellWord(reportText)}`,
			() => {
				answerReport(part, { message: websiteDemoMessages.storyLeadReport, values });
				return intl().formatMessage(websiteDemoMessages.cliPromptSubmitted, {
					handle: session.panelHandle(claudePanel),
				});
			},
			{ beats: 1 },
		);
		await worker.say({
			message: websiteDemoMessages.storyLeadDone,
			values: { part: partName(part) },
		});
		worker.finish();
	};

	/** The prompt a part's lead starts on: its modules, how to start their sub-Agents, and how to report. */
	const leadPrompt = (part: DemoPart): string => {
		const label = PART_LEADS[part];
		const start = [
			'orchbee agent start',
			DEMO_AGENT_PROVIDERS[label],
			'--child --',
			...promptArguments(label, '…').map(shellWord),
		].join(' ');
		const shape = intl().formatMessage(websiteDemoMessages.storyLeadReportShape, {
			part: partName(part),
		});
		return intl().formatMessage(websiteDemoMessages.storyLeadPrompt, {
			count: demoPartModules(part).length,
			file: `port/${part}.txt`,
			report: `orchbee agent prompt agent:claude ${shellWord(shape)}`,
			start,
		});
	};

	/** Starts a part's lead in the shell of its Tab's Panel, as Claude Code does with `orchbee agent start`. */
	const startLead = async (
		worker: DemoWorker,
		part: DemoPart,
		panel: DemoWorldPanel,
	): Promise<void> => {
		const label = PART_LEADS[part];
		const prompt = leadPrompt(part);
		const args = promptArguments(label, prompt);
		const handle = session.panelHandle(panel);
		await worker.run(
			`orchbee agent start ${DEMO_AGENT_PROVIDERS[label]} --here --panel ${handle} -- ${args.map(shellWord).join(' ')}`,
			() => {
				const outcome = session.startAgent(
					{ arguments: args, focus: false, label, panel: handle, place: 'here' },
					claude.presentation.presentationId,
				);
				if (outcome.kind !== 'started') return '';
				const agent = session.agentIn(outcome.presentationId);
				if (agent !== null) {
					leads.set(part, panel);
					void runLead(agent, part, panel, prompt);
				}
				return [
					intl().formatMessage(websiteDemoMessages.cliStartedHere, {
						panel: outcome.panel,
						product: productName(label),
					}),
					intl().formatMessage(websiteDemoMessages.cliNext, { target: `--panel ${outcome.panel}` }),
				].join('\n');
			},
			{ beats: 1 },
		);
	};

	/**
	 * Opens the Build & test Tab, two Panels beside its first, and what each of its terminals runs: as
	 * Claude Code does it, with `orchbee` commands alone.
	 */
	const openChecks = async (worker: DemoWorker, worktree: DemoPort): Promise<void> => {
		const { workspace } = worktree;
		const label = intl().formatMessage(websiteDemoMessages.storyTabBuild);
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorTabs,
			values: { build: label },
		});
		// What each command made, once it ran.
		const placed: {
			suite: DemoWorldPanel | null;
			opened: { readonly panel: DemoWorldPanel; readonly tab: DemoWorldTab } | null;
			release: DemoWorldPanel | null;
		} = { suite: null, opened: null, release: null };
		await worker.run(
			`orchbee --machine ${BUILD_BOX.label} tab create --workspace ${resourceHandle('workspace', workspace.workspaceId)} --label ${shellWord(label)} --cwd ${CHECKOUT}`,
			() => {
				const created = createTab(workspace, label, BUILD_BOX);
				placed.opened = created;
				return created.receipt;
			},
			{ beats: 1 },
		);
		if (placed.opened === null) return;
		const { tab } = placed.opened;
		const baseline = placed.opened.panel;
		// Keep the Linux terminal, but leave the Tab local so only the explicitly placed checks
		// run remotely. Each Panel then names its own host, even on a mixed-machine Tab.
		await worker.run(
			`orchbee tab set-machine ${resourceHandle('tab', tab.tabId)} --to local > /dev/null && orchbee --machine ${MAC_MINI.label} panel split ${session.panelHandle(baseline)} --direction right --cwd ${CHECKOUT}`,
			() => {
				tab.machine = undefined;
				const split = splitCheck(workspace, tab, baseline, 'right');
				placed.release = split.created;
				return split.receipt;
			},
			{ beats: 1 },
		);
		await worker.run(
			`orchbee --machine ${MAC_MINI.label} panel split ${session.panelHandle(baseline)} --direction up --cwd ${CHECKOUT}`,
			() => {
				const split = splitCheck(workspace, tab, baseline, 'up');
				placed.suite = split.created;
				return split.receipt;
			},
			{ beats: 1 },
		);
		const { suite, release } = placed;
		if (suite === null || release === null) return;
		const ready: DemoChecks = { baseline, release, suite, tab };
		const runs = [
			{ panel: release, command: CHECK_COMMANDS.release },
			{ panel: suite, command: CHECK_COMMANDS.suite },
			{ panel: baseline, command: 'uname -sm' },
			{ panel: baseline, command: CHECK_COMMANDS.baseline },
		];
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
				checks = ready;
				return runs
					.map(({ panel }) =>
						intl().formatMessage(websiteDemoMessages.cliTerminalSent, {
							terminal: panel.primary.terminalId,
						}),
					)
					.join('\n');
			},
			{ beats: 1 },
		);
	};

	/** Claude Code's first turn: the worktree, the plan, a Tab and a lead for each part, and the Build & test Tab. */
	const coordinate = async (agent: DemoAgent, prompt: string): Promise<void> => {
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
						history: main.repository.history,
					},
				});
				port = { panel: created.panel, tab: created.tab, workspace: created.workspace };
				return intl().formatMessage(websiteDemoMessages.cliWorktreeOpened, {
					branch: PORT_BRANCH,
					operation: WORKTREE_OPERATION,
					path: worktreePath,
					workspace: resourceHandle('workspace', created.workspace.workspaceId),
				});
			},
			{ beats: 2 },
		);
		const worktree: DemoPort | null = port;
		if (worktree === null) return;
		const portWork = demoWorkPlace(session, worktree.workspace);
		await worker.run('wc -l src/*/*.zig', zigLineCounts(), { beats: 1 });
		await worker.say({
			message: websiteDemoMessages.storyCoordinatorPlan,
			values: { lines: DEMO_PORT_ZIG_LINES, modules: DEMO_PORT_MODULES.length },
		});
		for (const part of DEMO_PORT_PARTS) {
			const path = `port/${part}.txt`;
			await worker.edit(
				{ find: '', path, replace: demoPortPlan(part) },
				{ place: portWork, shown: `${PORT_WORKTREE}/${path}` },
			);
		}
		const workspaceHandle = resourceHandle('workspace', worktree.workspace.workspaceId);
		for (const part of DEMO_PORT_PARTS) {
			const label = intl().formatMessage(websiteDemoMessages.storyTabPart, {
				part: partName(part),
			});
			const made: {
				opened: { readonly panel: DemoWorldPanel; readonly tab: DemoWorldTab } | null;
			} = { opened: null };
			if (part === 'a') {
				// The worktree's own Tab becomes the first part's.
				const { tab } = worktree;
				await worker.run(
					`orchbee tab rename ${resourceHandle('tab', tab.tabId)} --label ${shellWord(label)}`,
					() => {
						// A rename names the Tab alone; its main terminal keeps the label it opened with.
						tab.label = label;
						session.publish();
						made.opened = { panel: worktree.panel, tab };
						return receipt(
							intl().formatMessage(websiteDemoMessages.cliTabRenamed, { label }),
							[
								{
									field: websiteDemoMessages.cliReceiptTab,
									value: resourceHandle('tab', tab.tabId),
								},
								{ field: websiteDemoMessages.cliReceiptLabel, value: `"${label}"` },
							],
							null,
						);
					},
					{ beats: 1 },
				);
			} else {
				await worker.run(
					`orchbee tab create --workspace ${workspaceHandle} --label ${shellWord(label)}`,
					() => {
						const created = createTab(worktree.workspace, label);
						made.opened = created;
						return created.receipt;
					},
					{ beats: 1 },
				);
			}
			if (made.opened === null) return;
			partTabs.set(part, made.opened.tab);
			await startLead(worker, part, made.opened.panel);
		}
		await openChecks(worker, worktree);
		await worker.say({ message: websiteDemoMessages.storyCoordinatorWaiting });
		worker.rest();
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
			coordinator = agent;
			claudeTurn(() => coordinate(agent, prompt));
		}
	});

	/** The same child writes the FFI module, fails its build and requests the shared edit. */
	const ffi = (): string | null => subAgents.get(DEMO_SHARED_MODULE) ?? null;
	const needsApproval = (): boolean => {
		const child = ffi();
		return allocatorChanged || (child !== null && session.agentIn(child)?.state === 'blocked');
	};
	const lead = claude.presentation.presentationId;
	/** The window the terminal interface and the shell show in. */
	const shownWindow: DemoTarget = paired ? { kind: 'interface' } : { kind: 'window' };

	const steps: DemoStep[] = [
		{
			// One prompt: a worktree, a Tab and a lead for each part, and 48 sub-Agents. The prompt
			// stands long enough to read before Claude Code takes it.
			chapter: 0,
			whole: true,
			play: async (cues) => {
				await cues.wait(paired ? 100 : 300);
				await cues.note(
					websiteDemoMessages.noteOnePrompt,
					{ kind: 'panel', presentationId: lead },
					paired ? 350 : 2_000,
				);
				if (typedAt < request.length) await cues.type(lead, request.slice(typedAt));
				else await cues.press(lead, 'enter');
				// Keep the coordinator's output on screen while it creates and plans the worktree.
				await cues.lapse(() => leads.has('a'), paired ? LAPSE_RATE : 1);
				const worktree: DemoPort | null = port;
				if (worktree === null) return;
				const { workspaceId } = worktree.workspace;
				await cues.click(
					{ kind: 'sidebar-workspace', workspaceId },
					{ kind: 'workspace', workspaceId },
				);
				if (paired) session.focusInterface({ tabId: worktree.tab.tabId, workspaceId });
				await cues.lapse(() => leads.size === DEMO_PORT_PARTS.length, paired ? 3 : 1);
				const middle = partTabs.get('b');
				if (middle !== undefined) {
					await cues.note(
						websiteDemoMessages.noteLeads,
						{ kind: 'tab', tabId: middle.tabId },
						paired ? 850 : 2_600,
					);
				}
				await cues.lapse(() => subAgents.size === DEMO_PORT_MODULES.length, paired ? 2 : 1);
				await cues.note(
					websiteDemoMessages.noteChildren,
					paired
						? { kind: 'sidebar-agents', workspaceId }
						: { kind: 'child-strip', presentationId: worktree.panel.primary.presentationId },
					paired ? 950 : 2_600,
				);
			},
		},
		{
			// A sub-Agent at work, in the child terminal its lead started.
			chapter: 0,
			play: async (cues) => {
				const working = ffi();
				if (working === null) return;
				await cues.click(
					{ kind: 'child-item', presentationId: working },
					{ kind: 'terminal', presentationId: working },
				);
				await cues.note(
					websiteDemoMessages.noteWork,
					{ kind: 'panel', presentationId: working },
					paired ? 2_400 : 3_500,
				);
			},
		},
		{
			// Folded away: the lead is back. The last part's sub-Agents unfold in both Sidebars, under
			// the cursor in the Desktop window and from the keyboard in the terminal interface.
			chapter: 0,
			play: async (cues) => {
				const working = ffi();
				const worktree: DemoPort | null = port;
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
				const lastLead = lastPanel.primary.presentationId;
				await cues.click(
					{ kind: 'child-item', presentationId: working },
					{ kind: 'terminal', presentationId: leadPanel.primary.presentationId },
				);
				await cues.click(
					{ kind: 'sidebar-agent-fold', presentationId: lastLead },
					{ kind: 'sub-agents', presentationId: lastLead, shown: true },
				);
				session.unfoldInterfaceAgents(lastLead);
				await cues.note(
					websiteDemoMessages.noteSubAgents,
					{ kind: 'sidebar-agents', workspaceId: worktree.workspace.workspaceId },
					paired ? 1_650 : 3_000,
				);
			},
		},
		{
			// The Build & test Tab builds and tests every change.
			chapter: 0,
			play: async (cues) => {
				await cues.until(() => checks !== null);
				const opened: DemoChecks | null = checks;
				if (opened === null) return;
				// Give the Session's two SSH hosts the full window while comparing their output.
				if (paired) await cues.show({ kind: 'desk', place: 'wide' });
				await cues.click(
					{ kind: 'tab', tabId: opened.tab.tabId },
					{ kind: 'tab', tabId: opened.tab.tabId },
				);
				if (paired && port !== null) {
					session.focusInterface({
						tabId: opened.tab.tabId,
						workspaceId: port.workspace.workspaceId,
					});
				}
				if (paired) {
					const linux = {
						kind: 'panel',
						presentationId: opened.baseline.primary.presentationId,
					} as const;
					await cues.point(linux);
					await cues.note(websiteDemoMessages.noteBuild, linux, 1_150);
					// The suite still describes the last successful binary. Follow the release job to
					// the compiler diagnostic that explains the child's request in the next step.
					const presentationId = opened.release.primary.presentationId;
					await cues.lapse(needsApproval, 3);
					await cues.note(websiteDemoMessages.noteBuild, { kind: 'panel', presentationId }, 1_050);
					await cues.lapse(() => allocatorChanged || build.failed(), 3);
				} else await cues.note(websiteDemoMessages.noteBuild, { kind: 'panels' }, 3_500);
			},
		},
		{
			// A sub-Agent needs the person: the first part's Tab says so, and they approve it in place.
			chapter: 1,
			play: async (cues) => {
				const partA = partTabs.get('a');

				if (partA === undefined) return;
				if (paired) await cues.show({ kind: 'desk', place: 'focus' });
				await cues.until(needsApproval);
				const waiting = ffi();
				if (waiting === null) return;
				const partTab = { kind: 'tab', tabId: partA.tabId } as const;
				if (!allocatorChanged) {
					await cues.wait(400);
					await cues.note(websiteDemoMessages.noteNeedsYou, partTab, paired ? 900 : 2_600);
				}
				await cues.click(partTab, partTab);
				if (paired && port !== null) {
					session.focusInterface({ tabId: partA.tabId, workspaceId: port.workspace.workspaceId });
				}
				await cues.click(
					{ kind: 'child-item', presentationId: waiting },
					{ kind: 'terminal', presentationId: waiting },
				);
				if (allocatorChanged) return;
				await cues.note(
					websiteDemoMessages.noteApprove,
					{ kind: 'panel', presentationId: waiting },
					paired ? 1_750 : 2_200,
				);
				await cues.press(waiting, 'enter');
				if (paired) {
					await cues.lapse(() => allocatorChanged, 2);
					await cues.note(
						websiteDemoMessages.noteWork,
						{ kind: 'panel', presentationId: waiting },
						1_050,
					);
				} else await cues.wait(1_800);
			},
		},
		{
			// Hours pass: each lead reports to Claude Code, which waits for the whole suite on the last
			// build and runs the benchmarks once. Beside the terminal interface, the Desktop window
			// closes meanwhile, leaving it the whole stage; the cursor goes over to it.
			chapter: 2,
			play: async (cues) => {
				const opened: DemoChecks | null = checks;
				const worktree: DemoPort | null = port;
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
					paired ? 1_650 : 3_000,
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
				await cues.note(
					websiteDemoMessages.noteSourceControl,
					{ kind: 'file-bar-content' },
					paired ? 1_000 : 2_600,
				);
				const { path } = ALIGNED_ALLOCATOR;
				await cues.click({ kind: 'scm-file', path }, { files: { diff: path }, kind: 'files' });
				await cues.note(websiteDemoMessages.noteDiff, { kind: 'diff' }, paired ? 2_400 : 3_500);
			},
		},
		{
			// One approval commits, pushes and opens the pull request. Beside the terminal interface,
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
					await cues.note(websiteDemoMessages.noteApproveCommit, approving, paired ? 1_700 : 2_600);
					await cues.press(lead, 'enter', approving);
					await cues.lapse(() => coordinatorDone, paired ? 3 : 1);
				}
				await cues.note(websiteDemoMessages.notePr, approving, paired ? 1_550 : 2_600);
			},
		},
		{
			// The same Session in the terminal interface, on the first part's Tab.
			chapter: 3,
			play: async (cues) => {
				const worktree: DemoPort | null = port;
				const partA = partTabs.get('a');
				if (worktree !== null && partA !== undefined) {
					session.focusInterface({
						tabId: partA.tabId,
						workspaceId: worktree.workspace.workspaceId,
					});
				}
				await cues.show({ kind: 'window', mode: 'tui' });
				await cues.point(shownWindow);
				await cues.note(websiteDemoMessages.noteTui, shownWindow, paired ? 2_400 : 3_500);
			},
		},
		{
			// And on the command line, where scripts and other Agents reach every Agent.
			chapter: 3,
			play: async (cues) => {
				await cues.show({ kind: 'window', mode: 'cli' });
				await cues.point(shownWindow);
				await cues.type(cli.presentationId, 'orchbee agent list --limit 100');
				await cues.wait(800);
				await cues.note(websiteDemoMessages.noteCli, shownWindow, paired ? 1_650 : 3_000);
				// Read back the benchmark from the same Linux shell the Desktop and TUI showed.
				if (paired && checks !== null) {
					await cues.type(
						cli.presentationId,
						`orchbee terminal read --panel ${session.panelHandle(checks.baseline)} --lines 18`,
					);
					await cues.wait(1_750);
				}
				await cues.type(
					cli.presentationId,
					`orchbee agent read --panel ${session.panelHandle(claudePanel)} --lines 18`,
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
