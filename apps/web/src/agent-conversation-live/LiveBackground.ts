import type {
	AgentPage,
	AgentPageChoice,
	AgentPageStep,
	BackgroundTask,
} from '../agent-conversation-model';
import { actResult } from './actResult';
import type { LiveActResult } from './agent-conversation-live-contract';
import type { LiveDriver } from './LiveDriver';
import type { LivePageWatch } from './LivePageWatch';
import { LiveWaits } from './LiveWaits';
import { withoutSpace } from './withoutSpace';

const DONE: LiveActResult = { kind: 'done' };
/** The title of Antigravity CLI's list of its background tasks, and what it says of one that runs. */
const TASKS = 'Tasks';
const RUNNING = 'running';
/** The key that stops a task on that list. */
const STOPS = 'k';
/** The time a task started at, before its command in that list. */
const STARTED = /^\[[^\]]*\]\s+/u;
/** How long the Session's reading may lag behind the list once it opened. */
const LIST_MS = 3_000;

/** Whether the words the list shows, which it may cut, stand for `command`. */
function standsFor(shown: string, command: string): boolean {
	const row = withoutSpace(shown.replace(STARTED, ''));
	const whole = withoutSpace(command);
	const cut = /(?:\.{3}|…)$/u.exec(row);
	return cut === null ? row === whole : cut.index > 0 && whole.startsWith(row.slice(0, cut.index));
}

/** The row of the task that runs `command`, below `above` other running ones with the same. */
function taskRow({ rows }: AgentPage, command: string, above: number): AgentPageChoice | null {
	const choices = rows.filter(({ kind }) => kind === 'choice');
	const row = choices.filter(({ text, value }) => value === RUNNING && standsFor(text, command))[
		above
	];
	if (row === undefined) return null;
	const before = choices.slice(0, choices.indexOf(row));
	return { above: before.filter(({ text }) => text === row.text).length, text: row.text };
}

/**
 * What the person does with a command the Agent runs in the background, which the Agent's own list of
 * them does: it stops there, and what it printed shows on a page of the Agent's. The Agent's record
 * says that a command was stopped only once the person's next message went.
 */
export class LiveBackground {
	readonly #changed: () => void;
	readonly #driver: LiveDriver;
	readonly #pages: LivePageWatch;
	/** The ids of the tasks that were stopped. */
	readonly #stopped = new Set<string>();
	/** What waits for the Agent's list to read. */
	readonly #waits = new LiveWaits();

	constructor(driver: LiveDriver, pages: LivePageWatch, changed: () => void) {
		this.#changed = changed;
		this.#driver = driver;
		this.#pages = pages;
	}

	/** Whether the task with this id was stopped, whatever the record says of it. */
	stopped(taskId: string): boolean {
		return this.#stopped.has(taskId);
	}

	/** Stops the task with this id among the commands that run; done where it ended meanwhile. */
	async stop(taskId: string, running: readonly BackgroundTask[]): Promise<LiveActResult> {
		const task = this.#told(taskId, running);
		if (task === null) return DONE;
		const outcome = await this.#driver.act({ ...task, kind: 'stop-task' });
		if (outcome.kind === 'confirmed') this.#over(taskId);
		return actResult(outcome);
	}

	/** Takes note of a step done on `page`, which may have stopped one of the commands that run. */
	stepped(step: AgentPageStep, page: AgentPage | null, running: readonly BackgroundTask[]): void {
		if (page?.title !== TASKS || step.kind !== 'press' || step.key !== STOPS) return;
		const task = running.find(({ id }) => {
			const told = this.#told(id, running);
			const row = told === null ? null : taskRow(page, told.command, told.above);
			return row !== null && row.text === step.row?.text && row.above === step.row.above;
		});
		if (task !== undefined) this.#over(task.id);
	}

	/** Shows what the task printed; the Agent's whole list where that no longer shows it running. */
	async show(taskId: string, running: readonly BackgroundTask[]): Promise<LiveActResult> {
		const task = this.#told(taskId, running);
		const opened = await this.#driver.act({ arguments: null, kind: 'command', name: 'tasks' });
		if (opened.kind !== 'confirmed' || task === null) return actResult(opened);
		const list = (): AgentPage | null => {
			const page = this.#pages.page();
			return page?.title === TASKS ? page : null;
		};
		await this.#waits.until(() => list() !== null, LIST_MS);
		const page = list();
		const row = page === null ? null : taskRow(page, task.command, task.above);
		if (row === null) return DONE;
		return actResult(await this.#driver.act({ key: 'enter', kind: 'press-key', page: TASKS, row }));
	}

	/** The Agent's screen reads anew. */
	look(): void {
		this.#waits.look();
	}

	dispose(): void {
		this.#waits.end();
	}

	#over(taskId: string): void {
		this.#stopped.add(taskId);
		this.#changed();
	}

	/**
	 * What tells the task on the Agent's list, which begins with the latest: its command, and how many
	 * running ones above it have the same.
	 */
	#told(
		taskId: string,
		running: readonly BackgroundTask[],
	): { readonly above: number; readonly command: string } | null {
		const task = running.find(({ id }) => id === taskId);
		if (task === undefined) return null;
		const same = running.filter(({ title }) => title === task.title);
		return { above: same.length - 1 - same.indexOf(task), command: task.title };
	}
}
