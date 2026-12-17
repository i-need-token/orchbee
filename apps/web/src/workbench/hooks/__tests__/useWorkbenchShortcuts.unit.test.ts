// @vitest-environment jsdom

import { ActionRuntime } from '@orchbee/actions';
import {
	formatKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutPlatform,
	type KeyboardShortcutSequence,
} from '@orchbee/keyboard-shortcuts';
import { cleanup, render, screen } from '@testing-library/react';
import { createElement, useRef, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { codeEditorKeyChords } from '../../../code-editor-keys';
import {
	useWorkbenchKeyboardScope,
	WorkbenchKeyboardScopeContext,
	WorkbenchKeyboardScopeRegistry,
	type WorkbenchKeyboardScope,
} from '../../../workbench-keyboard-scopes';
import {
	defaultWorkbenchScopedShortcutBindings,
	WORKBENCH_SCOPED_SHORTCUT_ENTRIES,
	type WorkbenchScopedShortcutId,
} from '../../file-bar-host/workbench-scoped-shortcuts';
import { useWorkbenchShortcuts, type WorkbenchShortcutScopes } from '../useWorkbenchShortcuts';
import {
	defaultWorkbenchShortcutBindings,
	type WorkbenchScopedShortcutBinding,
	type WorkbenchScopedShortcutDefinition,
	type WorkbenchScopedShortcutScope,
	type WorkbenchShortcutBinding,
} from '../../utils/workbench-shortcuts';

interface WorkbenchShortcutsHarnessProps {
	readonly active?: boolean | undefined;
	readonly invokeIfEnabled: (binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean;
}

function WorkbenchShortcutsHarness({
	active = true,
	invokeIfEnabled,
}: WorkbenchShortcutsHarnessProps) {
	const rootReference = useWorkbenchShortcuts(
		active,
		'apple',
		defaultWorkbenchShortcutBindings('apple'),
		invokeIfEnabled,
		() => false,
	);
	return createElement(
		'div',
		{ ref: rootReference },
		createElement('textarea', { 'aria-label': 'Terminal input' }),
		createElement(
			'div',
			{ 'data-workbench-keyboard-capture': 'true' },
			createElement('button', { 'aria-label': 'Exclusive keyboard capture' }),
		),
		createElement(
			'div',
			{ role: 'dialog' },
			createElement('button', { 'aria-label': 'Dialog action' }),
		),
	);
}

afterEach(() => cleanup());

describe('useWorkbenchShortcuts', () => {
	it('can mount during server rendering without invoking an action', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);

		renderToStaticMarkup(
			createElement(WorkbenchShortcutsHarness, {
				invokeIfEnabled,
			}),
		);
		expect(invokeIfEnabled).not.toHaveBeenCalled();
	});

	it('captures an accepted global shortcut before focused terminal input', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(
			createElement(WorkbenchShortcutsHarness, {
				invokeIfEnabled,
			}),
		);
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const terminalKeyDown = vi.fn<(event: Event) => void>();
		input.addEventListener('keydown', terminalKeyDown);
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'KeyB',
			metaKey: true,
		});

		input.dispatchEvent(accepted);

		expect(invokeIfEnabled).toHaveBeenCalledWith(
			expect.objectContaining({ shortcutId: 'workbench.sidebar.toggle' }),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);
		expect(terminalKeyDown).not.toHaveBeenCalled();
	});

	it('leaves events inside an exclusive keyboard scope to that scope', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const capture = screen.getByRole('button', { name: 'Exclusive keyboard capture' });
		const event = new KeyboardEvent('keydown', {
			bubbles: true,
			cancelable: true,
			code: 'KeyT',
			metaKey: true,
		});

		capture.dispatchEvent(event);

		expect(invokeIfEnabled).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it('leaves events inside a modal dialog to that dialog', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const dialogAction = screen.getByRole('button', { name: 'Dialog action' });
		const event = new KeyboardEvent('keydown', {
			bubbles: true,
			cancelable: true,
			code: 'KeyT',
			metaKey: true,
		});

		dialogAction.dispatchEvent(event);

		expect(invokeIfEnabled).not.toHaveBeenCalled();
		expect(event.defaultPrevented).toBe(false);
	});

	it('captures an active Workbench shortcut when no focused descendant survives', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const accepted = new KeyboardEvent('keydown', {
			bubbles: true,
			cancelable: true,
			code: 'KeyT',
			metaKey: true,
		});

		document.body.dispatchEvent(accepted);

		expect(invokeIfEnabled).toHaveBeenCalledWith(
			expect.objectContaining({ shortcutId: 'workbench.terminal.create' }),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);
	});

	it('captures positional Tab selection before focused terminal input', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'Digit2',
			metaKey: true,
		});

		input.dispatchEvent(accepted);

		expect(invokeIfEnabled).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'selectTab2',
				shortcutId: 'workbench.tab.select.2',
			}),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);
	});

	it('captures exact positional Panel focus and preserves unavailable positions for terminal input', () => {
		const available = vi.fn<(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean>(
			() => true,
		);
		const rendered = render(
			createElement(WorkbenchShortcutsHarness, {
				invokeIfEnabled: available,
			}),
		);
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'Digit0',
			ctrlKey: true,
			shiftKey: true,
		});

		input.dispatchEvent(accepted);

		expect(available).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'focusPanel10',
				shortcutId: 'workbench.panel.focus.10',
			}),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);

		rendered.unmount();
		const unavailable = vi.fn<(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean>(
			() => false,
		);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled: unavailable }));
		const currentInput = screen.getByRole('textbox', { name: 'Terminal input' });
		const terminalKeyDown = vi.fn<(event: Event) => void>();
		currentInput.addEventListener('keydown', terminalKeyDown);
		const preserved = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'Digit9',
			ctrlKey: true,
			shiftKey: true,
		});

		currentInput.dispatchEvent(preserved);

		expect(unavailable).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'focusPanel9',
				shortcutId: 'workbench.panel.focus.9',
			}),
			'keyboard',
		);
		expect(preserved.defaultPrevented).toBe(false);
		expect(terminalKeyDown).toHaveBeenCalledOnce();
	});

	it('captures adjacent Tab selection before focused terminal input', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'BracketRight',
			metaKey: true,
			shiftKey: true,
		});

		input.dispatchEvent(accepted);

		expect(invokeIfEnabled).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'selectNextTab',
				shortcutId: 'workbench.tab.select-next',
			}),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);
	});

	it('captures cyclic Panel focus and preserves unavailable chords for terminal input', () => {
		const available = vi.fn<(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean>(
			() => true,
		);
		const rendered = render(
			createElement(WorkbenchShortcutsHarness, {
				invokeIfEnabled: available,
			}),
		);
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'BracketRight',
			ctrlKey: true,
			shiftKey: true,
		});

		input.dispatchEvent(accepted);

		expect(available).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'focusActivePanelNext',
				shortcutId: 'workbench.panel.active.focus-next',
			}),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);

		rendered.unmount();
		const unavailable = vi.fn<(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean>(
			() => false,
		);
		render(
			createElement(WorkbenchShortcutsHarness, {
				invokeIfEnabled: unavailable,
			}),
		);
		const currentInput = screen.getByRole('textbox', { name: 'Terminal input' });
		const terminalKeyDown = vi.fn<(event: Event) => void>();
		currentInput.addEventListener('keydown', terminalKeyDown);
		const preserved = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'BracketLeft',
			ctrlKey: true,
			shiftKey: true,
		});

		currentInput.dispatchEvent(preserved);

		expect(unavailable).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'focusActivePanelPrevious',
				shortcutId: 'workbench.panel.active.focus-previous',
			}),
			'keyboard',
		);
		expect(preserved.defaultPrevented).toBe(false);
		expect(terminalKeyDown).toHaveBeenCalledOnce();
	});

	it('captures active Tab movement before focused terminal input', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'Period',
			ctrlKey: true,
			shiftKey: true,
		});

		input.dispatchEvent(accepted);

		expect(invokeIfEnabled).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'moveActiveTabForward',
				shortcutId: 'workbench.tab.active.move-forward',
			}),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);
	});

	it('captures Tab title editing before focused terminal input', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const accepted = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'KeyI',
			metaKey: true,
			shiftKey: true,
		});

		input.dispatchEvent(accepted);

		expect(invokeIfEnabled).toHaveBeenCalledWith(
			expect.objectContaining({
				action: 'setTabTitle',
				shortcutId: 'workbench.tab.title.set',
			}),
			'keyboard',
		);
		expect(accepted.defaultPrevented).toBe(true);
	});

	it('does not participate while its semantic scope is inactive', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		render(
			createElement(WorkbenchShortcutsHarness, {
				active: false,
				invokeIfEnabled,
			}),
		);
		const skipped = new KeyboardEvent('keydown', {
			bubbles: true,
			cancelable: true,
			code: 'KeyT',
			metaKey: true,
		});

		document.body.dispatchEvent(skipped);

		expect(invokeIfEnabled).not.toHaveBeenCalled();
		expect(skipped.defaultPrevented).toBe(false);
	});

	it('leaves terminal input untouched when the Action is unavailable', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => false);
		render(
			createElement(WorkbenchShortcutsHarness, {
				invokeIfEnabled,
			}),
		);
		const input = screen.getByRole('textbox', { name: 'Terminal input' });
		const terminalKeyDown = vi.fn<(event: Event) => void>();
		input.addEventListener('keydown', terminalKeyDown);

		const unavailable = new KeyboardEvent('keydown', {
			cancelable: true,
			code: 'KeyB',
			metaKey: true,
		});

		input.dispatchEvent(unavailable);

		expect(unavailable.defaultPrevented).toBe(false);
		expect(terminalKeyDown).toHaveBeenCalledOnce();
	});

	it('removes its document listener when Workbench unmounts', () => {
		const invokeIfEnabled = vi.fn<
			(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean
		>(() => true);
		const rendered = render(createElement(WorkbenchShortcutsHarness, { invokeIfEnabled }));
		rendered.unmount();

		document.body.dispatchEvent(
			new KeyboardEvent('keydown', {
				bubbles: true,
				cancelable: true,
				code: 'KeyT',
				metaKey: true,
			}),
		);

		expect(invokeIfEnabled).not.toHaveBeenCalled();
	});
});

