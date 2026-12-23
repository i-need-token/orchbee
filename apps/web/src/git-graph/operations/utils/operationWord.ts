import type { GitRepositorySummary } from '../../../file-session';

/** An operation of Git's that can stop half-way. */
export type StoppingOperation = Exclude<GitRepositorySummary['operation'], 'none'>;

/** What an operation is called in messages, which tell the four of them apart. */
export type OperationWord = 'merge' | 'pick' | 'rebase' | 'revert';

export function operationWord(operation: StoppingOperation): OperationWord {
	return operation === 'cherry-pick' ? 'pick' : operation;
}
