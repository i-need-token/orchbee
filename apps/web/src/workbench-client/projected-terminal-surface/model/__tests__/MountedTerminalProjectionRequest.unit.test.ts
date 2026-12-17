// @vitest-environment jsdom

import {
	DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION,
	type measureMountedTerminalGeometry,
} from '@orchbee/terminal';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { TerminalPresentationConfigurationSource } from '../../../../terminal-presentation';
import {
	isTerminalThemePresentationSource,
	TerminalSettingsController,
	type TerminalThemePresentationParticipant,
} from '../../../../terminal-settings';
import type { TerminalProjection, TerminalProjectionClient } from '../../../terminal-projection';
import { MountedTerminalProjectionRequest } from '../MountedTerminalProjectionRequest';
import { memoryUserSettings } from '../../../../__tests__/memoryUserSettings';

const mountedGeometry = { cellPixelHeight: 18, cellPixelWidth: 9, columns: 96, rows: 32 } as const;

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('MountedTerminalProjectionRequest', () => {
	it('keeps mounted terminals in live theme transactions while pinning geometry', async () => {
		const settings = new TerminalSettingsController({
			themeTarget: document.documentElement,
			userSettings: memoryUserSettings(),
		});
		const request = new MountedTerminalProjectionRequest(
			document.createElement('div'),
			terminalPresentationId('presentation-live-theme'),
			{
				open: () => ({
					release: () => undefined,
					result: Promise.resolve({} as TerminalProjection),
				}),
			},
			settings,
			vi.fn<typeof measureMountedTerminalGeometry>().mockResolvedValue(mountedGeometry),
		);
		await request.result;
		const pinned = request.takePresentationConfigurationSource();
		if (!isTerminalThemePresentationSource(pinned))
			throw new Error('Mounted renderer lost theme participation');
		const prepare = vi
			.fn<TerminalThemePresentationParticipant['prepareThemePresentation']>()
			.mockResolvedValue({ kind: 'cancelled' });
		const unregister = pinned.registerThemeParticipant({ prepareThemePresentation: prepare });
		prepare.mockClear();
		settings.update({ terminalDisplayTheme: 'custom', customBackground: '#223344' });
		await Promise.resolve();
		expect(prepare).toHaveBeenCalledWith(
			expect.objectContaining({ terminalDisplayTheme: 'custom', customBackground: '#223344' }),
		);
		unregister();
		prepare.mockClear();
		settings.update({ terminalDisplayTheme: 'theme' });
		await Promise.resolve();
		expect(prepare).not.toHaveBeenCalled();
		request.release();
		settings.dispose();
	});
	it('opens with measured geometry and pins that measurement configuration for first presentation', async () => {
		const initial = DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION;
		const updated = { ...initial, fontSize: initial.fontSize + 1 };
		let current = initial;
		const unsubscribe = vi.fn<() => void>();
		const source: TerminalPresentationConfigurationSource = {
			current: () => current,
			subscribe: () => unsubscribe,
		};
		const projection = {} as TerminalProjection;
		const delegateRelease = vi.fn<() => void>();
		const open = vi.fn<TerminalProjectionClient['open']>(() => ({
			release: delegateRelease,
			result: Promise.resolve(projection),
		}));
		const measure = vi
			.fn<typeof measureMountedTerminalGeometry>()
			.mockResolvedValue(mountedGeometry);
		const presentationId = terminalPresentationId('presentation-mounted-geometry');
		const request = new MountedTerminalProjectionRequest(
			document.createElement('div'),
			presentationId,
			{ open },
			source,
			measure,
		);

		await expect(request.result).resolves.toBe(projection);
		expect(measure).toHaveBeenCalledWith(expect.any(HTMLDivElement), initial);
		expect(open).toHaveBeenCalledWith(presentationId, mountedGeometry);

		current = updated;
		const pinned = request.takePresentationConfigurationSource();
		const listener = vi.fn<(configuration: typeof initial) => void>();
		expect(pinned.current()).toBe(initial);
		expect(pinned.subscribe(listener)).toBe(unsubscribe);
		expect(listener).toHaveBeenCalledWith(updated);
		request.release();
		expect(delegateRelease).toHaveBeenCalledOnce();
	});

	it('releases a hidden mount without opening or inventing fallback geometry', async () => {
		const disconnect = vi.fn<() => void>();
		class TestResizeObserver {
			disconnect = disconnect;
			observe(): void {}
			unobserve(): void {}
		}
		vi.stubGlobal('ResizeObserver', TestResizeObserver);
		const open = vi.fn<TerminalProjectionClient['open']>();
		const measure = vi.fn<typeof measureMountedTerminalGeometry>().mockResolvedValue(undefined);
		const source: TerminalPresentationConfigurationSource = {
			current: () => DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION,
			subscribe: () => () => undefined,
		};
		const request = new MountedTerminalProjectionRequest(
			document.createElement('div'),
			terminalPresentationId('presentation-hidden-before-start'),
			{ open },
			source,
			measure,
		);
		await vi.waitFor(() => expect(measure).toHaveBeenCalledOnce());
		request.release();
		await expect(request.result).rejects.toThrow('Terminal projection measurement was released.');
		expect(open).not.toHaveBeenCalled();
		expect(disconnect).toHaveBeenCalledOnce();
	});

	it('measures a root that fits no geometry again only at its observer reports, with one observer', async () => {
		const reports: (() => void)[] = [];
		class TestResizeObserver {
			constructor(report: () => void) {
				reports.push(report);
			}
			disconnect(): void {}
			observe(): void {}
			unobserve(): void {}
		}
		vi.stubGlobal('ResizeObserver', TestResizeObserver);
		const projection = {} as TerminalProjection;
		const open = vi.fn<TerminalProjectionClient['open']>(() => ({
			release: () => undefined,
			result: Promise.resolve(projection),
		}));
		const measure = vi.fn<typeof measureMountedTerminalGeometry>().mockResolvedValue(undefined);
		const source: TerminalPresentationConfigurationSource = {
			current: () => DEFAULT_TERMINAL_PRESENTATION_CONFIGURATION,
			subscribe: () => () => undefined,
		};
		const request = new MountedTerminalProjectionRequest(
			document.createElement('div'),
			terminalPresentationId('presentation-hidden-root'),
			{ open },
			source,
			measure,
		);
		await vi.waitFor(() => expect(reports).toHaveLength(1));
		// The first report, of the size the measure saw, tries once more; a try that finds no
		// geometry again waits for the same observer's next report rather than starting another.
		reports[0]?.();
		await vi.waitFor(() => expect(measure).toHaveBeenCalledTimes(2));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(measure).toHaveBeenCalledTimes(2);
		expect(reports).toHaveLength(1);
		measure.mockResolvedValue(mountedGeometry);
		reports[0]?.();
		await expect(request.result).resolves.toBe(projection);
		expect(measure).toHaveBeenCalledTimes(3);
		expect(reports).toHaveLength(1);
	});
});
