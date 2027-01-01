import {
	keyboardShortcutChordKey,
	keyboardShortcutChordModifiers,
	type KeyboardShortcutChord,
} from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import { CODE_EDITOR_ACTION_IDS } from '../../code-editor';
import { FILE_OVERLAY_IMAGE_ACTION_IDS } from '../../file-overlay';
import type { DesktopFrameKey } from '../../file-session';
import {
	workbenchShortcutChords,
	type WorkbenchScopedShortcutBinding,
} from '../utils/workbench-shortcuts';
import type { WorkbenchFileBarHostOptions } from './workbench-file-bar-host-contract';

/** What an editor and an image preview do with what they show, as a page or a PDF file does with its own. */
const CONTENT_ACTION_IDS: ReadonlySet<string> = new Set([
	...Object.values(CODE_EDITOR_ACTION_IDS),
	...Object.values(FILE_OVERLAY_IMAGE_ACTION_IDS),
]);

interface UseWorkbenchFrameKeysOptions extends Pick<
	WorkbenchFileBarHostOptions,
	'configuredCommandKeys' | 'desktopFileHost' | 'shortcutBindings' | 'shortcutPlatform'
> {
	readonly scopedShortcutBindings: readonly WorkbenchScopedShortcutBinding[];
}

/**
 * Keeps the overlay's keys and the window's while an HTML or a PDF file has the keyboard: it shows in
 * a frame, whose keys the page does not hear, and Desktop hands them back.
 */
export function useWorkbenchFrameKeys({
	configuredCommandKeys,
	desktopFileHost,
	scopedShortcutBindings,
	shortcutBindings,
	shortcutPlatform,
}: UseWorkbenchFrameKeysOptions): void {
	const keys = React.useMemo((): readonly DesktopFrameKey[] => {
		const chords = new Map<string, KeyboardShortcutChord>();
		const keep = (chord: KeyboardShortcutChord): void => {
			chords.set(keyboardShortcutChordKey(chord, shortcutPlatform), chord);
		};
		for (const { definition, sequence } of scopedShortcutBindings) {
			const { actionId, scope } = definition;
			if (scope !== 'file-overlay' && scope !== 'file-bar' && scope !== 'shell') continue;
			if (!CONTENT_ACTION_IDS.has(actionId)) keep(sequence[0]);
		}
		for (const held of configuredCommandKeys.chords.values()) held.forEach(keep);
		workbenchShortcutChords(shortcutBindings).forEach(keep);
		return [...chords.values()].map((chord) => {
			const held = keyboardShortcutChordModifiers(chord, shortcutPlatform);
			return {
				alt: held.altKey,
				code: chord.code,
				control: held.ctrlKey,
				meta: held.metaKey,
				shift: held.shiftKey,
			};
		});
	}, [configuredCommandKeys, scopedShortcutBindings, shortcutBindings, shortcutPlatform]);
	const keepFrameKeys = desktopFileHost?.keepFrameKeys;
	React.useEffect(() => keepFrameKeys?.(keys), [keepFrameKeys, keys]);
}
