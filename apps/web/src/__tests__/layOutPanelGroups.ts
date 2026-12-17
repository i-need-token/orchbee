import { vi } from 'vitest';

const PANEL = '[data-slot="resizable-panel"]';

function siblings(element: Element): readonly Element[] {
	return [...(element.parentElement?.children ?? [])];
}

function share(panel: Element): number {
	return panel instanceof HTMLElement ? Number(panel.style.flexGrow || 1) : 0;
}

/**
 * Lays the panel groups out as a browser does, which jsdom never does: a group's children stand in a
 * row, and its panels split its width by their shares. Every group is `width` wide. The test restores
 * the mocks.
 */
export function layOutPanelGroups(width: () => number): void {
	vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(
		function (this: HTMLElement) {
			return siblings(this).indexOf(this);
		},
	);
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
		function (this: HTMLElement) {
			if (!this.matches(PANEL)) return 0;
			const panels = siblings(this).filter((child) => child.matches(PANEL));
			return (width() * share(this)) / panels.reduce((sum, panel) => sum + share(panel), 0);
		},
	);
}
