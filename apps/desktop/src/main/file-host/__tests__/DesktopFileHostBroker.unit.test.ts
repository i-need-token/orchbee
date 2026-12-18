import type { MessageEvent, MessagePortMain } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import { DesktopFileHostBroker, type DesktopFileHostRuntime } from '../DesktopFileHostBroker';

const ABSOLUTE = process.platform === 'win32' ? 'C:\\work\\notes.txt' : '/work/notes.txt';

function createBroker(
	saveAs: DesktopFileHostRuntime['saveAs'] = () => Promise.resolve(null),
	openFiles: DesktopFileHostRuntime['openFiles'] = () => Promise.resolve(null),
) {
	const port = new FakeMessagePort();
	const runtime = {
		chooseDownload: vi.fn<DesktopFileHostRuntime['chooseDownload']>(() => Promise.resolve(null)),
		editsLeft: vi.fn<DesktopFileHostRuntime['editsLeft']>(),
		editsTaken: vi.fn<DesktopFileHostRuntime['editsTaken']>(),
		ended: vi.fn<DesktopFileHostRuntime['ended']>(),
		focusWindow: vi.fn<DesktopFileHostRuntime['focusWindow']>(),
		openFiles: vi.fn<DesktopFileHostRuntime['openFiles']>(openFiles),
		quitAnswered: vi.fn<DesktopFileHostRuntime['quitAnswered']>(),
		reveal: vi.fn<DesktopFileHostRuntime['reveal']>(),
		saveAs: vi.fn<DesktopFileHostRuntime['saveAs']>(saveAs),
	};
	const broker = new DesktopFileHostBroker(port.asMessagePortMain(), runtime);
	broker.start();
	return { broker, port, runtime };
}

