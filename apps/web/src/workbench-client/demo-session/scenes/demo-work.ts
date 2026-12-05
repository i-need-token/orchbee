import type { DemoAgent, DemoAgentTurn, DemoDiffLine } from '../programs';
import { diffDemoLines, type DemoSession, type DemoWorldWorkspace } from '../session';
import type { DemoAgentLabel, DemoText } from '../terminal';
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
/** What Claude Code reports of a command it runs in the background, in its own English. */
const BACKGROUND_RESULT = 'Running in the background (↓ to manage)';

/** What each CLI says once an edit is made, in its own words. */
const EDIT_RESULTS: Readonly<
	Record<DemoAgentLabel, (path: string, added: number, removed: number, created: boolean) => string>
> = {
	claude: (path, added, removed, created) =>
		created
			? `Wrote ${added} lines to ${path}`
			: `Updated ${path} with ${added} ${added === 1 ? 'addition' : 'additions'} and ${removed} ${removed === 1 ? 'removal' : 'removals'}`,
	codex: (_path, added, removed) => `(+${added} -${removed})`,
	gemini: (_path, added, removed) => `+${added} -${removed}`,
	opencode: (_path, added, removed) => `+${added} -${removed}`,
};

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
		await this.#turn.tool(this.#agent.look.tools.read, path, {
			duration: this.#pace.beat * 2,
			result: `Read ${lines ?? lineCount(this.#place.read(path))} lines`,
		});
	}

	/** Makes `edit`, after the person approves it when `ask` is given; false once they declined. */
	public async edit(edit: DemoEdit, ask: DemoAsk | null = null): Promise<boolean> {
		const { look } = this.#agent;
		const diff: readonly DemoDiffLine[] = diffDemoLines(
			edit.find,
			edit.replace,
			firstLineOf(this.#place.read(edit.path), edit),
		);
		if (ask !== null) {
			const choice = await this.#ask(ask, () => this.#turn.askEdit(edit.path, diff));
			// The last choice declines, and the Agent then waits to hear what to do instead.
			if (choice === look.editApproval(edit.path).options.length - 1) {
				this.#turn.rest();
				return false;
			}
		}
		const created = edit.find === '';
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
		await this.#turn.tool(created ? look.tools.write : look.tools.edit, edit.path, {
			detail,
			duration: this.#pace.beat * 3,
			hidden,
			result: EDIT_RESULTS[look.label](edit.path, added, removed, created),
		});
		this.#place.apply(edit);
		return true;
	}

	/**
	 * Runs a shell command. `result` is what it printed, or makes the command's effect and then says
	 * what it printed; the command shows as running until that settles. With `ask`, the person
	 * approves the command first; false once they declined.
	 */
	public async run(
		command: string,
		result: DemoText | (() => DemoText | Promise<DemoText>),
		options: { readonly ask?: DemoAsk | undefined; readonly beats?: number | undefined } = {},
	): Promise<boolean> {
		const { look } = this.#agent;
		if (options.ask !== undefined) {
			const choice = await this.#ask(options.ask, () => this.#turn.askCommand(command));
			if (choice === look.commandApproval(command).options.length - 1) {
				this.#turn.rest();
				return false;
			}
		}
		await this.#turn.tool(look.tools.run, command, {
			duration: this.#pace.beat * (options.beats ?? 6),
			result,
		});
		return true;
	}

	/**
	 * Runs `command` as a background task, as Claude Code runs a long command: the tool reports it
	 * running, the Agent says `waiting`, and the turn ends while the command runs on. Once `job`
	 * settles, the CLI's report that `description` completed starts the next turn.
	 */
	public async background(
		command: string,
		options: {
			readonly description: string;
			readonly job: () => Promise<void>;
			readonly waiting: DemoText;
		},
	): Promise<void> {
		await this.#turn.tool(this.#agent.look.tools.run, command, {
			duration: this.#pace.beat,
			result: BACKGROUND_RESULT,
		});
		await this.#turn.say(options.waiting);
		this.#turn.handOver('1 shell');
		await options.job();
		this.#turn = this.#agent.turn(null);
		this.#turn.event(`Background command "${options.description}" completed (exit code 0)`);
	}

	public finish(): void {
		this.#turn.finish();
	}

	async #ask(ask: DemoAsk, question: () => Promise<number>): Promise<number> {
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
