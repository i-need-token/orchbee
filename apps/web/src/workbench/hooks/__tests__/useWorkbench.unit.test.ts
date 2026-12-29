import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { ActionRuntime } from '@orchbee/actions';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
	createSnapshotRuntime,
	oneWorkspaceSnapshot,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchLayoutStorage } from '../../../workbench-layout-storage';
import { inertWorkbenchAuthority } from '../../../__tests__/inertWorkbenchAuthority';
import { defaultWorkbenchShortcutBindings } from '../../utils/workbench-shortcuts';
import { useWorkbench } from '../useWorkbench';
import { resolveWorkbenchConfiguredCommandKeys } from '../../model/workbench-configured-command-keys';

const NO_CONFIGURED_COMMAND_KEYS = resolveWorkbenchConfiguredCommandKeys([], [], 'apple');

interface WorkbenchHarnessProps {
	readonly actionRuntime: ActionRuntime;
	readonly isUserInteraction: boolean;
	readonly storage: WorkbenchLayoutStorage;
}

function WorkbenchHarness({ actionRuntime, isUserInteraction, storage }: WorkbenchHarnessProps) {
	const workbench = useWorkbench({
		actionRuntime,
		authority: inertWorkbenchAuthority(),
		configuredCommandCatalog: [],
		configuredCommandKeys: NO_CONFIGURED_COMMAND_KEYS,
		isShortcutScopeActive: true,
		nameTerminals: () => [],
		onSettings: undefined,
		projectWorkspaceRuntime: createSnapshotRuntime(oneWorkspaceSnapshot(1, [snapshotTab(1)])),
		searchFilesOffered: false,
		session: null,
		shortcutBindings: defaultWorkbenchShortcutBindings('apple'),
		shortcutPlatform: 'apple',
		storage,
		terminalElsewhere: () => false,
		terminalSurfaceAvailable: false,
		webPagesShown: false,
	});
	workbench.leftPanelReference.current = {
		collapse: () => undefined,
		expand: () => undefined,
		getSize: () => ({ asPercentage: 25, inPixels: 318.4 }),
		isCollapsed: () => false,
		resize: () => undefined,
	};
	workbench.onLayoutChanged({}, { isUserInteraction });
	return `${workbench.leftPanelSize} ${workbench.sidebarToggleLabel} ${workbench.sidebarShortcutLabel} ${workbench.searchShortcutLabel} ${workbench.settingsShortcutLabel}`;
}

function renderHarness(storage: WorkbenchLayoutStorage, isUserInteraction: boolean): string {
	return renderToStaticMarkup(
		createElement(
			OrchbeeI18nProvider,
			{ locale: 'en-US' },
			createElement(WorkbenchHarness, {
				actionRuntime: new ActionRuntime(),
				isUserInteraction,
				storage,
			}),
		),
	);
}

describe('useWorkbench', () => {
	it('prepares the restored layout, localized action, and platform shortcut', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();
		const markup = renderHarness(
			{
				getItem: (key) =>
					key === 'orchbee:workbench:left-panel-width:v1' ? '{"width":320}' : null,
				setItem,
			},
			false,
		);

		expect(markup).toContain('320px Hide Sidebar ⌘B ');
		expect(markup).toMatch(/ ⌘,$/u);
		expect(setItem).not.toHaveBeenCalled();
	});

	it('writes the latest width after a completed user interaction', () => {
		const setItem = vi.fn<(key: string, value: string) => void>();

		renderHarness({ getItem: () => null, setItem }, true);

		expect(setItem).toHaveBeenCalledWith('orchbee:workbench:left-panel-width:v1', '{"width":318}');
	});
});
