import type { FileRecordStorage } from '../../file-session';
import { ScmCommitInput } from './ScmCommitInput';
import {
	readSourceControlCommitInput,
	writeSourceControlCommitInputs,
} from './source-control-commit-inputs-storage';

/** How long the changes of a message rest before it is kept. */
const SAVE_DELAY_MS = 1000;

/**
 * A Workspace's commit inputs, one per repository, whether or not they show. Their messages outlast
 * the window, as VS Code's input history does: they are kept when their changes rest, and at `save`.
 */
export class ScmCommitInputs {
	readonly #changed = new Set<string>();
	readonly #inputs = new Map<string, ScmCommitInput>();
	readonly #storage: FileRecordStorage | undefined;
	#timer: ReturnType<typeof setTimeout> | null = null;
	readonly #workspaceId: string;

	constructor(storage: FileRecordStorage | undefined, workspaceId: string) {
		this.#storage = storage;
		this.#workspaceId = workspaceId;
	}

	/** The repository's input, which starts with the messages last kept. */
	of(repository: string): ScmCommitInput {
		let input = this.#inputs.get(repository);
		if (input === undefined) {
			input = new ScmCommitInput({
				messages: readSourceControlCommitInput(this.#storage, this.#workspaceId, repository),
				onChange: () => this.#onChange(repository),
			});
			this.#inputs.set(repository, input);
		}
		return input;
	}

	/** Keeps at once what changed, as when the window goes away. */
	save(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		if (this.#changed.size === 0) return;
		const inputs = [...this.#changed].map((repository) => ({
			messages: this.of(repository).messages(),
			repository,
		}));
		this.#changed.clear();
		writeSourceControlCommitInputs(this.#storage, this.#workspaceId, inputs);
	}

	/** Lets go of what the inputs' editors left with them, such as their undo histories. */
	release(): void {
		for (const input of this.#inputs.values()) input.release();
	}

	#onChange(repository: string): void {
		this.#changed.add(repository);
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = setTimeout(() => this.save(), SAVE_DELAY_MS);
	}
}
