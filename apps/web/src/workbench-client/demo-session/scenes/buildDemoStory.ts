import { websiteDemoMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { DemoAgent } from '../programs';
import type { DemoSession, DemoWorldPanel, DemoWorldTab, DemoWorldWorkspace } from '../session';
import type { DemoAgentLabel } from '../terminal';
import type { DemoCues } from './demo-cues';
import { DemoStoryView } from './demo-cues';
import {
	CART_GRID,
	DOCS,
	INSTALL_GUIDE,
	ORDERS_DOCS,
	QUANTITY_TESTS,
	SHOP_API,
	SHOP_WEB,
	VALIDATE_QUANTITY,
	demoCheckout,
} from './demo-repositories';
import {
	DemoWorker,
	demoWorkPlace,
	runDemoWork,
	type DemoPace,
	type DemoWork,
	type DemoWorkPlace,
} from './demo-work';
import {
	DEMO_SUITE_TESTS,
	DEMO_UNTESTED_MODULES,
	demoTestPlan,
	type DemoUntestedModule,
} from './shop-api-tests';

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

/** Unhurried, so a visitor can follow each Agent. */
const PACE: DemoPace = { answerAfter: 30_000, beat: 420 };
/** A sub-Agent's pace: a little slower, so the Sidebar shows them working before they finish. */
const SUB_PACE: DemoPace = { answerAfter: 12_000, beat: 520 };
/** How long a sub-Agent's question waits for the person before it is answered for them. */
const HELPER_ANSWER_AFTER = 14_000;
/** How long the question the tour answers itself waits, should the tour stop before it does. */
const TOUR_ANSWER_AFTER = 40_000;
/** Between two sub-Agents a lead starts. */
const CHILD_START_MILLISECONDS = 260;
/** How often a script waiting on other Agents looks at them again. */
const POLL_MILLISECONDS = 250;
/** The sub-Agent whose question the tour answers, and whose tests it reviews. */
const FEATURED_MODULE = 'src/services/refunds.ts';
const PART_LEADS: Readonly<Record<DemoUntestedModule['part'], DemoAgentLabel>> = {
	a: 'claude',
	b: 'codex',
	c: 'gemini',
};
const PART_FOLDERS: Readonly<Record<DemoUntestedModule['part'], string>> = {
	a: 'test/services',
	b: 'test/routes test/middleware',
	c: 'test/lib test/jobs test/models',
};
const PRODUCT_NAMES: Readonly<Record<DemoAgentLabel, string>> = {
	claude: 'Claude Code',
	codex: 'Codex',
	gemini: 'Gemini CLI',
	opencode: 'opencode',
};
const COVERAGE_BEFORE = ` Test Files  2 passed (2)
      Tests  3 passed (3)
 % Coverage report from v8
 All files |   41.2 |   35.8 |   44.0 |   41.2`;
const COVERAGE_AFTER = ` Test Files  50 passed (50)
      Tests  ${DEMO_SUITE_TESTS} passed (${DEMO_SUITE_TESTS})
 % Coverage report from v8
 All files |   87.4 |   81.9 |   90.2 |   87.4`;
const COMMIT = { hash: '5d1e8a2', subject: 'Add tests for 48 untested modules' } as const;
/** The branch Claude Code makes its worktree on. */
const TEST_BRANCH = 'test/coverage';
/** Where `orchbee worktree create` puts it with no `--path`: beside the repository, in a folder named after it. */
const TEST_WORKTREE = '../shop-api-worktrees/test-coverage';
/** The identity `orchbee worktree create` gives its operation: 16 random bytes in hexadecimal. */
const WORKTREE_OPERATION = '6f1c9e2a4b7d4c08a3e5f17b92d0c4e6';
/** The identity `orchbee layout set-split-ratio` gives its request, made the same way. */
const RATIO_REQUEST = 'b84e0d3f9a2c47e1865f3c0a7d19e2b5';
/** The outer split's share in the worktree's Tab: three columns of a third each. */
const LEAD_RATIO = 0.333;

const VALIDATE: DemoWork = {
	prompt: { message: websiteDemoMessages.storyValidatePrompt },
	steps: [
		{ kind: 'read', path: 'src/routes/orders.ts' },
		{ kind: 'search', pattern: 'quantity' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyValidatePlan } },
		{ ask: null, edit: VALIDATE_QUANTITY, kind: 'edit' },
		{ ask: null, edit: QUANTITY_TESTS, kind: 'edit' },
		{ command: SHOP_API.test.command, kind: 'run', result: 'Tests  5 passed (5)' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyValidateDone } },
	],
	task: { message: websiteDemoMessages.storyValidateTask },
};

