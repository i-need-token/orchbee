// @vitest-environment jsdom

import { OrchbeeI18nProvider, type OrchbeeLocale } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
	KeyboardShortcutSettingsController,
	loadKeyboardShortcutScopedRules,
} from '../../../../keyboard-shortcuts';
import { loadWorkbenchFileBarHost } from '../../../../workbench';
import { KeyboardShortcutSettings } from '../KeyboardShortcutSettings';

/** The File Bar family's rows and rules, which its host brings. */
const { scopedShortcuts } = await loadWorkbenchFileBarHost();
const scopedShortcutRules = await loadKeyboardShortcutScopedRules();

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

/** Takes down what each test mounted, also when the test failed or ran out of time first. */
const mountedHarnesses: (() => Promise<void>)[] = [];

afterEach(async () => {
	for (const dispose of mountedHarnesses.splice(0)) await dispose();
});

// Each step renders the whole shortcut catalog again: under two seconds a test alone, but over 15
// seconds on a heavily loaded machine, far over the default five.
describe('KeyboardShortcutSettings', { timeout: 30_000 }, () => {
	it('finds localized text and typed shortcuts, then clears back to the complete catalog', async () => {
		const harness = await createHarness('en-US');
		const input = requiredElement<HTMLInputElement>(
			harness.container.querySelector("input[aria-label='Search actions or shortcuts']"),
		);
		expect(shortcutRows(harness.container)).toHaveLength(
			Object.keys(harness.controller.current()).length,
		);

		await changeInput(input, 'terminal current');
		expect(shortcutRows(harness.container)).toHaveLength(1);
		expect(harness.container.textContent).toContain('New terminal in current directory');
		expect(harness.container.textContent).toContain('1 shortcut found');

		await changeInput(input, 'ctrl+shift+p');
		expect(shortcutRows(harness.container)).toHaveLength(1);
		expect(harness.container.textContent).toContain('Search actions');

		const clear = requiredElement<HTMLButtonElement>(
			harness.container.querySelector("button[aria-label='Clear shortcut search']"),
		);
		await act(async () => clear.click());
		expect(input.value).toBe('');
		expect(shortcutRows(harness.container)).toHaveLength(
			Object.keys(harness.controller.current()).length,
		);

		await changeInput(input, 'no such shortcut');
		expect(shortcutRows(harness.container)).toHaveLength(0);
		expect(harness.container.textContent).toContain('No keyboard shortcuts found.');
		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }),
			);
		});
		expect(shortcutRows(harness.container)).toHaveLength(
			Object.keys(harness.controller.current()).length,
		);
	});

	it('records an exact lookup without changing or persisting any binding', async () => {
		const harness = await createHarness('en-US');
		const input = requiredElement<HTMLInputElement>(
			harness.container.querySelector("input[aria-label='Search actions or shortcuts']"),
		);
		const record = requiredElement<HTMLButtonElement>(
			harness.container.querySelector('[data-slot="keyboard-shortcut-record-keys"]'),
		);
		const bindingBefore = harness.controller.current()['workbench.search.actions.open'];

		await act(async () => record.click());
		expect(record.getAttribute('aria-pressed')).toBe('true');
		expect(input.readOnly).toBe(true);
		expect(input.placeholder).toBe('Recording keys — press a shortcut');

		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent('keydown', {
					bubbles: true,
					cancelable: true,
					code: 'KeyP',
					ctrlKey: true,
					key: 'P',
					shiftKey: true,
				}),
			);
		});
		expect(input.value).toBe('Ctrl+Shift+P');
		expect(shortcutRows(harness.container)).toHaveLength(1);
		expect(harness.container.textContent).toContain('Search actions');
		expect(harness.controller.current()['workbench.search.actions.open']).toBe(bindingBefore);
		expect(harness.setItem).not.toHaveBeenCalled();

		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }),
			);
		});
		expect(record.getAttribute('aria-pressed')).toBe('false');
		expect(input.value).toBe('Ctrl+Shift+P');
		expect(input.readOnly).toBe(false);
	});

	it('records a File Bar sequence a step at a time and notes the keys a line takes', async () => {
		const harness = await createHarness('en-US', { fileBarOffered: true, platform: 'apple' });
		const inFileBarId = 'workbench.file-bar.toggle.in-file-bar';
		const inFileBar = shortcutRecorder(harness.container, inFileBarId);
		expect(document.getElementById(`keyboard-shortcuts.${inFileBarId}.note`)?.textContent).toBe(
			'⌘B runs this instead of Toggle sidebar while focus is there.',
		);
		expect(harness.container.textContent).toContain(
			'When focus is in the File Bar or the file overlay',
		);

		await act(async () => inFileBar.click());
		await pressKey(inFileBar, { code: 'KeyK', key: 'k', metaKey: true });
		expect(inFileBar.textContent).toBe('⌘K, then a key');
		// ⌘K G, a sequence VS Code leaves free, so that no File Bar default takes it.
		await pressKey(inFileBar, { code: 'KeyG', key: 'g' });
		expect(inFileBar.textContent).toBe('⌘K G');
		expect(new Set(harness.setItem.mock.calls.map(([key]) => key))).toEqual(
			new Set([
				'orchbee:web:keyboard-shortcut-overrides:v1',
				'orchbee:web:keyboard-shortcut-overrides:v2',
			]),
		);
		expect(document.getElementById(`keyboard-shortcuts.${inFileBarId}.note`)).toBeNull();

		// A default's keys go to the line that records them, and both lines name the other.
		const windowLine = shortcutRecorder(harness.container, 'workbench.file-bar.toggle');
		await act(async () => windowLine.click());
		await pressKey(windowLine, { code: 'KeyK', key: 'k', metaKey: true });
		expect(windowLine.getAttribute('aria-invalid')).toBeNull();
		expect(windowLine.textContent).toBe('⌘K');
		const noteOf = (shortcutId: string): string | null | undefined =>
			document.getElementById(`keyboard-shortcuts.${shortcutId}.note`)?.textContent;
		expect(noteOf('workbench.file-bar.toggle')).toContain('Clear terminal');
		expect(noteOf('terminal.clear')).toContain('Toggle File Bar');
		expect(harness.setItem).toHaveBeenCalledTimes(4);

		// Keys another line the person set holds are refused.
		const searchLine = shortcutRecorder(harness.container, 'workbench.search.all.open');
		await act(async () => searchLine.click());
		await pressKey(searchLine, { code: 'KeyK', key: 'k', metaKey: true });
		expect(searchLine.getAttribute('aria-invalid')).toBe('true');
		expect(harness.container.textContent).toContain('⌘K conflicts with Toggle File Bar');
		expect(harness.setItem).toHaveBeenCalledTimes(4);
	});

	it('localizes the discovery controls in Simplified Chinese', async () => {
		const harness = await createHarness('zh-CN');
		expect(harness.container.querySelector("input[aria-label='搜索操作或快捷键']")).not.toBeNull();
		expect(harness.container.textContent).toContain('录制按键');
	});
});

