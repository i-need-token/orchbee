import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	matchesKeyboardShortcutChord,
} from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import { FIND_BAR_OPTION_KEYS, FindBar } from '../../../../../find-bar';
import type { WorkbenchShortcutPlatform } from '../../../../types/workbench-shortcut-platform';
import type { WorkbenchWebPages } from '../../../../types/workbench-web-pages';
import styles from './WebPageFindBar.module.css';

interface WebPageFindBarProps {
	readonly contentId: string;
	/** Counts the requests that take the person into the find field, as Find's key does again. */
	readonly focusRequest: number;
	readonly matchCase: boolean;
	readonly onClose: () => void;
	readonly onMatchCaseChange: (matchCase: boolean) => void;
	readonly onTextChange: (text: string) => void;
	readonly pages: WorkbenchWebPages;
	/** The platform whose key switches Match Case. */
	readonly platform: WorkbenchShortcutPlatform;
	readonly text: string;
}

/** The longest text a find looks for. */
const MAXIMUM_TEXT = 4096;

/**
 * A page's find: the find bar every content shares, in a row under the address bar at the place a
 * terminal's floats, since nothing of the window shows over the page. A page's find reads its text
 * as written or without regard to case, so Match Case is its only option. Find looks as the person
 * types; Enter and Down go to the next match, Shift+Enter and Up to the previous, and Escape closes
 * the bar from any of its controls and gives the keyboard back to the page.
 */
export function WebPageFindBar({
	contentId,
	focusRequest,
	matchCase,
	onClose,
	onMatchCaseChange,
	onTextChange,
	pages,
	platform,
	text,
}: WebPageFindBarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const input = React.useRef<HTMLInputElement>(null);
	const statusId = React.useId();
	const found = React.useSyncExternalStore(
		pages.subscribe,
		() => pages.getSnapshot().found.get(contentId) ?? null,
	);
	React.useEffect(() => {
		input.current?.focus();
		input.current?.select();
	}, [focusRequest]);
	const search = (next: string, nextMatchCase: boolean): void => {
		if (next === '') pages.endFind(contentId);
		else
			pages.find(contentId, { forward: true, matchCase: nextMatchCase, next: false, text: next });
	};
	const step = (forward: boolean): void => {
		if (text !== '') pages.find(contentId, { forward, matchCase, next: true, text });
	};
	const close = (): void => {
		pages.endFind(contentId);
		onClose();
		pages.focus(contentId);
	};
	const setMatchCase = (pressed: boolean): void => {
		onMatchCaseChange(pressed);
		search(text, pressed);
	};
	const label = intl.formatMessage(webPageMessages.find);
	const answered = text !== '' && found !== null;
	// What a screen reader hears in words, the count shows in figures, as a terminal's does.
	let status = '';
	let count: string | null = null;
	if (answered) {
		const total = intl.formatNumber(found.matches);
		if (found.matches === 0) {
			status = intl.formatMessage(webPageMessages.findNone);
			count = `${total}/${total}`;
		} else {
			status = intl.formatMessage(webPageMessages.findPosition, {
				index: found.activeMatch,
				total: found.matches,
			});
			count = `${intl.formatNumber(found.activeMatch)}/${total}`;
		}
	}
	const hasMatches = answered && found.matches > 0;
	const matchCaseKey = FIND_BAR_OPTION_KEYS.caseSensitive[platform];
	return (
		<div
			className={styles['root']}
			data-slot='web-page-find-bar'
			onKeyDown={(event) => {
				if (event.nativeEvent.isComposing) return;
				if (event.key === 'Escape' && !event.shiftKey) {
					event.preventDefault();
					event.stopPropagation();
					close();
					return;
				}
				// A held key stays claimed, so it reaches nothing else, but switches once.
				const chord = {
					altKey: event.altKey,
					code: event.code,
					ctrlKey: event.ctrlKey,
					isComposing: false,
					metaKey: event.metaKey,
					repeat: false,
					shiftKey: event.shiftKey,
				};
				if (!matchesKeyboardShortcutChord(chord, matchCaseKey, platform)) return;
				event.preventDefault();
				event.stopPropagation();
				if (!event.repeat) setMatchCase(!matchCase);
			}}
		>
			<div className={styles['bar']}>
				<FindBar
					close={{ label: intl.formatMessage(webPageMessages.findClose), run: close }}
					count={count}
					field={{
						inputRef: input,
						maxLength: MAXIMUM_TEXT,
						onChange: ({ currentTarget, nativeEvent }) => {
							onTextChange(currentTarget.value);
							if (!(nativeEvent instanceof InputEvent && nativeEvent.isComposing)) {
								search(currentTarget.value, matchCase);
							}
						},
						onCompositionEnd: ({ currentTarget }) => search(currentTarget.value, matchCase),
						onKeyDown: (event) => {
							if (event.nativeEvent.isComposing) return;
							if (event.altKey || event.ctrlKey || event.metaKey) return;
							if (event.key === 'Enter') {
								event.preventDefault();
								step(!event.shiftKey);
							} else if (
								!event.shiftKey &&
								(event.key === 'ArrowUp' || event.key === 'ArrowDown')
							) {
								// Up and Down follow the two arrow buttons, as Shift+Enter and Enter do.
								event.preventDefault();
								step(event.key === 'ArrowDown');
							}
						},
						placeholder: label,
						value: text,
					}}
					floating={false}
					label={label}
					next={{
						disabled: !hasMatches,
						label: intl.formatMessage(webPageMessages.findNext),
						run: () => step(true),
					}}
					options={[
						{
							glyph: 'Aa',
							keys: formatKeyboardShortcutChord(matchCaseKey, platform),
							label: intl.formatMessage(webPageMessages.findMatchCase),
							onPressedChange: setMatchCase,
							pressed: matchCase,
						},
					]}
					previous={{
						disabled: !hasMatches,
						label: intl.formatMessage(webPageMessages.findPrevious),
						run: () => step(false),
					}}
					status={{ id: statusId, text: status }}
					// Above the bar, since what covers the page makes it a still.
					tooltipSide='top'
				/>
			</div>
		</div>
	);
}
