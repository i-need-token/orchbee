// @vitest-environment jsdom
import { ActionRuntime } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { TooltipProvider } from '@orchbee/ui/components';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { TerminalSettingsController } from '../../terminal-settings';
import { KeyboardShortcutSettingsController } from '../../keyboard-shortcuts';
import { ApplicationLocaleController } from '../../application-locale';
import {
	WorkbenchUpdateCheckModel,
	type WorkbenchClientBuild,
	type WorkbenchClientUpdate,
	type WorkbenchUpdateOffer,
	type WorkbenchUpdateCheckAction,
	type WorkbenchUpdateCheckAnswer,
	type WorkbenchUpdateProgress,
	type WorkbenchUpdateWait,
} from '../../workbench';
import {
	createSnapshotRuntime,
	workbenchSnapshot,
} from '../../__tests__/server-workbench-snapshot';
import { WebApplication } from '../WebApplication';
import { inertWorkbenchAuthority } from '../../__tests__/inertWorkbenchAuthority';
import { memoryUserSettings } from '../../__tests__/memoryUserSettings';

describe('WebApplication', () => {
	it('renders the Workbench before the Server holds any Workspace', async () => {
		stubBrowserLayout();
		const actionRuntime = new ActionRuntime();
		const projectWorkspaceRuntime = createSnapshotRuntime(
			workbenchSnapshot(1, { workspaces: [] }, []),
		);
		const terminalSettingsController = new TerminalSettingsController({
			themeTarget: document.createElement('div'),
			userSettings: memoryUserSettings(),
		});
		const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
			platform: 'apple',
			storage: { getItem: () => null, setItem: () => undefined },
		});
		const applicationLocaleController = createApplicationLocaleController();
		const container = document.createElement('div');
		document.body.append(container);
		const root = createRoot(container);
		onTestFinished(async () => {
			await React.act(async () => root.unmount());
			container.remove();
			actionRuntime.dispose();
			keyboardShortcutSettingsController.dispose();
			terminalSettingsController.dispose();
			applicationLocaleController.dispose();
		});
		await React.act(async () =>
			root.render(
				<OrchbeeI18nProvider locale='en-US'>
					<TooltipProvider>
						<WebApplication
							actionRuntime={actionRuntime}
							applicationLocaleController={applicationLocaleController}
							authority={inertAuthority}
							keyboardShortcutSettingsController={keyboardShortcutSettingsController}
							projectWorkspaceRuntime={projectWorkspaceRuntime}
							shortcutPlatform='apple'
							terminalSettingsController={terminalSettingsController}
						/>
					</TooltipProvider>
				</OrchbeeI18nProvider>,
			),
		);

		const shows = (slot: string) => container.querySelector(`[data-slot="${slot}"]`) !== null;
		expect(shows('workbench-left-panel')).toBe(true);
		expect(shows('workbench-right-panel')).toBe(true);
		// As in the TUI, the main area stays blank: no Tab Strip and no statement.
		expect(container.querySelector('[role="tablist"]')).toBeNull();
		expect(shows('workbench-empty-workspace')).toBe(false);
		expect(shows('workbench-sidebar-project')).toBe(false);
		expect(shows('workbench-sidebar-workspace')).toBe(false);
	});
});

const inertAuthority = inertWorkbenchAuthority();

/** What mounting needs and jsdom lacks. */
function stubBrowserLayout(): void {
	class TestResizeObserver {
		public disconnect(): void {}
		public observe(_target: Element): void {}
		public unobserve(_target: Element): void {}
	}
	vi.stubGlobal('ResizeObserver', TestResizeObserver);
	Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
		configurable: true,
		value: true,
	});
	onTestFinished(() => {
		vi.unstubAllGlobals();
		Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
			configurable: true,
			value: false,
		});
	});
}

function createApplicationLocaleController(): ApplicationLocaleController {
	return new ApplicationLocaleController({
		documentElement: { dir: '', lang: '' },
		preferredLocales: ['en-US'],
		userSettings: memoryUserSettings(),
	});
}

