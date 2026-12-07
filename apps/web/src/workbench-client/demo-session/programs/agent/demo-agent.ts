import type { DemoTicker, DemoTimeline } from '../../demo-timeline';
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
	DemoToolChange,
	DemoToolKind,
} from './demoAgentLook';

/** Entries older than this scroll off for good, as they would past a terminal's history. */
const MAXIMUM_ENTRIES = 48;
/** Characters a streamed reply shows per beat of the ticker. */
const STREAM_CHARACTERS_PER_BEAT = 7;
/** How long a CLI takes from its start to its first screen. */
const OPENING_MILLISECONDS = 1_500;

type DemoAgentEntry =
	| { readonly kind: 'banner' }
	/** The line a turn ends on while work it started runs on in the background. */
	| { readonly elapsedSeconds: number; readonly kind: 'hand-over'; readonly running: string }
	| { readonly kind: 'preamble'; readonly lines: readonly DemoLine[] }
	| { readonly kind: 'prompt'; readonly text: DemoText }
	| { readonly kind: 'message'; readonly revealed: number | null; readonly text: DemoText }
	| { readonly kind: 'note'; readonly text: DemoText }
	| {
			readonly argument: string;
			readonly change: DemoToolChange | null;
			readonly detail: readonly DemoDiffLine[];
			readonly hidden: number;
			readonly kind: 'tool';
			readonly lines: number | null;
			readonly result: DemoText | null;
			readonly running: boolean;
			readonly tool: DemoToolKind;
	  };

type DemoAgentState = 'blocked' | 'done' | 'idle' | 'working';

interface PendingQuestion {
	readonly kind: 'command' | 'edit';
	readonly options: readonly string[];
	readonly preview: readonly DemoDiffLine[];
	readonly resolve: (choice: number) => void;
	readonly target: string;
}