function scopedBinding(
	actionId: string,
	scope: WorkbenchScopedShortcutScope,
	sequence: KeyboardShortcutSequence,
	rules: Pick<WorkbenchScopedShortcutDefinition, 'browserPastes' | 'outsideEditors'> = {},
): WorkbenchScopedShortcutBinding {
	return {
		definition: {
			...rules,
			actionId,
			defaults: { apple: sequence, standard: sequence },
			name: { message: { defaultMessage: actionId, id: actionId } },
			scope,
			shortcutId: actionId,
		},
		sequence,
	};
}

const CLOSE_TAB = scopedBinding('file-overlay.close', 'file-bar', [
	{ code: 'KeyK', modifiers: ['mod'] },
	{ code: 'KeyW', modifiers: ['mod'] },
]);
/** Close Editor, with the window's keys for Close Active Terminal. */
const CLOSE_EDITOR = scopedBinding('file-overlay.close-editor', 'file-bar', [
	{ code: 'KeyW', modifiers: ['mod'] },
]);
const RENAME = scopedBinding('file-explorer.rename', 'widget:explorer', [
	{ code: 'F2', modifiers: [] },
]);
/** A paste on the press the browser pastes on, and on a key of a person's own. */
const PASTE = scopedBinding(
	'file-explorer.paste',
	'widget:explorer',
	[{ code: 'KeyV', modifiers: ['mod'] }],
	{ browserPastes: true },
);
const PASTE_OWN_KEY = scopedBinding(
	'file-explorer.paste.own-key',
	'widget:explorer',
	[{ code: 'KeyV', modifiers: ['mod', 'alt'] }],
	{ browserPastes: true },
);
/** Search's next result: a function key alone, which a region scope admits. */
const NEXT_RESULT = scopedBinding('search.result.next', 'file-bar', [
	{ code: 'F4', modifiers: [] },
]);
/** Reveal in Finder, with the keys for regular expressions of an editor's find and the Search view. */
const REVEAL = scopedBinding(
	'file-overlay.reveal',
	'file-bar',
	[{ code: 'KeyR', modifiers: ['alt', 'mod'] }],
	{ outsideEditors: true },
);
/** Search actions' window keys, which an open picker takes for its previous item. */
const PICKER_PREVIOUS = scopedBinding('quick-input.item.previous', 'quick-input', [
	{ code: 'KeyP', modifiers: ['mod', 'shift'] },
]);
const EXPLORER_ACTION_SCOPE = new ActionRuntime().createScope('explorer');
const FILE_BAR_SCOPE: WorkbenchKeyboardScope = { kind: 'file-bar' };
const SEARCH_VIEW_SCOPE: WorkbenchKeyboardScope = {
	kind: 'file-bar',
	yields: [{ code: 'KeyR', modifiers: ['alt', 'mod'] }],
};
const PICKER_SCOPE: WorkbenchKeyboardScope = { kind: 'quick-input' };
/** A tree, which handles keys of its own, such as Cmd+Shift+Enter to add a row to the selection. */
const EXPLORER_SCOPE: WorkbenchKeyboardScope = {
	actionScope: EXPLORER_ACTION_SCOPE,
	kind: 'widget',
	widget: 'explorer',
	yields: [{ code: 'Enter', modifiers: ['mod', 'shift'] }],
};
/** Monaco's Insert Line Above, which the window binds to Maximize Panel. */
const EDITOR_SCOPE: WorkbenchKeyboardScope = {
	kind: 'code-editor',
	yields: [{ code: 'Enter', modifiers: ['mod', 'shift'] }],
};