// Covers the live application boundary: file notice -> Settings -> the file is fixed.
it.each(['en-US', 'zh-CN'] as const)(
	'opens recovery from the main window and clears it once the file is fixed in %s',
	async (locale) => {
		stubBrowserLayout();
		const control = memoryUserSettings({
			file: { column: 3, line: 7, reason: 'invalid-toml', status: 'syntax-error' },
		});
		const actionRuntime = new ActionRuntime();
		const terminalSettingsController = new TerminalSettingsController({
			themeTarget: document.createElement('div'),
			userSettings: control,
		});
		const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: { getItem: () => null, setItem: () => undefined },
		});
		const applicationLocaleController = createApplicationLocaleController();
		const container = document.createElement('div');
		document.body.append(container);
		const root = createRoot(container);
		onTestFinished(async () => {
			await React.act(async () => root.unmount());
			container.remove();
			actionRuntime.dispose();
			terminalSettingsController.dispose();
			keyboardShortcutSettingsController.dispose();
			applicationLocaleController.dispose();
		});
		await React.act(async () =>
			root.render(
				<OrchbeeI18nProvider locale={locale}>
					<TooltipProvider>
						<WebApplication
							actionRuntime={actionRuntime}
							applicationLocaleController={applicationLocaleController}
							authority={inertAuthority}
							keyboardShortcutSettingsController={keyboardShortcutSettingsController}
							projectWorkspaceRuntime={createSnapshotRuntime(
								workbenchSnapshot(1, { workspaces: [] }, []),
							)}
							shortcutPlatform='standard'
							terminalSettingsController={terminalSettingsController}
						/>
					</TooltipProvider>
				</OrchbeeI18nProvider>,
			),
		);
		const notice = container.querySelector<HTMLButtonElement>(
			'[data-slot="workbench-status-notice"] button',
		);
		expect(notice).not.toBeNull();
		expect(terminalSettingsController.getSnapshot().open).toBe(false);
		await React.act(async () => notice?.click());
		expect(terminalSettingsController.getSnapshot().open).toBe(true);
		expect(container.querySelector('[data-slot="workbench-status-notice"] button')).toBeNull();
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-settings-close]')?.click(),
		);
		const returnedNotice = container.querySelector<HTMLButtonElement>(
			'[data-slot="workbench-status-notice"] button',
		);
		expect(returnedNotice).not.toBeNull();
		await React.act(async () => returnedNotice?.click());

		await React.act(async () => control.setFile({ status: 'ok' }));
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-settings-close]')?.click(),
		);

		expect(container.querySelector('[data-slot="workbench-status-notice"] button')).toBeNull();
	},
);

