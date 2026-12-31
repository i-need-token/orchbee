import { ActionRuntime } from '@orchbee/actions';
import {
	createOrchbeeIntl,
	OrchbeeI18nProvider,
	projectedTerminalMessages,
	type OrchbeeLocale,
} from '@orchbee/i18n';
import type { WorkbenchTerminalPresentation } from '../../../workbench';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import { ProjectedTerminalSurface } from '../ProjectedTerminalSurface';
import { useProjectedTerminalSurface } from '../hooks/useProjectedTerminalSurface';
import type { ProjectedTerminalSurfaceView } from '../types/projected-terminal-surface-view';

vi.mock('../hooks/useProjectedTerminalSurface', () => ({
	useProjectedTerminalSurface: vi.fn<typeof useProjectedTerminalSurface>(),
}));

const presentation: WorkbenchTerminalPresentation = {
	currentCwd: '/workspace',
	lifecycle: { kind: 'running' },
	naturalTitle: null,
	presentationId: terminalPresentationId('presentation-failed'),
	title: 'Terminal',
};

function surfaceView(
	overrides: Partial<ProjectedTerminalSurfaceView>,
): ProjectedTerminalSurfaceView {
	return {
		approvePaste: () => undefined,
		cancelPaste: () => undefined,
		closeTerminal: () => undefined,
		connectionStatus: null,
		controlPresentation: 'none',
		createChildTerminal: null,
		createTab: () => undefined,
		launchFailure: null,
		launchFailureRoot: { current: null },
		liveCropped: false,
		pasteReview: null,
		mobileInputBar: true,
		mobileInputState: {
			alt: false,
			control: false,
			focused: false,
			readiness: { kind: 'unavailable' },
		},
		projectionState: 'requested',
		quotaResume: null,
		restoreFolderGone: false,
		restoreTerminal: null,
		root: { current: null },
		sendMobileKey: () => false,
		takeFocusBack: () => undefined,
		takeControl: () => undefined,
		terminalOutcome: null,
		toggleMobileKeyboard: () => false,
		toggleMobileModifier: () => undefined,
		...overrides,
	};
}

function renderSurface(
	surfacePresentation: WorkbenchTerminalPresentation,
	options: {
		readonly autoFocus: boolean;
		readonly focusRequest: number;
		readonly locale?: OrchbeeLocale;
	},
): string {
	const actionRuntime = new ActionRuntime();
	return renderToStaticMarkup(
		createElement(
			OrchbeeI18nProvider,
			{ locale: options.locale ?? 'en-US' },
			createElement(ProjectedTerminalSurface, {
				actionRuntime,
				actionScope: actionRuntime.createScope('test.terminal'),
				admitBellEffect: () => true,
				autoFocus: options.autoFocus,
				bindActionContextProvider: () => ({ dispose: () => undefined }),
				closeTerminal: () => undefined,
				createTab: () => undefined,
				focusRequest: options.focusRequest,
				onPresentationReady: () => undefined,
				presentation: surfacePresentation,
				presentationMode: 'active',
			}),
		),
	);
}

describe('ProjectedTerminalSurface', () => {
	it('renders an acquisition failure through the visible terminal status overlay', () => {
		vi.mocked(useProjectedTerminalSurface).mockReturnValue(
			surfaceView({
				connectionStatus: { kind: 'disconnected', onRetry: () => undefined },
				projectionState: 'failed',
			}),
		);

		const markup = renderSurface(presentation, { autoFocus: true, focusRequest: 3 });

		expect(markup).toContain('data-projected-terminal-status="true"');
		expect(markup).toContain('role="alert"');
		expect(markup).toContain('Disconnected');
		expect(markup).toContain('data-slot="projected-terminal-mobile-input-bar"');
		expect(useProjectedTerminalSurface).toHaveBeenCalledWith(
			presentation,
			expect.objectContaining({ autoFocus: true, focusRequest: 3 }),
		);
	});

	it('names the folder and its machine, not the launch profile, when the folder kept the terminal from starting', () => {
		vi.mocked(useProjectedTerminalSurface).mockReturnValue(
			surfaceView({
				launchFailure: {
					directory: {
						cause: 'directory-missing',
						machine: { kind: 'named', label: 'build-box' },
						path: '/home/user/project',
					},
					executable: '/opt/tools/shell',
					kind: 'failed',
				},
			}),
		);

		for (const locale of ['en-US', 'zh-CN'] as const) {
			const intl = createOrchbeeIntl(locale);
			const markup = renderSurface(presentation, { autoFocus: false, focusRequest: 0, locale });

			expect(markup).toContain(
				intl.formatMessage(projectedTerminalMessages.launchDirectoryMissing, {
					machine: 'build-box',
					place: 'named',
				}),
			);
			expect(markup).toContain('build-box');
			expect(markup).toContain('/home/user/project');
			expect(markup).not.toContain('/opt/tools/shell');
			expect(markup).not.toContain(intl.formatMessage(projectedTerminalMessages.launchShellFailed));
			expect(markup).not.toContain(
				intl.formatMessage(projectedTerminalMessages.launchExecutableFailed),
			);
		}
	});

	it('names an exited terminal beside New Tab and drops its input controls', () => {
		vi.mocked(useProjectedTerminalSurface).mockReturnValue(
			surfaceView({ terminalOutcome: 'exited' }),
		);

		const markup = renderSurface(presentation, { autoFocus: false, focusRequest: 0 });

		expect(markup).toContain('data-slot="projected-terminal-ended"');
		expect(markup).toContain('role="status"');
		expect(markup).toContain('Terminal exited');
		expect(markup).toContain('data-slot="projected-terminal-new-tab"');
		expect(markup).not.toContain('data-slot="projected-terminal-mobile-input-bar"');
	});
});