function ScopedRegion({
	children,
	label,
	scope,
}: {
	readonly children?: ReactNode;
	readonly label: string;
	readonly scope: WorkbenchKeyboardScope;
}) {
	const reference = useRef<HTMLDivElement>(null);
	useWorkbenchKeyboardScope(reference, scope);
	return createElement('div', { 'aria-label': label, ref: reference, role: 'group' }, children);
}

function ScopedShortcutsHarness({
	invokeShortcut,
	scopes,
}: {
	readonly invokeShortcut: (binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean;
	readonly scopes: WorkbenchShortcutScopes;
}) {
	const rootReference = useWorkbenchShortcuts(
		true,
		'apple',
		defaultWorkbenchShortcutBindings('apple'),
		invokeShortcut,
		() => false,
		scopes,
	);
	return createElement(
		WorkbenchKeyboardScopeContext.Provider,
		{ value: scopes.registry },
		createElement(
			'div',
			{ ref: rootReference },
			createElement('textarea', { 'aria-label': 'Terminal input' }),
			createElement(
				'div',
				{ 'aria-label': 'Picker', role: 'dialog' },
				createElement(
					ScopedRegion,
					{ label: 'Quick input', scope: PICKER_SCOPE },
					createElement('input', { 'aria-label': 'Picker input' }),
				),
			),
			createElement(
				ScopedRegion,
				{ label: 'File Bar', scope: FILE_BAR_SCOPE },
				createElement(
					ScopedRegion,
					{ label: 'Explorer', scope: EXPLORER_SCOPE },
					createElement('button', { 'aria-label': 'Explorer row' }),
					createElement('input', { 'aria-label': 'Rename field' }),
				),
				createElement(
					ScopedRegion,
					{ label: 'Search', scope: SEARCH_VIEW_SCOPE },
					createElement('input', { 'aria-label': 'Search box' }),
				),
				createElement(
					ScopedRegion,
					{ label: 'Editor', scope: EDITOR_SCOPE },
					createElement('textarea', { 'aria-label': 'Editor input' }),
				),
			),
		),
	);
}

function renderScopedShortcuts() {
	const invoke = vi.fn<WorkbenchShortcutScopes['invoke']>(() => true);
	const invokeShortcut = vi.fn<(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean>(
		() => true,
	);
	const reportSequence = vi.fn<WorkbenchShortcutScopes['reportSequence']>();
	const scopes: WorkbenchShortcutScopes = {
		bindings: [
			CLOSE_EDITOR,
			CLOSE_TAB,
			NEXT_RESULT,
			PASTE,
			PASTE_OWN_KEY,
			PICKER_PREVIOUS,
			RENAME,
			REVEAL,
		],
		invoke,
		registry: new WorkbenchKeyboardScopeRegistry(),
		reportSequence,
	};
	render(createElement(ScopedShortcutsHarness, { invokeShortcut, scopes }));
	return {
		editor: screen.getByRole('textbox', { name: 'Editor input' }),
		invoke,
		invokeShortcut,
		pickerInput: screen.getByRole('textbox', { name: 'Picker input' }),
		renameField: screen.getByRole('textbox', { name: 'Rename field' }),
		reportSequence,
		row: screen.getByRole('button', { name: 'Explorer row' }),
		searchBox: screen.getByRole('textbox', { name: 'Search box' }),
		terminal: screen.getByRole('textbox', { name: 'Terminal input' }),
	};
}

function press(target: Element, code: string, init: KeyboardEventInit = {}): KeyboardEvent {
	const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code, ...init });
	target.dispatchEvent(event);
	return event;
}