// Regression for 0.1.0-beta.15/beta.16: drives the real WebApplication + Workbench + Settings ›
// About composition through one unmocked ActionRuntime, verifying manual check failure recovery and
// Update execution from both surfaces.
it.each(['en-US', 'zh-CN'] as const)(
	'wires Check for updates, the failed-check installer escape hatch, and both Update buttons through the root ActionRuntime in %s',
	async (locale) => {
		stubBrowserLayout();
		Object.defineProperty(Element.prototype, 'scrollIntoView', {
			configurable: true,
			value: vi.fn<Element['scrollIntoView']>(),
		});

		let offered: WorkbenchUpdateOffer | null = null;
		const offerListeners = new Set<() => void>();
		const setOffer = (next: string | null): void => {
			offered = clientOffer(next);
			for (const listener of offerListeners) listener();
		};
		const offer = {
			getSnapshot: () => offered,
			subscribe: (listener: () => void) => {
				offerListeners.add(listener);
				return () => offerListeners.delete(listener);
			},
		};

		let resolveStart: ((answer: WorkbenchUpdateCheckAnswer) => void) | undefined;
		const ask = vi.fn<(action: WorkbenchUpdateCheckAction) => Promise<WorkbenchUpdateCheckAnswer>>(
			(action) => {
				if (action === 'read') return Promise.resolve({ kind: 'idle' });
				return new Promise((resolve) => {
					resolveStart = resolve;
				});
			},
		);
		const updateCheck = new WorkbenchUpdateCheckModel({
			ask,
			offer,
			unavailable: null,
		});
		const request = vi.fn<(version: string) => void>();
		const clientUpdate: WorkbenchClientUpdate = {
			check: updateCheck,
			getSnapshot: offer.getSnapshot,
			request,
			subscribe: offer.subscribe,
			subscribeWaiting: () => () => undefined,
		};
		const openExternal = vi.fn<(target: string) => void>();

		const actionRuntime = new ActionRuntime();
		const terminalSettingsController = new TerminalSettingsController({
			themeTarget: document.createElement('div'),
			userSettings: memoryUserSettings(),
		});
		const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
			platform: 'standard',
			storage: { getItem: () => null, setItem: () => undefined },
		});
		const applicationLocaleController = createApplicationLocaleController();
		const container = document.createElement('div');
		document.body.append(container);
		const root = createRoot(container);
		onTestFinished(async () => {
			await React.act(async () => root.unmount());
			container.remove();
			updateCheck.dispose();
			actionRuntime.dispose();
			terminalSettingsController.dispose();
			keyboardShortcutSettingsController.dispose();
			applicationLocaleController.dispose();
		});

		await React.act(async () =>
			root.render(
				<OrchbeeI18nProvider locale={locale}>
					<TooltipProvider>
						<WebApplication
							actionRuntime={actionRuntime}
							applicationLocaleController={applicationLocaleController}
							authority={inertAuthority}
							clientBuild={{ distribution: 'release', system: 'windows', version: '0.1.0-beta.16' }}
							clientUpdate={clientUpdate}
							keyboardShortcutSettingsController={keyboardShortcutSettingsController}
							openExternal={openExternal}
							projectWorkspaceRuntime={createSnapshotRuntime(
								workbenchSnapshot(1, { workspaces: [] }, []),
							)}
							shortcutPlatform='standard'
							terminalSettingsController={terminalSettingsController}
						/>
					</TooltipProvider>
				</OrchbeeI18nProvider>,
			),
		);

		expect(container.querySelector('[data-slot="workbench-rail-update"]')).toBeNull();

		// Open Settings -> About while no update is offered.
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-slot="workbench-rail-settings"]')?.click(),
		);
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>("button[data-settings-category='about']")?.click(),
		);
		expect(container.querySelector('[data-about-version]')?.textContent).toBe('0.1.0-beta.16');
		expect(ask).toHaveBeenCalledWith('read');
		expect(container.querySelector('[data-about-download]')).toBeNull();

		const checkButton = container.querySelector<HTMLButtonElement>('[data-about-check]');
		expect(checkButton).not.toBeNull();
		expect(checkButton?.disabled).toBe(false);

		// Press Check for updates -> transitions to Checking…, then fails in the phase it reached and
		// exposes the escape hatch.
		await React.act(async () => checkButton?.click());
		expect(ask).toHaveBeenCalledWith('check');
		expect(checkButton?.disabled).toBe(true);
		expect(checkButton?.textContent).toBe(locale === 'en-US' ? 'Checking…' : '正在检查…');
		expect(container.querySelector('[data-about-download]')).toBeNull();

		await React.act(async () => {
			resolveStart?.({ kind: 'run-failed', phase: 'download' });
			await Promise.resolve();
		});
		expect(checkButton?.disabled).toBe(false);
		const failure = container.querySelector('[data-settings-content="about"]')?.textContent;
		expect(failure).toContain(locale === 'en-US' ? 'Download failed.' : '下载失败。');
		expect(failure).toContain('orchbee.com');
		const downloadButton = container.querySelector<HTMLButtonElement>('[data-about-download]');
		expect(downloadButton).not.toBeNull();
		await React.act(async () => downloadButton?.click());
		expect(openExternal).toHaveBeenCalledWith('https://orchbee.com/#install');

		// Offer an update -> About's Update button invokes clientUpdate.request through ActionRuntime.
		await React.act(async () => setOffer('0.1.0-beta.17'));
		expect(container.querySelector('[data-about-check]')).toBeNull();
		expect(container.querySelector('[data-about-download]')).toBeNull();
		const aboutUpdateButton = container.querySelector<HTMLButtonElement>('[data-client-update]');
		expect(aboutUpdateButton).not.toBeNull();
		await React.act(async () => {
			aboutUpdateButton?.click();
			await Promise.resolve();
		});
		expect(request.mock.calls).toEqual([['0.1.0-beta.17']]);

		// Close Settings -> the rail's sign invokes the same ActionRuntime registration.
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-settings-close]')?.click(),
		);
		const updateSign = container.querySelector<HTMLButtonElement>(
			'[data-slot="workbench-rail-update"]',
		);
		expect(updateSign).not.toBeNull();
		await React.act(async () => {
			updateSign?.click();
			await Promise.resolve();
		});
		expect(request.mock.calls).toEqual([['0.1.0-beta.17'], ['0.1.0-beta.17']]);
	},
);

