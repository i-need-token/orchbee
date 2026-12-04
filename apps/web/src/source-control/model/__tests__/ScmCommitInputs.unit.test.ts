import { describe, expect, it, vi } from 'vitest';

import type { FileRecordStorage } from '../../../file-session';
import { ScmCommitInputs } from '../ScmCommitInputs';

const WORKSPACE = '0'.repeat(32);
const REPOSITORY = '/w';

function memoryStorage(): FileRecordStorage & { readonly values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		getItem: (key) => values.get(key) ?? null,
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => {
			values.set(key, value);
		},
		values,
	};
}

/** A commit of what was typed, as the input sees it: the message goes and the next one starts. */
function commit(inputs: ScmCommitInputs, message: string): void {
	const input = inputs.of(REPOSITORY);
	input.type(message);
	input.restart();
}

describe('ScmCommitInputs', () => {
	it('starts another run with the draft and the messages before it', () => {
		const storage = memoryStorage();
		const inputs = new ScmCommitInputs(storage, WORKSPACE);
		commit(inputs, 'first');
		commit(inputs, 'second');
		inputs.of(REPOSITORY).type('draft');
		inputs.save();

		const input = new ScmCommitInputs(storage, WORKSPACE).of(REPOSITORY);
		expect(input.value).toBe('draft');
		input.showPrevious();
		expect(input.value).toBe('second');
		input.showPrevious();
		expect(input.value).toBe('first');
	});

	it('keeps the draft while an earlier message shows', () => {
		const storage = memoryStorage();
		const inputs = new ScmCommitInputs(storage, WORKSPACE);
		commit(inputs, 'first');
		inputs.of(REPOSITORY).type('draft');
		inputs.of(REPOSITORY).showPrevious();
		inputs.save();

		expect(new ScmCommitInputs(storage, WORKSPACE).of(REPOSITORY).value).toBe('draft');
	});

	it('keeps what changed once its changes rest, and nothing before any', () => {
		vi.useFakeTimers();
		try {
			const storage = memoryStorage();
			const inputs = new ScmCommitInputs(storage, WORKSPACE);
			inputs.of(REPOSITORY).follow({ message: 'template', template: 'template' });
			vi.advanceTimersByTime(10_000);
			expect(storage.values.size).toBe(0);

			inputs.of(REPOSITORY).type('draft');
			vi.advanceTimersByTime(10_000);
			expect(new ScmCommitInputs(storage, WORKSPACE).of(REPOSITORY).value).toBe('draft');
		} finally {
			vi.useRealTimers();
		}
	});

	it('stays bounded, keeping the newest messages and the draft', () => {
		const storage = memoryStorage();
		const inputs = new ScmCommitInputs(storage, WORKSPACE);
		for (let index = 0; index < 100; index += 1) commit(inputs, `${index} ${'x'.repeat(10_000)}`);
		inputs.of(REPOSITORY).type('draft');
		inputs.save();

		const stored = [...storage.values.values()].reduce((sum, value) => sum + value.length, 0);
		expect(stored).toBeLessThan(1024 * 1024);
		const input = new ScmCommitInputs(storage, WORKSPACE).of(REPOSITORY);
		expect(input.value).toBe('draft');
		input.showPrevious();
		expect(input.value).toMatch(/^99 /u);
	});

	it('works for the run where the record is unreadable or cannot be written', () => {
		const inputs = new ScmCommitInputs(
			{
				getItem: () => '{"workspaces":[{"unknown":true}]}',
				scopeOf: () => ({ machine: 'local', session: 'default' }),
				setItem: () => {
					throw new Error('quota');
				},
			},
			WORKSPACE,
		);
		inputs.of(REPOSITORY).type('draft');
		inputs.save();
		expect(inputs.of(REPOSITORY).value).toBe('draft');
	});
});