async function createHarness(
	locale: OrchbeeLocale,
	{
		fileBarOffered = false,
		platform = 'standard',
	}: { readonly fileBarOffered?: boolean; readonly platform?: KeyboardShortcutPlatform } = {},
) {
	const container = document.createElement('div');
	document.body.append(container);
	const setItem = vi.fn<Storage['setItem']>();
	const controller = new KeyboardShortcutSettingsController({
		platform,
		scopedShortcuts: fileBarOffered
			? { entries: scopedShortcuts, rules: scopedShortcutRules }
			: undefined,
		storage: { getItem: () => null, setItem },
	});
	const root = createRoot(container);
	mountedHarnesses.push(async () => {
		await act(async () => root.unmount());
		controller.dispose();
		container.remove();
	});
	await act(async () => {
		root.render(
			createElement(
				OrchbeeI18nProvider,
				{ locale },
				createElement(KeyboardShortcutSettings, { controller, platform, query: '' }),
			),
		);
	});
	return { container, controller, setItem };
}

async function changeInput(input: HTMLInputElement, value: string): Promise<void> {
	await act(async () => {
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
		if (setter === undefined) throw new Error('The input value setter is unavailable.');
		setter.call(input, value);
		input.dispatchEvent(new Event('input', { bubbles: true }));
	});
}

function requiredElement<T extends Element>(element: T | null): T {
	if (element === null) throw new Error('Expected test element.');
	return element;
}

function shortcutRecorder(container: HTMLElement, shortcutId: string): HTMLButtonElement {
	return requiredElement(
		container.querySelector<HTMLButtonElement>(`[data-shortcut-id="${shortcutId}"]`),
	);
}

async function pressKey(
	target: HTMLElement,
	init: { readonly code: string; readonly key: string; readonly metaKey?: boolean },
): Promise<void> {
	await act(async () => {
		target.dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
		);
	});
}

function shortcutRows(container: HTMLElement): readonly Element[] {
	return [...container.querySelectorAll('[data-shortcut-id]')];
}
