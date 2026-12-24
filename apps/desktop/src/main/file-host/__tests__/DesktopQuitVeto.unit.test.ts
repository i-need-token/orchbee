import { describe, expect, it, vi } from 'vitest';

import { DesktopQuitVeto, type DesktopQuitVetoHost } from '../DesktopQuitVeto';

/**
 * A window without web pages whose document holds unsaved edits, or none, and whose page can always
 * be asked.
 */
function createVeto(unsaved = true) {
	const host = {
		ask: vi.fn<DesktopQuitVetoHost['ask']>(() => true),
		closeWindow: vi.fn<DesktopQuitVetoHost['closeWindow']>(),
		keepPages: vi.fn<DesktopQuitVetoHost['keepPages']>(),
		leavePages: vi.fn<DesktopQuitVetoHost['leavePages']>(() => Promise.resolve([])),
		quit: vi.fn<DesktopQuitVetoHost['quit']>(),
		runsPages: vi.fn<DesktopQuitVetoHost['runsPages']>(() => false),
		showWindow: vi.fn<DesktopQuitVetoHost['showWindow']>(),
		unsaved: vi.fn<DesktopQuitVetoHost['unsaved']>(() => unsaved),
	};
	return { host, veto: new DesktopQuitVeto(host) };
}

/** The quits the page was asked about, in order. */
function askedQuits({ ask }: ReturnType<typeof createVeto>['host']): number[] {
	return ask.mock.calls.map(([quitId]) => quitId);
}

