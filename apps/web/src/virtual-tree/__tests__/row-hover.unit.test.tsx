// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	WorkbenchKeyboardScopeContext,
	WorkbenchKeyboardScopeRegistry,
} from '../../workbench-keyboard-scopes';
import { VirtualTreeModel } from '../model/VirtualTreeModel';
import { VirtualTree } from '../VirtualTree';

const ROW_HEIGHT = 22;
const ITEMS = Array.from({ length: 100 }, (_, index) => `row ${index}`);

beforeEach(() => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
		function rectOf(this: Element) {
			const index = this.getAttribute('data-row-index');
			return index === null
				? new DOMRect(0, 0, 300, 220)
				: new DOMRect(0, Number(index) * ROW_HEIGHT, 300, ROW_HEIGHT);
		},
	);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

/** A list whose rows say their names as their hovers, in a view that shows ten rows. */
async function showList(platform: 'apple' | 'standard') {
	let resize = (): void => undefined;
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: (entries: readonly { contentRect: DOMRectReadOnly }[]) => void) {
				resize = () => callback([{ contentRect: new DOMRect(0, 0, 300, 220) }]);
			}
			public disconnect(): void {}
			public observe(_target: Element): void {}
			public unobserve(_target: Element): void {}
		},
	);
	const model = new VirtualTreeModel<string, string>({
		input: 'list',
		source: {
			children: () => ITEMS,
			hasChildren: (item) => item === 'list',
			key: (item) => item,
		},
	});
	await model.refresh(null);
	const registry = new WorkbenchKeyboardScopeRegistry();
	render(
		<WorkbenchKeyboardScopeContext.Provider value={registry}>
			<VirtualTree
				keyboardScope={{ widget: 'list' }}
				label='List'
				model={model}
				platform={platform}
				renderRow={({ element }) => <span data-tree-hover={`hover of ${element}`}>{element}</span>}
			/>
		</WorkbenchKeyboardScopeContext.Provider>,
	);
	act(() => resize());
	const tree = screen.getByRole('tree');
	return {
		model,
		point: (item: string): void => {
			fireEvent(
				screen.getByText(item),
				new MouseEvent('pointerover', { bubbles: true, buttons: 0, clientX: 40 }),
			);
		},
		rest: (milliseconds: number): void => {
			act(() => vi.advanceTimersByTime(milliseconds));
		},
		showByKey: (): void => {
			const { scope } = registry.scopesAt(tree)[0] ?? {};
			act(() => (scope?.kind === 'widget' ? scope.showHover?.() : undefined));
		},
		shown: (): string | null => screen.queryByRole('tooltip')?.textContent ?? null,
		tree,
	};
}

describe('the hover of a list’s rows', () => {
	it.each([
		['standard', 500],
		['apple', 1500],
	] as const)('waits VS Code’s delay on %s', async (platform, delay) => {
		const list = await showList(platform);
		list.point('row 2');
		list.rest(delay - 50);
		expect(list.shown()).toBeNull();
		list.rest(50);
		expect(list.shown()).toBe('hover of row 2');
	});

	it.each([
		['a press', (tree: HTMLElement) => fireEvent.pointerDown(tree)],
		['the context menu', (tree: HTMLElement) => fireEvent.contextMenu(tree)],
		['a scroll', (tree: HTMLElement) => fireEvent.wheel(tree, { deltaY: 44 })],
		['a key nothing takes', (tree: HTMLElement) => fireEvent.keyDown(tree, { key: 'F13' })],
		['the window going behind', () => fireEvent(window, new Event('blur'))],
	])('goes at %s', async (_name, act_) => {
		const list = await showList('standard');
		list.point('row 2');
		list.rest(500);
		expect(list.shown()).toBe('hover of row 2');
		act_(screen.getByText('row 2'));
		list.rest(300);
		expect(list.shown()).toBeNull();
	});

	it('gives the keys to the focused row’s hover and takes them back as it goes', async () => {
		const list = await showList('standard');
		act(() => {
			list.tree.focus();
			list.model.setFocus('row 3');
		});
		list.showByKey();
		expect(list.shown()).toBe('hover of row 3');
		const card = screen.getByRole('tooltip');
		expect(document.activeElement).toBe(card);
		fireEvent.keyDown(card, { key: 'Tab' });
		expect(document.activeElement).toBe(card);
		fireEvent.keyDown(card, { key: 'Escape' });
		list.rest(300);
		expect(list.shown()).toBeNull();
		expect(document.activeElement).toBe(list.tree);
	});
});
