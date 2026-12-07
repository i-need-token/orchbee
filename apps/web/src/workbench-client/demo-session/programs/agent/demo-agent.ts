import type { DemoStoryClock, DemoTicker, DemoTimeline } from '../../demo-timeline';
import type { DemoLine, DemoScreenContent, DemoScreenSize } from '../../screen';
import {
	formatDemoText,
	type DemoProgram,
	type DemoProgramHost,
	type DemoProgramStatus,
	type DemoRenderContext,
	type DemoTerminalInput,
	type DemoText,
} from '../../terminal';
import type {
	DemoAgentLook,
	DemoAgentPart,
	DemoDiffLine,
	DemoTaskView,
	DemoToolChange,
	DemoToolKind,
	DemoToolView,
} from './demoAgentLook';

/** Entries older than this scroll off for good, as they would past a terminal's history. */
const MAXIMUM_ENTRIES = 48;
/** Characters a streamed reply shows per beat of the ticker. */
const STREAM_CHARACTERS_PER_BEAT = 7;
/** How long a CLI takes from its start to its first screen. */
const OPENING_MILLISECONDS = 1_500;

/** One tool call on the screen. */
interface DemoToolEntry {
	readonly argument: string;
	readonly asking: boolean;
	readonly background: boolean;
	readonly change: DemoToolChange | null;
	readonly detail: readonly DemoDiffLine[];
	readonly hidden: number;
	readonly kind: 'tool';
	readonly lines: number | null;
	readonly result: DemoText | null;
	readonly running: boolean;
	/** When it started, in the story's time. */
	readonly since: number;
	readonly tool: DemoToolKind;
}

type DemoAgentEntry =
	| { readonly kind: 'banner' }
	| { readonly kind: 'preamble'; readonly lines: readonly DemoLine[] }
	| { readonly kind: 'prompt'; readonly text: DemoText }
	| { readonly kind: 'message'; readonly revealed: number | null; readonly text: DemoText }
	| { readonly kind: 'note'; readonly text: DemoText }
	| DemoToolEntry
	| {
			readonly elapsedSeconds: number;
			readonly kind: 'turn-end';
			readonly timeOfDay: number;
			readonly turn: number;
	  };

type DemoAgentState = 'blocked' | 'done' | 'idle' | 'working';

interface PendingQuestion {
	readonly description: string | null;
	readonly kind: 'command' | 'edit';
	readonly options: readonly string[];
	readonly preview: readonly DemoDiffLine[];
	readonly resolve: (choice: number) => void;
	readonly target: string;
}

/** What the person is asked to approve a command for, beyond the command itself. */
export interface DemoCommandQuestion {
	/** What the Agent says the command does, where its CLI shows that. */
	readonly description?: DemoText | undefined;
	/** The prefixes a CLI offers never to ask again for; the command's first word when none. */
	readonly prefixes?: readonly string[] | undefined;
}

export interface DemoAgentOptions {
	/** The story's time, which the CLI's clocks count. */
	readonly clock: DemoStoryClock;
	/** The language the screen is drawn in now. */
	readonly context: () => DemoRenderContext;
	/** Where the Agent runs, as its screen shows it, with the home folder as `~`. */
	readonly directory: string;
	readonly host: DemoProgramHost;
	readonly look: DemoAgentLook;
	/** The absolute directory the Agent runs in. */
	readonly path: string;
	/** Rows the shell showed before the Agent started, which stay above its first screen. */
	readonly preamble: readonly DemoLine[];
	/**
	 * Hears a prompt sent from the composer, which a script of the demo takes up; the demo runs no
	 * model, so the Agent answers no other prompt.
	 */
	readonly onPrompt?: ((agent: DemoAgent, prompt: string) => void) | undefined;
	readonly ticker: DemoTicker;
	readonly timeline: DemoTimeline;
}

/**
 * The screen and state of one Agent CLI. Scenes drive it a turn at a time through {@link turn}, and
 * the tour sends the prompt waiting in its composer and approves its questions with Enter.
 */