/** A newer version of this window as Update offers it, or no offer. */
function clientOffer(version: string | null): WorkbenchUpdateOffer | null {
	return version === null ? null : { kind: 'client', version };
}

function createFakeClientUpdate(initialOffer: string | null) {
	let offer = clientOffer(initialOffer);
	let progress: WorkbenchUpdateProgress | null = null;
	const listeners = new Set<() => void>();
	const waitingListeners = new Set<(reason: WorkbenchUpdateWait, movesItself: boolean) => void>();
	const failedListeners = new Set<(sessionStopped: boolean) => void>();
	const request = vi.fn<(version: string) => void>();
	const clientUpdate: WorkbenchClientUpdate = {
		getProgress: () => progress,
		getSnapshot: () => offer,
		request,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		subscribeFailed: (listener) => {
			failedListeners.add(listener);
			return () => failedListeners.delete(listener);
		},
		subscribeWaiting: (listener) => {
			waitingListeners.add(listener);
			return () => waitingListeners.delete(listener);
		},
	};
	return {
		clientUpdate,
		emitFailed: () => {
			for (const listener of failedListeners) listener(false);
		},
		emitWaiting: (reason: WorkbenchUpdateWait, movesItself = false) => {
			for (const listener of waitingListeners) listener(reason, movesItself);
		},
		request,
		setOfferSilently: (next: string | null) => {
			offer = clientOffer(next);
		},
		show: (next: WorkbenchUpdateOffer | null, stands: WorkbenchUpdateProgress | null) => {
			offer = next;
			progress = stands;
			for (const listener of listeners) listener();
		},
	};
}

async function mountWebApplication({
	clientBuild,
	clientUpdate,
	locale,
}: {
	readonly clientBuild?: WorkbenchClientBuild;
	readonly clientUpdate: WorkbenchClientUpdate;
	readonly locale: 'en-US' | 'zh-CN';
}) {
	stubBrowserLayout();
	const actionRuntime = new ActionRuntime();
	const terminalSettingsController = new TerminalSettingsController({
		themeTarget: document.createElement('div'),
		userSettings: memoryUserSettings(),
	});
	const keyboardShortcutSettingsController = new KeyboardShortcutSettingsController({
		platform: 'standard',
		storage: { getItem: () => null, setItem: () => undefined },
	});
	const applicationLocaleController = createApplicationLocaleController();
	const container = document.createElement('div');
	document.body.append(container);
	const root = createRoot(container);
	onTestFinished(async () => {
		await React.act(async () => root.unmount());
		container.remove();
		actionRuntime.dispose();
		terminalSettingsController.dispose();
		keyboardShortcutSettingsController.dispose();
		applicationLocaleController.dispose();
	});
	await React.act(async () =>
		root.render(
			<OrchbeeI18nProvider locale={locale}>
				<TooltipProvider>
					<WebApplication
						actionRuntime={actionRuntime}
						applicationLocaleController={applicationLocaleController}
						authority={inertAuthority}
						clientBuild={clientBuild}
						clientUpdate={clientUpdate}
						keyboardShortcutSettingsController={keyboardShortcutSettingsController}
						projectWorkspaceRuntime={createSnapshotRuntime(
							workbenchSnapshot(1, { workspaces: [] }, []),
						)}
						shortcutPlatform='standard'
						terminalSettingsController={terminalSettingsController}
					/>
				</TooltipProvider>
			</OrchbeeI18nProvider>,
		),
	);
	return { container };
}

