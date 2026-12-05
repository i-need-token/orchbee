import { websiteDemoMessages } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { DemoAgent } from '../programs';
import type {
	DemoSession,
	DemoWorldNode,
	DemoWorldPanel,
	DemoWorldProject,
	DemoWorldWorkspace,
} from '../session';
import type { DemoAgentLabel } from '../terminal';
import { demoCheckout } from './demo-repositories';
import type { DemoScene } from './viewDemoScene';
import {
	demoWorkPlace,
	runDemoWork,
	type DemoPace,
	type DemoStep,
	type DemoWork,
	type DemoWorkPlace,
} from './demo-work';
import {
	SWARM_REPOSITORIES,
	SWARM_SUBTASKS,
	type SwarmRepository,
	type SwarmSubtaskKind,
	type SwarmTask,
} from './swarm-tasks';

/** The share of all Agents that run as sub-Agents in child terminals. */
const SUB_AGENT_SHARE = 0.2;
/** How many Agents with sub-Agents there are for each sub-Agent, so some start one and some two. */
const PARENTS_PER_SUB_AGENT = 0.7;
/** Panels per Tab on average, across the four layouts the scene uses. */
const PANELS_PER_TAB = 2.2;
const TABS_PER_WORKSPACE = 3;
/** The largest Tab: a 2×2 grid. */
const MAXIMUM_PANELS = 4;
/** Panels beyond the first, Tab after Tab, so one Panel, two, three columns and 2×2 grids mix. */
const LAYOUT_PATTERN = [1, 0, 2, 1, 3, 0, 1, 2, 1, 0, 3, 1];
/** Weighted toward the CLIs people run most. */
const AGENT_LABELS: readonly DemoAgentLabel[] = [
	'claude',
	'codex',
	'claude',
	'gemini',
	'codex',
	'opencode',
	'claude',
	'codex',
	'gemini',
	'claude',
];
/** What sub-Agents are asked to do, in order, when an Agent starts more than one. */
const SUBTASK_ORDER: readonly SwarmSubtaskKind[] = ['search', 'tests', 'review', 'benchmark'];
/** What a lone sub-Agent is asked to do. */
const LONE_SUBTASKS: readonly SwarmSubtaskKind[] = ['tests', 'review', 'benchmark'];
/** The share of tasks where an Agent asks before its first edit, outside the Tab shown first. */
const ASK_SHARE = 0.3;
const BEAT = 360;

/** The scene's layout for `agents` Agents, which a single number sets. */
interface SwarmShape {
	readonly panelAgents: number;
	readonly parents: number;
	readonly subAgents: number;
	readonly tabs: number;
	readonly workspaces: number;
}

interface SwarmMember {
	readonly agent: DemoAgent;
	readonly children: readonly DemoAgent[];
	/** Whether it sits in the Tab shown first, whose Agents never pause long or wait for a person. */
	readonly featured: boolean;
	readonly place: DemoWorkPlace;
	readonly repository: SwarmRepository;
}

/** A deterministic source of numbers in [0, 1), so every visit builds the same Session. */
function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
	};
}

function between(random: () => number, low: number, high: number): number {
	return low + random() * (high - low);
}

function pick<Value>(random: () => number, values: readonly Value[], fallback: Value): Value {
	return values[Math.floor(random() * values.length)] ?? fallback;
}

function shapeSwarm(agents: number): SwarmShape {
	const total = Math.max(1, Math.round(agents));
	const subAgents = Math.round(total * SUB_AGENT_SHARE);
	const panelAgents = total - subAgents;
	const tabs = Math.max(1, Math.round(panelAgents / PANELS_PER_TAB));
	const parents =
		subAgents === 0
			? 0
			: Math.min(
					panelAgents,
					Math.max(Math.ceil(subAgents / 2), Math.round(subAgents * PARENTS_PER_SUB_AGENT)),
				);
	return {
		panelAgents,
		parents,
		subAgents,
		tabs,
		workspaces: Math.max(1, Math.round(tabs / TABS_PER_WORKSPACE)),
	};
}

/** How many Tabs each Workspace holds: about three, some two and some four. */
function tabsPerWorkspace(shape: SwarmShape): number[] {
	const base = Math.floor(shape.tabs / shape.workspaces);
	const extra = shape.tabs % shape.workspaces;
	const counts = Array.from(
		{ length: shape.workspaces },
		(_, index) => base + (index < extra ? 1 : 0),
	);
	for (let index = 0; index + 1 < counts.length; index += 3) {
		const here = counts[index] ?? 0;
		const next = counts[index + 1] ?? 0;
		if (here < MAXIMUM_PANELS && next > 2) {
			counts[index] = here + 1;
			counts[index + 1] = next - 1;
		}
	}
	return counts;
}

