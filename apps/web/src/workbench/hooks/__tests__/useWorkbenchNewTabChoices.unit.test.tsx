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

/** Opens menus that list Agents one after another, and counts the lookups each asks a machine for. */
function lookupsOfMenus({
	checkedAt = 1,
	startable = true,
	told = true,
}: {
	readonly checkedAt?: number;
	readonly startable?: boolean;
	/** The Session tells the Agents of the machine the menus start on. */
	readonly told?: boolean;
}): Readonly<Record<'childList' | 'newTab' | 'panelMenu' | 'panelMenuAgain', number>> {
	const lookForAgentsOn = vi.fn<(machine: string) => void>();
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
	const agentsOn = (machine: string) => (told && machine === 'studio' ? agents : undefined);
	const launchProfiles = { getSnapshot: () => profiles, subscribe };
	const machines = { child: () => 'studio', tab: 'studio' };
	const { result } = renderHook(
		() =>
			useWorkbenchNewTabChoices({
				agentsOn,
				childTerminalActions: true,
				createChildTerminal: () => undefined,
				createTabIn: () => undefined,
				createWebPageIn: undefined,
				inWorkspace: true,
				launchProfiles,
				lookForAgentsOn,
				machines,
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
		lookForAgentsOn.mockClear();
		open();
		return lookForAgentsOn.mock.calls.filter(([machine]) => machine === 'studio').length;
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
		// Another machine's clock may be ahead, which makes none of its lookups recent for as long.
		expect(lookupsOfMenus({ checkedAt: Date.now() + 3_600_000 }).panelMenu).toBe(1);
	});

	it('looks for none where the menus list none', () => {
		const none = { childList: 0, newTab: 0, panelMenu: 0, panelMenuAgain: 0 };
		expect(lookupsOfMenus({ told: false })).toEqual(none);
		expect(lookupsOfMenus({ startable: false })).toEqual(none);
	});
});