const API_DOCS: DemoWork = {
	prompt: { message: websiteDemoMessages.storyDocsPrompt },
	steps: [
		{ kind: 'read', path: 'src/server.ts' },
		{ kind: 'read', path: 'src/routes/orders.ts' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyDocsPlan } },
		{ ask: null, edit: ORDERS_DOCS, kind: 'edit' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyDocsDone } },
	],
	task: { message: websiteDemoMessages.storyDocsTask },
};

const GUIDE: DemoWork = {
	prompt: { message: websiteDemoMessages.storyGuidePrompt },
	steps: [
		{ kind: 'read', path: 'guide/install.md' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyGuidePlan } },
		{ ask: null, edit: INSTALL_GUIDE, kind: 'edit' },
		{ command: DOCS.test.command, kind: 'run', result: DOCS.test.result },
		{ kind: 'say', text: { message: websiteDemoMessages.storyGuideDone } },
	],
	task: { message: websiteDemoMessages.storyGuideTask },
};

/** The cart change, which waits at its edit for the person once `release` lets it ask. */
function cartWork(release: Promise<void>): DemoWork {
	return {
		prompt: { message: websiteDemoMessages.storyCartPrompt },
		steps: [
			{ kind: 'read', path: 'src/components/Cart.tsx' },
			{ kind: 'read', path: 'src/components/Cart.module.css' },
			{ kind: 'say', text: { message: websiteDemoMessages.storyCartPlan } },
			{ kind: 'hold', release },
			{ ask: { answerAfter: TOUR_ANSWER_AFTER }, edit: CART_GRID, kind: 'edit' },
			{ command: SHOP_WEB.test.command, kind: 'run', result: SHOP_WEB.test.result },
			{ kind: 'say', text: { message: websiteDemoMessages.storyCartDone } },
		],
		task: { message: websiteDemoMessages.storyCartTask },
	};
}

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

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
	let resolve = (): void => undefined;
	const promise = new Promise<void>((settle) => {
		resolve = settle;
	});
	return { promise, resolve };
}

