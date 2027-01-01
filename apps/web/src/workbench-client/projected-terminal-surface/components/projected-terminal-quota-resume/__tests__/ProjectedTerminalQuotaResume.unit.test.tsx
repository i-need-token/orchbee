// @vitest-environment jsdom

import { ActionRuntime, type ActionScope } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type {
	ProjectedTerminalQuotaResume as QuotaResume,
	ProjectedTerminalQuotaResumeSource,
} from '../../../contexts/projected-terminal-surface-capability';
import { useProjectedTerminalQuotaResume } from '../../../hooks/useProjectedTerminalQuotaResume';
import { ProjectedTerminalQuotaResume } from '../ProjectedTerminalQuotaResume';

const PRESENTATION = '00000000000000000000000000000007' as TerminalPresentationId;
const WAITING: QuotaResume = {
	at: 4_000_000_000_000,
	draft: false,
	due: false,
	hidden: false,
	notice: 41,
	phase: 'waiting',
	prompt: 'continue',
	stop: null,
	terminal: '00000000000000000000000000000009',
};

beforeAll(() => {
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: true,
	});
});

afterAll(() => {
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: false,
	});
});

function Line({
	controls,
	onFocusLeft,
	runtime,
	scope,
	source,
}: {
	readonly controls: boolean;
	readonly onFocusLeft: () => void;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	readonly source: ProjectedTerminalQuotaResumeSource;
}): ReactNode {
	const view = useProjectedTerminalQuotaResume({
		actionRuntime: runtime,
		actionScope: scope,
		controls,
		presentationId: PRESENTATION,
		source,
	});
	return view === null ? null : (
		<ProjectedTerminalQuotaResume onFocusLeft={onFocusLeft} view={view} />
	);
}

/** The line about the notice of a terminal, over the Actions a window runs. */
async function mount(applies = true, controls = true) {
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('terminal');
	const listeners = new Set<() => void>();
	let shown: QuotaResume | null = WAITING;
	const show = (next: QuotaResume | null): Promise<void> =>
		act(async () => {
			shown = next;
			for (const listener of listeners) listener();
		});
	const source = {
		choose: vi.fn<ProjectedTerminalQuotaResumeSource['choose']>(async (_, _seen, resume) => {
			if (applies) await show({ ...WAITING, phase: resume ? 'waiting' : 'called-off' });
			return applies;
		}),
		getSnapshot: () => shown,
		hide: vi.fn<ProjectedTerminalQuotaResumeSource['hide']>(),
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
	const onFocusLeft = vi.fn<() => void>();
	const container = document.body.appendChild(document.createElement('div'));
	const root = createRoot(container);
	await act(async () => {
		root.render(
			<OrchbeeI18nProvider locale='en-US'>
				<Line
					controls={controls}
					onFocusLeft={onFocusLeft}
					runtime={runtime}
					scope={scope}
					source={source}
				/>
			</OrchbeeI18nProvider>,
		);
	});
	const button = (part: string): HTMLButtonElement | null =>
		container.querySelector(`[data-slot="projected-terminal-quota-resume-${part}"]`);
	return {
		alert: () => container.querySelector('[role=alert]')?.textContent ?? null,
		button,
		/** A click as the browser counts it: 2 for the second one of a double click, 0 for a key. */
		click: (part: string, count = 1) =>
			act(async () => {
				button(part)?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: count }));
			}),
		onFocusLeft,
		runtime,
		scope,
		show,
		source,
		unmount: () => act(async () => root.unmount()),
	};
}

const SEEN = { notice: WAITING.notice, terminal: WAITING.terminal };

// A press that reaches nobody, or that acts twice, would leave Codex going on by itself after a
// person called it off.
describe('the line about a usage limit', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('says for a while that a change was not applied, beside what still stands', async () => {
		vi.useFakeTimers();
		const line = await mount(false);
		await line.click('choose');
		expect(line.source.choose.mock.calls).toEqual([[PRESENTATION, SEEN, false]]);
		expect(line.alert()).toContain("Couldn't apply the change.");
		expect(line.alert()).toContain('will send: continue');
		await act(async () => vi.advanceTimersByTime(5_000));
		expect(line.alert()).toBeNull();

		await line.click('choose');
		expect(line.alert()).not.toBeNull();
		await line.show({ ...WAITING, draft: true });
		expect(line.alert()).toBeNull();
		await line.unmount();
	});

	it('acts once on a double click and on a key that is held down', async () => {
		vi.useFakeTimers();
		const line = await mount();
		await line.click('choose');
		expect(line.button('choose')?.textContent).toContain('Resume');
		// The next click may be no second one to the browser, and a key pressed twice never is.
		await act(async () => vi.advanceTimersByTime(150));
		await line.click('choose');
		await line.click('choose', 0);
		// A person who clicks slowly has the system count for longer.
		await act(async () => vi.advanceTimersByTime(1_000));
		await line.click('choose', 2);
		expect(line.source.choose.mock.calls).toEqual([[PRESENTATION, SEEN, false]]);
		// The browser clicks for each repeat of a held Enter that nobody refuses.
		const repeat = new KeyboardEvent('keydown', {
			bubbles: true,
			cancelable: true,
			key: 'Enter',
			repeat: true,
		});
		await act(async () => line.button('choose')?.dispatchEvent(repeat));
		expect(repeat.defaultPrevented).toBe(true);

		await line.click('choose');
		expect(line.source.choose.mock.calls[1]).toEqual([PRESENTATION, SEEN, true]);
		await line.unmount();
	});

	it('refuses an entry that Search prepared for an earlier notice', async () => {
		const line = await mount();
		const [prepared] = line.runtime.discover({ scope: line.scope, source: 'command-surface' });
		if (prepared?.kind !== 'ready') throw new Error('Search has the call-off to offer');
		await line.show({ ...WAITING, notice: WAITING.notice + 1 });
		let result: unknown;
		await act(async () => {
			result = await line.runtime.executePrepared(prepared.invocation).completion;
		});
		expect(result).toMatchObject({ kind: 'blocked' });
		expect(line.source.choose).not.toHaveBeenCalled();
		await line.unmount();
	});

	it('gives the focus back when it leaves with it', async () => {
		const line = await mount();
		await line.show({ ...WAITING, draft: true });
		line.button('choose')?.focus();
		await line.show(WAITING);
		expect(line.onFocusLeft).not.toHaveBeenCalled();
		await line.show(null);
		expect(line.onFocusLeft).toHaveBeenCalledOnce();
		await line.unmount();
	});

	it('closes without deciding anything, and offers no choice where nobody can type', async () => {
		const line = await mount();
		await line.click('hide');
		expect(line.source.hide.mock.calls).toEqual([[PRESENTATION, WAITING.notice]]);
		expect(line.source.choose).not.toHaveBeenCalled();
		await line.unmount();

		const viewer = await mount(true, false);
		expect(viewer.button('choose')).toBeNull();
		expect(viewer.button('hide')).not.toBeNull();
		await viewer.unmount();
	});
});
