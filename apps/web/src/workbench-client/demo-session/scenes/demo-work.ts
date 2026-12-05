import type { DemoAgent, DemoAgentTurn, DemoDiffLine } from '../programs';
import { diffDemoLines, type DemoSession, type DemoWorldWorkspace } from '../session';
import type { DemoAgentLabel, DemoText } from '../terminal';
import type { DemoEdit } from './demo-repositories';

/** How long a question waits for the person before it is answered for them; never, without it. */
export interface DemoAsk {
	readonly answerAfter: number | null;
}

/** One thing an Agent does in a turn, in the order it does them. */
type DemoStep =
	| { readonly ask: DemoAsk | null; readonly edit: DemoEdit; readonly kind: 'edit' }
	| { readonly kind: 'hold'; readonly release: Promise<void> }
	| { readonly kind: 'read'; readonly path: string }
	| { readonly command: string; readonly kind: 'run'; readonly result: string }
	| { readonly kind: 'say'; readonly text: DemoText }
	| { readonly kind: 'search'; readonly pattern: string }
	| { readonly beats: number; readonly kind: 'think' };

/** A task an Agent is given: what its title names, the prompt it gets, and what it does. */
export interface DemoWork {
	readonly prompt: DemoText;
	readonly steps: readonly DemoStep[];
	readonly task: DemoText;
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
	/** How many lines of the checkout hold `pattern`. */
	search(pattern: string): number;
}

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
		search: (pattern) =>
			session.files
				.filesUnder(workspace.path)
				.reduce(
					(total, [, content]) =>
						total + content.split('\n').filter((line) => line.includes(pattern)).length,
					0,
				),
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
	readonly #turn: DemoAgentTurn;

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

	public get live(): boolean {
		return this.#turn.live;
	}

	public async think(beats: number): Promise<void> {
		await this.#turn.wait(this.#pace.beat * beats);
	}

	public async say(text: DemoText): Promise<void> {
		await this.#turn.say(text);
	}

	public async read(path: string): Promise<void> {
		await this.#turn.tool(this.#agent.look.tools.read, path, {
			duration: this.#pace.beat * 2,
			result: `Read ${lineCount(this.#place.read(path))} lines`,
		});
	}

	public async search(pattern: string): Promise<void> {
		const found = this.#place.search(pattern);
		await this.#turn.tool(this.#agent.look.tools.search, pattern, {
			duration: this.#pace.beat * 2,
			result: `Found ${found} ${found === 1 ? 'match' : 'matches'}`,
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
		const added = diff.filter((line) => line.sign === '+').length;
		const removed = diff.filter((line) => line.sign === '-').length;
		await this.#turn.tool(edit.find === '' ? look.tools.write : look.tools.edit, edit.path, {
			detail: diff,
			duration: this.#pace.beat * 3,
			result: EDIT_RESULTS[look.label](edit.path, added, removed, edit.find === ''),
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

	/** Keeps working, the spinner turning, until `release` settles. */
	public async hold(release: Promise<void>): Promise<void> {
		await this.#turn.hold(release);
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

/**
 * Runs one task through `agent` as its CLI would show it, and settles once the turn is done. When
 * the person takes over the Agent, or the Agent ends, it never settles.
 */
export async function runDemoWork(
	agent: DemoAgent,
	work: DemoWork,
	place: DemoWorkPlace,
	pace: DemoPace,
): Promise<void> {
	const worker = new DemoWorker(agent, place, pace, work);
	await worker.think(2);
	for (const step of work.steps) {
		switch (step.kind) {
			case 'think':
				await worker.think(step.beats);
				break;
			case 'hold':
				await worker.hold(step.release);
				break;
			case 'say':
				await worker.say(step.text);
				break;
			case 'read':
				await worker.read(step.path);
				break;
			case 'search':
				await worker.search(step.pattern);
				break;
			case 'edit':
				if (!(await worker.edit(step.edit, step.ask))) return;
				break;
			case 'run':
				await worker.run(step.command, step.result);
				break;
		}
	}
	worker.finish();
}
