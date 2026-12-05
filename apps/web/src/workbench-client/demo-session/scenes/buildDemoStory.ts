import { websiteDemoMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { DemoAgent } from '../programs';
import {
	diffDemoLines,
	type DemoSession,
	type DemoWorldPanel,
	type DemoWorldTab,
	type DemoWorldWorkspace,
} from '../session';
import type { DemoAgentLabel } from '../terminal';
import type { DemoCues } from './demo-cues';
import { DemoStoryView } from './demo-cues';
import { demoCheckout } from './demoCheckout';
import { DemoWorker, demoWorkPlace, type DemoPace, type DemoWorkPlace } from './demo-work';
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

/** One chapter of the tour: its name on the rail, and what happens in it. */
interface DemoChapter {
	readonly name: MessageDescriptor;
	play(cues: DemoCues): Promise<void>;
}

/** The Session's story, told in chapters over one simulated machine. */
export interface DemoStory {
	readonly chapters: readonly DemoChapter[];
	/** The shell the command line window shows, outside every Workspace. */
	readonly cli: TerminalPresentationId;
	/** The terminal the terminal interface window shows, running `orchbee`. */
	readonly tui: TerminalPresentationId;
	/** What the window shows as the chapters played so far left it. */
	readonly view: DemoStoryView;
}

type DemoPart = DemoPortModule['part'];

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
const PART_LEADS: Readonly<Record<DemoPart, DemoAgentLabel>> = {
	a: 'claude',
	b: 'codex',
	c: 'gemini',
};
const PRODUCT_NAMES: Readonly<Record<DemoAgentLabel, string>> = {
	claude: 'Claude Code',
	codex: 'Codex',
	gemini: 'Gemini CLI',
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

/** How long Cargo says a build took, as it words seconds and minutes. */
function cargoDuration(seconds: number): string {
	if (seconds < 60) return `${seconds.toFixed(2)}s`;
	return `${Math.floor(seconds / 60)}m ${String(Math.round(seconds % 60)).padStart(2, '0')}s`;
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

/**
 * The tour's story over Tolva, a JavaScript runtime written in Zig: one prompt to Claude Code ports
 * it to Rust in a worktree through three lead Agents and their 48 sub-Agents, one of which needs the
 * person, then the review and the pull request, and the same Session in the terminal interface and
 * on the command line.
 */
export function buildDemoStory(session: DemoSession, homeDirectory: string): DemoStory {
	const code = `${homeDirectory}/code`;
	const { timeline } = session;
	const intl = (): IntlShape => session.context().intl;
	session.timeScale = TIME_SCALE;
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
	const leads = new Map<DemoPart, DemoWorldPanel>();
	/** When each lead, and each module's sub-Agent, finished. */
	const leadsDone = new Map<DemoPart, number>();
	const modulesDone = new Map<string, number>();
	const subAgents = new Map<string, string>();
	let coordinator: DemoAgent | null = null;
	let coordinatorDone = false;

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
		const build = `cargo build -p ${crate}`;
		const buildBeats = 4 + Math.round(module.zigLines / 500);
		const tests = `cargo run -q -- test test/js/${module.name}`;
		const testBeats = 3 + Math.round(module.tests / 200);
		try {
			await worker.think(2 + ((index * 5) % 7));
			await worker.read(demoPortZigPath(module), module.zigLines);
			await worker.edit(demoPortWrite(module));
			if (module.name === DEMO_SHARED_MODULE) {
				await worker.run(
					build,
					`   Compiling ${crate} v0.1.0 (crates/${module.name})
error[E0599]: no method named \`zeroed_aligned\` found for struct \`Allocator\` in the current scope
error: could not compile \`${crate}\` (lib) due to 1 previous error`,
					{ beats: buildBeats },
				);
				await worker.say({ message: websiteDemoMessages.storySubShared });
				if (!(await worker.edit(ALIGNED_ALLOCATOR, { answerAfter: TOUR_ANSWER_AFTER }))) return;
			}
			await worker.run(build, compiled(module), { beats: buildBeats });
			for (const [round, fix] of demoPortFixes(module).entries()) {
				await worker.run(tests, testRun(module, module.failing[round] ?? 0), { beats: testBeats });
				await worker.think(1);
				await worker.edit(fix);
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
			const handle = session.panelHandle(panel);
			const children: string[] = [];
			const loopPrompt = intl().formatMessage(websiteDemoMessages.storySubPrompt, {
				module: '$m',
			});
			await worker.run(
				`for m in $(cat port/${part}.txt); do orchbee agent start ${label} --child --panel ${handle} -- "${loopPrompt}"; done`,
				async () => {
					const started: string[] = [];
					for (const [index, module] of modules.entries()) {
						if (index > 0) await timeline.wait(CHILD_START_MILLISECONDS);
						const outcome = session.startAgent(
							{ focus: false, label, panel: handle, place: 'child', prompt: null },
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
								panel: handle,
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
			{ focus: false, label, panel: session.panelHandle(beside), place, prompt: null },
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
		`orchbee agent start ${PART_LEADS[part]} ${where} -- "${leadPrompt(part)}"`;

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

	const coordinate = async (agent: DemoAgent, prompt: string): Promise<void> => {
		coordinator = agent;
		const worker = new DemoWorker(agent, demoWorkPlace(session, main), PACE, {
			prompt,
			task: { message: websiteDemoMessages.storyCoordinatorTask },
		});
		const worktreePath = `${code}/tolva-worktrees/port-rust`;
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
					workspace: `@workspace:0x${created.workspace.workspaceId.replace(/^0+/u, '')}`,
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
		await worker.say({ message: websiteDemoMessages.storyCoordinatorWaiting });
		const handles = PARTS.map((part) => {
			const panel = leads.get(part);
			return panel === undefined ? '' : session.panelHandle(panel);
		});
		const waitStarted = timeline.now();
		await worker.run(
			`for p in ${handles.join(' ')}; do orchbee agent wait --panel $p --until idle; done`,
			async () => {
				await until(() => leadsDone.size === PARTS.length);
				const finishedAt = PARTS.map((part) => leadsDone.get(part));
				return waitReceipts(handles, finishedAt, waitStarted).join('\n');
			},
			{ beats: 2 },
		);
		await worker.say({ message: websiteDemoMessages.storyCoordinatorSuite });
		await worker.run(
			`cd ${PORT_WORKTREE} && cargo build --release && ./target/release/tolva test test/js`,
			`    Finished \`release\` profile [optimized] target(s) in 4m 12s
${DEMO_PORT_TESTS} tests: ${DEMO_PORT_TESTS} passed, 0 failed (6m 51s)`,
			{ beats: 8 },
		);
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
			workspace !== main ||
			coordinator !== null ||
			agent !== claude.agent ||
			!coordinatorPrompts().includes(normalizePrompt(prompt))
		) {
			return false;
		}
		void coordinate(agent, prompt);
		return true;
	});

	/** The first sub-Agent of a part's lead, which the window opens in its column. */
	const firstChild = (part: DemoPart): string | null =>
		leads.get(part)?.children[0]?.presentationId ?? null;

	const chapters: DemoChapter[] = [
		{
			name: websiteDemoMessages.chapterOnePrompt,
			play: async (cues) => {
				const lead = claude.presentation.presentationId;
				await cues.wait(300);
				await cues.note(
					websiteDemoMessages.noteOnePrompt,
					{ kind: 'panel', presentationId: lead },
					2_200,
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
				await cues.note(websiteDemoMessages.noteLeads, { kind: 'panels' }, 2_800);
				await cues.until(() => PARTS.every((part) => firstChild(part) !== null));
				for (const part of PARTS) {
					const child = firstChild(part);
					if (child !== null) await cues.show({ kind: 'terminal', presentationId: child });
				}
				await cues.note(
					websiteDemoMessages.noteChildren,
					{ kind: 'child-strip', presentationId: worktree.leadPanel.primary.presentationId },
					3_800,
				);
				await cues.note(
					websiteDemoMessages.noteSubAgents,
					{ kind: 'sidebar-workspace', workspaceId },
					4_200,
				);
				const working = firstChild('b');
				if (working === null) return;
				await cues.note(
					websiteDemoMessages.noteWork,
					{ kind: 'panel', presentationId: working },
					6_200,
				);
			},
		},
		{
			name: websiteDemoMessages.chapterNeedsYou,
			play: async (cues) => {
				const asking = (): string | null => subAgents.get(DEMO_SHARED_MODULE) ?? null;
				await cues.until(() => {
					const presentationId = asking();
					return presentationId !== null && session.agentIn(presentationId)?.state === 'blocked';
				});
				const waiting = asking();
				if (waiting === null) return;
				await cues.wait(900);
				await cues.note(
					websiteDemoMessages.noteNeedsYou,
					{ kind: 'sidebar-agent', presentationId: waiting },
					3_800,
				);
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: waiting },
					{ kind: 'terminal', presentationId: waiting },
				);
				await cues.note(
					websiteDemoMessages.noteApprove,
					{ kind: 'panel', presentationId: waiting },
					2_600,
				);
				await cues.press(waiting, 'enter');
				await cues.wait(3_200);
			},
		},
		{
			name: websiteDemoMessages.chapterReview,
			play: async (cues) => {
				const lead = claude.presentation.presentationId;
				await cues.note(websiteDemoMessages.noteReview, { kind: 'panels' }, 2_800);
				await cues.click({ kind: 'file-bar-toggle' }, { kind: 'none' });
				await cues.click({ kind: 'file-bar-view', view: 'source-control' }, { kind: 'none' });
				await cues.note(websiteDemoMessages.noteSourceControl, { kind: 'file-bar-content' }, 3_200);
				if (FEATURED !== undefined) {
					await cues.click(
						{ kind: 'scm-file', path: demoPortRustPath(FEATURED) },
						{ kind: 'none' },
					);
					await cues.note(websiteDemoMessages.noteDiff, { kind: 'diff' }, 4_800);
					await cues.click({ kind: 'file-overlay-close' }, { kind: 'none' });
				}
				await cues.click({ kind: 'file-bar-toggle' }, { kind: 'none' });
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: lead },
					{ kind: 'terminal', presentationId: lead },
				);
				await cues.until(() => claude.agent.state === 'blocked');
				await cues.note(
					websiteDemoMessages.noteApproveCommit,
					{ kind: 'panel', presentationId: lead },
					3_600,
				);
				await cues.press(lead, 'enter');
				await cues.until(() => coordinatorDone);
				await cues.note(websiteDemoMessages.notePr, { kind: 'panel', presentationId: lead }, 4_200);
			},
		},
		{
			name: websiteDemoMessages.chapterInterfaces,
			play: async (cues) => {
				const worktree = port;
				if (worktree !== null) {
					session.focusInterface({
						panelId: worktree.leadPanel.panelId,
						tabId: worktree.tab.tabId,
						workspaceId: worktree.workspace.workspaceId,
					});
				}
				await cues.show({ kind: 'window', mode: 'tui' });
				await cues.note(websiteDemoMessages.noteTui, { kind: 'window' }, 7_000);
				await cues.show({ kind: 'window', mode: 'cli' });
				await cues.type(cli.presentationId, 'orchbee agent list --limit 6');
				await cues.wait(1_000);
				await cues.note(websiteDemoMessages.noteCli, { kind: 'window' }, 4_800);
				await cues.type(
					cli.presentationId,
					`orchbee agent read --panel ${session.panelHandle(claudePanel)} --lines 10`,
				);
				await cues.wait(7_000);
			},
		},
	];

	return { chapters, cli: cli.presentationId, tui: tui.presentationId, view };
}
