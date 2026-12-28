import type {
	AgentPage,
	AgentPageChoice,
	AgentPageRow,
	BackgroundTask,
} from '../agent-conversation-model';
import { subagentName } from '../agent-conversation-policy';
import { actResult } from './actResult';
import type { LiveActResult } from './agent-conversation-live-contract';
import type {
	LiveInterfaceMain,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
} from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';
import { withoutSpace } from './withoutSpace';

const DONE: LiveActResult = { kind: 'done' };
const NO_EFFECT: LiveActResult = { kind: 'refused', reason: 'no-effect' };
/** Antigravity CLI's list of commands and schedules, by its title and the command that opens it. */
const TASKS = { command: 'tasks', title: 'Tasks' };
/** Its page of agents, which lists the subagents it started. */
const AGENTS = { command: 'agents', title: 'Create New Agents' };
/** The key that stops a task or a subagent on those lists. */
const STOPS = 'k';
/**
 * What the list of tasks says beside one that runs, and the page of agents beside a subagent that is
 * over.
 */
const RUNNING = 'running';
const OVER = /^Killed$| · worked /u;
/** When a task started, before its command in that list, by the clock of the Agent's computer. */
const STARTED = /^\[\d+:(\d+):(\d+)\]\s+/u;
/** The clocks of two places differ by a multiple of this. */
const QUARTER_S = 900;
/** How much later than the record that list may say a task started. */
const LATER_S = 2;
/**
 * What that list calls a schedule: one that repeats, as `cron (every hour)`, or a timer, as
 * `1m 30s timer`.
 */
