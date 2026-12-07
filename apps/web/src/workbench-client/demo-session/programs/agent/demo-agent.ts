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
import type { DemoAgentLook, DemoDiffLine } from './demoAgentLook';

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
			readonly detail: readonly DemoDiffLine[];
			readonly hidden: number;
			readonly kind: 'tool';
			readonly name: string;
			readonly result: DemoText | null;
			readonly running: boolean;
	  };

type DemoAgentState = 'blocked' | 'done' | 'idle' | 'working';

interface PendingQuestion {
	readonly kind: 'command' | 'edit';
	readonly options: readonly string[];
	readonly preview: readonly DemoDiffLine[];
	readonly resolve: (choice: number) => void;
	readonly target: string;
	selected: number;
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
	 * Hears a prompt sent to the Agent before it answers; true when a script of the demo takes the
	 * prompt up, so the Agent works through that script instead of its own reply.
	 */
	readonly onPrompt?: ((agent: DemoAgent, prompt: string) => boolean) | undefined;
	/** What the Agent answers a prompt the person typed, since the demo runs no model. */
	readonly reply: (prompt: string) => DemoAgentReply;
	readonly ticker: DemoTicker;
	readonly timeline: DemoTimeline;
	/** How many seconds of the story one second of the timeline stands for, as the turn's clock counts. */
	readonly timeScale: () => number;
}

/** What an Agent does with a prompt the person typed. */
interface DemoAgentReply {
	readonly message: DemoText;
	readonly read: string;
}

