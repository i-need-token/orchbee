import { terminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it } from 'vitest';

import { machineTerminals } from '../machineTerminals';
import type { PlacedPanel } from '../workbench-file-content-places';

function terminal(id: string) {
	return {
		currentCwd: null,
		lifecycle: { kind: 'running' },
		naturalTitle: null,
		presentationId: terminalPresentationId(id),
		title: id,
	} as const;
}

/** A Tab of one Panel with a main terminal and its children, by their Presentations. */
function placed(main: string, ...children: readonly string[]): PlacedPanel {
	return {
		panel: {
			content: {
				activeChildPresentationId: null,
				childPresentations: children.map(terminal),
				kind: 'terminal',
				primaryPresentation: terminal(main),
			},
			id: `panel-${main}`,
			kind: 'panel',
		},
		tabId: `tab-${main}`,
		terminalContextId: 'area',
	};
}

const MACHINES: Readonly<Record<string, string>> = {
	'child-on-box': 'box',
	'child-on-mini': 'mini',
	'main-here': 'local',
	'main-on-box': 'box',
};

function machineOf(id: string): string {
	return MACHINES[id] ?? 'local';
}

describe('machineTerminals', () => {
	it('finds a machine that only a child terminal runs on', () => {
		const terminalOn = machineTerminals([placed('main-here', 'child-on-mini')], machineOf);

		expect(terminalOn('mini')).toBe('child-on-mini');
		expect(terminalOn('box')).toBeUndefined();
	});

	it('prefers a main terminal, which outlasts a child, wherever its Panel stands', () => {
		const panels = [placed('main-here', 'child-on-box'), placed('main-on-box')];

		expect(machineTerminals(panels, machineOf)('box')).toBe('main-on-box');
	});
});