export class DemoAgent implements DemoProgram {
	readonly #entries: DemoAgentEntry[] = [];
	readonly #lineCache = new WeakMap<
		DemoAgentEntry,
		{ readonly lines: readonly DemoLine[]; readonly locale: string; readonly width: number }
	>();
	readonly #options: DemoAgentOptions;
	readonly #timeline: DemoTimeline;
	#activity: { readonly since: number; readonly verb: string } | null = null;
	/** How many times the Agent started working, which picks its spinner's verb in turn. */
	#activityCount = 0;
	#disposed = false;
	#frame = 0;
	#input = '';
	/** Settles once the CLI drew its first screen. */
	readonly #opened: Promise<void>;
	/** Draws the first screen; null once it is drawn. */
	#opening: (() => void) | null = null;
	/** Whether a prompt was sent yet. */
	#prompted = false;
	#question: PendingQuestion | null = null;
	#state: DemoAgentState = 'idle';
	#stopTicking: (() => void) | null = null;
	#streams = new Set<() => void>();
	#task: DemoText | null = null;
	/** Commands that run on as tasks of their own, oldest first. */
	#tasks: DemoTaskView[] = [];
	#turn: DemoAgentTurn | null = null;
	/** How many turns ended, which picks the word a CLI closes the next with. */
	#turnsEnded = 0;

