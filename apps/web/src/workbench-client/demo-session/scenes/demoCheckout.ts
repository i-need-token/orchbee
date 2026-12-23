import type { DemoWorldRepository } from '../session';

/** One repository of the simulated machine as its last commit has it. */
export interface DemoRepositorySeed {
	readonly commits: readonly { readonly hash: string; readonly subject: string }[];
	/** Every file by its path inside the checkout. */
	readonly files: ReadonlyMap<string, string>;
}

/** A change an Agent makes to one file: `find` becomes `replace`; an empty `find` writes a new file. */
export interface DemoEdit {
	readonly find: string;
	/**
	 * How many lines `replace` has in full when it keeps only its start, as the demo does for a long
	 * file nobody reads past its first screen.
	 */
	readonly lines?: number | undefined;
	readonly path: string;
	readonly replace: string;
}

/** A checkout of `seed` on `branch`, with nothing changed yet. */
export function demoCheckout(
	seed: DemoRepositorySeed & Pick<DemoWorldRepository, 'history'>,
	branch: string,
	divergence: { readonly ahead: number; readonly behind: number },
): DemoWorldRepository {
	return {
		ahead: divergence.ahead,
		behind: divergence.behind,
		branch,
		changed: new Map(),
		commits: seed.commits,
		commonDirectory: null,
		files: seed.files,
		history: seed.history,
	};
}
