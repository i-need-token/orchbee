import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import type { WorkbenchLayoutStorage } from '../../workbench-layout-storage';
import type { WorkbenchConfiguredCommandKeys } from '../model/workbench-configured-command-keys';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchMachineConnections } from '../types/workbench-other-machines';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type {
	WorkbenchWebPageCommands,
	WorkbenchWebPageHost,
	WorkbenchWebPageKey,
	WorkbenchWebPageProfiles,
	WorkbenchWebPageReferences,
	WorkbenchWebPages,
} from '../types/workbench-web-pages';
import type {
	WorkbenchScopedShortcutBinding,
	WorkbenchShortcutBindings,
} from '../utils/workbench-shortcuts';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import {
	readWebPageSandboxWarningDismissed,
	writeWebPageSandboxWarningDismissed,
} from './web-page-sandbox-warning-storage';
import { readWebPageKey, webPageKeys } from './web-page-shortcuts';
import { WebPageSlots } from './WebPageSlots';

interface UseWorkbenchWebPagesOptions {
	/** Closes what the window's close key closes now. */
	readonly closeShown: (source: 'keyboard') => boolean;
	readonly commands: WorkbenchWebPageCommands;
	readonly configuredCommandKeys: WorkbenchConfiguredCommandKeys;
	/** The saved machines' connections, where the window reads them. */
	readonly machines: WorkbenchMachineConnections | undefined;
	/** Whether the Session keeps pages of files. */
	readonly opensFiles: boolean;
	readonly platform: WorkbenchShortcutPlatform;
	/** The Session's browser profiles, where it serves them. */
	readonly profiles: WorkbenchWebPageProfiles | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** Where references to the elements the person picks in pages go. */
	readonly references: WorkbenchWebPageReferences;
	/** Whether Chromium's sandbox contains the pages, once Desktop says it shows them; null before. */
	readonly sandboxed: boolean | null;
	readonly scopedShortcutBindings: readonly WorkbenchScopedShortcutBinding[] | undefined;
	readonly shortcutBindings: WorkbenchShortcutBindings;
	/**
	 * Moves picture-in-picture off a page to a corner where `shareLeft` says that it leaves the page
	 * some of its place.
	 */
	readonly stepAside: (shareLeft: (small: DOMRectReadOnly) => number) => void;
	/** The install's own records, where the sandbox warning's dismissal is kept. */
	readonly storage: WorkbenchLayoutStorage | undefined;
	readonly system: string;
	readonly webPages: WorkbenchWebPages | undefined;
}

/** The character a key types, as far as a key handler reads it from a pressed chord. */
const TYPED: Readonly<Record<string, string>> = {
	Backquote: '`',
	Backslash: '\\',
	BracketLeft: '[',
	BracketRight: ']',
	Comma: ',',
	Equal: '=',
	Minus: '-',
	Period: '.',
	Quote: "'",
	Semicolon: ';',
	Slash: '/',
	Space: ' ',
};

function typedKey(code: string, shift: boolean): string {
	const letter = /^Key([A-Z])$/u.exec(code)?.[1];
	if (letter !== undefined) return shift ? letter : letter.toLowerCase();
	return /^Digit(\d)$/u.exec(code)?.[1] ?? TYPED[code] ?? code;
}

/**
 * Presses a window key a page gave back in the document, as if pressed there: Desktop gave the
 * keyboard back to the window first, so the window's one key listener decides what it does, a
 * sequence's first key included, whose second key then arrives in the document itself.
 */
function pressInWindow(ownerDocument: Document, key: WorkbenchWebPageKey): void {
	const view = ownerDocument.defaultView;
	if (view === null) return;
	(ownerDocument.activeElement ?? ownerDocument.body).dispatchEvent(
		new view.KeyboardEvent('keydown', {
			altKey: key.alt,
			bubbles: true,
			cancelable: true,
			code: key.code,
			ctrlKey: key.control,
			key: typedKey(key.code, key.shift),
			metaKey: key.meta,
			shiftKey: key.shift,
		}),
	);
}

/**
 * The window's side of Desktop's pages, where Desktop runs them: where each page shows, which keys
 * the window keeps while a page has the keyboard and what each does, and the page that took the
 * keyboard becoming the focused Panel of the Area that has the window's keys. Null where the window
 * has no Desktop pages, as the website's demo does, and until Desktop says it shows them.
 */
