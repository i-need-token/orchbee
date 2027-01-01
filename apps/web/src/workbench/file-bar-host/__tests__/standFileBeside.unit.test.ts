import { describe, expect, it, vi } from 'vitest';

import type { WorkbenchAuthority } from '../../types/workbench-authority';
import { standFileBeside } from '../standFileBeside';

type Open = Parameters<typeof standFileBeside>[0]['open'];
type ChangeAreas = NonNullable<WorkbenchAuthority['changeAreas']>;

const source = { panelId: 'panel-source', tabId: 'tab-source', terminalContextId: 'area' };
const opened = {
	contentId: 'preview',
	existing: false,
	panelId: 'panel-new',
	tabId: 'tab-source',
	terminalContextId: 'area',
};
const stood = {
	contentId: 'preview',
	place: { panelId: 'panel-new', tabId: 'tab-source', terminalContextId: 'area' },
};

describe('standFileBeside', () => {
	it('moves the view another Tab shows instead of opening a second', async () => {
		const open = vi.fn<Open>();
		const changeAreas = vi
			.fn<ChangeAreas>()
			.mockResolvedValue({ kind: 'completed', value: opened });
		const elsewhere = { panelId: 'panel-old', tabId: 'tab-old', terminalContextId: 'area' };

		expect(
			await standFileBeside({
				changeAreas,
				existing: { contentId: 'preview', place: elsewhere },
				open,
				source,
			}),
		).toEqual(stood);
		expect(open).not.toHaveBeenCalled();
		expect(changeAreas).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
			...elsewhere,
			contentId: 'preview',
			destination: {
				direction: 'right',
				kind: 'split',
				tabId: 'tab-source',
				targetPanelId: 'panel-source',
				terminalContextId: 'area',
			},
			type: 'content-move',
		});
	});

	it('refuses only an open that changed nothing', async () => {
		const answer = async (result: Awaited<ReturnType<Open>>) =>
			standFileBeside({
				changeAreas: undefined,
				existing: null,
				open: vi.fn<Open>().mockResolvedValue(result),
				source,
			});

		expect(await answer({ kind: 'unsupported' })).toBe('refused');
		expect(await answer({ code: 'resource-limit', kind: 'blocked' })).toBe('refused');
		expect(await answer({ failure: { code: 'unconfirmed' }, kind: 'failed' })).toBe('failed');
	});
});
