import { DESKTOP_HELD_EDITS_MAXIMUM_LENGTH } from '@orchbee/desktop-client-protocol';
import { describe, expect, it, vi } from 'vitest';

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
	const { edits, quit } = client.portFor(null);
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
		const withdraw = first.edits.hold(() => [
			{ edit: 'one', workspaceId: 'a' },
			{ edit: 'two', workspaceId: 'b' },
		]);
		expect(first.edits.has('a')).toBe(false);
		withdraw();
		expect(heard).toHaveBeenCalledOnce();
		expect(first.edits.take('a')).toEqual(['one']);
		expect(first.edits.has('a')).toBe(false);

		first.edits.hold(() => [{ edit: 'one again', workspaceId: 'a' }]);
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
		expect([next.edits.take('a'), next.edits.take('b')]).toEqual([['one again'], ['two']]);
		// What its File Bars took and hold no more is not left again.
		next.client.leaveEdits();
		expect(next.messages.at(-1)).toEqual({ edits: null, type: 'desktop-file-host-edits-left' });
	});

	it('keeps one machine’s edits from the Workspace another machine names alike, over a reload too', () => {
		const first = createClient();
		first.client.portFor('machine').edits.hold(() => [{ edit: 'theirs', workspaceId: 'a' }])();
		expect(first.edits.has('a')).toBe(false);
		expect(first.edits.take('a')).toEqual([]);

		first.client.leaveEdits();
		const next = createClient();
		next.emit({
			edits: (first.messages.at(-1) as { readonly edits: string }).edits,
			type: 'desktop-file-host-edits-returned',
		});
		expect(next.edits.take('a')).toEqual([]);
		expect(next.client.portFor('machine').edits.take('a')).toEqual(['theirs']);
	});

	it('holds a reload back while the edits outgrow what Main keeps, and leaves those that fit', async () => {
		const { client, edits, emit, messages, quit } = createClient();
		let held = [{ edit: 'small', workspaceId: 'a' }];
		edits.hold(() => held);
		emit(REQUESTED);
		expect(messages.at(-1)).toEqual(answered(true));

		held = [{ edit: 'x'.repeat(DESKTOP_HELD_EDITS_MAXIMUM_LENGTH), workspaceId: 'a' }, ...held];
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

		held = [];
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