export interface DemoAgentOptions {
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
	/** How many seconds of the story one second of the timeline stands for, as the turn's clock counts. */
	readonly timeScale: () => number;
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
	/** What the footer says of work the Agent left running in the background, if any. */
	#notice: string | null = null;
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
	#turn: DemoAgentTurn | null = null;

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
		if (activity !== null) this.#activity = { ...activity, since: this.#timeline.now() };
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
		let above: DemoAgentPart | null = null;
		for (const entry of this.#entries) {
			// A full-screen CLI clears what the shell showed.
			if (fullScreen && entry.kind === 'preamble') continue;
			const entryLines = this.#entryLines(entry, columns, context);
			if (entryLines.length === 0) continue;
			if (above !== null && entry.kind !== 'banner' && parted(above, entry.kind)) lines.push([]);
			lines.push(...entryLines);
			above = entry.kind;
		}
		const task = this.#task === null ? null : formatDemoText(this.#task, context.intl);
		const bottom: DemoLine[] = [];
		const activity = this.#activity;
		if (activity !== null && this.#state === 'working') {
			const activityLines = look.activity(
				{
					elapsedSeconds: Math.max(
						0,
						Math.floor(
							((this.#timeline.now() - activity.since) * this.#options.timeScale()) / 1_000,
						),
					),
					frame: this.#frame,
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
						notice: this.#notice,
						task,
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
			agent: { label: look.label, state: this.#state },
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
	 * Starts a scripted turn on `prompt`, ending any turn before it. Once the Agent ended, the turn
	 * does nothing and its waits never settle.
	 */
	public turn(prompt: DemoText | null): DemoAgentTurn {
		this.#turn?.end();
		this.#notice = null;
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

	/** @internal For {@link DemoAgentTurn}. */
	public replaceEntry(previous: DemoAgentEntry, next: DemoAgentEntry): void {
		const index = this.#entries.lastIndexOf(previous);
		if (index === -1) return;
		this.#entries[index] = next;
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

	/** @internal For {@link DemoAgentTurn}: asks the person to approve an edit or a command. */
	public ask(
		kind: 'command' | 'edit',
		target: string,
		preview: readonly DemoDiffLine[],
	): Promise<number> {
		const look = this.#options.look;
		const approval = kind === 'edit' ? look.editApproval(target) : look.commandApproval(target);
		return new Promise((resolve) => {
			this.#question = {
				kind,
				options: approval.options,
				preview,
				resolve: (choice) => {
					this.#question = null;
					this.#setState('working');
					resolve(choice);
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
	 * @internal For {@link DemoAgentTurn}: ends the turn idle while `running`, such as `1 shell`, goes
	 * on in the background; an event from that work starts the next turn.
	 */
	public handOver(turn: DemoAgentTurn, running: string): void {
		if (this.#turn !== turn) return;
		const since = this.#activity?.since ?? this.#timeline.now();
		this.#push({
			elapsedSeconds: Math.max(
				0,
				Math.floor(((this.#timeline.now() - since) * this.#options.timeScale()) / 1_000),
			),
			kind: 'hand-over',
			running,
		});
		this.#notice = `${running} · ↓ to manage`;
		this.settle(turn, 'idle');
	}

	/** @internal For {@link DemoAgentTurn}: ends the turn in `state`. */
	public settle(turn: DemoAgentTurn, state: 'done' | 'idle'): void {
		if (this.#turn !== turn) return;
		this.#turn = null;
		this.#question = null;
		this.#setState(state);
	}

	#changed(): void {
		if (!this.#disposed) this.#options.host.screenChanged();
	}

	#entryLines(
		entry: DemoAgentEntry,
		width: number,
		context: DemoRenderContext,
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
			case 'hand-over':
				lines =
					look.handOver?.(
						{ elapsedSeconds: entry.elapsedSeconds, running: entry.running },
						width,
					) ?? [];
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
				lines = look.tool(
					{
						argument: entry.argument,
						change: entry.change,
						detail: entry.detail,
						hidden: entry.hidden,
						kind: entry.tool,
						lines: entry.lines,
						result: entry.result === null ? null : text(entry.result),
						running: entry.running,
					},
					width,
				);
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
				since: this.#timeline.now(),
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

/**
 * One scripted turn of an Agent. Every step waits as the real Agent would take time, and once the
 * turn no longer drives its Agent, each step does nothing and never settles, so the script stops.
 */
export class DemoAgentTurn {
	readonly #agent: DemoAgent;
	readonly #timeline: DemoTimeline;

	public constructor(agent: DemoAgent, timeline: DemoTimeline) {
		this.#agent = agent;
		this.#timeline = timeline;
	}

	public get live(): boolean {
		return this.#agent.drives(this);
	}

	/** Asks the person to approve an edit and settles with the choice, the first being approval. */
	public async askEdit(target: string, preview: readonly DemoDiffLine[]): Promise<number> {
		await this.#ready();
		return await this.#agent.ask('edit', target, preview);
	}

	/** Asks the person to approve a shell command and settles with the choice, the first approving. */
	public async askCommand(command: string): Promise<number> {
		await this.#ready();
		return await this.#agent.ask('command', command, []);
	}

	/** Answers an open question as the person would, when nobody answered it in time. */
	public answer(choice: number): void {
		if (this.live) this.#agent.answer(choice);
	}

	public end(): void {
		this.#timeline.dispose();
	}

	/** Shows `text` at once, as a CLI reports an event rather than streaming a reply. */
	public event(text: DemoText): void {
		if (this.live) this.#agent.addEntry({ kind: 'message', revealed: null, text });
	}

	/** Ends the turn idle while `running`, such as `1 shell`, goes on in the background. */
	public handOver(running: string): void {
		if (this.live) this.#agent.handOver(this, running);
		this.end();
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

	/** Calls a tool that does `tool` with `argument`, a file or a command, for `duration`. */
	public async tool(
		tool: DemoToolKind,
		argument: string,
		options: {
			/** What an edit or a write changed. */
			readonly change?: DemoToolChange | undefined;
			readonly detail?: readonly DemoDiffLine[] | undefined;
			readonly duration: number;
			/** Lines of the detail folded away after those it shows. */
			readonly hidden?: number | undefined;
			/** How many lines a read took in. */
			readonly lines?: number | undefined;
			/** What a command printed, or how to make its effect and then say what it printed. */
			readonly result?: DemoText | (() => DemoText | Promise<DemoText>) | undefined;
		},
	): Promise<void> {
		await this.#ready();
		const running = this.#agent.addEntry({
			argument,
			change: null,
			detail: [],
			hidden: 0,
			kind: 'tool',
			lines: null,
			result: null,
			running: true,
			tool,
		});
		await this.#timeline.wait(options.duration);
		const { result } = options;
		const reported = typeof result === 'function' ? await result() : result;
		if (!this.live) await never();
		this.#agent.replaceEntry(running, {
			argument,
			change: options.change ?? null,
			detail: options.detail ?? [],
			hidden: options.hidden ?? 0,
			kind: 'tool',
			lines: options.lines ?? null,
			result: reported ?? null,
			running: false,
			tool,
		});
	}

	public async wait(milliseconds: number): Promise<void> {
		await this.#ready();
		await this.#timeline.wait(milliseconds);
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
