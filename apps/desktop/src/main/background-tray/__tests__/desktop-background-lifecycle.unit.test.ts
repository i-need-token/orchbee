import { describe, expect, it } from 'vitest';

import {
	DesktopBackgroundStatusMainMessageSchema,
	type DesktopBackgroundStatusSummary,
} from '@orchbee/desktop-client-protocol';

import {
	countDesktopQuitAll,
	createDesktopBackgroundState,
	projectDesktopTray,
	transitionDesktopBackground,
	type DesktopBackgroundEvent,
	type DesktopBackgroundState,
	type DesktopBackgroundSwitcher,
} from '../desktop-background-lifecycle';

function summary(
	runningTerminals: number,
	agents: Partial<DesktopBackgroundStatusSummary> = {},
): DesktopBackgroundStatusSummary {
	return {
		attentionAgents: [],
		hasUnseenCompletion: false,
		workingAgents: 0,
		...agents,
		runningTerminals,
	};
}

function agent(
	state: 'blocked' | 'error',
): DesktopBackgroundStatusSummary['attentionAgents'][number] {
	const message = DesktopBackgroundStatusMainMessageSchema.parse({
		target: { binding: '1:epoch:terminal', presentationId: state },
		type: 'desktop-background-agent-selected',
	});
	if (message.type !== 'desktop-background-agent-selected') throw new Error('Missing Agent target');
	return { name: 'Codex', state, target: message.target };
}

function run(
	state: DesktopBackgroundState,
	events: readonly DesktopBackgroundEvent[],
): DesktopBackgroundState {
	return events.reduce(
		(current, event) => transitionDesktopBackground(current, event).state,
		state,
	);
}

/** A shown window whose page reports `terminals` running terminals, under the Windows release. */
function shown(terminals: number): DesktopBackgroundState {
	return run(createDesktopBackgroundState(true, 'quit'), [
		{ kind: 'window-shown' },
		{ kind: 'summary-changed', summary: summary(terminals) },
	]);
}

const close: DesktopBackgroundEvent = { kind: 'close-requested' };

/** Two Sessions run, the window's and one in the background with `terminals` running terminals. */
function background(terminals: number): DesktopBackgroundSwitcher {
	return { backgroundTerminals: terminals, backgroundWorkingAgents: 0, label: null, running: 2 };
}

