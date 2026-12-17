import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	Button,
	Input,
	Kbd,
	ProductIcon,
	Toggle,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchWebPages } from '../../../../../../../../../../types/workbench-web-pages';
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
	readonly text: string;
}

/** The longest text a find looks for. */
const MAXIMUM_TEXT = 4096;

/**
 * A page's find bar, a row under its address bar, since nothing of the window shows over the page:
 * the text, which match of how many the page is at, the ways to the matches, Match Case, and Close.
 * Find looks as the person types; Enter goes to the next match, Shift+Enter to the previous, and
 * Escape closes the bar and gives the keyboard back to the page.
 */
export function WebPageFindBar({
	contentId,
	focusRequest,
	matchCase,
	onClose,
	onMatchCaseChange,
	onTextChange,
	pages,
	text,
}: WebPageFindBarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const input = React.useRef<HTMLInputElement>(null);
	const positionId = React.useId();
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
	const label = intl.formatMessage(webPageMessages.find);
	let position = '';
	if (text !== '' && found !== null) {
		position =
			found.matches === 0
				? intl.formatMessage(webPageMessages.findNone)
				: intl.formatMessage(webPageMessages.findPosition, {
						index: found.activeMatch,
						total: found.matches,
					});
	}
	const hasMatches = text !== '' && found !== null && found.matches > 0;
	const buttons = [
		{
			disabled: !hasMatches,
			icon: 'arrow-up',
			keys: '⇧↵',
			label: intl.formatMessage(webPageMessages.findPrevious),
			run: () => step(false),
		},
		{
			disabled: !hasMatches,
			icon: 'arrow-down',
			keys: '↵',
			label: intl.formatMessage(webPageMessages.findNext),
			run: () => step(true),
		},
	] as const;
	const matchCaseLabel = intl.formatMessage(webPageMessages.findMatchCase);
	const closeLabel = intl.formatMessage(webPageMessages.findClose);
	return (
		<section
			aria-label={label}
			className={styles['root']}
			data-slot='web-page-find-bar'
			role='search'
		>
			<Input
				aria-describedby={positionId}
				aria-label={label}
				className={styles['input']}
				maxLength={MAXIMUM_TEXT}
				placeholder={label}
				ref={input}
				spellCheck={false}
				value={text}
				onChange={({ currentTarget, nativeEvent }) => {
					onTextChange(currentTarget.value);
					if (!(nativeEvent instanceof InputEvent && nativeEvent.isComposing)) {
						search(currentTarget.value, matchCase);
					}
				}}
				onCompositionEnd={({ currentTarget }) => search(currentTarget.value, matchCase)}
				onKeyDown={(event) => {
					const modified = event.altKey || event.ctrlKey || event.metaKey;
					if (modified || event.nativeEvent.isComposing) return;
					if (event.key === 'Enter') {
						event.preventDefault();
						step(!event.shiftKey);
					} else if (event.key === 'Escape' && !event.shiftKey) {
						event.preventDefault();
						close();
					}
				}}
			/>
			<span className={styles['position']} id={positionId}>
				{position}
			</span>
			{buttons.map(({ disabled, icon, keys, label: name, run }) => (
				<Tooltip key={icon}>
					<TooltipTrigger
						render={
							<Button
								aria-label={name}
								className={styles['action']}
								disabled={disabled}
								size='icon-xs'
								variant='ghost'
								onClick={run}
							/>
						}
					>
						<ProductIcon name={icon} />
					</TooltipTrigger>
					{/* Above the bar, since what covers the page makes it a still. */}
					<TooltipContent side='top'>
						{name}
						<Kbd>{keys}</Kbd>
					</TooltipContent>
				</Tooltip>
			))}
			<Tooltip>
				<TooltipTrigger
					render={
						<Toggle
							aria-label={matchCaseLabel}
							className={styles['toggle']}
							pressed={matchCase}
							size='sm'
							variant='default'
							onPressedChange={(pressed) => {
								onMatchCaseChange(pressed);
								search(text, pressed);
							}}
						/>
					}
				>
					<ProductIcon name='case-sensitive' />
				</TooltipTrigger>
				<TooltipContent side='top'>{matchCaseLabel}</TooltipContent>
			</Tooltip>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={closeLabel}
							className={styles['action']}
							size='icon-xs'
							variant='ghost'
							onClick={close}
						/>
					}
				>
					<ProductIcon name='close' />
				</TooltipTrigger>
				<TooltipContent side='top'>
					{closeLabel}
					<Kbd>Esc</Kbd>
				</TooltipContent>
			</Tooltip>
		</section>
	);
}