const EXPECTED_UPDATE_FAILED = {
	'en-US': "Couldn't open the new version. Press Update to try again.",
	'zh-CN': '无法打开新版本。请点击“更新”重试。',
} as const;

const EXPECTED_UPDATE_UNAVAILABLE = {
	'en-US': "There's nothing to update right now.",
	'zh-CN': '目前没有需要更新的内容。',
} as const;

describe('WebApplication update wiring and refusals', () => {
	it.each(['en-US', 'zh-CN'] as const)(
		"routes pressing Update from both the rail's sign and About to clientUpdate.request and reports failed launches in %s",
		async (locale) => {
			const updatePort = createFakeClientUpdate('0.3.0');
			const { container } = await mountWebApplication({
				clientBuild: { distribution: 'release', system: 'windows', version: '0.2.0' },
				clientUpdate: updatePort.clientUpdate,
				locale,
			});

			const updateSign = container.querySelector<HTMLButtonElement>(
				'[data-slot="workbench-rail-update"]',
			);
			expect(updateSign).not.toBeNull();
			await React.act(async () => updateSign?.click());
			expect(updatePort.request).toHaveBeenNthCalledWith(1, '0.3.0');

			await React.act(async () => updatePort.emitFailed());
			expect(
				container.querySelector('[data-slot="workbench-status-notice"] span')?.textContent,
			).toBe(EXPECTED_UPDATE_FAILED[locale]);

			await React.act(async () =>
				container
					.querySelector<HTMLButtonElement>('[data-slot="workbench-rail-settings"]')
					?.click(),
			);
			await React.act(async () =>
				container.querySelector<HTMLButtonElement>('[data-settings-category="about"]')?.click(),
			);

			const aboutUpdate = container.querySelector<HTMLButtonElement>('[data-client-update]');
			expect(aboutUpdate).not.toBeNull();
			await React.act(async () => aboutUpdate?.click());
			expect(updatePort.request).toHaveBeenNthCalledWith(2, '0.3.0');

			await React.act(async () => updatePort.emitFailed());
			expect(container.querySelector('[data-slot="settings-notice"]')?.textContent).toBe(
				EXPECTED_UPDATE_FAILED[locale],
			);

			await React.act(async () =>
				container.querySelector<HTMLButtonElement>('[data-slot="settings-notice"] button')?.click(),
			);
			expect(container.querySelector('[data-slot="settings-notice"]')).toBeNull();

			await React.act(async () => aboutUpdate?.click());
			await React.act(async () => updatePort.emitFailed());
			expect(container.querySelector('[data-slot="settings-notice"]')?.textContent).toBe(
				EXPECTED_UPDATE_FAILED[locale],
			);
		},
	);

	it.each(['en-US', 'zh-CN'] as const)(
		"reports a refused Update on the rail's sign and Settings About when offer vanishes before invoke in %s",
		async (locale) => {
			const updatePort = createFakeClientUpdate('0.3.0');
			const { container } = await mountWebApplication({
				clientBuild: { distribution: 'release', system: 'windows', version: '0.2.0' },
				clientUpdate: updatePort.clientUpdate,
				locale,
			});

			// Drop the offered version right before pressing Update so the Action refuses with client-update-unavailable.
			updatePort.setOfferSilently(null);
			await React.act(async () =>
				container.querySelector<HTMLButtonElement>('[data-slot="workbench-rail-update"]')?.click(),
			);
			expect(updatePort.request).not.toHaveBeenCalled();
			expect(
				container.querySelector('[data-slot="workbench-status-notice"] span')?.textContent,
			).toBe(EXPECTED_UPDATE_UNAVAILABLE[locale]);

			// Restore the offer so About mounts its Update button, then drop the offer before clicking it.
			updatePort.setOfferSilently('0.3.0');
			await React.act(async () =>
				container
					.querySelector<HTMLButtonElement>('[data-slot="workbench-rail-settings"]')
					?.click(),
			);
			await React.act(async () =>
				container.querySelector<HTMLButtonElement>('[data-settings-category="about"]')?.click(),
			);

			const aboutUpdate = container.querySelector<HTMLButtonElement>('[data-client-update]');
			expect(aboutUpdate).not.toBeNull();
			updatePort.setOfferSilently(null);
			await React.act(async () => aboutUpdate?.click());
			expect(updatePort.request).not.toHaveBeenCalled();
			expect(container.querySelector('[data-slot="settings-notice"]')?.textContent).toBe(
				EXPECTED_UPDATE_UNAVAILABLE[locale],
			);
		},
	);

	it('keeps Update in the rail and About from a press until the window switched, taking no second press unless it stopped', async () => {
		const updatePort = createFakeClientUpdate(null);
		const { container } = await mountWebApplication({
			clientBuild: { distribution: 'release', system: 'windows', version: '0.2.0' },
			clientUpdate: updatePort.clientUpdate,
			locale: 'en-US',
		});
		const sign = (): HTMLButtonElement | null =>
			container.querySelector('[data-slot="workbench-rail-update"]');
		const aboutUpdate = (): HTMLButtonElement | null =>
			container.querySelector('[data-client-update]');
		const offer: WorkbenchUpdateOffer = { kind: 'client', version: '0.3.0' };
		await React.act(async () => updatePort.show(offer, null));
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-slot="workbench-rail-settings"]')?.click(),
		);
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-settings-category="about"]')?.click(),
		);

		for (const step of ['downloading', 'installing', 'switching'] as const) {
			await React.act(async () =>
				updatePort.show(offer, { kind: 'running', machines: 0, percent: null, step }),
			);
			expect(sign()?.getAttribute('aria-disabled')).toBe('true');
			expect(aboutUpdate()?.getAttribute('aria-disabled')).toBe('true');
			await React.act(async () => {
				sign()?.click();
				aboutUpdate()?.click();
			});
			expect(updatePort.request).not.toHaveBeenCalled();
		}

		await React.act(async () =>
			updatePort.show(offer, { kind: 'stopped', movesItself: false, reason: 'busy' }),
		);
		await React.act(async () => sign()?.click());
		await React.act(async () => aboutUpdate()?.click());
		expect(updatePort.request.mock.calls).toEqual([['0.3.0'], ['0.3.0']]);
	});

	it('leads to a version nothing has downloaded only by Settings and About, whose Update asks for it', async () => {
		const updatePort = createFakeClientUpdate(null);
		const { container } = await mountWebApplication({
			clientBuild: { distribution: 'release', system: 'windows', version: '0.2.0' },
			clientUpdate: updatePort.clientUpdate,
			locale: 'en-US',
		});
		const settings = (): HTMLButtonElement | null =>
			container.querySelector('[data-slot="workbench-rail-settings"]');
		const nameBefore = settings()?.getAttribute('aria-label');
		await React.act(async () => updatePort.show({ kind: 'available', version: '0.3.0' }, null));
		expect(container.querySelector('[data-slot="workbench-rail-update"]')).toBeNull();
		expect(settings()?.getAttribute('aria-label')).not.toBe(nameBefore);

		await React.act(async () => settings()?.click());
		const about = container.querySelector<HTMLButtonElement>('[data-settings-category="about"]');
		expect(about?.getAttribute('aria-label')).not.toBeNull();
		await React.act(async () => about?.click());
		await React.act(async () =>
			container.querySelector<HTMLButtonElement>('[data-client-update]')?.click(),
		);
		expect(updatePort.request.mock.calls).toEqual([['0.3.0']]);
	});
});