	public constructor(options: DemoAgentOptions) {
		this.#options = options;
		this.#timeline = options.timeline.scope();
		if (options.preamble.length > 0) {
			this.#entries.push({ kind: 'preamble', lines: options.preamble });
		}
		this.#entries.push({ kind: 'banner' });
		this.#opened = new Promise((resolve) => {
			const stopWaiting = this.#timeline.after(OPENING_MILLISECONDS, () => {
				this.finishOpening();
			});
			this.#opening = () => {
				stopWaiting();
				resolve();
			};
		});
	}

	public get look(): DemoAgentLook {
		return this.#options.look;
	}

	/** The story's time, which the CLI's clocks count. */
	public get clock(): DemoStoryClock {
		return this.#options.clock;
	}

	/** Whether the CLI started and has not drawn its first screen yet. */
	public get opening(): boolean {
		return this.#opening !== null;
	}

	/**
	 * Draws the CLI's first screen now: when it is due, or at once for a CLI someone started before
	 * anyone looked. A turn started meanwhile shows on it, working from then on.
	 */
	public finishOpening(): void {
		const open = this.#opening;
		if (open === null || this.#disposed) return;
		this.#opening = null;
		open();
		// The turn's clock starts with the screen that shows it.
		const activity = this.#activity;
		if (activity !== null) this.#activity = { ...activity, since: this.#options.clock.now() };
		this.#tickIfNeeded();
		this.#options.host.statusChanged();
		this.#changed();
	}

	/** @internal For {@link DemoAgentTurn}: settles once the CLI drew its first screen. */
	public whenOpened(): Promise<void> {
		return this.#opened;
	}

	public get state(): DemoAgentState {
		return this.#state;
	}

	/**
	 * The state the Agent reports, which Orchbee shows: its own, except that a CLI with tasks running
	 * on after its turn ended reports itself working until the last ends, as Antigravity CLI does,
	 * whose footer counts them beside its composer.
	 */
	public get reportedState(): DemoAgentState {
		return this.#state === 'idle' && this.#tasks.length > 0 ? 'working' : this.#state;
	}

	public dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#turn?.end();
		this.#turn = null;
		this.#stopTicking?.();
		this.#stopTicking = null;
		this.#timeline.dispose();
	}

	/** Text goes into the composer; Enter sends it, or approves an open question. */
	public input(input: DemoTerminalInput): void {
		if (this.#disposed) return;
		const question = this.#question;
		if (input.kind === 'text') {
			if (question !== null) return;
			this.#input += input.text;
			this.#changed();
			return;
		}
		if (question !== null) {
			question.resolve(0);
			return;
		}
		const prompt = this.#input.trim();
		this.#input = '';
		if (prompt.length > 0) this.#options.onPrompt?.(this, prompt);
		this.#changed();
	}

	public render(size: DemoScreenSize, context: DemoRenderContext): DemoScreenContent {
		const { columns, rows } = size;
		const look = this.#options.look;
		const lines: DemoLine[] = [];
		if (this.#opening !== null) {
			// Until the CLI draws, the terminal shows what the shell left on it.
			for (const entry of this.#entries) {
				if (entry.kind === 'preamble') lines.push(...entry.lines);
			}
			const overflow = Math.max(0, lines.length + 1 - rows);
			return {
				cursor: { column: 0, row: lines.length - overflow },
				lines: lines.slice(overflow),
				title: this.status(context).title,
			};
		}
		const parted = look.parted ?? ((): boolean => true);
		const fullScreen = look.fullScreen === true;
		const now = this.#options.clock.now();
		let above: DemoAgentPart | null = null;
		const place = (part: DemoAgentPart, partLines: readonly DemoLine[]): void => {
			if (partLines.length === 0) return;
			if (above !== null && part !== 'banner' && parted(above, part)) lines.push([]);
			lines.push(...partLines);
			above = part;
		};
		let group: DemoToolView[] = [];
		const closeGroup = (): void => {
			if (group.length > 0) place('tool', look.toolGroup?.(group, columns) ?? []);
			group = [];
		};
		for (const entry of this.#entries) {
			// A full-screen CLI clears what the shell showed.
			if (fullScreen && entry.kind === 'preamble') continue;
			if (entry.kind === 'tool' && look.toolGroup !== undefined) {
				group.push(this.#toolView(entry, now, context));
				continue;
			}
			closeGroup();
			// A CLI that collapses no calls shows one only once it runs.
			if (entry.kind === 'tool' && entry.asking) continue;
			place(entry.kind, this.#entryLines(entry, columns, context, now));
		}
		closeGroup();
		const task = this.#task === null ? null : formatDemoText(this.#task, context.intl);
		const bottom: DemoLine[] = [];
		const activity = this.#activity;
		if (activity !== null && this.#state === 'working') {
			const activityLines = look.activity(
				{
					elapsedSeconds: Math.max(0, Math.floor((now - activity.since) / 1_000)),
					frame: this.#frame,
					tool: this.#runningTool(now, context),
					verb: activity.verb,
				},
				columns,
			);
			if (activityLines.length > 0) {
				if (above !== null && parted(above, 'activity')) bottom.push([]);
				bottom.push(...activityLines);
				above = 'activity';
			}
		}
		if (above !== null && parted(above, 'composer')) bottom.push([]);
		let cursor: { column: number; row: number } | null = null;
		const question = this.#question;
		if (question === null) {
			const composer = look.input({ prompted: this.#prompted, text: this.#input }, columns);
			cursor = { column: composer.cursor.column, row: bottom.length + composer.cursor.row };
			bottom.push(
				...composer.lines,
				...look.footer(
					{
						directory: this.#options.directory,
						frame: this.#frame,
						task,
						tasks: this.#tasks,
						working: this.#state === 'working',
					},
					columns,
				),
			);
		} else {
			// The question stands in place of the composer and its footer.
			bottom.push(
				...look.question(
					{
						description: question.description,
						directory: this.#options.path,
						kind: question.kind,
						options: question.options,
						preview: question.preview,
						selected: 0,
						target: question.target,
					},
					columns,
				),
			);
		}
		if (fullScreen) {
			// Its top rows and its composer stay put, and the transcript's latest rows fill the rest.
			const top = look.top?.({ frame: this.#frame, state: this.#state, task }, columns) ?? [];
			const room = Math.max(0, rows - top.length - bottom.length);
			const shown = lines.slice(Math.max(0, lines.length - room));
			lines.splice(0, lines.length, ...top, ...shown);
			while (lines.length < rows - bottom.length) lines.push([]);
		}
		if (cursor !== null) cursor = { column: cursor.column, row: lines.length + cursor.row };
		lines.push(...bottom);
		const overflow = Math.max(0, lines.length - rows);
		return {
			background: look.background,
			cursor: cursor === null ? null : { column: cursor.column, row: cursor.row - overflow },
			lines: overflow === 0 ? lines : lines.slice(overflow),
			title: this.status(context).title,
		};
	}

	public status(context: DemoRenderContext): DemoProgramStatus {
		const { look } = this.#options;
		if (this.#opening !== null) {
			// The title stays the shell's, which names the command it runs, until the CLI sets its own.
			return {
				agent: { label: look.label, state: 'opening' },
				directory: this.#options.path,
				title: look.command,
			};
		}
		const task = this.#task === null ? null : formatDemoText(this.#task, context.intl);
		return {
			agent: { label: look.label, state: this.reportedState },
			directory: this.#options.path,
			title: look.title({ path: this.#options.path, state: this.#state, task }),
		};
	}

	/** Names what the Agent works on, which its terminal title and the Panel show. */
	public setTask(task: DemoText | null): void {
		this.#task = task;
		this.#options.host.statusChanged();
	}

	/**
	 * Starts a scripted turn on `prompt`, or on no prompt as a CLI picks its work up again, ending
	 * any turn before it. Once the Agent ended, the turn does nothing and its waits never settle.
	 */
	public turn(prompt: DemoText | null): DemoAgentTurn {
		this.#turn?.end();
		const turn = new DemoAgentTurn(this, this.#timeline.scope());
		if (this.#disposed) {
			turn.end();
			return turn;
		}
		this.#turn = turn;
		if (prompt !== null) {
			this.#prompted = true;
			this.#push({ kind: 'prompt', text: prompt });
		}
		this.#setState('working');
		return turn;
	}

	/** @internal For {@link DemoAgentTurn}: whether `turn` still drives this Agent. */
	public drives(turn: DemoAgentTurn): boolean {
		return !this.#disposed && this.#turn === turn;
	}

	/** @internal For {@link DemoAgentTurn}. */
	public addEntry(entry: DemoAgentEntry): DemoAgentEntry {
		this.#push(entry);
		return entry;
	}

	/** @internal For {@link DemoAgentTurn} and {@link DemoToolCall}; nothing once it scrolled off. */
	public replaceEntry(previous: DemoAgentEntry, next: DemoAgentEntry): boolean {
		const index = this.#entries.lastIndexOf(previous);
		if (index === -1) return false;
		this.#entries[index] = next;
		this.#changed();
		return true;
	}

	/** Shows `command` as a task of its own under the composer, until {@link endTask}. */
	public startTask(command: string): DemoTaskView {
		const task: DemoTaskView = { command, startedAt: this.#options.clock.timeOfDay() };
		this.#tasks = [...this.#tasks, task];
		this.#options.host.statusChanged();
		this.#changed();
		return task;
	}

	public endTask(task: DemoTaskView): void {
		this.#tasks = this.#tasks.filter((each) => each !== task);
		this.#options.host.statusChanged();
		this.#changed();
	}

	/** @internal For {@link DemoAgentTurn}: shows `text` a few characters per beat. */
	public stream(text: DemoText, timeline: DemoTimeline): Promise<void> {
		let entry: DemoAgentEntry = { kind: 'message', revealed: 0, text };
		this.#push(entry);
		return new Promise((resolve) => {
			const advance = (): void => {
				if (timeline.disposed || entry.kind !== 'message' || entry.revealed === null) {
					this.#streams.delete(advance);
					return;
				}
				const revealed = entry.revealed + STREAM_CHARACTERS_PER_BEAT;
				const length = [...formatDemoText(text, this.#options.context().intl)].length;
				const next: DemoAgentEntry = {
					kind: 'message',
					revealed: revealed >= length ? null : revealed,
					text,
				};
				this.replaceEntry(entry, next);
				entry = next;
				if (next.revealed === null) {
					this.#streams.delete(advance);
					this.#tickIfNeeded();
					resolve();
				}
			};
			this.#streams.add(advance);
			this.#tickIfNeeded();
		});
	}

	/**
	 * @internal For {@link DemoAgentTurn}: asks the person to approve an edit or a command, and
	 * settles with whether they did.
	 */
	public ask(
		kind: 'command' | 'edit',
		target: string,
		preview: readonly DemoDiffLine[],
		command: DemoCommandQuestion = {},
	): Promise<boolean> {
		const look = this.#options.look;
		const approval =
			kind === 'edit'
				? look.editApproval(target)
				: look.commandApproval(target, {
						directory: this.#options.path,
						prefixes: command.prefixes ?? [target.split(' ')[0] ?? target],
					});
		const { description } = command;
		return new Promise((resolve) => {
			this.#question = {
				description:
					description === undefined
						? null
						: formatDemoText(description, this.#options.context().intl),
				kind,
				options: approval.options,
				preview,
				resolve: (choice) => {
					this.#question = null;
					this.#setState('working');
					resolve(choice < approval.options.length - 1);
				},
				target,
			};
			this.#setState('blocked');
		});
	}

	/** @internal For {@link DemoAgentTurn}: settles an open question as the person would. */
	public answer(choice: number): void {
		const question = this.#question;
		if (question === null) return;
		question.resolve(Math.max(0, Math.min(question.options.length - 1, choice)));
	}

	/**
	 * @internal For {@link DemoAgentTurn}: ends the turn in `state`, closed with how long it took
	 * where the CLI says so.
	 */
	public settle(turn: DemoAgentTurn, state: 'done' | 'idle'): void {
		if (this.#turn !== turn) return;
		this.#turn = null;
		this.#question = null;
		const activity = this.#activity;
		const { clock, look } = this.#options;
		if (activity !== null && look.turnEnd !== undefined) {
			this.#push({
				elapsedSeconds: Math.max(0, Math.floor((clock.now() - activity.since) / 1_000)),
				kind: 'turn-end',
				timeOfDay: clock.timeOfDay(),
				turn: this.#turnsEnded,
			});
		}
		this.#turnsEnded += 1;
		this.#setState(state);
	}

	#changed(): void {
		if (!this.#disposed) this.#options.host.screenChanged();
	}

	#toolView(entry: DemoToolEntry, now: number, context: DemoRenderContext): DemoToolView {
		const text = (value: DemoText): string => formatDemoText(value, context.intl);
		return {
			argument: entry.argument,
			asking: entry.asking,
			background: entry.background,
			change: entry.change,
			detail: entry.detail,
			elapsedSeconds: Math.max(0, Math.floor((now - entry.since) / 1_000)),
			hidden: entry.hidden,
			kind: entry.tool,
			lines: entry.lines,
			result: entry.result === null ? null : text(entry.result),
			running: entry.running,
		};
	}

	/** The call that runs now, if one does: the latest that started. */
	#runningTool(now: number, context: DemoRenderContext): DemoToolView | null {
		for (let index = this.#entries.length - 1; index >= 0; index -= 1) {
			const entry = this.#entries[index];
			if (entry?.kind === 'tool' && entry.running) return this.#toolView(entry, now, context);
		}
		return null;
	}

	#entryLines(
		entry: DemoAgentEntry,
		width: number,
		context: DemoRenderContext,
		now: number,
	): readonly DemoLine[] {
		const cached = this.#lineCache.get(entry);
		if (cached?.width === width && cached.locale === context.intl.locale) return cached.lines;
		const look = this.#options.look;
		const text = (value: DemoText): string => formatDemoText(value, context.intl);
		let lines: readonly DemoLine[];
		switch (entry.kind) {
			case 'banner':
				lines = look.banner(width, this.#options.directory);
				break;
			case 'preamble':
				lines = entry.lines;
				break;
			case 'prompt':
				lines = look.prompt(text(entry.text), width);
				break;
			case 'message': {
				const full = text(entry.text);
				lines = look.message(
					entry.revealed === null ? full : [...full].slice(0, entry.revealed).join(''),
					width,
				);
				break;
			}
			case 'note':
				lines = look.note(text(entry.text), width);
				break;
			case 'tool':
				lines = look.tool(this.#toolView(entry, now, context), width);
				break;
			case 'turn-end':
				lines = look.turnEnd?.(entry, width) ?? [];
				break;
		}
		this.#lineCache.set(entry, { lines, locale: context.intl.locale, width });
		return lines;
	}

	#push(entry: DemoAgentEntry): void {
		this.#entries.push(entry);
		while (this.#entries.length > MAXIMUM_ENTRIES) {
			const dropAt = this.#entries.findIndex((each) => each.kind !== 'preamble');
			this.#entries.splice(Math.max(0, dropAt), 1);
		}
		this.#changed();
	}

	#setState(state: DemoAgentState): void {
		if (state === 'working' && this.#activity === null) {
			const verbs = this.#options.look.verbs;
			this.#activity = {
				since: this.#options.clock.now(),
				verb: verbs[this.#activityCount % verbs.length] ?? 'Working',
			};
			this.#activityCount += 1;
		}
		if (state !== 'working' && state !== 'blocked') this.#activity = null;
		const changed = this.#state !== state;
		this.#state = state;
		this.#tickIfNeeded();
		if (changed) this.#options.host.statusChanged();
		this.#changed();
	}

	/** Beats only while something moves on the screen: a spinner or a streamed reply. */
	#tickIfNeeded(): void {
		const moving =
			!this.#disposed &&
			this.#opening === null &&
			(this.#state === 'working' || this.#streams.size > 0);
		if (moving && this.#stopTicking === null) {
			this.#stopTicking = this.#options.ticker.subscribe(() => {
				this.#frame += 1;
				for (const advance of this.#streams) advance();
				if (this.#state === 'working') this.#changed();
			});
		} else if (!moving && this.#stopTicking !== null) {
			this.#stopTicking();
			this.#stopTicking = null;
		}
	}
}

/** What a finished tool call did, as its CLI reports it. */
interface DemoToolOutcome {
	/** What an edit or a write changed. */
	readonly change?: DemoToolChange | undefined;
	readonly detail?: readonly DemoDiffLine[] | undefined;
	/** Lines of the detail folded away after those it shows. */
	readonly hidden?: number | undefined;
	/** How many lines a read took in. */
	readonly lines?: number | undefined;
	/** What a command printed. */
	readonly result?: DemoText | undefined;
}

/**
 * A tool call on an Agent's screen, which may go on after the turn that made it ended, as a command
 * a CLI moved to the background does.
 */
export class DemoToolCall {
	readonly #agent: DemoAgent;
	#entry: DemoToolEntry;

	public constructor(agent: DemoAgent, entry: DemoToolEntry) {
		this.#agent = agent;
		this.#entry = entry;
	}

	/** Shows the call's command running on in the background, as its CLI does. */
	public toBackground(): void {
		this.#set({ ...this.#entry, background: true });
	}

	public finish(outcome: DemoToolOutcome): void {
		this.#set({
			...this.#entry,
			change: outcome.change ?? null,
			detail: outcome.detail ?? [],
			hidden: outcome.hidden ?? 0,
			lines: outcome.lines ?? null,
			result: outcome.result ?? null,
			running: false,
		});
	}

	#set(next: DemoToolEntry): void {
		if (this.#agent.replaceEntry(this.#entry, next)) this.#entry = next;
	}
}

/**
 * One scripted turn of an Agent. Every step waits as the real Agent would take time, and once the
 * turn no longer drives its Agent, each step does nothing and never settles, so the script stops.
 */
export class DemoAgentTurn {
	readonly #agent: DemoAgent;
	readonly #timeline: DemoTimeline;
	/** The call the person is asked to approve, which runs once they do. */
	#asked: DemoToolEntry | null = null;

	public constructor(agent: DemoAgent, timeline: DemoTimeline) {
		this.#agent = agent;
		this.#timeline = timeline;
	}

	public get live(): boolean {
		return this.#agent.drives(this);
	}

	/**
	 * Asks the person to approve a change to `target`, a new file's or an edit's, and settles with
	 * whether they did.
	 */
	public async askEdit(
		target: string,
		preview: readonly DemoDiffLine[],
		tool: 'edit' | 'write',
	): Promise<boolean> {
		await this.#ready();
		this.#asked = this.#call(tool, target, true);
		return await this.#agent.ask('edit', target, preview);
	}

	/** Asks the person to approve a shell command, and settles with whether they did. */
	public async askCommand(command: string, question: DemoCommandQuestion = {}): Promise<boolean> {
		await this.#ready();
		this.#asked = this.#call('run', command, true);
		return await this.#agent.ask('command', command, [], question);
	}

	/** Answers an open question as the person would, when nobody answered it in time. */
	public answer(choice: number): void {
		if (this.live) this.#agent.answer(choice);
	}

	public end(): void {
		this.#timeline.dispose();
	}

	public finish(): void {
		if (this.live) this.#agent.settle(this, 'done');
		this.end();
	}

	public note(text: DemoText): void {
		if (this.live) this.#agent.addEntry({ kind: 'note', text });
	}

	public rest(): void {
		if (this.live) this.#agent.settle(this, 'idle');
		this.end();
	}

	public async say(text: DemoText): Promise<void> {
		await this.#ready();
		await this.#agent.stream(text, this.#timeline);
		if (!this.live) await never();
	}

	/** Starts a call that does `tool` with `argument`, a file or a command; the call reports its end. */
	public async start(tool: DemoToolKind, argument: string): Promise<DemoToolCall> {
		await this.#ready();
		const entry = this.#call(tool, argument, false);
		const asked = this.#asked;
		this.#asked = null;
		if (asked === null || !this.#agent.replaceEntry(asked, entry)) this.#agent.addEntry(entry);
		return new DemoToolCall(this.#agent, entry);
	}

	/** Calls a tool that does `tool` with `argument`, a file or a command, for `duration`. */
	public async tool(
		tool: DemoToolKind,
		argument: string,
		options: Omit<DemoToolOutcome, 'result'> & {
			readonly duration: number;
			/** What a command printed, or how to make its effect and then say what it printed. */
			readonly result?: DemoText | (() => DemoText | Promise<DemoText>) | undefined;
		},
	): Promise<void> {
		const call = await this.start(tool, argument);
		await this.#timeline.wait(options.duration);
		const { result } = options;
		const reported = typeof result === 'function' ? await result() : result;
		if (!this.live) await never();
		call.finish({ ...options, result: reported });
	}

	public async wait(milliseconds: number): Promise<void> {
		await this.#ready();
		await this.#timeline.wait(milliseconds);
	}

	#call(tool: DemoToolKind, argument: string, asking: boolean): DemoToolEntry {
		const entry: DemoToolEntry = {
			argument,
			asking,
			background: false,
			change: null,
			detail: [],
			hidden: 0,
			kind: 'tool',
			lines: null,
			result: null,
			running: !asking,
			since: this.#agent.clock.now(),
			tool,
		};
		if (asking) this.#agent.addEntry(entry);
		return entry;
	}

	/**
	 * Settles once the Agent drew its first screen, since a CLI does nothing before it; never once the
	 * turn no longer drives it.
	 */
	async #ready(): Promise<void> {
		await this.#agent.whenOpened();
		if (!this.live) await never();
	}
}

function never(): Promise<never> {
	return new Promise(() => undefined);
}