export function useWorkbenchWebPages({
	closeShown,
	commands,
	configuredCommandKeys,
	machines,
	opensFiles,
	platform,
	profiles,
	projectWorkspaceRuntime,
	references,
	sandboxed,
	scopedShortcutBindings,
	shortcutBindings,
	stepAside,
	storage,
	system,
	webPages,
}: UseWorkbenchWebPagesOptions): WorkbenchWebPageHost | null {
	const slots = React.useMemo(
		() => (webPages === undefined ? null : new WebPageSlots(webPages, document, stepAside)),
		[stepAside, webPages],
	);
	const ready = sandboxed !== null;
	const [sandboxWarningDismissed, setSandboxWarningDismissed] = React.useState(() =>
		readWebPageSandboxWarningDismissed(storage),
	);
	React.useEffect(() => {
		// A dismissal holds while the sandbox stays off: Desktop sends its state once per start, and one
		// that has the sandbox again ends it, so the warning shows again whenever the sandbox is next off.
		if (sandboxed === true && sandboxWarningDismissed) {
			writeWebPageSandboxWarningDismissed(storage, false);
		}
	}, [sandboxWarningDismissed, sandboxed, storage]);
	const dismissSandboxWarning = useMemoizedFn((): void => {
		setSandboxWarningDismissed(true);
		writeWebPageSandboxWarningDismissed(storage, true);
	});
	const sandboxWarning = sandboxed === false && !sandboxWarningDismissed;
	const closeByKey = useMemoizedFn((contentId: string): void => {
		const popup = webPages?.getSnapshot().pages.get(contentId)?.popup ?? null;
		if (popup === null) closeShown('keyboard');
		else webPages?.closePopup(contentId, popup.popupId);
	});
	const keys = React.useMemo(() => {
		const chords: KeyboardShortcutChord[] = [];
		for (const bound of Object.values(shortcutBindings)) if (bound !== null) chords.push(bound);
		for (const { definition, sequence } of scopedShortcutBindings ?? []) {
			if (definition.scope === 'shell') chords.push(sequence[0]);
		}
		for (const held of configuredCommandKeys.chords.values()) chords.push(...held);
		return webPageKeys(platform, chords);
	}, [configuredCommandKeys, platform, scopedShortcutBindings, shortcutBindings]);
	React.useEffect(() => {
		if (ready) webPages?.keys(keys);
	}, [keys, ready, webPages]);
	React.useEffect(() => {
		if (webPages === undefined || slots === null) return undefined;
		return webPages.listen((event) => {
			switch (event.kind) {
				case 'focused': {
					// A press in a page reaches no element of the document, so the page's Area takes the
					// keys here as a press inside it would, and its Panel becomes the focused one.
					const place = findWorkbenchWebPage(projectWorkspaceRuntime, event.contentId);
					if (place !== null) projectWorkspaceRuntime.enterArea(place.terminalContextId);
					slots.focused(event.contentId);
					// The page has the keyboard; nothing of the document keeps the look of having it.
					const focused = document.activeElement;
					if (focused instanceof HTMLElement) focused.blur();
					return;
				}
				case 'key-pressed': {
					const pressed = readWebPageKey(event.keyId, keys);
					if (pressed === null) return;
					if (pressed.kind === 'window') {
						pressInWindow(document, pressed.key);
						return;
					}
					switch (pressed.command) {
						case 'close':
							closeByKey(event.contentId);
							return;
						case 'find':
						case 'focus-address':
							slots.command(event.contentId, pressed.command);
							return;
						default:
							commands.run(pressed.command, event.contentId, 'keyboard');
							return;
					}
				}
				// The page's request to open an address is the opening's, which listens for it itself.
				case 'open-requested':
					return;
			}
		});
	}, [closeByKey, commands, keys, projectWorkspaceRuntime, slots, webPages]);
	React.useEffect(() => {
		if (slots === null) return undefined;
		const unbindFocus = projectWorkspaceRuntime.bindPageInputFocus(slots.giveKeys);
		const unbindRelease = projectWorkspaceRuntime.bindPageInputRelease(slots.releaseKeys);
		return () => {
			unbindFocus();
			unbindRelease();
		};
	}, [projectWorkspaceRuntime, slots]);
	return React.useMemo(
		() =>
			webPages === undefined || slots === null || !ready
				? null
				: {
						closeByKey,
						commands,
						dismissSandboxWarning,
						focus: slots.focus,
						isCovered: slots.isCovered,
						machines,
						makeRoom: slots.makeRoom,
						opensFiles,
						pages: webPages,
						platform,
						profiles,
						references,
						register: slots.register,
						sandboxWarning,
						standsAt: slots.standsAt,
						subscribeCovered: slots.subscribeCovered,
						system,
					},
		[
			closeByKey,
			commands,
			dismissSandboxWarning,
			machines,
			opensFiles,
			platform,
			profiles,
			ready,
			references,
			sandboxWarning,
			slots,
			system,
			webPages,
		],
	);
}
