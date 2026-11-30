import type { MessageEvent, MessagePortMain } from 'electron';
import { describe, expect, it, vi } from 'vitest';

import { DesktopFileHostBroker, type DesktopFileHostRuntime } from '../DesktopFileHostBroker';

const ABSOLUTE = process.platform === 'win32' ? 'C:\\work\\notes.txt' : '/work/notes.txt';

function createBroker() {
	const port = new FakeMessagePort();
	const runtime = {
		ended: vi.fn<DesktopFileHostRuntime['ended']>(),
		quitAnswered: vi.fn<DesktopFileHostRuntime['quitAnswered']>(),
		reveal: vi.fn<DesktopFileHostRuntime['reveal']>(),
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

	it('keeps whether the page holds unsaved edits and carries the quit question until the port ends', () => {
		const { broker, port, runtime } = createBroker();
		port.emit({ type: 'desktop-file-host-unsaved-changed', unsaved: true });
		expect(broker.unsaved).toBe(true);
		expect(broker.askQuit(1)).toBe(true);
		port.emit({ proceed: false, quitId: 1, type: 'desktop-file-host-quit-answered' });
		expect({ answers: runtime.quitAnswered.mock.calls, asked: port.messages }).toEqual({
			answers: [[1, false]],
			asked: [{ quitId: 1, type: 'desktop-file-host-quit-requested' }],
		});
		port.emitClose();
		expect({ asked: broker.askQuit(2), ended: runtime.ended.mock.calls.length }).toEqual({
			asked: false,
			ended: 1,
		});
		expect(broker.unsaved).toBe(false);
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