/** How many Panels each Tab holds, the first a 2×2 grid. */
function panelsPerTab(shape: SwarmShape): number[] {
	const counts = Array.from({ length: shape.tabs }, () => 1);
	let remaining = shape.panelAgents - shape.tabs;
	const grow = (index: number, wanted: number): void => {
		const current = counts[index] ?? 1;
		const added = Math.max(0, Math.min(wanted, MAXIMUM_PANELS - current, remaining));
		counts[index] = current + added;
		remaining -= added;
	};
	grow(0, MAXIMUM_PANELS - 1);
	for (let index = 1; index < counts.length; index += 1) {
		grow(index, LAYOUT_PATTERN[(index - 1) % LAYOUT_PATTERN.length] ?? 0);
	}
	while (remaining > 0 && counts.some((count) => count < MAXIMUM_PANELS)) {
		for (let index = 0; index < counts.length; index += 1) grow(index, 1);
	}
	return counts;
}

/** Which Panels, counted across Tabs, start sub-Agents: both ends of the first Tab, then spread out. */
function parentPanels(shape: SwarmShape, firstTabPanels: number): number[] {
	const chosen = new Set<number>();
	for (const index of [0, firstTabPanels - 1]) {
		if (index >= 0 && chosen.size < shape.parents) chosen.add(index);
	}
	const rest = shape.panelAgents - firstTabPanels;
	const wanted = shape.parents - chosen.size;
	for (let index = 0; index < wanted && rest > 0; index += 1) {
		chosen.add(firstTabPanels + Math.floor(((index + 0.5) * rest) / wanted));
	}
	return [...chosen];
}

function layOut(session: DemoSession, panels: readonly DemoWorldPanel[]): DemoWorldNode | null {
	const [first, second, third, fourth] = panels;
	if (first === undefined) return null;
	if (second === undefined) return first;
	if (third === undefined) return session.split('horizontal', first, second);
	if (fourth === undefined) {
		return session.split('horizontal', first, session.split('horizontal', second, third), 0.33333);
	}
	return session.split(
		'vertical',
		session.split('horizontal', first, second),
		session.split('horizontal', third, fourth),
	);
}

function worktreeName(repository: SwarmRepository, index: number): string {
	const name = repository.worktrees[index % repository.worktrees.length] ?? 'work';
	const round = Math.floor(index / repository.worktrees.length);
	return round === 0 ? name : `${name}-${round + 1}`;
}

function panelWork(
	member: SwarmMember,
	task: SwarmTask,
	random: () => number,
	delegate: () => void,
): DemoWork {
	const steps: DemoStep[] = [
		{ kind: 'say', text: { message: websiteDemoMessages.swarmStepReading } },
		...task.reads.map((path): DemoStep => ({ kind: 'read', path })),
		{ kind: 'search', pattern: task.search },
	];
	if (member.children.length > 0) {
		steps.push(
			{
				kind: 'say',
				text: {
					message: websiteDemoMessages.swarmStepSubagents,
					values: { count: member.children.length },
				},
			},
			{ kind: 'delegate', start: delegate },
			{ beats: 8, kind: 'think' },
		);
	}
	const asks = !member.featured && random() < ASK_SHARE;
	steps.push(
		{ kind: 'say', text: { message: websiteDemoMessages.swarmStepChange } },
		...task.edits.map(
			(edit, index): DemoStep => ({ ask: asks && index === 0, edit, kind: 'edit' }),
		),
		{
			command: member.repository.seed.test.command,
			kind: 'run',
			result: member.repository.seed.test.result,
		},
		{ kind: 'say', text: { message: websiteDemoMessages.swarmStepDone } },
	);
	return { prompt: { message: task.task }, steps, task: { message: task.task } };
}

function subtaskWork(member: SwarmMember, task: SwarmTask, kind: SwarmSubtaskKind): DemoWork {
	const subtask = SWARM_SUBTASKS[kind];
	const result: DemoStep = { kind: 'say', text: { message: subtask.result } };
	const { benchmark, seed } = member.repository;
	const steps: Record<SwarmSubtaskKind, readonly DemoStep[]> = {
		benchmark: [{ command: benchmark.command, kind: 'run', result: benchmark.result }, result],
		review: [
			{ kind: 'read', path: task.edits[0]?.path ?? task.reads[0] ?? 'README.md' },
			{ beats: 4, kind: 'think' },
			result,
		],
		search: [{ kind: 'search', pattern: task.search }, { beats: 3, kind: 'think' }, result],
		tests: [{ command: seed.test.command, kind: 'run', result: seed.test.result }, result],
	};
	return {
		prompt: { message: subtask.task },
		steps: steps[kind],
		task: { message: subtask.task },
	};
}

/**
 * The many-Agent scene: `agents` Agents in all, a fifth of them sub-Agents in child terminals, across
 * five Projects whose Workspaces include worktrees of one repository. Tabs hold one Panel, two side
 * by side, three columns or a 2×2 grid, each Panel running an Agent that works through its
 * repository's tasks without end.
 */