const REPEATS = /^cron \(/u;
const TIMER = /^[\d.hms ]+ timer$/u;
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

/** Whether the list says of a row that it started when `startedAt` says. */
function startedThen(shown: string, startedAt: number | null): boolean {
	const [, minutes, seconds] = STARTED.exec(shown) ?? [];
	if (startedAt === null || minutes === undefined || seconds === undefined) return true;
	const at = Number(minutes) * 60 + Number(seconds);
	const later = (((at - Math.floor(startedAt / 1000)) % QUARTER_S) + QUARTER_S) % QUARTER_S;
	return later <= LATER_S;
}

/** The list of the Agent's that has `task`; null for one that is on none. */
function listOf({ kind }: BackgroundTask): typeof TASKS | null {
	if (kind === 'subagent') return AGENTS;
	return kind === 'monitor' ? null : TASKS;
}

/** Whether a row of the list that has `task` stands for it, or one like it, going on or not. */
function standsForTask({ kind, nested, text }: AgentPageRow, task: BackgroundTask): boolean {
	if (kind !== 'choice') return false;
	if (task.kind === 'subagent') {
		const name = subagentName(text) ?? text;
		const named = [name, name.replace(MODEL, '')].some((shown) => standsFor(shown, task.title));
		return nested && named;
	}
	if (!startedThen(text, task.startedAt)) return false;
	if (task.kind !== 'schedule') return standsFor(text, task.title);
	return (task.endsAt === null ? REPEATS : TIMER).test(text.replace(STARTED, ''));
}

/** Whether the list says of the task or subagent of a row that it goes on. */
function goesOn({ value }: AgentPageRow, { kind }: BackgroundTask): boolean {
	return kind === 'subagent' ? !OVER.test(value ?? '') : value === RUNNING;
}

/**
 * Whether the list that has `task`, as it shows on `page`, says that it is over. A closed group of
 * subagents, or a list longer than the screen, says nothing of one it does not show.
 */
function overOn({ rows, window }: AgentPage, task: BackgroundTask): boolean {
	const shown = rows.filter((row) => standsForTask(row, task));
	const tells = shown.length > 0 || (task.kind !== 'subagent' && window === null);
	return tells && !shown.some((row) => goesOn(row, task));
}

/**
 * The row of `task` among those of the `tasks` that go on, on the list that has it; null where that
 * does not tell it from others. Those of the same second are there with the latest first.
 */
function taskRow(
	{ rows }: AgentPage,
	task: BackgroundTask,
	tasks: readonly BackgroundTask[],
): AgentPageChoice | null {
	const shown = rows.filter((row) => standsForTask(row, task) && goesOn(row, task));
	const like = tasks.filter(
		(other) => listOf(other) === listOf(task) && shown.some((row) => standsForTask(row, other)),
	);
	if (shown.length !== like.length || (task.kind === 'subagent' && like.length > 1)) return null;
	const row = shown[like.length - 1 - like.indexOf(task)];
	if (row === undefined) return null;
	const before = rows.slice(0, rows.indexOf(row));
	const above = before.filter(({ kind, text }) => kind === 'choice' && text === row.text).length;
	return { above, text: row.text };
}

/**
 * What the Agent does in the background, as its screen tells it: its record says that a command or
 * a subagent was stopped only once the person's next message went, or not at all, but the Agent
 * counts what goes on beside its input box. And what the person does with it, for which Orchbee
 * goes to the Agent's own lists: it stops, and what a command printed shows on a page of the
 * Agent's.
 */
export class LiveBackground {
	readonly #changed: () => void;
	/** What the Agent, at rest, counts now; null where it does not say. */
	#counted: LiveInterfaceMain['atWork'] = null;
	readonly #driver: LiveDriver;
	/** Whether the Agent opens its lists when asked to. */
	readonly #lists: boolean;
	/**
	 * The tasks that are over, whatever the record says of them, by their ids, with when each started:
	 * a subagent may be set to work again.
	 */
	readonly #ended: Map<string, number | null>;
	/** What the next thing the person does with a task waits for: those before it. */
	#last: Promise<unknown> = Promise.resolve();
	/** The page of its own that the Agent shows; null while it shows none. */
	#page: AgentPage | null = null;
	/** Since when both what the Agent counts and its record stand as they are, as far as was read. */
	#since = 0;
	/** Whether neither changed since the first count, which may have stood for long before. */
	#unchanged = false;
	/** What goes on in the background as far as the record and this tell. */
	readonly #tasks: () => readonly BackgroundTask[];
	/** How many things the person did with a task are under way or wait. */
	#underWay = 0;
	/** What waits for the Agent's list to read. */
	readonly #waits = new LiveWaits();

	constructor(
		driver: LiveDriver,
		{
			changed,
			ended,
			lists,
			tasks,
		}: {
			readonly changed: () => void;
			/** Those known to be over already. */
			readonly ended?: ReadonlyMap<string, number | null> | undefined;
			readonly lists: boolean;
			readonly tasks: () => readonly BackgroundTask[];
		},
	) {
		this.#changed = changed;
		this.#driver = driver;
		this.#ended = new Map(ended);
		this.#lists = lists;
		this.#tasks = tasks;
	}

	/** The tasks known to be over, for another feed of the conversation. */
	get ended(): ReadonlyMap<string, number | null> {
		return this.#ended;
	}

	/** Settles once what the person did with tasks is through; null while there is nothing. */
	get underWay(): Promise<unknown> | null {
		return this.#underWay === 0 ? null : this.#last;
	}

	/** Takes what the Session reads of the Agent's screen `now`. */
	read(reading: LiveInterfaceReading, now: number): void {
		if (reading.kind !== 'pending') {
			const shows = reading.kind === 'read' && reading.surface.kind === 'page';
			this.#page = shows ? reading.surface.page : null;
		}
		if (this.#page !== null) this.#listed(this.#page, now);
		const main =
			reading.kind === 'read' && reading.surface.kind === 'main' ? reading.surface : null;
		const atWork = main === null || main.busy ? null : main.atWork;
		if (atWork?.subagents !== this.#counted?.subagents || atWork?.tasks !== this.#counted?.tasks) {
			this.#counted = atWork;
			this.#unchanged = this.#since === 0;
			this.#since = now;
		}
		this.#waits.look();
	}

	/** The record holds something new `now`, maybe the start of a task the Agent has yet to count. */
	recorded(now: number): void {
		this.#unchanged = false;
		this.#since = now;
	}

	/**
	 * Whether a task the record leaves going on is over, by what was done here or what the Agent
	 * counts.
	 */
	over({ id, kind, startedAt }: BackgroundTask, now: number): boolean {
		if (this.#ended.get(id) === startedAt) return true;
		// What started long before the first count would be in it.
		const since = this.#unchanged ? Math.min(startedAt ?? this.#since, this.#since) : this.#since;
		if (this.#counted === null || now < since + SETTLES_MS) return false;
		const { subagents, tasks } = this.#counted;
		const none = (kind === 'subagent' ? subagents : tasks) === 0;
		if (none) this.#ended.set(id, startedAt);
		return none;
	}

	/** When what the Agent counts will tell which tasks are over; null where that is not to come. */
	settles(now: number): number | null {
		const at = this.#since + SETTLES_MS;
		return this.#counted !== null && at > now ? at : null;
	}

	/** Whether the person can stop `task`. */
	stops(task: BackgroundTask): boolean {
		if (task.kind === 'command') return task.state === 'running';
		return this.#lists && listOf(task) !== null && task.state !== 'unknown';
	}

	/** Stops the one with this id; done where it ended meanwhile. */
	stop(taskId: string): Promise<LiveActResult> {
		return this.#next(async () => {
			const tasks = this.#tasks();
			const task = tasks.find(({ id }) => id === taskId);
			if (task === undefined || !this.stops(task)) return DONE;
			if (task.kind !== 'command') return this.#driver.through(() => this.#stopOnList(task));
			// The Agent's list begins with the latest.
			const same = tasks.filter(({ kind, title }) => kind === 'command' && title === task.title);
			const above = same.length - 1 - same.indexOf(task);
			const stopped = await this.#driver.act({ above, command: task.title, kind: 'stop-task' });
			if (stopped.kind === 'confirmed') this.#end(task);
			return actResult(stopped);
		});
	}

	/** Shows what the command printed, or the Agent's list where that no longer shows it running. */
	show(taskId: string): Promise<LiveActResult> {
		return this.#next(async () => {
			const opened = await this.#open(TASKS);
			if (opened.kind !== 'confirmed') return actResult(opened);
			const row = this.#row(taskId, await this.#shown(TASKS));
			if (row === null) return DONE;
			const { title } = TASKS;
			return actResult(
				await this.#driver.act({ key: 'enter', kind: 'press-key', page: title, row }),
			);
		});
	}

	dispose(): void {
		this.#waits.end();
	}

	/** Runs `work` once what the person did with a task before is through. */
	#next(work: () => Promise<LiveActResult>): Promise<LiveActResult> {
		this.#underWay += 1;
		const result = this.#last.then(work).finally(() => {
			this.#underWay -= 1;
		});
		this.#last = result.catch(() => undefined);
		return result;
	}

	#end({ id, startedAt }: BackgroundTask): void {
		this.#ended.set(id, startedAt);
		this.#changed();
	}

	#open({ command }: typeof TASKS): Promise<LiveInterfaceOutcome> {
		return this.#driver.act({ arguments: null, kind: 'command', name: command });
	}

	/** The list once it reads; null where it does not. */
	async #shown({ title }: typeof TASKS): Promise<AgentPage | null> {
		await this.#waits.until(() => this.#page?.title === title, LIST_MS);
		return this.#page?.title === title ? this.#page : null;
	}

	/** Takes what a list of the Agent's says `now` of the tasks that are over. */
	#listed(page: AgentPage, now: number): void {
		for (const task of this.#tasks()) {
			// One that only just started may be missing from what was read.
			const settled = task.startedAt === null || task.startedAt < now - SETTLES_MS;
			if (settled && listOf(task)?.title === page.title && overOn(page, task)) {
				this.#ended.set(task.id, task.startedAt);
			}
		}
	}

	/** The row of the task with this id on the list that shows as `page`; null where that has none. */
	#row(taskId: string, page: AgentPage | null): AgentPageChoice | null {
		const tasks = this.#tasks();
		const task = tasks.find(({ id }) => id === taskId);
		return page === null || task === undefined ? null : taskRow(page, task, tasks);
	}

	/**
	 * Stops a subagent or a schedule on the Agent's list, which does not show unless it does not tell
	 * which row that is: then it stays for the person to pick there.
	 */
	async #stopOnList(task: BackgroundTask): Promise<LiveActResult> {
		const list = listOf(task) ?? TASKS;
		const opened = await this.#open(list);
		if (opened.kind !== 'confirmed') return actResult(opened);
		const page = await this.#shown(list);
		let result = page === null ? NO_EFFECT : DONE;
		if (page !== null && this.#ended.get(task.id) !== task.startedAt) {
			const row = this.#row(task.id, page);
			if (row === null) return DONE;
			const intent = { key: STOPS, kind: 'press-key', page: list.title, row } as const;
			const stopped = await this.#driver.act(intent);
			if (stopped.kind === 'confirmed') this.#end(task);
			result = actResult(stopped);
		}
		await this.#driver.act({ kind: 'close-page' });
		return result;
	}
}
