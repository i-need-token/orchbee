import { createOrchbeeIntl } from '@orchbee/i18n';
import { describe, expect, it, vi } from 'vitest';

import { MemoryFileSessionPort, type GitPrompt } from '../../../file-session';
import type { SourceControlQuickInput } from '../../types/source-control-ports';
import { ScmPromptPresenter } from '../ScmPromptPresenter';

/** What the window's quick input shows for one request. */
interface Shown {
	readonly ignoreFocusOut?: boolean | undefined;
	readonly kind: 'input' | 'pick';
	readonly password?: boolean | undefined;
	readonly placeholder?: string | undefined;
	readonly prompt?: string | undefined;
	/** A pick's rows: its separators' labels and its items' labels. */
	readonly rows?: readonly (string | undefined)[] | undefined;
	readonly title?: string | undefined;
}

interface Open {
	readonly shown: Shown;
	/** Ends the request: with an item's id or the field's value, or null as cancelled. */
	readonly settle: (answer: string | null) => void;
}

const CANCELLED = { kind: 'cancelled' } as const;

type Outcome<Value> = { readonly kind: 'accepted'; readonly value: Value } | typeof CANCELLED;

/**
 * The Workbench's quick input as Source Control sees it: one request at a time, which a new
 * request, an abort or Escape ends as cancelled, and a blur too unless it asked to survive one.
 */
function windowQuickInput() {
	let open: Open | null = null;
	function show<Value>(
		shown: Shown,
		signal: AbortSignal | undefined,
		outcome: (answer: string | null) => Outcome<Value>,
	): Promise<Outcome<Value>> {
		open?.settle(null);
		if (signal?.aborted === true) return Promise.resolve(outcome(null));
		return new Promise((resolve) => {
			const onAbort = (): void => request.settle(null);
			const request: Open = {
				settle: (answer) => {
					if (open !== request) return;
					open = null;
					signal?.removeEventListener('abort', onAbort);
					resolve(outcome(answer));
				},
				shown,
			};
			signal?.addEventListener('abort', onAbort, { once: true });
			open = request;
		});
	}
	const quickInput: SourceControlQuickInput = {
		input: ({ signal, ...field }) =>
			show({ ...field, kind: 'input' }, signal, (answer) =>
				answer === null ? CANCELLED : { kind: 'accepted', value: answer },
			),
		pick: ({ entries, signal, ...frame }) =>
			show(
				{ ...frame, kind: 'pick', rows: entries.map((entry) => entry.label) },
				signal,
				(answer) => {
					const entry = entries.find((each) => each.kind === 'item' && each.id === answer);
					return entry?.kind === 'item' ? { kind: 'accepted', value: entry.value } : CANCELLED;
				},
			),
		pickMany: () => Promise.resolve(CANCELLED),
	};
	return {
		blur: () => {
			if (open?.shown.ignoreFocusOut !== true) open?.settle(null);
		},
		/** Enter: accepts a pick's item by id, or what the field holds. */
		enter: (answer: string) => open?.settle(answer),
		escape: () => open?.settle(null),
		quickInput,
		shown: (): Shown | null => open?.shown ?? null,
	};
}

function prompt(id: string, kind: GitPrompt['kind'], text: string): GitPrompt {
	return { id, kind, path: null, repository: '/w', text };
}

/** One window over these Workspaces' sessions, presenting the prompts of those it follows. */
function windowOver(...workspaces: readonly string[]) {
	const port = new MemoryFileSessionPort();
	const sessions = workspaces.map((workspace) => {
		port.makeDirectory(`/${workspace}`);
		port.setRoot(workspace, `/${workspace}`);
		return port.open(workspace);
	});
	const quick = windowQuickInput();
	const intl = createOrchbeeIntl('en-US');
	const presenter = new ScmPromptPresenter({ intl: () => intl, quickInput: quick.quickInput });
	const follow = (index: number): (() => void) => {
		const session = sessions[index];
		if (session === undefined) throw new Error(`No Workspace ${String(index)}`);
		return presenter.follow(session.git);
	};
	const answers = () =>
		port.git
			.answers()
			.map(({ answer, promptId, workspaceId }) => ({ answer, promptId, workspaceId }));
	return { answers, follow, port, quick };
}

