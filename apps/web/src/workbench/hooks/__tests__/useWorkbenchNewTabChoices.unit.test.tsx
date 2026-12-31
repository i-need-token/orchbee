// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import {
	BUILT_IN_USER_LAUNCH_PROFILE_ID,
	UserLaunchProfileCatalogSchema,
} from '@orchbee/workbench-client-protocol';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkbenchAgentCatalogSnapshot } from '../../types/workbench-agent-start';
import { useWorkbenchNewTabChoices } from '../useWorkbenchNewTabChoices';

afterEach(cleanup);

/** Opens menus that list Agents one after another, and counts the lookups each asks for. */
function lookupsOfMenus({
	checkedAt = 1,
	elsewhere = false,
	startable = true,
}: {
	readonly checkedAt?: number;
	readonly elsewhere?: boolean;
	readonly startable?: boolean;
}): Readonly<Record<'childList' | 'newTab' | 'panelMenu' | 'panelMenuAgain', number>> {
	const refresh = vi.fn<() => void>();
	// No Agent is installed yet: the first one is what a lookup has to find.
	const agents: WorkbenchAgentCatalogSnapshot = {
		agents: [],
		lookup: { checkedAt, status: 'complete' },
		recent: [],
		startable,
	};
	const profiles = UserLaunchProfileCatalogSchema.parse({
		defaultProfileId: BUILT_IN_USER_LAUNCH_PROFILE_ID,
		profiles: [
			{
				command: { kind: 'system-shell', login: true },
				id: BUILT_IN_USER_LAUNCH_PROFILE_ID,
				name: null,
			},
		],
		version: 1,
	});
	const subscribe = () => () => undefined;
	const agentCatalog = { getSnapshot: () => agents, refresh, subscribe };
	const launchProfiles = { getSnapshot: () => profiles, subscribe };
	const places = { child: () => elsewhere, tab: elsewhere };
	const { result } = renderHook(
		() =>
			useWorkbenchNewTabChoices({
				agentCatalog,
				childTerminalActions: true,
				createChildTerminal: () => undefined,
				createTabIn: () => undefined,
				createWebPageIn: undefined,
				elsewhere: places,
				inWorkspace: true,
				launchProfiles,
				startAgentIn: () => undefined,
				startAgentInTerminal: () => undefined,
				startConversation: () => undefined,
			}),
		{
			wrapper: ({ children }: { readonly children: ReactNode }) => (
				<OrchbeeI18nProvider locale='en-US'>{children}</OrchbeeI18nProvider>
			),
		},
	);
	const child = result.current.childTerminalCreation('panel');
	const asked = (open: () => void) => {
		refresh.mockClear();
		open();
		return refresh.mock.calls.length;
	};
	const panelMenu = asked(() => child?.lookForAgents('panel-menu'));
	const panelMenuAgain = asked(() => child?.lookForAgents('panel-menu'));
	const childList = asked(() => child?.lookForAgents('list'));
	const newTab = asked(() => {
		for (const section of result.current.newTabSections('area', undefined, undefined) ?? []) {
			section.onMenuOpen?.();
		}
	});
	return { childList, newTab, panelMenu, panelMenuAgain };
}

describe('useWorkbenchNewTabChoices', () => {
	it('looks for installed Agents as each list of them opens, and as a Panel menu does after a while', () => {
		// One lookup runs the login shell, and a terminal's right-click menu opens to copy and paste too.
		expect(lookupsOfMenus({})).toEqual({
			childList: 1,
			newTab: 1,
			panelMenu: 1,
			panelMenuAgain: 0,
		});
		expect(lookupsOfMenus({ checkedAt: Date.now() - 30_000 })).toEqual({
			childList: 1,
			newTab: 1,
			panelMenu: 0,
			panelMenuAgain: 0,
		});
	});

	it('looks for none where the menus list none', () => {
		const none = { childList: 0, newTab: 0, panelMenu: 0, panelMenuAgain: 0 };
		expect(lookupsOfMenus({ elsewhere: true })).toEqual(none);
		expect(lookupsOfMenus({ startable: false })).toEqual(none);
	});
});
