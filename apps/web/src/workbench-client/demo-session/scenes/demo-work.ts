import type { DemoAgent, DemoDiffLine } from '../programs';
import { diffDemoLines, type DemoSession, type DemoWorldWorkspace } from '../session';
import type { DemoAgentLabel, DemoText } from '../terminal';
import type { DemoEdit } from './demo-repositories';

/** One thing an Agent does in a turn, in the order it does them. */
export type DemoStep =
	/** Hands part of the task to sub-Agents, which `start` sets to work. */
	| { readonly kind: 'delegate'; readonly start: () => void }
	| { readonly ask: boolean; readonly edit: DemoEdit; readonly kind: 'edit' }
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
 * Runs one task through `agent` as its CLI would show it, and settles once the turn is done. When
 * the person takes over the Agent, or the Agent ends, it never settles.
 */
export async function runDemoWork(
	agent: DemoAgent,
	work: DemoWork,
	place: DemoWorkPlace,
	pace: DemoPace,
): Promise<void> {
	const turn = agent.turn(work.prompt);
	agent.setTask(work.task);
	const { label, tools } = agent.look;
	await turn.wait(pace.beat * 2);
	for (const step of work.steps) {
		switch (step.kind) {
			case 'delegate':
				step.start();
				break;
			case 'think':
				await turn.wait(pace.beat * step.beats);
				break;
			case 'say':
				await turn.say(step.text);
				break;
			case 'read':
				await turn.tool(tools.read, step.path, {
					duration: pace.beat * 2,
					result: `Read ${lineCount(place.read(step.path))} lines`,
				});
				break;
			case 'search': {
				const found = place.search(step.pattern);
				await turn.tool(tools.search, step.pattern, {
					duration: pace.beat * 2,
					result: `Found ${found} ${found === 1 ? 'match' : 'matches'}`,
				});
				break;
			}
			case 'edit': {
				const { edit } = step;
				const diff: readonly DemoDiffLine[] = diffDemoLines(
					edit.find,
					edit.replace,
					firstLineOf(place.read(edit.path), edit),
				);
				if (step.ask) {
					void turn.wait(pace.answerAfter).then(() => turn.answer(0));
					const choice = await turn.askEdit(edit.path, diff);
					// The last choice declines, and the Agent then waits to hear what to do instead.
					if (choice === agent.look.editApproval(edit.path).options.length - 1) {
						turn.rest();
						return;
					}
				}
				const added = diff.filter((line) => line.sign === '+').length;
				const removed = diff.filter((line) => line.sign === '-').length;
				await turn.tool(edit.find === '' ? tools.write : tools.edit, edit.path, {
					detail: diff,
					duration: pace.beat * 3,
					result: EDIT_RESULTS[label](edit.path, added, removed, edit.find === ''),
				});
				place.apply(edit);
				break;
			}
			case 'run':
				await turn.tool(tools.run, step.command, {
					duration: pace.beat * 6,
					result: step.result,
				});
				break;
		}
	}
	turn.finish();
}