describe('useWorkbenchShortcuts keyboard scopes', () => {
	afterEach(() => vi.useRealTimers());

	it('runs a File Bar sequence and leaves Mod+K to a focused terminal', () => {
		const { invoke, reportSequence, row, terminal } = renderScopedShortcuts();
		const terminalKeyDown = vi.fn<(event: Event) => void>();
		terminal.addEventListener('keydown', terminalKeyDown);

		expect(press(row, 'KeyK', { metaKey: true }).defaultPrevented).toBe(true);
		expect(reportSequence).toHaveBeenLastCalledWith({ kind: 'waiting', leader: '⌘K' });
		expect(press(row, 'KeyW', { metaKey: true }).defaultPrevented).toBe(true);
		expect(invoke).toHaveBeenCalledWith(CLOSE_TAB.definition, undefined);
		expect(reportSequence).toHaveBeenLastCalledWith(null);

		expect(press(terminal, 'KeyK', { metaKey: true }).defaultPrevented).toBe(false);
		expect(terminalKeyDown).toHaveBeenCalledOnce();
		expect(invoke).toHaveBeenCalledOnce();
	});

	it('reports a missed step for 10 seconds and ends a waiting sequence after 5 seconds, on blur, or in a terminal', () => {
		vi.useFakeTimers();
		const { invoke, reportSequence, row, terminal } = renderScopedShortcuts();
		const missed = { kind: 'missed', leader: '⌘K', step: 'X' } as const;

		press(row, 'KeyK', { metaKey: true });
		expect(press(row, 'KeyX').defaultPrevented).toBe(true);
		expect(reportSequence).toHaveBeenLastCalledWith(missed);
		vi.advanceTimersByTime(9_999);
		expect(reportSequence).toHaveBeenLastCalledWith(missed);
		vi.advanceTimersByTime(1);
		expect(reportSequence).toHaveBeenLastCalledWith(null);

		// Mod+J names nothing: as a second step it is missed, as a first key it goes on.
		press(row, 'KeyK', { metaKey: true });
		vi.advanceTimersByTime(5_000);
		expect(reportSequence).toHaveBeenLastCalledWith(null);
		expect(press(row, 'KeyJ', { metaKey: true }).defaultPrevented).toBe(false);

		press(row, 'KeyK', { metaKey: true });
		window.dispatchEvent(new Event('blur'));
		expect(reportSequence).toHaveBeenLastCalledWith(null);
		expect(press(row, 'KeyJ', { metaKey: true }).defaultPrevented).toBe(false);

		press(row, 'KeyK', { metaKey: true });
		expect(press(terminal, 'KeyJ', { metaKey: true }).defaultPrevented).toBe(false);
		expect(reportSequence).toHaveBeenLastCalledWith(null);
		expect(invoke).not.toHaveBeenCalled();
	});

	it('takes a function key alone in the File Bar and gives an open picker its keys before the window', () => {
		const { invoke, invokeShortcut, pickerInput, row, terminal } = renderScopedShortcuts();

		expect(press(row, 'F4').defaultPrevented).toBe(true);
		expect(invoke).toHaveBeenCalledWith(NEXT_RESULT.definition, undefined);
		expect(press(terminal, 'F4').defaultPrevented).toBe(false);

		// A dialog keeps every key but those its picker declares.
		expect(press(pickerInput, 'KeyP', { metaKey: true, shiftKey: true }).defaultPrevented).toBe(
			true,
		);
		expect(invoke).toHaveBeenLastCalledWith(PICKER_PREVIOUS.definition, undefined);
		expect(press(pickerInput, 'KeyB', { metaKey: true }).defaultPrevented).toBe(false);
		expect(invokeShortcut).not.toHaveBeenCalled();
		expect(press(terminal, 'KeyP', { metaKey: true, shiftKey: true }).defaultPrevented).toBe(true);
		expect(invokeShortcut).toHaveBeenCalledOnce();
		expect(invoke).toHaveBeenCalledTimes(2);
	});

	it("runs a widget key outside its text fields and yields a code editor's or a tree's keys past wider scopes", () => {
		const { editor, invoke, invokeShortcut, renameField, row, terminal } = renderScopedShortcuts();

		expect(press(row, 'F2').defaultPrevented).toBe(true);
		expect(invoke).toHaveBeenCalledWith(RENAME.definition, EXPLORER_ACTION_SCOPE);
		expect(press(renameField, 'F2').defaultPrevented).toBe(false);
		expect(press(terminal, 'F2').defaultPrevented).toBe(false);
		expect(invoke).toHaveBeenCalledOnce();

		expect(press(editor, 'Enter', { metaKey: true, shiftKey: true }).defaultPrevented).toBe(false);
		expect(press(row, 'Enter', { metaKey: true, shiftKey: true }).defaultPrevented).toBe(false);
		expect(invokeShortcut).not.toHaveBeenCalled();
		expect(press(terminal, 'Enter', { metaKey: true, shiftKey: true }).defaultPrevented).toBe(true);
		expect(invokeShortcut).toHaveBeenCalledWith(
			expect.objectContaining({ shortcutId: 'workbench.panel.active.maximization.toggle' }),
			'keyboard',
		);
	});

	it('leaves a File Bar key to the editors it yields to and to the part that has it as well', () => {
		const { editor, invoke, row, searchBox } = renderScopedShortcuts();
		const keys = { altKey: true, metaKey: true };

		expect(press(row, 'KeyR', keys).defaultPrevented).toBe(true);
		expect(invoke).toHaveBeenCalledExactlyOnceWith(REVEAL.definition, undefined);
		expect(press(editor, 'KeyR', keys).defaultPrevented).toBe(false);
		expect(press(searchBox, 'KeyR', keys).defaultPrevented).toBe(false);
		expect(invoke).toHaveBeenCalledOnce();
	});

	it('never runs the window’s own shortcut on a key the File Bar binds, available or not', () => {
		const { editor, invoke, invokeShortcut, row, terminal } = renderScopedShortcuts();
		invoke.mockReturnValue(false);

		for (const inside of [row, editor]) {
			expect(press(inside, 'KeyW', { metaKey: true }).defaultPrevented).toBe(false);
		}
		expect(invoke).toHaveBeenCalledTimes(2);
		expect(invokeShortcut).not.toHaveBeenCalled();
		expect(press(terminal, 'KeyW', { metaKey: true }).defaultPrevented).toBe(true);
		expect(invokeShortcut).toHaveBeenCalledWith(
			expect.objectContaining({ shortcutId: 'workbench.terminal.active.close' }),
			'keyboard',
		);
	});

	it('leaves the press the browser pastes on to the browser, once while it is held', () => {
		const { invoke, row } = renderScopedShortcuts();
		const heard = vi.fn<(event: Event) => void>();
		row.addEventListener('keydown', heard);

		expect(press(row, 'KeyV', { key: 'v', metaKey: true }).defaultPrevented).toBe(false);
		expect(press(row, 'KeyV', { key: 'v', metaKey: true, repeat: true }).defaultPrevented).toBe(
			true,
		);
		expect(invoke).not.toHaveBeenCalled();
		expect(heard).not.toHaveBeenCalled();

		// On this layout the key of the letter K pastes nothing, so its binding runs the Action.
		expect(press(row, 'KeyV', { key: 'k', metaKey: true }).defaultPrevented).toBe(true);
		expect(invoke).toHaveBeenLastCalledWith(PASTE.definition, EXPLORER_ACTION_SCOPE);
		expect(press(row, 'KeyV', { altKey: true, key: 'v', metaKey: true }).defaultPrevented).toBe(
			true,
		);
		expect(invoke).toHaveBeenLastCalledWith(PASTE_OWN_KEY.definition, EXPLORER_ACTION_SCOPE);
	});
});