/**
 * The screen and state of one Agent CLI. Scenes drive it a turn at a time through {@link turn}; once
 * the person types a prompt of their own, the Agent answers them and scripted turns stop.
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
	#exitArmed: (() => void) | null = null;
	#frame = 0;
	#input = '';
	/** What the footer says of work the Agent left running in the background, if any. */
	#notice: string | null = null;
	/** Settles once the CLI drew its first screen. */
	readonly #opened: Promise<void>;
	/** Draws the first screen; null once it is drawn. */
	#opening: (() => void) | null = null;
	#personTookOver = false;
	#question: PendingQuestion | null = null;
	#state: DemoAgentState = 'idle';
	#stateSequence = 0;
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

	/** How many times the state changed, as `orchbee agent wait` numbers what it saw. */
	public get stateSequence(): number {
		return this.#stateSequence;
	}

	/** Whether the person typed a prompt here, after which no script drives this Agent. */
	public get personTookOver(): boolean {
		return this.#personTookOver;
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

	public input(input: DemoTerminalInput): void {
		if (this.#disposed) return;
		const question = this.#question;
		if (question !== null) {
			this.#answer(question, input);
			return;
		}
		if (input.kind === 'text') {
			this.#input += input.text;
			this.#changed();
			return;
		}
		switch (input.key) {
			case 'enter': {
				const prompt = this.#input.trim();
				this.#input = '';
				if (prompt.length > 0) this.submit(prompt);
				this.#changed();
				return;
			}
			case 'backspace':
				this.#input = [...this.#input].slice(0, -1).join('');
				this.#changed();
				return;
			case 'kill-line':
				this.#input = '';
				this.#changed();
				return;
			case 'escape':
				if (this.#state === 'working') this.#interrupt();
				return;
			case 'interrupt':
				if (this.#input.length > 0) {
					this.#input = '';
				} else if (this.#state === 'working') {
					this.#interrupt();
				} else if (this.#exitArmed !== null) {
					this.#options.host.exit();
					return;
				} else {
					this.#exitArmed = this.#timeline.after(2_000, () => {
						this.#exitArmed = null;
						this.#changed();
					});
				}
				this.#changed();
				return;
			default:
				return;
		}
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
		for (const entry of this.#entries) {
			if (lines.length > 0 && entry.kind !== 'banner') lines.push([]);
			for (const line of this.#entryLines(entry, columns, context)) lines.push(line);
		}
		lines.push([]);
		const activity = this.#activity;
		if (activity !== null && this.#state === 'working') {
			lines.push(
				...look.activity(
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
				),
				[],
			);
		}
		let cursor: { column: number; row: number } | null = null;
		const question = this.#question;
		if (question === null) {
			const composer = look.input(
				{
					hint: look.composerHint,
					text: this.#input,
				},
				columns,
			);
			cursor = { column: composer.cursor.column, row: lines.length + composer.cursor.row };
			lines.push(...composer.lines);
		} else {
			lines.push(
				...look.question(
					{
						kind: question.kind,
						options: question.options,
						preview: question.preview,
						selected: question.selected,
						target: question.target,
					},
					columns,
				),
			);
		}
		lines.push(
			...look.footer(
				columns,
				this.#options.directory,
				this.#exitArmed === null ? this.#notice : 'Press Ctrl-C again to exit',
				this.#state === 'working',
			),
		);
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
			title: look.title({
				state: this.#state,
				task,
			}),
		};
	}

	/** Names what the Agent works on, which its terminal title and the Panel show. */
	public setTask(task: DemoText | null): void {
		this.#task = task;
		this.#options.host.statusChanged();
	}

	/**
	 * Starts a scripted turn on `prompt`, ending any turn before it. After the person took over, or
	 * once the Agent ended, the turn does nothing and its waits never settle.
	 */
	public turn(prompt: DemoText | null): DemoAgentTurn {
		this.#turn?.end();
		this.#notice = null;
		const turn = new DemoAgentTurn(this, this.#timeline.scope());
		if (this.#disposed || this.#personTookOver) {
			turn.end();
			return turn;
		}
		this.#turn = turn;
		if (prompt !== null) this.#push({ kind: 'prompt', text: prompt });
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
				selected: 0,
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

	#answer(question: PendingQuestion, input: DemoTerminalInput): void {
		if (input.kind === 'text') {
			const choice = Number.parseInt(input.text, 10);
			if (choice >= 1 && choice <= question.options.length) question.resolve(choice - 1);
			return;
		}
		switch (input.key) {
			case 'up':
			case 'left':
				question.selected = Math.max(0, question.selected - 1);
				this.#changed();
				return;
			case 'down':
			case 'right':
			case 'tab':
				question.selected = Math.min(question.options.length - 1, question.selected + 1);
				this.#changed();
				return;
			case 'enter':
				question.resolve(question.selected);
				return;
			case 'escape':
			case 'interrupt':
				question.resolve(question.options.length - 1);
				return;
			default:
				return;
		}
	}

	/**
	 * A prompt the person typed here or sent with `orchbee agent prompt`. No script drives this Agent
	 * after it: the demo reads a file and says what the real Agent would do.
	 */
	public submit(prompt: string): void {
		if (this.#disposed) return;
		if (this.#options.onPrompt?.(this, prompt) === true) return;
		this.#personTookOver = true;
		this.#turn?.end();
		this.#turn = null;
		this.#question = null;
		const turn = new DemoAgentTurn(this, this.#timeline.scope());
		this.#turn = turn;
		this.#push({ kind: 'prompt', text: prompt });
		this.#setState('working');
		const reply = this.#options.reply(prompt);
		void (async () => {
			await turn.wait(700);
			await turn.tool('Read', reply.read, { duration: 900, result: DEMO_READ_RESULT });
			await turn.say(reply.message);
			turn.finish();
		})();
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
						detail: entry.detail,
						hidden: entry.hidden,
						name: entry.name,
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

	#interrupt(): void {
		this.#turn?.end();
		this.#turn = null;
		this.#push({ kind: 'note', text: 'Interrupted by user' });
		this.#setState('idle');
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
		if (changed) this.#stateSequence += 1;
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

	public async tool(
		name: string,
		argument: string,
		options: {
			readonly detail?: readonly DemoDiffLine[] | undefined;
			readonly duration: number;
			/** Lines of the detail folded away after those it shows. */
			readonly hidden?: number | undefined;
			/** What the tool reports, or how to make its effect and then say what it reports. */
			readonly result?: DemoText | (() => DemoText | Promise<DemoText>) | undefined;
		},
	): Promise<void> {
		await this.#ready();
		const running = this.#agent.addEntry({
			argument,
			detail: [],
			hidden: 0,
			kind: 'tool',
			name,
			result: null,
			running: true,
		});
		await this.#timeline.wait(options.duration);
		const { result } = options;
		const reported = typeof result === 'function' ? await result() : result;
		if (!this.live) await never();
		this.#agent.replaceEntry(running, {
			argument,
			detail: options.detail ?? [],
			hidden: options.hidden ?? 0,
			kind: 'tool',
			name,
			result: reported ?? null,
			running: false,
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

/** What the CLI prints under a read, in its own English. */
const DEMO_READ_RESULT = 'Read 42 lines';
