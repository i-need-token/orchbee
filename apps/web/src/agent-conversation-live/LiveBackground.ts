import type {
	AgentPage,
	AgentPageChoice,
	AgentPageStep,
	BackgroundTask,
} from '../agent-conversation-model';
import { subagentName } from '../agent-conversation-policy';
import { actResult } from './actResult';
import type { LiveActResult } from './agent-conversation-live-contract';
import type { LiveInterfaceMain, LiveInterfaceReading } from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import type { LivePageWatch } from './LivePageWatch';
import { LiveWaits } from './LiveWaits';
import { withoutSpace } from './withoutSpace';

const DONE: LiveActResult = { kind: 'done' };
/** The title of Antigravity CLI's list of its background tasks, and what it says of one that runs. */
const TASKS = 'Tasks';
const RUNNING = 'running';
/** The title of its page of agents, which lists the subagents it started. */
const AGENTS = 'Create New Agents';
/** The key that stops a task or a subagent on those lists. */
const STOPS = 'k';
/** The time a task started at, before its command in that list. */
const STARTED = /^\[[^\]]*\]\s+/u;
/** The model a subagent has of its own, behind its name in that page. */
const MODEL = / · [^·]+$/u;
/** How long the Session's reading may lag behind the list once it opened. */
const LIST_MS = 3_000;
/**
 * How long the Agent, at rest, counts nothing of a kind before what its record leaves going on is
 * over, as the record and the screen may tell of a start or an end one after the other.
 */
const SETTLES_MS = 2_500;

/** Whether the words the list shows, which it may cut, stand for `command`. */
function standsFor(shown: string, command: string): boolean {
	const row = withoutSpace(shown.replace(STARTED, ''));
	const whole = withoutSpace(command);
	const cut = /(?:\.{3}|…)$/u.exec(row);
	return cut === null ? row === whole : cut.index > 0 && whole.startsWith(row.slice(0, cut.index));
}

function commandsIn(tasks: readonly BackgroundTask[]): readonly BackgroundTask[] {
	return tasks.filter(({ kind, state }) => kind === 'command' && state === 'running');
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

/** The one of the `tasks` that is the subagent of a row that says `shown`; none where two could be. */
function subagentOf(shown: string, tasks: readonly BackgroundTask[]): BackgroundTask | undefined {
	const name = subagentName(shown) ?? shown;
	const named = tasks.filter(
		({ kind, title }) =>
			kind === 'subagent' && (standsFor(name, title) || standsFor(name.replace(MODEL, ''), title)),
	);
	return named.length === 1 ? named[0] : undefined;
}

/**
 * What the Agent does in the background, as its screen tells it: its record says that a command or a
 * subagent was stopped only once the person's next message went, or not at all, but the Agent counts
 * what goes on beside its input box. And what the person does with a command there, which the Agent's
 * own list of them does: it stops, and what it printed shows on a page of the Agent's.
 */
export class LiveBackground {
	readonly #changed: () => void;
	/** What the Agent, at rest, counts now; null where it does not say. */
	#counted: LiveInterfaceMain['atWork'] = null;
	readonly #driver: LiveDriver;
	/**
	 * The tasks that are over, whatever the record says of them, by their ids, with when each started:
	 * a subagent may be set to work again.
	 */
	readonly #ended = new Map<string, number | null>();
	readonly #pages: LivePageWatch;
	/** Since when both what the Agent counts and its record stand as they are. */
	#since = 0;
	/** What waits for the Agent's list to read. */
	readonly #waits = new LiveWaits();

	constructor(driver: LiveDriver, pages: LivePageWatch, changed: () => void) {
		this.#changed = changed;
		this.#driver = driver;
		this.#pages = pages;
	}

	/** Takes what the Session reads of the Agent's screen `now`. */
	read(reading: LiveInterfaceReading, now: number): void {
		const main =
			reading.kind === 'read' && reading.surface.kind === 'main' ? reading.surface : null;
		const atWork = main === null || main.busy ? null : main.atWork;
		if (atWork?.subagents !== this.#counted?.subagents || atWork?.tasks !== this.#counted?.tasks) {
			this.#counted = atWork;
			this.#since = now;
		}
		this.#waits.look();
	}

	/** The record holds something new `now`, which may be the start of a task the Agent has yet to count. */
	recorded(now: number): void {
		this.#since = now;
	}

	/** Whether a task the record leaves going on is over, by what was done here or what the Agent counts. */
	over({ endsAt, id, kind, startedAt }: BackgroundTask, now: number): boolean {
		if (this.#ended.get(id) === startedAt) return true;
		if (this.#counted === null || now < this.#since + SETTLES_MS) return false;
		const { subagents, tasks } = this.#counted;
		// The Agent leaves out a timer, which is over by its own time.
		const none = kind === 'subagent' ? subagents === 0 : tasks === 0 && endsAt === null;
		if (none) this.#ended.set(id, startedAt);
		return none;
	}

	/** When what the Agent counts will tell which tasks are over; null where that is not to come. */
	settles(now: number): number | null {
		const at = this.#since + SETTLES_MS;
		return this.#counted !== null && at > now ? at : null;
	}

	/** Stops the command with this id among the `tasks` that go on; done where it ended meanwhile. */
	async stop(taskId: string, tasks: readonly BackgroundTask[]): Promise<LiveActResult> {
		const task = tasks.find(({ id }) => id === taskId);
		const told = this.#told(taskId, commandsIn(tasks));
		if (task === undefined || told === null) return DONE;
		const outcome = await this.#driver.act({ ...told, kind: 'stop-task' });
		if (outcome.kind === 'confirmed') this.#end(task);
		return actResult(outcome);
	}

	/** Takes note of a step done on `page`, which may have stopped one of the `tasks` that go on. */
	stepped(step: AgentPageStep, page: AgentPage | null, tasks: readonly BackgroundTask[]): void {
		if (page === null || step.kind !== 'press' || step.key !== STOPS || step.row === null) return;
		const { above, text } = step.row;
		let task: BackgroundTask | undefined;
		if (page.title === AGENTS) task = subagentOf(text, tasks);
		else if (page.title === TASKS) {
			const running = commandsIn(tasks);
			task = running.find(({ id }) => {
				const told = this.#told(id, running);
				const row = told === null ? null : taskRow(page, told.command, told.above);
				return row !== null && row.text === text && row.above === above;
			});
		}
		if (task !== undefined) this.#end(task);
	}

	/** Shows what the command printed; the Agent's whole list where that no longer shows it running. */
	async show(taskId: string, tasks: readonly BackgroundTask[]): Promise<LiveActResult> {
		const task = this.#told(taskId, commandsIn(tasks));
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

	dispose(): void {
		this.#waits.end();
	}

	#end({ id, startedAt }: BackgroundTask): void {
		this.#ended.set(id, startedAt);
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
