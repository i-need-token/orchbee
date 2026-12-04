import { DESKTOP_HELD_EDITS_MAXIMUM_LENGTH } from '@orchbee/desktop-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import type { DesktopHeldEdit } from '../../../file-session';
import { DesktopFileHostClient } from '../DesktopFileHostClient';

function createClient() {
	const messages: unknown[] = [];
	const listeners = new Set<(event: { readonly data: unknown }) => void>();
	const port = {
		addEventListener: (_type: string, listener: (event: { readonly data: unknown }) => void) =>
			listeners.add(listener),
		close: vi.fn<() => void>(),
		postMessage: (message: unknown) => messages.push(message),
		start: () => undefined,
	};
	const client = new DesktopFileHostClient(port as unknown as MessagePort, 'windows', () =>
		Promise.resolve(null),
	);
	const { edits, quit } = client.port;
	return {
		client,
		edits,
		emit: (data: unknown) => {
			for (const listener of listeners) listener({ data });
		},
		messages,
		quit,
	};
}

/** A held edit of a Workspace's file on a machine, as its File Bar gives it. */
function held(edit: string, workspaceId: string, machine = 'local'): DesktopHeldEdit {
	return {
		edit,
		machine,
		name: `${edit}.txt`,
		workspaceId,
		workspaceName: workspaceId.toUpperCase(),
	};
}

const REQUESTED = { reloadId: 1, type: 'desktop-file-host-reload-requested' };
const answered = (proceed: boolean) => ({
	proceed,
	reloadId: 1,
	type: 'desktop-file-host-reload-answered',
});

describe('DesktopFileHostClient', () => {
	it('keeps each Workspace’s edits from the File Bar that goes to the one that shows it next, over a reload too', () => {
		const first = createClient();
		const heard = vi.fn<() => void>();
		first.edits.subscribe(heard);
		const withdraw = first.edits.hold(() => [held('one', 'a'), held('two', 'b')]);
		expect(first.edits.waiting()).toEqual([]);
		withdraw();
		expect(heard).toHaveBeenCalledOnce();
		expect(first.edits.take('a', 'local')).toEqual(['one']);
		expect(first.edits.waiting()).toEqual([
			{ machine: 'local', workspaceId: 'b', workspaceName: 'B' },
		]);

		first.edits.hold(() => [held('one again', 'a')]);
		first.client.leaveEdits();
		const left = first.messages.at(-1);
		expect(left).toEqual({
			edits: expect.any(String),
			type: 'desktop-file-host-edits-left',
		});

		const next = createClient();
		next.emit({
			edits: (left as { readonly edits: string }).edits,
			type: 'desktop-file-host-edits-returned',
		});
		expect(next.messages).toEqual([{ type: 'desktop-file-host-edits-taken' }]);
		expect([next.edits.take('a', 'local'), next.edits.take('b', 'local')]).toEqual([
			['one again'],
			['two'],
		]);
		// What its File Bars took and hold no more is not left again.
		next.client.leaveEdits();
		expect(next.messages.at(-1)).toEqual({ edits: null, type: 'desktop-file-host-edits-left' });
	});

	it('keeps the edits of a Workspace’s files on one machine from its files on another, over a reload too', () => {
		const machine = '00112233445566778899aabbccddeeff';
		const first = createClient();
		first.edits.hold(() => [held('there', 'a', machine)])();
		expect(first.edits.waiting()).toEqual([{ machine, workspaceId: 'a', workspaceName: 'A' }]);
		expect(first.edits.take('a', 'local')).toEqual([]);

		first.client.leaveEdits();
		const next = createClient();
		next.emit({
			edits: (first.messages.at(-1) as { readonly edits: string }).edits,
			type: 'desktop-file-host-edits-returned',
		});
		expect(next.edits.take('a', 'local')).toEqual([]);
		expect(next.edits.take('a', machine)).toEqual(['there']);
	});

	it('asks about what a quit leaves, and answers under the quit’s number', async () => {
		const { emit, messages, quit } = createClient();
		const ask = vi.fn<() => Promise<boolean>>(() => Promise.resolve(true));
		quit.answer(ask);
		emit({ quitId: 1, type: 'desktop-file-host-quit-requested' });
		await vi.waitFor(() =>
			expect(messages.at(-1)).toEqual({
				proceed: true,
				quitId: 1,
				type: 'desktop-file-host-quit-answered',
			}),
		);
		expect(ask).toHaveBeenCalledOnce();
	});

	it('holds a reload back while the edits outgrow what Main keeps, and leaves those that fit', async () => {
		const { client, edits, emit, messages, quit } = createClient();
		let shown = [held('small', 'a')];
		edits.hold(() => shown);
		emit(REQUESTED);
		expect(messages.at(-1)).toEqual(answered(true));

		shown = [held('x'.repeat(DESKTOP_HELD_EDITS_MAXIMUM_LENGTH), 'a'), ...shown];
		emit(REQUESTED);
		expect(messages.at(-1)).toEqual(answered(false));
		expect(client.heldBack.getSnapshot()).toBe(true);
		const ask = vi.fn<() => Promise<boolean>>(() => Promise.resolve(false));
		quit.answer(ask);
		expect(await client.askToReload()).toBe(false);
		expect(ask).toHaveBeenCalledOnce();
		client.leaveEdits();
		expect(messages.at(-1)).toMatchObject({
			edits: expect.stringContaining('small'),
		});

		shown = [];
		emit(REQUESTED);
		expect(messages.at(-1)).toEqual(answered(true));
		expect(client.heldBack.getSnapshot()).toBe(false);
	});

	it('refuses a reload while a question about unsaved edits shows', async () => {
		const { client, emit, messages, quit } = createClient();
		let decide = (_proceed: boolean): void => undefined;
		quit.answer(
			() =>
				new Promise((resolve) => {
					decide = resolve;
				}),
		);
		const asked = client.askToLeave();
		emit(REQUESTED);
		expect(messages.at(-1)).toEqual(answered(false));
		decide(false);
		expect(await asked).toBe(false);
		emit(REQUESTED);
		expect(messages.at(-1)).toEqual(answered(true));
	});
});