describe('Desktop background lifecycle', () => {
	it('hides the window on close while terminals run, and lets the close proceed without them', () => {
		const hidden = transitionDesktopBackground(shown(2), close);
		expect(hidden.commands).toContainEqual({ kind: 'hide-window' });
		expect(hidden.state.window).toBe('hidden');
		expect(projectDesktopTray(hidden.state)).not.toBeNull();

		const closed = transitionDesktopBackground(shown(0), close);
		expect(closed.commands).toEqual([]);
		expect(closed.state.window).toBe('shown');
	});

	it('never intercepts a close once quitting, restarting for development, or ending the session', () => {
		// The development runtime restarts Main through an ordinary quit, so it is a quit request.
		for (const ending of [{ kind: 'quit-requested' }, { kind: 'session-ending' }] as const) {
			const fromShown = transitionDesktopBackground(run(shown(3), [ending]), close);
			expect(fromShown.commands).toEqual([]);

			const fromHidden = run(shown(3), [close, ending]);
			expect(transitionDesktopBackground(fromHidden, close).commands).toEqual([]);
			// A later summary never turns the ending back into a hide or a second quit.
			const later = run(fromHidden, [{ kind: 'summary-changed', summary: summary(4) }, close]);
			expect(later.ending).not.toBe('none');
			expect(transitionDesktopBackground(later, close).commands).toEqual([]);
		}
	});

	it('quits when the last terminal ends while the window is hidden, and only then', () => {
		const hidden = run(shown(1), [close]);
		const ended = transitionDesktopBackground(hidden, {
			kind: 'summary-changed',
			summary: summary(0),
		});
		expect(ended.commands).toEqual([{ kind: 'quit' }]);
		expect(projectDesktopTray(ended.state)).toBeNull();

		const visible = transitionDesktopBackground(shown(1), {
			kind: 'summary-changed',
			summary: summary(0),
		});
		expect(visible.commands).toEqual([]);
	});

	it('stops every Session only once the person confirms Quit All, and a cancel changes nothing', () => {
		const hidden = run(shown(3), [close]);
		const asked = transitionDesktopBackground(hidden, { kind: 'quit-all-requested' });
		expect(asked.commands).toEqual([{ kind: 'confirm-quit-all' }]);
		const cancelled = transitionDesktopBackground(asked.state, { kind: 'quit-all-cancelled' });
		expect(cancelled.commands).toEqual([]);
		expect(cancelled.state).toEqual(hidden);

		// Unsaved edits are asked about first, since nothing can save them once their Session stopped.
		const confirmed = transitionDesktopBackground(asked.state, { kind: 'quit-all-confirmed' });
		expect(confirmed.commands).toEqual([{ kind: 'ask-to-leave' }]);
		expect(run(confirmed.state, [{ kind: 'quit-all-cancelled' }])).toEqual(hidden);
		const stopping = transitionDesktopBackground(confirmed.state, { kind: 'quit-all-let' });
		expect(stopping.commands).toEqual([{ kind: 'stop-sessions' }]);
		// The stops end every terminal before they complete, and only the completion of all quits.
		const ended = transitionDesktopBackground(stopping.state, {
			kind: 'summary-changed',
			summary: summary(0),
		});
		expect(ended.commands).toEqual([]);
		expect(projectDesktopTray(ended.state)?.menu.stopping).toBe(true);
		const stopped = transitionDesktopBackground(ended.state, { kind: 'quit-all-stopped' });
		expect(stopped.commands).toEqual([{ kind: 'quit' }]);
		expect(projectDesktopTray(stopped.state)).toBeNull();
	});

	it('shows the window with each Session that did not stop when a stop fails, and nothing quits', () => {
		const stopping = run(shown(2), [
			close,
			{ kind: 'quit-all-requested' },
			{ kind: 'quit-all-confirmed' },
			{ kind: 'quit-all-let' },
		]);
		const failures = [
			{ reason: 'stop-failed', session: 'Default' },
			{ reason: 'unconfirmed', session: 'Review' },
		] as const;
		const failed = transitionDesktopBackground(stopping, { failures, kind: 'quit-all-failed' });
		expect(failed.commands).toEqual([
			{ kind: 'stay' },
			{ failures, kind: 'report-quit-all-failure' },
		]);
		const reported = run(failed.state, [
			{ kind: 'window-shown' },
			{ kind: 'summary-changed', summary: summary(0) },
		]);
		expect(reported.ending).toBe('none');
		// No second Quit All starts while the report shows; once it is dismissed, Quit All asks again.
		expect(transitionDesktopBackground(reported, { kind: 'quit-all-requested' }).commands).toEqual(
			[],
		);
		const dismissed = run(reported, [{ kind: 'quit-all-failure-dismissed' }]);
		expect(transitionDesktopBackground(dismissed, { kind: 'quit-all-requested' }).commands).toEqual(
			[{ kind: 'confirm-quit-all' }],
		);
	});

	it('offers Quit All while any Session runs and counts what every Session runs', () => {
		const idle = run(shown(0), [{ kind: 'switcher-changed', switcher: background(3) }]);
		expect(projectDesktopTray(idle)?.menu.quitAll).toBe(true);
		expect(countDesktopQuitAll(idle).terminals).toBe(3);
		const busy = run(idle, [{ kind: 'summary-changed', summary: summary(2) }]);
		expect(countDesktopQuitAll(busy).terminals).toBe(5);
		const alone = run(shown(0), [
			{
				kind: 'switcher-changed',
				switcher: { backgroundTerminals: 0, backgroundWorkingAgents: 0, label: null, running: 0 },
			},
		]);
		expect(projectDesktopTray(alone)?.menu.quitAll).toBe(false);
	});

	it('keeps the icon and hides on close again once unsaved edits held its own quit', () => {
		const ended = run(shown(1), [close, { kind: 'summary-changed', summary: summary(0) }]);
		const held = run(ended, [
			{ kind: 'quit-held' },
			{ kind: 'window-shown' },
			{ kind: 'summary-changed', summary: summary(1) },
		]);
		expect(projectDesktopTray(held)).not.toBeNull();
		expect(transitionDesktopBackground(held, close).commands).toContainEqual({
			kind: 'hide-window',
		});
	});

	it('shows the icon until the application quits, stops the Sessions only on confirmation, and quits macOS only through Quit All', () => {
		const events: readonly DesktopBackgroundEvent[] = [
			close,
			{ kind: 'notice-shown' },
			{ kind: 'quit-all-requested' },
			{ kind: 'quit-all-cancelled' },
			{ kind: 'quit-all-confirmed' },
			{ kind: 'quit-all-let' },
			{ kind: 'quit-all-stopped' },
			{ kind: 'quit-all-failed', failures: [{ reason: 'unconfirmed', session: null }] },
			{ kind: 'quit-all-failure-dismissed' },
			{ kind: 'quit-held' },
			{ kind: 'quit-requested' },
			{ kind: 'session-ending' },
			{ kind: 'summary-changed', summary: summary(0) },
			{ kind: 'summary-changed', summary: summary(1, { attentionAgents: [agent('blocked')] }) },
			{
				kind: 'summary-changed',
				summary: summary(2, { attentionAgents: [agent('error')], hasUnseenCompletion: true }),
			},
			{ kind: 'switcher-changed', switcher: background(1) },
			{ kind: 'switcher-changed', switcher: null },
			{ kind: 'window-closed' },
			{ kind: 'window-shown' },
		];
		const seen = new Set<string>();
		const violations: DesktopBackgroundState[] = [];
		const pending = [false, true].flatMap((noticeShown) =>
			(['quit', 'close-window'] as const).map((release) =>
				createDesktopBackgroundState(noticeShown, release),
			),
		);
		for (let state = pending.pop(); state !== undefined; state = pending.pop()) {
			const key = JSON.stringify(state);
			if (seen.has(key)) continue;
			seen.add(key);
			// The icon shows whatever the window does until the application quits, so a hidden window
			// always has an icon to reopen it from.
			const tray = projectDesktopTray(state);
			if ((tray !== null) !== (state.ending !== 'quitting')) {
				violations.push(state);
			}
			const menu = tray?.menu;
			if (
				menu !== undefined &&
				menu.agents.length !==
					(state.window === 'absent' || state.quitAll.kind === 'stopping'
						? 0
						: state.summary.attentionAgents.length)
			) {
				violations.push(state);
			}
			for (const event of events) {
				const next = transitionDesktopBackground(state, event);
				// Only the person's confirmation ever stops the Sessions, once unsaved edits were asked about.
				if (
					(next.commands.some(({ kind }) => kind === 'ask-to-leave') &&
						(event.kind !== 'quit-all-confirmed' || state.quitAll.kind !== 'confirming')) ||
					(next.commands.some(({ kind }) => kind === 'stop-sessions') &&
						(event.kind !== 'quit-all-let' || state.quitAll.kind !== 'asking'))
				) {
					violations.push(state);
				}
				// macOS stays in the Dock: only a Quit All whose stop completed quits it.
				if (
					state.release === 'close-window' &&
					next.commands.some(({ kind }) => kind === 'quit') &&
					event.kind !== 'quit-all-stopped'
				) {
					violations.push(state);
				}
				// Once every Session's stop completed, Quit All quits, whether or not the Session switcher
				// is offered: one confirmed Quit All is enough.
				if (
					event.kind === 'quit-all-stopped' &&
					state.quitAll.kind === 'stopping' &&
					state.ending === 'none' &&
					!next.commands.some(({ kind }) => kind === 'quit')
				) {
					violations.push(state);
				}
				pending.push(next.state);
			}
		}
		expect(violations).toEqual([]);
		expect(seen.size).toBeGreaterThan(20);
	});
});
