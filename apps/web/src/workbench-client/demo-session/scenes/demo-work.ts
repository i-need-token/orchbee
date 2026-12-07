import type { DemoAgent, DemoAgentTurn, DemoCommandQuestion, DemoDiffLine } from '../programs';
import { diffDemoLines, type DemoSession, type DemoWorldWorkspace } from '../session';
import type { DemoText } from '../terminal';
import type { DemoEdit } from './demoCheckout';

/** How long a question waits for the person before it is answered for them; never, without it. */
export interface DemoAsk {
	readonly answerAfter: number | null;
}

/** How fast an Agent works. */
export interface DemoPace {
	/** How long a question waits for the person before it is answered for them. */
	readonly answerAfter: number;
	/** Milliseconds one beat of work takes; every step takes a few. */
	readonly beat: number;
}

/** The checkout an Agent works in. */
export interface DemoWorkPlace {
	apply(edit: DemoEdit): void;
	read(path: string): string | null;
}

/** A long change a CLI made shows its first lines, then how many more there are. */
const FOLDED_LINES_SHOWN = 8;
/** How long opencode lets a shell command run before it moves it to the background, in the story. */
const OPENCODE_TIMEOUT_MILLISECONDS = 120_000;

/**
 * The line of `content` where an edit starts: where `find` is, or where `replace` is once an earlier
 * run made the same edit; the first for a new file.
 */
function firstLineOf(content: string | null, edit: DemoEdit): number {
	if (content === null || edit.find === '') return 1;
	const found = content.indexOf(edit.find);
	const at = found === -1 ? content.indexOf(edit.replace) : found;
	return at <= 0 ? 1 : content.slice(0, at).split('\n').length;
}

function lineCount(text: string | null): number {
	if (text === null || text === '') return 0;
	return text.replace(/\n$/u, '').split('\n').length;
}

/** The checkout of `workspace`, as an Agent working there reads and changes it. */
export function demoWorkPlace(session: DemoSession, workspace: DemoWorldWorkspace): DemoWorkPlace {
	return {
		apply: (edit) => {
			session.editFile(workspace, edit.path, (content) => {
				if (edit.find === '') return content ?? edit.replace;
				return content?.includes(edit.find) === true
					? content.replace(edit.find, () => edit.replace)
					: null;
			});
		},
		read: (path) => session.files.read(`${workspace.path}/${path}`),
	};
}

/**
 * One turn of an Agent told as its CLI shows it: each step takes the time the real Agent would, and
 * once the turn no longer drives the Agent, every step stops there.
 */
export class DemoWorker {
	readonly #agent: DemoAgent;
	readonly #pace: DemoPace;
	readonly #place: DemoWorkPlace;
	#turn: DemoAgentTurn;

	/** Starts a turn on `prompt`, the Agent's title naming `task`. */
	public constructor(
		agent: DemoAgent,
		place: DemoWorkPlace,
		pace: DemoPace,
		work: { readonly prompt: DemoText | null; readonly task: DemoText },
	) {
		this.#agent = agent;
		this.#pace = pace;
		this.#place = place;
		this.#turn = agent.turn(work.prompt);
		agent.setTask(work.task);
	}

	public async think(beats: number): Promise<void> {
		await this.#turn.wait(this.#pace.beat * beats);
	}

	public async say(text: DemoText): Promise<void> {
		await this.#turn.say(text);
	}