describe('DesktopFileHostBroker', () => {
	it('shows each path the page asks for in the system’s file manager', () => {
		const { port, runtime } = createBroker();
		port.emit({ path: ABSOLUTE, type: 'desktop-file-host-reveal-requested' });
		port.emit({ path: ABSOLUTE, type: 'desktop-file-host-reveal-requested' });
		expect(runtime.reveal.mock.calls).toEqual([[ABSOLUTE], [ABSOLUTE]]);
		expect(port.close).not.toHaveBeenCalled();
	});

	it('ends the port on a relative path or a message that does not parse, revealing nothing', () => {
		for (const message of [
			{ path: 'notes.txt', type: 'desktop-file-host-reveal-requested' },
			{ path: `${ABSOLUTE}\0`, type: 'desktop-file-host-reveal-requested' },
			{ path: ABSOLUTE, type: 'desktop-file-host-reveal-requested', extra: true },
		]) {
			const { port, runtime } = createBroker();
			port.emit(message);
			port.emit({ path: ABSOLUTE, type: 'desktop-file-host-reveal-requested' });
			expect(runtime.reveal).not.toHaveBeenCalled();
			expect(port.close).toHaveBeenCalledOnce();
			expect(runtime.ended).toHaveBeenCalledOnce();
		}
	});

	it('shows one Save As dialog at a time and answers each request under its number', async () => {
		let choose = (_path: string | null): void => undefined;
		const { port, runtime } = createBroker(
			() =>
				new Promise((resolve) => {
					choose = resolve;
				}),
		);
		port.emit({ defaultPath: ABSOLUTE, saveAsId: 1, type: 'desktop-file-host-save-as-requested' });
		port.emit({ defaultPath: ABSOLUTE, saveAsId: 2, type: 'desktop-file-host-save-as-requested' });
		choose(ABSOLUTE);
		await vi.waitFor(() => expect(port.messages).toHaveLength(2));
		expect({ answers: port.messages, shown: runtime.saveAs.mock.calls }).toEqual({
			answers: [
				{ path: null, saveAsId: 2, type: 'desktop-file-host-save-as-answered' },
				{ path: ABSOLUTE, saveAsId: 1, type: 'desktop-file-host-save-as-answered' },
			],
			shown: [[ABSOLUTE]],
		});
		port.emit({
			defaultPath: 'notes.txt',
			saveAsId: 3,
			type: 'desktop-file-host-save-as-requested',
		});
		expect({
			closed: port.close.mock.calls.length,
			shown: runtime.saveAs.mock.calls.length,
		}).toEqual({ closed: 1, shown: 1 });
	});

	it('shows one dialog for opening files at a time and answers each under its number', async () => {
		const picked = [{ image: null, name: 'notes.txt', path: ABSOLUTE }];
		let choose = (_files: typeof picked | null): void => undefined;
		const { port, runtime } = createBroker(
			undefined,
			() =>
				new Promise((resolve) => {
					choose = resolve;
				}),
		);
		port.emit({ defaultPath: ABSOLUTE, openId: 1, type: 'desktop-file-host-open-requested' });
		port.emit({ openId: 2, type: 'desktop-file-host-open-requested' });
		choose(picked);
		await vi.waitFor(() => expect(port.messages).toHaveLength(2));
		expect({ answers: port.messages, shown: runtime.openFiles.mock.calls }).toEqual({
			answers: [
				{ files: null, openId: 2, type: 'desktop-file-host-open-answered' },
				{ files: picked, openId: 1, type: 'desktop-file-host-open-answered' },
			],
			shown: [[ABSOLUTE]],
		});
		port.emit({ defaultPath: 'work', openId: 3, type: 'desktop-file-host-open-requested' });
		expect({
			closed: port.close.mock.calls.length,
			shown: runtime.openFiles.mock.calls.length,
		}).toEqual({ closed: 1, shown: 1 });
	});

	it('keeps whether the page holds unsaved edits and carries the quit question until the port ends', () => {
		const { broker, port, runtime } = createBroker();
		port.emit({ type: 'desktop-file-host-unsaved-changed', unsaved: true });
		expect(broker.unsaved).toBe(true);
		expect(broker.askQuit(1, [])).toBe(true);
		port.emit({ proceed: false, quitId: 1, type: 'desktop-file-host-quit-answered' });
		expect({ answers: runtime.quitAnswered.mock.calls, asked: port.messages }).toEqual({
			answers: [[1, false]],
			asked: [{ pages: [], quitId: 1, type: 'desktop-file-host-quit-requested' }],
		});
		port.emitClose();
		expect({ asked: broker.askQuit(2, []), ended: runtime.ended.mock.calls.length }).toEqual({
			asked: false,
			ended: 1,
		});
		expect(broker.unsaved).toBe(false);
	});

	it('asks the page before a reload only while it holds unsaved edits, and an ended port keeps it', async () => {
		const { broker, port } = createBroker();
		expect(await broker.askReload()).toBe(true);
		expect(port.messages).toEqual([]);

		port.emit({ type: 'desktop-file-host-unsaved-changed', unsaved: true });
		const refused = broker.askReload();
		const ended = broker.askReload();
		port.emit({ proceed: false, reloadId: 1, type: 'desktop-file-host-reload-answered' });
		expect(await refused).toBe(false);
		port.emitClose();
		expect(await ended).toBe(false);
	});

	it('carries the edits one document leaves to the next, until it says it took them', () => {
		const { port, runtime } = createBroker();
		port.emit({ edits: '[]', type: 'desktop-file-host-edits-left' });
		expect(runtime.editsLeft.mock.calls).toEqual([['[]']]);

		const next = createBroker();
		next.broker.returnEdits('[]');
		expect(next.port.messages).toEqual([{ edits: '[]', type: 'desktop-file-host-edits-returned' }]);
		expect(next.runtime.editsTaken).not.toHaveBeenCalled();
		next.port.emit({ type: 'desktop-file-host-edits-taken' });
		expect(next.runtime.editsTaken).toHaveBeenCalledOnce();
	});
});

class FakeMessagePort {
	readonly #closeListeners = new Set<() => void>();
	readonly close = vi.fn<() => void>();
	readonly messages: unknown[] = [];
	readonly #messageListeners = new Set<(event: MessageEvent) => void>();

	asMessagePortMain(): MessagePortMain {
		return this as unknown as MessagePortMain;
	}

	emit(data: unknown): void {
		for (const listener of this.#messageListeners) {
			listener({ data, ports: [] } as unknown as MessageEvent);
		}
	}

	emitClose(): void {
		for (const listener of this.#closeListeners) listener();
	}

	off(event: string, listener: (...arguments_: never[]) => void): void {
		if (event === 'message') {
			this.#messageListeners.delete(listener as unknown as (event: MessageEvent) => void);
		} else if (event === 'close') {
			this.#closeListeners.delete(listener as unknown as () => void);
		}
	}

	on(event: string, listener: (...arguments_: never[]) => void): void {
		if (event === 'message') {
			this.#messageListeners.add(listener as unknown as (event: MessageEvent) => void);
		} else if (event === 'close') {
			this.#closeListeners.add(listener as unknown as () => void);
		}
	}

	postMessage(message: unknown): void {
		this.messages.push(message);
	}

	start(): void {}
}