describe('a replaced prompt', () => {
	it('ends unanswered when Git closes it, and the next one takes its place', async () => {
		const { answers, follow, port, quick } = windowOver('a');
		follow(0);
		port.git.prompt('a', prompt('user', 'username', "Username for 'https://example.invalid': "));
		await vi.waitFor(() =>
			expect(quick.shown()).toMatchObject({ password: false, placeholder: 'Username' }),
		);

		port.git.closePrompt('a', 'user');
		expect(quick.shown()).toBeNull();
		port.git.prompt('a', prompt('pass', 'password', "Password for 'https://me@example.invalid': "));
		await vi.waitFor(() =>
			expect(quick.shown()).toEqual({
				ignoreFocusOut: true,
				kind: 'input',
				password: true,
				placeholder: 'Password',
				prompt: 'Git: https://me@example.invalid',
			}),
		);
		quick.enter('s3cret');

		await vi.waitFor(() =>
			expect(answers()).toEqual([
				{ answer: { kind: 'value', value: 's3cret' }, promptId: 'pass', workspaceId: 'a' },
			]),
		);
	});

	it('answers empty once when another request takes the quick input, as Escape does', async () => {
		const { answers, follow, port, quick } = windowOver('a');
		follow(0);
		port.git.prompt('a', prompt('key', 'passphrase', "Enter passphrase for key '/k/id_ed25519': "));
		await vi.waitFor(() =>
			expect(quick.shown()).toMatchObject({
				password: true,
				placeholder: 'Passphrase',
				prompt: 'SSH Key: /k/id_ed25519',
			}),
		);

		void quick.quickInput.pick({ entries: [], title: 'Go to File' });

		await vi.waitFor(() =>
			expect(answers()).toEqual([
				{ answer: { kind: 'value', value: '' }, promptId: 'key', workspaceId: 'a' },
			]),
		);
		expect(quick.shown()?.title).toBe('Go to File');
	});
});

describe('a Workspace switch', () => {
	it('closes the left Workspace’s prompt unanswered and asks only the shown one’s', async () => {
		const { answers, follow, port, quick } = windowOver('a', 'b');
		const leave = follow(0);
		port.git.prompt('a', prompt('a1', 'password', "Password for 'https://a.invalid': "));
		await vi.waitFor(() => expect(quick.shown()?.prompt).toBe('Git: https://a.invalid'));

		leave();
		expect(quick.shown()).toBeNull();
		follow(1);
		port.git.prompt('a', prompt('a2', 'password', "Password for 'https://a.invalid': "));
		port.git.prompt('b', prompt('b1', 'password', "Password for 'https://b.invalid': "));
		await vi.waitFor(() => expect(quick.shown()?.prompt).toBe('Git: https://b.invalid'));
		quick.enter('b-secret');

		await vi.waitFor(() => expect(answers()).toHaveLength(1));
		expect(answers()).toEqual([
			{ answer: { kind: 'value', value: 'b-secret' }, promptId: 'b1', workspaceId: 'b' },
		]);
	});

	it('asks for a kept Workspace beside the shown one’s, one question at a time', async () => {
		const { answers, follow, port, quick } = windowOver('a', 'b');
		const kept = follow(0);
		follow(1);
		port.git.prompt('a', prompt('p', 'password', "Password for 'https://a.invalid': "));
		port.git.prompt('b', prompt('p', 'password', "Password for 'https://b.invalid': "));
		await vi.waitFor(() => expect(quick.shown()?.prompt).toBe('Git: https://a.invalid'));
		quick.enter('a-secret');
		await vi.waitFor(() => expect(quick.shown()?.prompt).toBe('Git: https://b.invalid'));
		quick.enter('b-secret');
		await vi.waitFor(() => expect(answers()).toHaveLength(2));
		expect(answers()).toEqual([
			{ answer: { kind: 'value', value: 'a-secret' }, promptId: 'p', workspaceId: 'a' },
			{ answer: { kind: 'value', value: 'b-secret' }, promptId: 'p', workspaceId: 'b' },
		]);

		kept();
		port.git.prompt('a', prompt('q', 'password', "Password for 'https://a.invalid': "));
		port.git.prompt('b', prompt('q', 'password', "Password for 'https://b.invalid': "));
		await vi.waitFor(() => expect(quick.shown()?.prompt).toBe('Git: https://b.invalid'));
	});
});

describe('a hidden window', () => {
	it('keeps each prompt through the blur, declining the host key on Escape and leaving the editor to its tab', async () => {
		const { answers, follow, port, quick } = windowOver('a');
		follow(0);
		port.git.prompt('a', prompt('message', 'editor', '/w/.git/COMMIT_EDITMSG'));
		port.git.prompt(
			'a',
			prompt(
				'host',
				'host-key',
				"The authenticity of host 'git.example.invalid (192.0.2.1)' can't be established.\n" +
					'ED25519 key fingerprint is SHA256:abc123.\n' +
					'Are you sure you want to continue connecting (yes/no/[fingerprint])? ',
			),
		);
		port.git.prompt('a', prompt('pass', 'password', "git@git.example.invalid's password: "));
		await vi.waitFor(() =>
			expect(quick.shown()).toEqual({
				ignoreFocusOut: true,
				kind: 'pick',
				placeholder: 'Are you sure you want to continue connecting?',
				rows: ['“git.example.invalid” has fingerprint “SHA256:abc123”', 'yes', 'no'],
				title: '“git.example.invalid” has fingerprint “SHA256:abc123”',
			}),
		);

		quick.blur();
		quick.escape();
		await vi.waitFor(() =>
			expect(quick.shown()).toMatchObject({
				password: true,
				placeholder: "git@git.example.invalid's password:",
				prompt: undefined,
			}),
		);
		quick.blur();
		quick.enter('s3cret');

		await vi.waitFor(() =>
			expect(answers()).toEqual([
				{ answer: { kind: 'cancelled' }, promptId: 'host', workspaceId: 'a' },
				{ answer: { kind: 'value', value: 's3cret' }, promptId: 'pass', workspaceId: 'a' },
			]),
		);
	});
});