export function buildSwarm(session: DemoSession, homeDirectory: string, agents: number): DemoScene {
	const random = seededRandom(0x0b_ee);
	const shape = shapeSwarm(agents);
	const tabCounts = tabsPerWorkspace(shape);
	const panelCounts = panelsPerTab(shape);
	const firstTabPanels = panelCounts[0] ?? 0;
	const parents = parentPanels(shape, firstTabPanels);
	const childCounts = new Map<number, number>();
	for (const [order, panelIndex] of parents.entries()) {
		const children =
			Math.floor(shape.subAgents / parents.length) +
			(order < shape.subAgents % parents.length ? 1 : 0);
		childCounts.set(panelIndex, children);
	}

	const projects = new Map<SwarmRepository, DemoWorldProject>();
	const members: SwarmMember[] = [];
	const openChildren = new Map<string, TerminalPresentationId>();
	let firstWorkspace: DemoWorldWorkspace | null = null;
	let tabIndex = 0;
	let panelIndex = 0;
	for (const [workspaceIndex, tabCount] of tabCounts.entries()) {
		const repository =
			SWARM_REPOSITORIES[workspaceIndex % SWARM_REPOSITORIES.length] ?? SWARM_REPOSITORIES[0];
		if (repository === undefined) break;
		const round = Math.floor(workspaceIndex / SWARM_REPOSITORIES.length);
		const project = projects.get(repository) ?? session.addProject(repository.name);
		projects.set(repository, project);
		const worktree = round === 0 ? null : worktreeName(repository, round - 1);
		const code = `${homeDirectory}/code`;
		const workspace = session.addWorkspace({
			label: worktree ?? repository.name,
			path:
				worktree === null
					? `${code}/${repository.name}`
					: `${code}/${repository.name}-worktrees/${worktree}`,
			project,
			repository: demoCheckout(repository.seed, worktree ?? 'main', {
				ahead: worktree === null ? 0 : 1 + Math.floor(random() * 4),
				behind: Math.floor(random() * 3),
			}),
		});
		firstWorkspace ??= workspace;
		const place = demoWorkPlace(session, workspace);
		for (let tab = 0; tab < tabCount; tab += 1) {
			const featured = tabIndex === 0;
			const panels: DemoWorldPanel[] = [];
			for (let slot = 0; slot < (panelCounts[tabIndex] ?? 1); slot += 1) {
				const primary = session.agentTerminal(workspace, pick(random, AGENT_LABELS, 'claude'));
				const children = Array.from({ length: childCounts.get(panelIndex) ?? 0 }, () =>
					session.agentTerminal(workspace, pick(random, AGENT_LABELS, 'claude')),
				);
				const panel = session.panel(
					primary.presentation,
					children.map((child) => child.presentation),
				);
				const [firstChild] = children;
				if (featured && firstChild !== undefined) {
					openChildren.set(panel.panelId, firstChild.presentation.presentationId);
				}
				panels.push(panel);
				members.push({
					agent: primary.agent,
					children: children.map((child) => child.agent),
					featured,
					place,
					repository,
				});
				panelIndex += 1;
			}
			const root = layOut(session, panels);
			if (root !== null) session.addTab(workspace, root);
			tabIndex += 1;
		}
	}

	return {
		start: () => {
			const timeline = session.timeline.scope();
			for (const member of members) {
				const pace: DemoPace = {
					answerAfter: between(random, 6_000, 14_000),
					beat: BEAT * between(random, 0.8, 1.25),
				};
				let next = Math.floor(random() * member.repository.tasks.length);
				const delegate = (task: SwarmTask): void => {
					for (const [index, child] of member.children.entries()) {
						const kind =
							member.children.length === 1
								? pick(random, LONE_SUBTASKS, 'tests')
								: (SUBTASK_ORDER[index % SUBTASK_ORDER.length] ?? 'tests');
						void runDemoWork(child, subtaskWork(member, task, kind), member.place, pace);
					}
				};
				const work = (): void => {
					const task = member.repository.tasks[next % member.repository.tasks.length];
					next += 1;
					if (task === undefined) return;
					void runDemoWork(
						member.agent,
						panelWork(member, task, random, () => delegate(task)),
						member.place,
						pace,
					).then(() => {
						timeline.after(
							member.featured ? between(random, 1_500, 3_500) : between(random, 6_000, 20_000),
							work,
						);
					});
				};
				timeline.after(
					member.featured ? between(random, 300, 1_500) : between(random, 500, 10_000),
					work,
				);
			}
		},
		view: {
			activeTabs: new Map(),
			expandedProjectIds: [...projects.values()].map((project) => project.projectId),
			focusedPanels: new Map(),
			openChildren,
			workspaceId: firstWorkspace?.workspaceId ?? '',
		},
	};
}