/** The overlay's text editor: the scope of its own Actions, inside the overlay's keyboard scope. */
const OVERLAY_EDITOR_ACTION_SCOPE = new ActionRuntime().createScope('code-editor');
const OVERLAY_SCOPE: WorkbenchKeyboardScope = { kind: 'file-overlay' };

/** Whether the editor's text has the keys, as Monaco's `hasTextFocus` says, rather than its find box. */
function editorTextFocused(): boolean {
	return document.activeElement?.getAttribute('aria-label') === 'Editor input';
}

/** Each operating system the editor's key table follows, by a user agent that names it. */
const OPERATING_SYSTEMS = [
	{
		name: 'macOS',
		platform: 'apple',
		userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
	},
	{ name: 'Windows', platform: 'standard', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
	{ name: 'Linux', platform: 'standard', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' },
] as const;

function OverlayEditorHarness({
	invokeShortcut,
	platform,
	scopes,
	yields,
}: {
	readonly invokeShortcut: (binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean;
	readonly platform: KeyboardShortcutPlatform;
	readonly scopes: WorkbenchShortcutScopes;
	readonly yields: readonly KeyboardShortcutChord[];
}) {
	const rootReference = useWorkbenchShortcuts(
		true,
		platform,
		defaultWorkbenchShortcutBindings(platform),
		invokeShortcut,
		() => false,
		scopes,
	);
	return createElement(
		WorkbenchKeyboardScopeContext.Provider,
		{ value: scopes.registry },
		createElement(
			'div',
			{ ref: rootReference },
			createElement(
				ScopedRegion,
				{ label: 'Overlay', scope: OVERLAY_SCOPE },
				createElement(
					ScopedRegion,
					{
						label: 'Editor',
						scope: {
							actionScope: OVERLAY_EDITOR_ACTION_SCOPE,
							hasTextFocus: editorTextFocused,
							kind: 'code-editor',
							yields,
						},
					},
					createElement('textarea', { 'aria-label': 'Editor input' }),
					createElement('textarea', { 'aria-label': 'Find input' }),
				),
			),
		),
	);
}

/** The overlay's editor with the Workbench's default bindings and the editor's key table. */
function renderOverlayEditor(platform: KeyboardShortcutPlatform, userAgent: string) {
	// No image shows, so its own Actions are not offered.
	const invoke = vi.fn<WorkbenchShortcutScopes['invoke']>(
		({ actionId }) => !actionId.startsWith('image-preview.'),
	);
	const invokeShortcut = vi.fn<(binding: WorkbenchShortcutBinding, source: 'keyboard') => boolean>(
		() => true,
	);
	const bindings = defaultWorkbenchScopedShortcutBindings(platform);
	const scopes: WorkbenchShortcutScopes = {
		bindings,
		invoke,
		registry: new WorkbenchKeyboardScopeRegistry(),
		reportSequence: () => undefined,
	};
	const table = codeEditorKeyChords(platform, userAgent);
	render(createElement(OverlayEditorHarness, { invokeShortcut, platform, scopes, yields: table }));
	return {
		bindings,
		editor: screen.getByRole('textbox', { name: 'Editor input' }),
		findInput: screen.getByRole('textbox', { name: 'Find input' }),
		invoke,
		invokeShortcut,
		table,
	};
}

/** Presses `chord` on `target` as the platform's keyboard reports it. */
function pressChord(
	target: Element,
	chord: KeyboardShortcutChord,
	platform: KeyboardShortcutPlatform,
): KeyboardEvent {
	const holds = (modifier: KeyboardShortcutChord['modifiers'][number]) =>
		chord.modifiers.includes(modifier);
	return press(target, chord.code, {
		altKey: holds('alt'),
		ctrlKey: holds('control') || (platform === 'standard' && holds('mod')),
		metaKey: holds('meta') || (platform === 'apple' && holds('mod')),
		shiftKey: holds('shift'),
	});
}

describe.each(OPERATING_SYSTEMS)(
	'the overlay’s text editor on $name',
	({ platform, userAgent }) => {
		it('leaves every key the editor binds to the editor, past the overlay, File Bar and window', () => {
			const { bindings, editor, invoke, invokeShortcut, table } = renderOverlayEditor(
				platform,
				userAgent,
			);
			// VS Code's own key in an editor that is not the editor's goes ahead of it.
			const taking = bindings.flatMap(({ definition, sequence: [chord, step] }) =>
				definition.scope === 'code-editor' && definition.editorTextFocus !== true && !step
					? [formatKeyboardShortcutChord(chord, platform)]
					: [],
			);
			const left = table.filter(
				(chord) => !taking.includes(formatKeyboardShortcutChord(chord, platform)),
			);

			const taken = left.filter((chord) => pressChord(editor, chord, platform).defaultPrevented);

			expect(left.length).toBeGreaterThan(0);
			expect(taken).toEqual([]);
			expect(invoke).not.toHaveBeenCalled();
			expect(invokeShortcut).not.toHaveBeenCalled();
		});

		it('runs the Workbench’s editor sequences in the editor’s Action scope', () => {
			const { bindings, editor, invoke } = renderOverlayEditor(platform, userAgent);
			const sequences = bindings.filter(({ definition }) => definition.scope === 'code-editor');
			editor.focus();

			const missed = sequences.filter(({ definition, sequence }) => {
				const taken = sequence.every((step) => pressChord(editor, step, platform).defaultPrevented);
				const last = invoke.mock.lastCall;
				return !taken || last?.[0] !== definition || last[1] !== OVERLAY_EDITOR_ACTION_SCOPE;
			});

			expect(sequences.length).toBeGreaterThan(0);
			expect(missed.map(({ definition }) => definition.shortcutId)).toEqual([]);
			expect(invoke).toHaveBeenCalledTimes(sequences.length);
		});

		it('runs from the find box only the keys VS Code binds without the editor’s text focus', () => {
			const { bindings, editor, findInput, invoke } = renderOverlayEditor(platform, userAgent);
			const pressShortcut = (target: HTMLElement, shortcutId: WorkbenchScopedShortcutId) => {
				const binding = bindings.find(({ definition }) => definition.shortcutId === shortcutId);
				if (binding === undefined) throw new Error(shortcutId);
				target.focus();
				const taken = binding.sequence.every(
					(step) => pressChord(target, step, platform).defaultPrevented,
				);
				expect(taken).toBe(true);
				return binding.definition;
			};

			pressShortcut(findInput, 'code-editor.toggle-fold');
			pressShortcut(findInput, 'code-editor.add-line-comment');
			expect(invoke).not.toHaveBeenCalled();
			const findMatch = pressShortcut(findInput, 'code-editor.move-selection-to-next-find-match');
			expect(invoke).toHaveBeenLastCalledWith(findMatch, OVERLAY_EDITOR_ACTION_SCOPE);
			const closeAll = pressShortcut(findInput, 'file-overlay.tab.close-all.held-modifier');
			expect(invoke).toHaveBeenLastCalledWith(closeAll, undefined);
			const toggleFold = pressShortcut(editor, 'code-editor.toggle-fold');
			expect(invoke).toHaveBeenLastCalledWith(toggleFold, OVERLAY_EDITOR_ACTION_SCOPE);
			expect(invoke).toHaveBeenCalledTimes(3);
		});

		it('gives F1 to Action search and the font size keys to the editor zoom, as the File Bar does', () => {
			const { editor, invoke, invokeShortcut } = renderOverlayEditor(platform, userAgent);

			for (const shortcutId of [
				'workbench.search.actions.open.in-file-bar',
				'code-editor.font-zoom-in',
				'code-editor.font-zoom-out',
			] as const satisfies readonly WorkbenchScopedShortcutId[]) {
				const definition = WORKBENCH_SCOPED_SHORTCUT_ENTRIES.find(
					(entry) => entry.shortcutId === shortcutId,
				);
				const defaults: WorkbenchScopedShortcutDefinition['defaults'] | undefined =
					definition?.defaults;
				const step = defaults?.[platform]?.[0];
				if (definition === undefined || step === undefined) throw new Error(shortcutId);
				expect(pressChord(editor, step, platform).defaultPrevented).toBe(true);
				expect(invoke).toHaveBeenLastCalledWith(definition, undefined);
			}
			expect(invokeShortcut).not.toHaveBeenCalled();
		});
	},
);