function fileName(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * The tour's story over one small shop: Agents at work side by side, one that needs the person, a
 * test job Claude Code splits across a worktree, three lead Agents and their 48 sub-Agents, the
 * review of what they wrote, and the same Session in the terminal interface and on the command line.
 */
export function buildDemoStory(session: DemoSession, homeDirectory: string): DemoStory {
	const code = `${homeDirectory}/code`;
	const { timeline } = session;
	const intl = (): IntlShape => session.context().intl;
	const api = session.addWorkspace({
		label: 'shop-api',
		path: `${code}/shop-api`,
		project: null,
		repository: demoCheckout(SHOP_API, 'main', { ahead: 0, behind: 0 }),
	});
	const web = session.addWorkspace({
		label: 'shop-web',
		path: `${code}/shop-web`,
		project: null,
		repository: demoCheckout(SHOP_WEB, 'feature/cart', { ahead: 0, behind: 1 }),
	});
	const docs = session.addWorkspace({
		label: 'docs',
		path: `${code}/docs`,
		project: null,
		repository: demoCheckout(DOCS, 'main', { ahead: 0, behind: 0 }),
	});

	const claude = session.agentTerminal(api, 'claude');
	const gemini = session.agentTerminal(api, 'gemini');
	const claudePanel = session.panel(claude.presentation);
	const apiTab = session.addTab(
		api,
		session.split('horizontal', claudePanel, session.panel(gemini.presentation)),
	);
	const server = session.shellTerminal(api);
	session.shellIn(server.presentationId)?.run('npm run dev');
	session.addTab(api, session.panel(server));

	const opencode = session.agentTerminal(web, 'opencode');
	session.addTab(web, session.panel(opencode.presentation));

	const guidePrompt = intl().formatMessage(websiteDemoMessages.storyGuidePrompt);
	const shell = session.shellTerminal(docs, {
		greet: true,
		suggestions: [`orchbee agent start codex --split down -- "${guidePrompt}"`],
	});
	session.shellIn(shell.presentationId)?.run('git log --oneline -3');
	session.addTab(docs, session.panel(shell));

	// The terminal interface and the command line run in the person's own terminal, beside the app.
	const tui = session.standaloneShell(api.path);
	session.shellIn(tui.presentationId)?.run('orchbee');
	const cli = session.standaloneShell(api.path, { greet: true });

	const view = new DemoStoryView(api.workspaceId);
	view.activeTabs.set(api.terminalContextId, apiTab.tabId);
	view.focusedPanels.set(apiTab.tabId, claudePanel.panelId);

	const cartRelease = deferred();
	/** The worktree's Workspace, once Claude Code made it. */
	let tests: {
		readonly leadPanel: DemoWorldPanel;
		readonly tab: DemoWorldTab;
		readonly workspace: DemoWorldWorkspace;
	} | null = null;
	const leads = new Map<DemoUntestedModule['part'], DemoWorldPanel>();
	const finishedLeads = new Set<DemoUntestedModule['part']>();
	const subAgents = new Map<string, string>();
	const finishedSubAgents = new Set<string>();
	let coordinator: DemoAgent | null = null;
	let coordinatorDone = false;
	let ratioSet = false;

	const until = async (test: () => boolean): Promise<void> => {
		while (!test()) await timeline.wait(POLL_MILLISECONDS);
	};
	const testsPlace = (): DemoWorkPlace | null =>
		tests === null ? null : demoWorkPlace(session, tests.workspace);

	const runSubAgent = async (
		agent: DemoAgent,
		module: DemoUntestedModule,
		index: number,
		prompt: string,
	): Promise<void> => {
		const place = testsPlace();
		if (place === null) return;
		const name = fileName(module.path);
		const worker = new DemoWorker(agent, place, SUB_PACE, {
			prompt,
			task: { message: websiteDemoMessages.storySubTask, values: { module: name } },
		});
		try {
			await worker.think(2 + ((index * 7) % 9));
			await worker.read(module.path);
			if (module.helper !== null) {
				await worker.say({ message: websiteDemoMessages.storySubHelper });
				const answerAfter =
					module.path === FEATURED_MODULE ? TOUR_ANSWER_AFTER : HELPER_ANSWER_AFTER;
				if (!(await worker.edit(module.helper, { answerAfter }))) return;
			}
			await worker.think(1 + (index % 4));
			await worker.edit({ find: '', path: module.testPath, replace: module.testContent });
			await worker.run(
				`npx vitest run ${module.testPath}`,
				` ✓ ${module.testPath} (${module.tests} tests) ${9 + ((index * 13) % 40)}ms\n Test Files  1 passed (1)`,
				{ beats: 4 + (index % 3) },
			);
			await worker.say({
				message: websiteDemoMessages.storySubDone,
				values: { module: name, tests: module.tests },
			});
			worker.finish();
		} finally {
			finishedSubAgents.add(module.path);
		}
	};

	const runLead = async (
		agent: DemoAgent,
		part: DemoUntestedModule['part'],
		panel: DemoWorldPanel,
		prompt: string,
	): Promise<void> => {
		const place = testsPlace();
		if (place === null) return;
		const label = PART_LEADS[part];
		const modules = DEMO_UNTESTED_MODULES.filter((module) => module.part === part);
		const partName = part.toUpperCase();
		const worker = new DemoWorker(agent, place, PACE, {
			prompt,
			task: { message: websiteDemoMessages.storyLeadTask, values: { part: partName } },
		});
		try {
			await worker.think(2);
			await worker.read(`test-plan/${part}.txt`);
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
				`for m in $(cat test-plan/${part}.txt); do orchbee agent start ${label} --child --panel ${handle} -- "${loopPrompt}"; done`,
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
								module: module.path,
							});
							void runSubAgent(subAgent, module, index, subPrompt);
						}
						subAgents.set(module.path, outcome.presentationId);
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
				{ beats: 2 },
			);
			await worker.say({ message: websiteDemoMessages.storyLeadWaiting });
			const waitStarted = timeline.now();
			await worker.run(
				`for t in ${children.join(' ')}; do orchbee agent wait --terminal $t --until idle; done`,
				async () => {
					await until(() => modules.every((module) => finishedSubAgents.has(module.path)));
					const elapsed = Math.round(timeline.now() - waitStarted);
					return folded(
						children.map((child, index) =>
							intl().formatMessage(websiteDemoMessages.cliWaitMatched, {
								conditions: 'idle',
								elapsed: String(elapsed - index * 40),
								handle: child,
								sequence: String(9 + (index % 5)),
							}),
						),
					);
				},
				{ beats: 2 },
			);
			const partTests = modules.reduce((total, module) => total + module.tests, 0);
			await worker.run(
				`npx vitest run ${PART_FOLDERS[part]}`,
				` Test Files  ${modules.length} passed (${modules.length})\n      Tests  ${partTests} passed (${partTests})`,
				{ beats: 6 },
			);
			await worker.say({
				message: websiteDemoMessages.storyLeadDone,
				values: { count: modules.length, part: partName, tests: partTests },
			});
			worker.finish();
		} finally {
			finishedLeads.add(part);
		}
	};

	/** Starts a part's lead, as Claude Code does with `orchbee agent start`. */
	const startLead = (
		part: DemoUntestedModule['part'],
		place: 'here' | 'split-right',
		beside: DemoWorldPanel,
	): string => {
		const label = PART_LEADS[part];
		const prompt = intl().formatMessage(websiteDemoMessages.storyLeadPrompt, {
			count: 16,
			file: `test-plan/${part}.txt`,
		});
		const handle = session.panelHandle(beside);
		const outcome = session.startAgent(
			{ focus: false, label, panel: handle, place, prompt: null },
			null,
		);
		if (outcome.kind !== 'started') return '';
		const located = session.locate(outcome.presentationId);
		const agent = session.agentIn(outcome.presentationId);
		if (located !== null && agent !== null) {
			leads.set(part, located.panel);
			void runLead(agent, part, located.panel, prompt);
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

	const leadCommand = (part: DemoUntestedModule['part'], where: string): string => {
		const prompt = intl().formatMessage(websiteDemoMessages.storyLeadPrompt, {
			count: 16,
			file: `test-plan/${part}.txt`,
		});
		return `orchbee agent start ${PART_LEADS[part]} ${where} -- "${prompt}"`;
	};

	const coordinate = async (agent: DemoAgent, prompt: string): Promise<void> => {
		coordinator = agent;
		const worker = new DemoWorker(agent, demoWorkPlace(session, api), PACE, {
			prompt,
			task: { message: websiteDemoMessages.storyCoordinatorTask },
		});
		const worktreePath = `${code}/shop-api-worktrees/test-coverage`;
		await worker.think(2);
		await worker.run('npx vitest run --coverage --silent', COVERAGE_BEFORE, { beats: 8 });
		await worker.run('node scripts/untested.mjs | wc -l', '48', { beats: 3 });
		await worker.say({ message: websiteDemoMessages.storyCoordinatorPlan });
		await worker.run(
			`orchbee worktree create --branch ${TEST_BRANCH}`,
			() => {
				// The command's own Workspace is the source, which the Server groups with the new one: in
				// a new Project named after the repository, since shop-api belongs to none yet.
				const project = session.addProject('shop-api');
				api.projectId = project.projectId;
				view.expandedProjectIds.push(project.projectId);
				const created = session.createWorkspace({
					label: TEST_BRANCH,
					path: worktreePath,
					project,
					repository: {
						ahead: 0,
						behind: 0,
						branch: TEST_BRANCH,
						changed: new Map(),
						commits: api.repository.commits,
						commonDirectory: `${api.path}/.git`,
						files: api.repository.files,
					},
				});
				tests = { leadPanel: created.panel, tab: created.tab, workspace: created.workspace };
				return intl().formatMessage(websiteDemoMessages.cliWorktreeOpened, {
					branch: TEST_BRANCH,
					operation: WORKTREE_OPERATION,
					path: worktreePath,
					workspace: `@workspace:0x${created.workspace.workspaceId.replace(/^0+/u, '')}`,
				});
			},
			{ beats: 5 },
		);
		const worktree = tests;
		if (worktree === null) return;
		await worker.run(
			`node scripts/untested.mjs --split 3 --out ${TEST_WORKTREE}/test-plan`,
			() => {
				for (const part of ['a', 'b', 'c'] as const) {
					session.editFile(worktree.workspace, `test-plan/${part}.txt`, () => demoTestPlan(part));
				}
				return ['a', 'b', 'c']
					.map((part) => `${TEST_WORKTREE}/test-plan/${part}.txt  16 modules`)
					.join('\n');
			},
			{ beats: 3 },
		);
		const first = worktree.leadPanel;
		await worker.run(
			leadCommand('a', `--here --panel ${session.panelHandle(first)}`),
			() => startLead('a', 'here', first),
			{ beats: 3 },
		);
		await worker.run(
			leadCommand('b', `--split right --panel ${session.panelHandle(first)}`),
			() => startLead('b', 'split-right', first),
			{ beats: 3 },
		);
		const second = leads.get('b') ?? first;
		await worker.run(
			leadCommand('c', `--split right --panel ${session.panelHandle(second)}`),
			() => startLead('c', 'split-right', second),
			{ beats: 3 },
		);
		await worker.run(
			`orchbee layout set-split-ratio --panel ${session.panelHandle(first)} --path root --ratio ${LEAD_RATIO}`,
			() => {
				ratioSet = true;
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
			{ beats: 2 },
		);
		await worker.say({ message: websiteDemoMessages.storyCoordinatorWaiting });
		const handles = (['a', 'b', 'c'] as const).map((part) => {
			const panel = leads.get(part);
			return panel === undefined ? '' : session.panelHandle(panel);
		});
		const waitStarted = timeline.now();
		await worker.run(
			`for p in ${handles.join(' ')}; do orchbee agent wait --panel $p --until idle; done`,
			async () => {
				await until(() => finishedLeads.size === 3);
				const elapsed = Math.round(timeline.now() - waitStarted);
				return handles
					.map((handle, index) =>
						intl().formatMessage(websiteDemoMessages.cliWaitMatched, {
							conditions: 'idle',
							elapsed: String(elapsed - index * 60),
							handle,
							sequence: String(14 + index),
						}),
					)
					.join('\n');
			},
			{ beats: 2 },
		);
		await worker.say({ message: websiteDemoMessages.storyCoordinatorSuite });
		await worker.run(`cd ${TEST_WORKTREE} && npx vitest run --coverage --silent`, COVERAGE_AFTER, {
			beats: 10,
		});
		await worker.say({ message: websiteDemoMessages.storyCoordinatorCommit });
		const committed = await worker.run(
			`git -C ${TEST_WORKTREE} add test && git -C ${TEST_WORKTREE} commit -m "${COMMIT.subject}"`,
			() => {
				const paths = [...worktree.workspace.repository.changed.keys()].filter((path) =>
					path.startsWith('test/'),
				);
				const added = paths.reduce(
					(total, path) =>
						total +
						(session.files.read(`${worktree.workspace.path}/${path}`) ?? '').split('\n').length,
					0,
				);
				session.commit(worktree.workspace, paths, COMMIT);
				return `[${TEST_BRANCH} ${COMMIT.hash}] ${COMMIT.subject}\n ${paths.length} files changed, ${added} insertions(+)`;
			},
			{ ask: { answerAfter: null }, beats: 3 },
		);
		if (!committed) return;
		await worker.run(
			`git -C ${TEST_WORKTREE} push -u origin ${TEST_BRANCH}`,
			() => {
				session.push(worktree.workspace);
				return "To github.com:acme/shop-api.git\n * [new branch]      test/coverage -> test/coverage\nbranch 'test/coverage' set up to track 'origin/test/coverage'.";
			},
			{ beats: 5 },
		);
		await worker.run(
			`gh pr create --base main --head test/coverage --title "${COMMIT.subject}" --fill`,
			'https://github.com/acme/shop-api/pull/214',
			{ beats: 5 },
		);
		await worker.say({ message: websiteDemoMessages.storyCoordinatorDone });
		worker.finish();
		coordinatorDone = true;
	};

	const coordinatorPrompts = (): string[] =>
		[
			intl().formatMessage(websiteDemoMessages.storyCoordinatorPrompt),
			websiteDemoMessages.storyCoordinatorPrompt.defaultMessage,
		].map(normalizePrompt);
	const guidePrompts = (): string[] =>
		[intl().formatMessage(websiteDemoMessages.storyGuidePrompt), guidePrompt].map(normalizePrompt);

	session.handlePrompts((agent, workspace, prompt) => {
		const typed = normalizePrompt(prompt);
		if (
			workspace === api &&
			coordinator === null &&
			agent === claude.agent &&
			coordinatorPrompts().includes(typed)
		) {
			void coordinate(agent, prompt);
			return true;
		}
		if (workspace === docs && guidePrompts().includes(typed)) {
			void runDemoWork(agent, GUIDE, demoWorkPlace(session, docs), PACE);
			return true;
		}
		return false;
	});

	const presentationOf = (path: string): string | null => subAgents.get(path) ?? null;

	const chapters: DemoChapter[] = [
		{
			name: websiteDemoMessages.chapterSideBySide,
			play: async (cues) => {
				void runDemoWork(claude.agent, VALIDATE, demoWorkPlace(session, api), PACE);
				timeline.after(700, () => {
					void runDemoWork(gemini.agent, API_DOCS, demoWorkPlace(session, api), PACE);
				});
				timeline.after(400, () => {
					void runDemoWork(
						opencode.agent,
						cartWork(cartRelease.promise),
						demoWorkPlace(session, web),
						PACE,
					);
				});
				await cues.wait(1_800);
				await cues.note(websiteDemoMessages.noteSideBySide, { kind: 'panels' }, 6_000);
				await cues.note(
					websiteDemoMessages.noteSidebar,
					{ kind: 'sidebar-workspace', workspaceId: web.workspaceId },
					5_500,
				);
				await cues.until(() => claude.agent.state === 'done');
				await cues.wait(1_200);
			},
		},
		{
			name: websiteDemoMessages.chapterNeedsYou,
			play: async (cues) => {
				const waiting = opencode.presentation.presentationId;
				cartRelease.resolve();
				await cues.until(() => opencode.agent.state === 'blocked');
				await cues.wait(700);
				await cues.note(
					websiteDemoMessages.noteNeedsYou,
					{ kind: 'sidebar-agent', presentationId: waiting },
					5_000,
				);
				await cues.note(websiteDemoMessages.noteTitle, { kind: 'window' }, 4_500);
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: waiting },
					{ kind: 'terminal', presentationId: waiting },
				);
				await cues.note(
					websiteDemoMessages.noteApprove,
					{ kind: 'panel', presentationId: waiting },
					3_200,
				);
				await cues.press(waiting, 'enter');
				await cues.until(() => opencode.agent.state === 'done');
				await cues.wait(1_500);
			},
		},
		{
			name: websiteDemoMessages.chapterFanOut,
			play: async (cues) => {
				const lead = claude.presentation.presentationId;
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: lead },
					{ kind: 'terminal', presentationId: lead },
				);
				await cues.note(
					websiteDemoMessages.noteAsk,
					{ kind: 'panel', presentationId: lead },
					3_600,
				);
				await cues.type(lead, intl().formatMessage(websiteDemoMessages.storyCoordinatorPrompt));
				await cues.until(() => tests !== null);
				const worktree = tests;
				if (worktree === null) return;
				const { workspaceId } = worktree.workspace;
				await cues.wait(700);
				await cues.note(
					websiteDemoMessages.noteWorktree,
					{ kind: 'sidebar-workspace', workspaceId },
					4_400,
				);
				await cues.click(
					{ kind: 'sidebar-workspace', workspaceId },
					{ kind: 'workspace', workspaceId },
				);
				await cues.until(() => ratioSet);
				await cues.wait(900);
				await cues.note(websiteDemoMessages.noteLeads, { kind: 'panels' }, 5_000);
				const firstLead = worktree.leadPanel.primary.presentationId;
				await cues.until(() => worktree.leadPanel.children.length >= 8);
				await cues.note(
					websiteDemoMessages.noteChildren,
					{ kind: 'child-strip', presentationId: firstLead },
					4_800,
				);
				await cues.note(
					websiteDemoMessages.noteSubAgents,
					{ kind: 'sidebar-workspace', workspaceId },
					5_200,
				);
				await cues.until(() => {
					const featured = presentationOf(FEATURED_MODULE);
					return featured !== null && session.agentIn(featured)?.state === 'blocked';
				});
				const featured = presentationOf(FEATURED_MODULE);
				if (featured === null) return;
				await cues.note(
					websiteDemoMessages.noteHelper,
					{ kind: 'sidebar-agent', presentationId: featured },
					3_800,
				);
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: featured },
					{ kind: 'terminal', presentationId: featured },
				);
				await cues.press(featured, 'enter');
				await cues.wait(2_400);
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: firstLead },
					{ kind: 'terminal', presentationId: firstLead },
				);
				await cues.until(() => finishedLeads.size === 3);
				await cues.wait(600);
				await cues.note(websiteDemoMessages.noteLeadsReport, { kind: 'panels' }, 4_200);
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: lead },
					{ kind: 'terminal', presentationId: lead },
				);
				await cues.until(() => claude.agent.state === 'blocked');
				await cues.note(
					websiteDemoMessages.noteCoverage,
					{ kind: 'panel', presentationId: lead },
					5_000,
				);
			},
		},
		{
			name: websiteDemoMessages.chapterReview,
			play: async (cues) => {
				const lead = claude.presentation.presentationId;
				const worktree = tests;
				if (worktree === null) return;
				const { workspaceId } = worktree.workspace;
				await cues.note(
					websiteDemoMessages.noteReview,
					{ kind: 'panel', presentationId: lead },
					3_400,
				);
				await cues.click(
					{ kind: 'sidebar-workspace', workspaceId },
					{ kind: 'workspace', workspaceId },
				);
				await cues.click({ kind: 'file-bar-toggle' }, { kind: 'none' });
				await cues.click({ kind: 'file-bar-view', view: 'source-control' }, { kind: 'none' });
				await cues.note(websiteDemoMessages.noteSourceControl, { kind: 'file-bar-content' }, 4_200);
				await cues.click({ kind: 'scm-file', path: 'test/helpers/db.ts' }, { kind: 'none' });
				await cues.note(websiteDemoMessages.noteDiff, { kind: 'diff' }, 5_000);
				await cues.click({ kind: 'file-overlay-close' }, { kind: 'none' });
				await cues.click({ kind: 'file-bar-toggle' }, { kind: 'none' });
				await cues.click(
					{ kind: 'sidebar-agent', presentationId: lead },
					{ kind: 'terminal', presentationId: lead },
				);
				await cues.note(
					websiteDemoMessages.noteApproveCommit,
					{ kind: 'panel', presentationId: lead },
					3_400,
				);
				await cues.press(lead, 'enter');
				await cues.until(() => coordinatorDone);
				await cues.note(websiteDemoMessages.notePr, { kind: 'panel', presentationId: lead }, 4_600);
			},
		},
		{
			name: websiteDemoMessages.chapterInterfaces,
			play: async (cues) => {
				const worktree = tests;
				if (worktree !== null) {
					session.focusInterface({
						panelId: worktree.leadPanel.panelId,
						tabId: worktree.tab.tabId,
						workspaceId: worktree.workspace.workspaceId,
					});
				}
				await cues.click({ kind: 'window-mode', mode: 'tui' }, { kind: 'window', mode: 'tui' });
				await cues.note(websiteDemoMessages.noteTui, { kind: 'window' }, 6_500);
				await cues.click({ kind: 'window-mode', mode: 'cli' }, { kind: 'window', mode: 'cli' });
				await cues.type(cli.presentationId, 'orchbee agent list --limit 6');
				await cues.wait(1_000);
				await cues.note(websiteDemoMessages.noteCli, { kind: 'window' }, 4_800);
				await cues.type(
					cli.presentationId,
					`orchbee agent read --panel ${session.panelHandle(claudePanel)} --lines 10`,
				);
				await cues.wait(3_600);
				await cues.click(
					{ kind: 'window-mode', mode: 'desktop' },
					{ kind: 'window', mode: 'desktop' },
				);
				await cues.wait(1_500);
			},
		},
	];

	return { chapters, cli: cli.presentationId, tui: tui.presentationId, view };
}
