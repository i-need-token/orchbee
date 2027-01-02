import { useMemoizedFn } from '@orchbee/foundation/react';
import type {
	WorkbenchHostActionCallback,
	WorkbenchSettingOpenCallback,
	WorkbenchTerminalFontSizeChangeCallback,
} from '../../workbench';
import { useLayoutEffect, useRef, type RefObject } from 'react';

import {
	type TerminalSettingsController,
	type TerminalSettingsLanding,
	useTerminalSettings,
} from '../../terminal-settings';

interface UseWebApplicationOptions {
	/** The active terminal's input, which leaving Settings returns to when the Workbench has one. */
	readonly findActiveTerminal?: () => HTMLElement | null;
	/** Gives the keyboard to the web page the focused Panel shows; false where it shows none. */
	readonly focusActivePage?: () => boolean;
	readonly terminalSettingsController: TerminalSettingsController;
}

interface WebApplicationView {
	readonly applicationReference: RefObject<HTMLDivElement | null>;
	readonly closeSettings: () => void;
	readonly onSettingOpen: WorkbenchSettingOpenCallback;
	readonly onSettings: WorkbenchHostActionCallback;
	readonly onShortcuts: WorkbenchHostActionCallback;
	readonly onTerminalFontSizeChange: WorkbenchTerminalFontSizeChangeCallback;
	readonly openMachineSettings: () => void;
	readonly openReleaseNotes: () => void;
	readonly settingsOpen: boolean;
	readonly workbenchReference: RefObject<HTMLDivElement | null>;
}

export function useWebApplication({
	findActiveTerminal,
	focusActivePage,
	terminalSettingsController,
}: UseWebApplicationOptions): WebApplicationView {
	const settings = useTerminalSettings(terminalSettingsController);
	const applicationReference = useRef<HTMLDivElement>(null);
	const workbenchReference = useRef<HTMLDivElement>(null);
	const returnFocusReference = useRef<HTMLElement | null>(null);
	// The Color Theme list stands outside the Workbench. While it is up, the Workbench stays inert, so a
	// press outside the list only dismisses it and reaches no Panel or Workbench control.
	const workbenchCovered = settings.open || settings.colorThemePicker !== null;
	useLayoutEffect(() => {
		const workbench = workbenchReference.current;
		if (workbench === null) return;
		workbench.inert = workbenchCovered;
		if (workbenchCovered) workbench.setAttribute('aria-hidden', 'true');
		else workbench.removeAttribute('aria-hidden');
		return () => {
			workbench.inert = false;
			workbench.removeAttribute('aria-hidden');
		};
	}, [workbenchCovered]);

	const restoreWorkbenchFocus = useMemoizedFn((): void => {
		const application = applicationReference.current;
		if (application === null) return;
		const captured = returnFocusReference.current;
		returnFocusReference.current = null;
		queueMicrotask(() => {
			const terminal = findActiveTerminal?.() ?? null;
			if (terminal?.isConnected === true) {
				terminal.focus();
				return;
			}
			if (focusActivePage?.() === true) return;
			if (captured?.isConnected === true) {
				captured.focus();
				return;
			}
			const settingsAction = application.querySelector<HTMLElement>(
				"[data-slot='workbench-rail-settings']",
			);
			if (settingsAction?.isConnected === true) {
				settingsAction.focus();
				return;
			}
			const workbench = workbenchReference.current;
			if (workbench !== null) {
				workbench.tabIndex = -1;
				workbench.focus();
			}
		});
	});

	const closeSettings = useMemoizedFn((): void => {
		const result = terminalSettingsController.close();
		if (result.kind === 'changed') {
			restoreWorkbenchFocus();
		}
	});

	/** Whether Settings may open: not over itself, nor over a Color Theme list still up. */
	const settingsOpenable = (): boolean => {
		const snapshot = terminalSettingsController.getSnapshot();
		return !snapshot.open && snapshot.colorThemePicker === null;
	};
	const showSettings = (landing: TerminalSettingsLanding | null): void => {
		const activeElement = applicationReference.current?.ownerDocument.activeElement;
		returnFocusReference.current =
			activeElement instanceof HTMLElement && activeElement.isConnected ? activeElement : null;
		terminalSettingsController.open(landing);
	};
	const openSettings = (
		context: Parameters<WorkbenchHostActionCallback>[0],
		landing: TerminalSettingsLanding | null,
	): ReturnType<WorkbenchHostActionCallback> => {
		if (context.signal.aborted) return { kind: 'cancelled' };
		if (!settingsOpenable()) return { kind: 'unchanged' };
		context.markCommitted();
		showSettings(landing);
		return { kind: 'completed' };
	};
	// Change machine's Manage machines… opens Settings on Machines.
	const openMachineSettings = useMemoizedFn((): void => {
		if (settingsOpenable()) showSettings('machines');
	});
	// The line after an update leads to what the version changed, a page of About.
	const openReleaseNotes = useMemoizedFn((): void => {
		if (settingsOpenable()) showSettings('release-notes');
	});
	const onSettings: WorkbenchHostActionCallback = useMemoizedFn((context) =>
		openSettings(context, null),
	);
	// A setting chosen in Search opens Settings at its row.
	const onSettingOpen: WorkbenchSettingOpenCallback = useMemoizedFn(
		(context, settingId, repository) =>
			openSettings(context, {
				...(repository === undefined ? {} : { repository }),
				setting: settingId,
			}),
	);
	// The shortcut reference is the Settings section that lists every key.
	const onShortcuts: WorkbenchHostActionCallback = useMemoizedFn((context) =>
		openSettings(context, 'keyboard-shortcuts'),
	);
	const onTerminalFontSizeChange: WorkbenchTerminalFontSizeChangeCallback = useMemoizedFn(
		(context, change) => {
			if (context.signal.aborted) return { kind: 'cancelled' };
			const result = terminalSettingsController.changeFontSize(change);
			switch (result.kind) {
				// The settings file applies the size; every terminal follows its answer.
				case 'pending':
					context.markCommitted();
					return { kind: 'completed' };
				case 'unchanged':
					return { kind: 'unchanged' };
				case 'disposed':
					return { code: 'terminal-settings-unavailable', kind: 'blocked' };
				case 'invalid':
					return {
						failure: { code: 'terminal-font-size-invalid' },
						kind: 'failed',
					};
			}
		},
	);

	return {
		applicationReference,
		closeSettings,
		onSettingOpen,
		onSettings,
		onShortcuts,
		onTerminalFontSizeChange,
		openMachineSettings,
		openReleaseNotes,
		settingsOpen: settings.open,
		workbenchReference,
	};
}
