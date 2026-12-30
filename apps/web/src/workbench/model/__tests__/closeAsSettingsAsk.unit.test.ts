import { describe, expect, it, vi } from 'vitest';

import type {
	WorkbenchAuthority,
	WorkbenchAuthorityClosure,
} from '../../types/workbench-authority';
import { closeAsSettingsAsk } from '../closeAsSettingsAsk';

const PANEL = { panelId: 'panel', tabId: 'tab', terminalContextId: 'area' };
const TABS = { tabIds: ['tab', 'other'], terminalContextId: 'area' };

describe('closeAsSettingsAsk', () => {
	it.each<{
		readonly asked: WorkbenchAuthorityClosure;
		readonly unasked: WorkbenchAuthorityClosure;
	}>([
		{
			asked: { ...TABS, type: 'tabs-close-if-idle' },
			unasked: { ...TABS, type: 'tabs-close' },
		},
		{
			asked: { ...PANEL, presentationId: 'child', type: 'panel-close-if-idle' },
			unasked: { ...PANEL, presentationId: 'child', type: 'panel-close' },
		},
		{
			asked: { ...PANEL, contentId: 'content', type: 'content-close-if-idle' },
			unasked: { ...PANEL, contentId: 'content', type: 'content-close' },
		},
		// Closing a Workspace asks whatever the setting says.
		{
			asked: { type: 'workspace-close-if-idle', workspaceId: 'workspace' },
			unasked: { type: 'workspace-close-if-idle', workspaceId: 'workspace' },
		},
	])('sends $asked.type as $unasked.type only while nothing asks', async ({ asked, unasked }) => {
		const close = vi.fn<WorkbenchAuthority['close']>(async () => ({ kind: 'completed' }));
		let asks = true;
		const authority = closeAsSettingsAsk({ close } as unknown as WorkbenchAuthority, () => asks);
		const context = { markCommitted: () => undefined, signal: new AbortController().signal };

		await authority.close(context, asked);
		asks = false;
		await authority.close(context, asked);

		expect(close.mock.calls.map(([, closure]) => closure)).toEqual([asked, unasked]);
	});
});