	/** Reads a file: `lines` long in full, where the checkout keeps only its start. */
	public async read(path: string, lines?: number): Promise<void> {
		await this.#turn.tool('read', path, {
			duration: this.#pace.beat * 2,
			lines: lines ?? lineCount(this.#place.read(path)),
		});
	}

	/**
	 * Makes `edit`, after the person approves it when `ask` is given; false once they declined. It
	 * changes the Agent's own checkout unless `place` names another, and the CLI shows its path as
	 * `shown` names it.
	 */
	public async edit(
		edit: DemoEdit,
		options: {
			readonly ask?: DemoAsk | undefined;
			readonly place?: DemoWorkPlace | undefined;
			readonly shown?: string | undefined;
		} = {},
	): Promise<boolean> {
		const place = options.place ?? this.#place;
		const shown = options.shown ?? edit.path;
		const created = edit.find === '';
		const diff: readonly DemoDiffLine[] = diffDemoLines(
			edit.find,
			edit.replace,
			firstLineOf(place.read(edit.path), edit),
		);
		const { ask } = options;
		if (ask !== undefined) {
			const approved = await this.#ask(ask, () =>
				this.#turn.askEdit(shown, diff, created ? 'write' : 'edit'),
			);
			// Declined, the Agent waits to hear what to do instead.
			if (!approved) {
				this.#turn.rest();
				return false;
			}
		}
		const removed = diff.filter((line) => line.sign === '-').length;
		let added = diff.filter((line) => line.sign === '+').length;
		let detail = diff;
		let hidden = 0;
		// A long file the demo keeps only the start of: the CLI counts all of it, and folds the rest.
		if (edit.lines !== undefined) {
			const claimed = added + edit.lines - lineCount(edit.replace);
			detail = diff.slice(0, FOLDED_LINES_SHOWN);
			hidden = diff.length + claimed - added - detail.length;
			added = claimed;
		}
		await this.#turn.tool(created ? 'write' : 'edit', shown, {
			change: { added, removed },
			detail,
			duration: this.#pace.beat * 3,
			hidden,
		});
		place.apply(edit);
		return true;
	}

	/**
	 * Runs a shell command. `result` is what it printed, or makes the command's effect and then says
	 * what it printed; the command shows as running until that settles. With `ask`, the person
	 * approves the command first, as `question` describes it; false once they declined.
	 */
	public async run(
		command: string,
		result: DemoText | (() => DemoText | Promise<DemoText>),
		options: {
			readonly ask?: DemoAsk | undefined;
			readonly beats?: number | undefined;
			readonly question?: DemoCommandQuestion | undefined;
		} = {},
	): Promise<boolean> {
		if (options.ask !== undefined) {
			const approved = await this.#ask(options.ask, () =>
				this.#turn.askCommand(command, options.question),
			);
			if (!approved) {
				this.#turn.rest();
				return false;
			}
		}
		await this.#turn.tool('run', command, {
			duration: this.#pace.beat * (options.beats ?? 6),
			result,
		});
		return true;
	}

	/**
	 * Runs `command`, which takes hours, until `job` settles with what it printed, and waits on it as
	 * the CLI does: Codex polls it while its turn runs on. Antigravity CLI starts it as a task, and
	 * opencode moves it to the background once it ran two minutes; each then says `aside` and ends
	 * the turn, and picks the work up again in a turn of its own once the command finished.
	 */
	public async waitOn(
		command: string,
		job: () => Promise<DemoText>,
		aside: DemoText,
	): Promise<void> {
		const call = await this.#turn.start('run', command);
		switch (this.#agent.look.longWait ?? 'poll') {
			case 'poll':
				call.toBackground();
				call.finish({ result: await job() });
				return;
			case 'task': {
				call.toBackground();
				call.finish({ result: 'started' });
				const task = this.#agent.startTask(command);
				await this.#turn.say(aside);
				this.#turn.rest();
				await job();
				// The CLI picks the work up as the task ends, so it reports no idle between them.
				this.#turn = this.#agent.turn(null);
				this.#agent.endTask(task);
				return;
			}
			case 'timeout': {
				let printed: DemoText | null = null;
				const finished = job().then((result) => {
					printed = result;
					return result;
				});
				// Two minutes of the story, however fast it runs meanwhile.
				const { clock } = this.#agent;
				const timeout = clock.now() + OPENCODE_TIMEOUT_MILLISECONDS;
				for (let left = OPENCODE_TIMEOUT_MILLISECONDS; left > 0; left = timeout - clock.now()) {
					await this.#turn.wait(left / clock.scale);
				}
				if (printed !== null) {
					call.finish({ result: printed });
					return;
				}
				call.toBackground();
				await this.#turn.say(aside);
				this.#turn.rest();
				// Moved to the background, the call's output stays folded away.
				call.finish({ result: await finished });
				break;
			}
		}
		this.#turn = this.#agent.turn(null);
	}

	public finish(): void {
		this.#turn.finish();
	}

	/** Ends the turn at rest, the Agent waiting at its prompt for whatever comes next. */
	public rest(): void {
		this.#turn.rest();
	}

	async #ask(ask: DemoAsk, question: () => Promise<boolean>): Promise<boolean> {
		let answered = false;
		// Unanswered by then, the question takes its first choice, and only this question does.
		if (ask.answerAfter !== null) {
			void this.#turn.wait(ask.answerAfter).then(() => {
				if (!answered) this.#turn.answer(0);
			});
		}
		try {
			return await question();
		} finally {
			answered = true;
		}
	}
}
