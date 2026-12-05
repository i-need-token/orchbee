import { ActionRuntime, defineAction, noActionInput } from '@orchbee/actions';
import { createOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { describe, expect, it } from 'vitest';

import { WORKBENCH_ACTION_IDS } from '../../../../actions/workbench-action-ids';
import { projectWorkbenchSearchCatalog } from '../project-workbench-search-catalog';

describe('Workbench search catalog projection', () => {
	it('projects Settings and each Action once, from the terminal in focus', () => {
		const runtime = new ActionRuntime();
		const scope = runtime.createScope('workbench');
		const terminalScopes = [
			runtime.createScope('terminal:left', scope),
			runtime.createScope('terminal:right', scope),
		];
		const execution = {
			concurrency: 'parallel' as const,
			concurrencyKey: () => 'test',
			mode: 'foreground' as const,
		};
		runtime.register(
			scope,
			defineAction({
				category: { id: 'navigation', title: workbenchMessages.actionCategoryNavigation },
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: { execute: () => ({ kind: 'completed' }) },
				id: WORKBENCH_ACTION_IDS.openSettings,
				input: noActionInput,
				title: workbenchMessages.settings,
			}),
		);
		for (const terminalScope of terminalScopes) {
			runtime.register(
				terminalScope,
				defineAction({
					category: { id: 'terminal', title: workbenchMessages.actionCategoryTerminal },
					execution,
					getAvailability: () => ({ kind: 'enabled' }),
					handler: { execute: () => ({ kind: 'completed' }) },
					id: 'terminal.clipboard.paste',
					input: noActionInput,
					title: { defaultMessage: 'Paste', id: 'test.terminal.paste' },
				}),
			);
		}

		const catalog = projectWorkbenchSearchCatalog({
			argumentPickerForAction: () => undefined,
			focusScopeId: 'terminal:right',
			intl: createOrchbeeIntl('en-US'),
			runtime,
			scope,
			shortcutLabelForAction: (actionId) => {
				if (actionId === WORKBENCH_ACTION_IDS.openSettings) return '⌘,';
				return actionId === 'terminal.clipboard.paste' ? '⌘V' : undefined;
			},
		});

		expect(catalog.settingsResults).toMatchObject([
			{
				actionId: WORKBENCH_ACTION_IDS.openSettings,
				groupLabel: 'Settings',
				icon: { kind: 'product', name: 'settings' },
				label: 'Settings',
				providerId: 'settings',
				shortcut: '⌘,',
			},
		]);
		const pastes = catalog.actionResults.filter(
			(result) => result.actionId === 'terminal.clipboard.paste',
		);
		expect(pastes).toMatchObject([{ shortcut: '⌘V' }]);
		const invocation = pastes[0]?.invocation;
		expect(invocation?.kind === 'ready' && invocation.prepared.invocation.scope).toBe(
			terminalScopes[1],
		);
	});
});
