import type { GitCommitTemplate } from '../../file-session';
import { SCM_COMMIT_HISTORY_CAPACITY } from '../constants/scm-commit-history';
import { SCM_COMMIT_INPUT_MIN_HEIGHT } from '../constants/scm-rows';
import type { ScmPostCommit } from './scm-action-button';

/** Why the message changed other than by typing, which decides where the cursor lands. */
export type ScmCommitInputChange = 'history-next' | 'history-previous' | 'set';

/** A selection as Monaco's `ISelection` states it, kept while the input's editor is away. */
export interface ScmCommitInputSelection {
	readonly positionColumn: number;
	readonly positionLineNumber: number;
	readonly selectionStartColumn: number;
	readonly selectionStartLineNumber: number;
}

const NO_TEMPLATE: GitCommitTemplate = { message: '', template: '' };

interface ScmCommitInputOptions {
	/** The messages an earlier run left, oldest first, the draft last; null for none. */
	readonly messages: readonly string[] | null;
	/** Runs when the message or the history changed, other than by what the message starts with. */
	readonly onChange: () => void;
}

/**
 * One repository's commit input, whether or not its row shows: the message, what it starts with, VS
 * Code's message history, the selections and height its editor last had, and the post-commit command
 * the action button remembers. The history is VS Code's `HistoryNavigator2`: unique messages, oldest
 * first, whose last entry is the draft and where the cursor rests until Up walks back.
 */
export class ScmCommitInput {
	/** The height of the editor's content, which its row follows. */
	height = SCM_COMMIT_INPUT_MIN_HEIGHT;
	/** VS Code's stored post-commit command: set by a press of the button, cleared after its commit. */
	remembered: ScmPostCommit | undefined = undefined;
	selections: readonly ScmCommitInputSelection[] | null = null;
	readonly #history: string[] = [];
	#cursor = 0;
	readonly #listeners = new Set<(change: ScmCommitInputChange) => void>();
	readonly #onChange: () => void;
	readonly #releases = new Set<() => void>();
	#template = NO_TEMPLATE;
	#value = '';

	constructor({ messages, onChange }: ScmCommitInputOptions) {
		for (const message of messages ?? ['']) this.#add(message);
		this.#value = this.#history[this.#cursor] ?? '';
		this.#onChange = onChange;
	}

	/** The text of the file `commit.template` names, as last read; empty for none. */
	get commitTemplate(): string {
		return this.#template.template;
	}

	/** What the message starts with by itself, as last read: Git's merge message, or the template. */
	get start(): string {
		return this.#template.message;
	}

	get value(): string {
		return this.#value;
	}

	/**
	 * What another run starts with, as VS Code keeps it: the history, with the message as its draft
	 * unless an earlier one shows.
	 */
	messages(): readonly string[] {
		if (this.#atEnd()) this.#replaceLast(this.#value);
		return [...this.#history];
	}

	/** Runs `release` once nothing will show the input again, for what its editors left with it. */
	onRelease(release: () => void): void {
		this.#releases.add(release);
	}

	/** Lets go of what its editors left with it. */
	release(): void {
		const releases = [...this.#releases];
		this.#releases.clear();
		for (const release of releases) release();
	}

	/** Hears each change made other than by typing, which the editor's text takes. */
	subscribe(listener: (change: ScmCommitInputChange) => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}

	/** What typing leaves in the input, which stays out of the history until something replaces it. */
	type(value: string): void {
		if (value === this.#value) return;
		this.#value = value;
		this.#onChange();
	}

	/** A message set other than by typing, such as a restored template, which the history keeps. */
	set(value: string): void {
		if (value === this.#value) return;
		this.#replaceLast(this.#value);
		this.#add(value);
		this.#change(value, 'set');
		this.#onChange();
	}

	/**
	 * Takes what a message starts with as just read. An input that holds nothing, or what a message
	 * started with before, follows it as typing would; a message the person wrote stays.
	 */
	follow(template: GitCommitTemplate): void {
		const previous = this.#template.message;
		this.#template = template;
		if (template.message === previous) return;
		if (this.#value === '' || this.#value === previous) this.#change(template.message, 'set');
	}

	/** After a commit took the message: starts the next one, keeping the taken one in the history. */
	restart(template: GitCommitTemplate = NO_TEMPLATE): void {
		this.#template = template;
		this.set(template.message);
	}

	/** VS Code's Clear Input on Escape: empties the input as typing would, leaving the history alone. */
	clear(): void {
		this.#change('', 'set');
		this.#onChange();
	}

	/** VS Code's Previous Commit Message, which keeps the draft as the history's last entry. */
	showPrevious(): void {
		if (this.#atEnd() || !this.#history.includes(this.#value)) {
			this.#replaceLast(this.#value);
			this.#cursor = this.#history.length - 1;
		}
		if (this.#cursor > 0) this.#cursor -= 1;
		this.#change(this.#history[this.#cursor] ?? '', 'history-previous');
		this.#onChange();
	}

	/** VS Code's Next Commit Message, which stops at the draft. */
	showNext(): void {
		if (this.#atEnd()) return;
		if (!this.#history.includes(this.#value)) {
			this.#replaceLast(this.#value);
			this.#cursor = this.#history.length - 1;
		}
		if (this.#cursor < this.#history.length - 1) this.#cursor += 1;
		this.#change(this.#history[this.#cursor] ?? '', 'history-next');
		this.#onChange();
	}

	#change(value: string, change: ScmCommitInputChange): void {
		if (value === this.#value) return;
		this.#value = value;
		for (const listener of this.#listeners) listener(change);
	}

	#atEnd(): boolean {
		return this.#cursor === this.#history.length - 1;
	}

	#add(value: string): void {
		this.#history.push(value);
		this.#removeEarlier(value);
		if (this.#history.length > SCM_COMMIT_HISTORY_CAPACITY) this.#history.shift();
		this.#cursor = this.#history.length - 1;
	}

	#replaceLast(value: string): void {
		const last = this.#history.length - 1;
		if (this.#history[last] === value) return;
		const current = this.#cursor === last ? null : (this.#history[this.#cursor] ?? null);
		this.#history[last] = value;
		this.#removeEarlier(value);
		const index = current === null ? -1 : this.#history.indexOf(current);
		this.#cursor = index >= 0 ? index : this.#history.length - 1;
	}

	/** Drops the entries before the last that equal `value`, as the history keeps messages unique. */
	#removeEarlier(value: string): void {
		for (let index = this.#history.length - 2; index >= 0; index -= 1) {
			if (this.#history[index] === value) this.#history.splice(index, 1);
		}
	}
}
