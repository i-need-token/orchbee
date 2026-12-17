// @vitest-environment jsdom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { FloatingFrameRegions } from '../../model';
import {
	useFloatingFrameRegions,
	type FloatingFrameRegionElements,
} from '../useFloatingFrameRegions';

beforeEach(() => {
	vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
	vi.stubGlobal(
		'ResizeObserver',
		class {
			public disconnect(): void {}
			public observe(): void {}
		},
	);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test('a frame follows the terminal area from its mount on, also to an element made anew', () => {
	const seen: (FloatingFrameRegions | null)[] = [];
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function measured(this: HTMLElement) {
			return new DOMRect(0, 0, this.isConnected ? Number(this.dataset['width'] ?? 0) : 0, 0);
		},
	);
	function Frame({
		elements,
	}: {
		readonly elements: FloatingFrameRegionElements;
	}): React.ReactNode {
		seen.push(useFloatingFrameRegions(elements, false, 'right', true));
		return null;
	}
	function Workbench({ width }: { readonly width: number }): React.ReactNode {
		const root = React.useRef<HTMLDivElement>(null);
		const sidebar = React.useRef<HTMLDivElement>(null);
		const [terminalArea, setTerminalArea] = React.useState<HTMLDivElement | null>(null);
		const elements = React.useMemo(() => ({ root, sidebar, terminalArea }), [terminalArea]);
		return (
			<div ref={root}>
				<Frame elements={elements} />
				<div data-width={width} key={width} ref={setTerminalArea} />
			</div>
		);
	}
	const host = document.body.appendChild(document.createElement('div'));
	const root = createRoot(host);

	act(() => root.render(<Workbench width={600} />));
	expect(seen.at(-1)?.terminal.width).toBe(600);

	act(() => root.render(<Workbench width={800} />));
	expect(seen.at(-1)?.terminal.width).toBe(800);

	act(() => root.unmount());
	host.remove();
});
