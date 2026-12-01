// @vitest-environment jsdom

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VirtualTreeModel } from '../model/VirtualTreeModel';
import type { VirtualTreeRow } from '../model/virtual-tree-types';
import { VirtualTree } from '../VirtualTree';

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const controlKey = ({ key }: VirtualTreeRow<string, string>): string | null =>
	key.startsWith('input') ? key : null;

/** A tree of one level whose rows named `input` hold an input, in a view that shows ten rows. */
async function showTree(items: readonly string[]) {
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
	let current = items;
	const model = new VirtualTreeModel<string, string>({
		input: 'tree',
		source: {
			children: () => current,
			hasChildren: (item) => item === 'tree',
			key: (item) => item,
		},
	});
	await model.refresh(null);
	render(
		<VirtualTree
			controlKey={controlKey}
			label='Tree'
			model={model}
			platform='standard'
			renderRow={({ element }) =>
				element.startsWith('input') ? <input aria-label={element} /> : element
			}
		/>,
	);
	act(() => resize());
	return {
		change: async (next: readonly string[]): Promise<void> => {
			current = next;
			await act(() => model.refresh(null));
		},
	};
}

describe('a row that holds its own controls', () => {
	it('keeps their focus and what they hold as rows come, go and move around it', async () => {
		const { change } = await showTree(['input one', 'a', 'input two', 'b']);
		const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'input two' });
		input.focus();
		input.value = 'typed';
		for (const items of [
			['input one', 'a', 'new', 'newer', 'input two', 'b'],
			['input two', 'b'],
			['input two', 'b', 'input three', 'input one'],
			['input three', 'input one', 'input two'],
		]) {
			await change(items);
			expect(document.activeElement).toBe(input);
			expect(input.value).toBe('typed');
			const row = input.closest('[role="treeitem"]');
			expect(row?.getAttribute('aria-posinset')).toBe(String(items.indexOf('input two') + 1));
		}
		await change(['b']);
		expect(screen.queryByRole('textbox')).toBeNull();
	});
});