describe('DesktopQuitVeto', () => {
	it('lets a quit and a close through unasked while nothing is unsaved', () => {
		const { host, veto } = createVeto(false);
		expect([veto.holdQuit(), veto.holdClose()]).toEqual([false, false]);
		expect(host.ask).not.toHaveBeenCalled();
	});

	it('asks once for a quit that a second quit or a close joins, and quits once when let', () => {
		const { host, veto } = createVeto();
		expect([veto.holdQuit(), veto.holdQuit(), veto.holdClose()]).toEqual([true, true, true]);
		expect({ asked: askedQuits(host), shown: host.showWindow.mock.calls.length }).toEqual({
			asked: [1],
			shown: 1,
		});
		veto.answered(1, true);
		// The quit that follows and the window's close as Desktop quits pass unasked.
		expect([veto.holdQuit(), veto.holdClose()]).toEqual([false, false]);
		expect({
			closed: host.closeWindow.mock.calls.length,
			quits: host.quit.mock.calls.length,
		}).toEqual({ closed: 0, quits: 1 });
	});

	it('keeps running on Cancel, ignores a stale answer and asks again at the next quit', () => {
		const { host, veto } = createVeto();
		veto.holdQuit();
		veto.answered(1, false);
		veto.answered(1, true);
		expect(host.quit).not.toHaveBeenCalled();
		expect(veto.holdQuit()).toBe(true);
		expect(askedQuits(host)).toEqual([1, 2]);
	});

	it('closes the window once for a close that was let, and quits when a quit joined it', () => {
		const closing = createVeto();
		closing.veto.holdClose();
		closing.veto.answered(1, true);
		expect(closing.host.closeWindow).toHaveBeenCalledOnce();
		// That close passes once; a close after it asks again.
		expect([closing.veto.holdClose(), closing.veto.holdClose()]).toEqual([false, true]);
		// A let close that the background lifecycle turned into a hide passes no later close.
		const hiding = createVeto();
		hiding.veto.holdClose();
		hiding.veto.answered(1, true);
		hiding.veto.closeSettled();
		expect(hiding.veto.holdClose()).toBe(true);
		const quitting = createVeto();
		quitting.veto.holdClose();
		quitting.veto.holdQuit();
		quitting.veto.answered(1, true);
		expect({
			closed: quitting.host.closeWindow.mock.calls.length,
			quits: quitting.host.quit.mock.calls.length,
		}).toEqual({ closed: 0, quits: 1 });
	});

	it('lets a quit go ahead when the window closes or the page is lost while it asks, and drops a close', () => {
		const quitting = createVeto();
		quitting.veto.holdQuit();
		quitting.veto.documentLost();
		quitting.veto.closeSettled();
		expect(quitting.host.quit).toHaveBeenCalledOnce();
		expect(quitting.veto.holdQuit()).toBe(false);
		const closing = createVeto();
		closing.veto.holdClose();
		closing.veto.documentLost();
		expect({
			closed: closing.host.closeWindow.mock.calls.length,
			quits: closing.host.quit.mock.calls.length,
		}).toEqual({ closed: 0, quits: 0 });
		expect(closing.veto.holdClose()).toBe(true);
		expect(askedQuits(closing.host)).toEqual([1, 2]);
	});

	it('asks once before what Main does that ends in a quit, whose quit then passes until Desktop stays', async () => {
		const { host, veto } = createVeto();
		const leave = veto.askToLeave();
		veto.answered(1, true);
		expect(await leave).toBe(true);
		// Nothing quits by itself: what asked goes on, and its quit or close passes unasked.
		expect([veto.holdQuit(), veto.holdClose(), host.quit.mock.calls.length]).toEqual([
			false,
			false,
			0,
		]);
		// It failed, so Desktop stays with its unsaved edits, and the next quit asks about them.
		veto.stay();
		expect([veto.holdQuit(), askedQuits(host)]).toEqual([true, [1, 2]]);
	});

	it('asks again at the quit about edits made after a leave saved them all', async () => {
		const { host, veto } = createVeto();
		const leave = veto.askToLeave();
		host.unsaved.mockReturnValue(false);
		veto.answered(1, true);
		expect(await leave).toBe(true);
		host.unsaved.mockReturnValue(true);
		expect(veto.holdQuit()).toBe(true);
	});

	it('drops a leave the person cancels, and one whose page ends before it answers', async () => {
		const { host, veto } = createVeto();
		const cancelled = veto.askToLeave();
		veto.answered(1, false);
		const lost = veto.askToLeave();
		veto.documentLost();
		expect([await cancelled, await lost, host.quit.mock.calls.length]).toEqual([false, false, 0]);
		expect(veto.holdQuit()).toBe(true);
	});

	it('asks nothing for a leave nobody asked for, which an edit, a page that asks or a waiting question holds', async () => {
		const { host, veto } = createVeto();
		expect(await veto.leaveUnasked()).toBe(false);
		host.unsaved.mockReturnValue(false);
		host.runsPages.mockReturnValue(true);
		host.leavePages.mockResolvedValue(['content-1']);
		expect(await veto.leaveUnasked()).toBe(false);
		// The pages that left load again, and the window stays where it is.
		expect(host.keepPages).toHaveBeenCalledOnce();
		expect([host.ask.mock.calls.length, host.showWindow.mock.calls.length]).toEqual([0, 0]);
		// A quit the person asks for meanwhile is asked about as ever.
		const leave = veto.leaveUnasked();
		expect([veto.holdQuit(), await veto.leaveUnasked()]).toEqual([true, false]);
		await vi.waitFor(() => expect(host.ask).toHaveBeenCalledOnce());
		veto.answered(host.ask.mock.lastCall?.[0] ?? 0, false);
		expect(await leave).toBe(false);
		host.leavePages.mockResolvedValue([]);
		expect(await veto.leaveUnasked()).toBe(true);
	});

	it('gives way to the end of the session, even while it asks', () => {
		const { host, veto } = createVeto();
		veto.holdQuit();
		veto.giveWay();
		veto.answered(1, false);
		expect([veto.holdQuit(), veto.holdClose()]).toEqual([false, false]);
		expect(host.ask).toHaveBeenCalledOnce();
		expect(host.quit).not.toHaveBeenCalled();
	});
});
