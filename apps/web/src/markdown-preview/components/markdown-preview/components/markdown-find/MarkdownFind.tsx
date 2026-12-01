import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Input,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { KeyboardEvent, ReactNode } from 'react';

import type { MarkdownFindView } from '../../hooks/useMarkdownFind';
import styles from './MarkdownFind.module.css';

interface MarkdownFindProps {
	readonly find: MarkdownFindView;
}

/** VS Code's find widget over a Markdown preview: its text, and the ways to the matches and out. */
export function MarkdownFind({ find }: MarkdownFindProps): ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(markdownPreviewMessages.find);
	const buttons = [
		{
			disabled: !find.found,
			icon: 'arrow-up',
			keys: '⇧↵',
			label: intl.formatMessage(markdownPreviewMessages.findPrevious),
			run: () => find.step('previous'),
		},
		{
			disabled: !find.found,
			icon: 'arrow-down',
			keys: '↵',
			label: intl.formatMessage(markdownPreviewMessages.findNext),
			run: () => find.step('next'),
		},
		{
			disabled: false,
			icon: 'close',
			keys: 'Esc',
			label: intl.formatMessage(markdownPreviewMessages.findClose),
			run: find.close,
		},
	] as const;
	const onInputKeyDown = (event: KeyboardEvent): void => {
		const modified = event.altKey || event.ctrlKey || event.metaKey;
		if (event.key !== 'Enter' || modified || event.nativeEvent.isComposing) return;
		event.preventDefault();
		find.step(event.shiftKey ? 'previous' : 'next');
	};
	return (
		<section
			aria-label={label}
			className={styles['root']}
			data-slot='markdown-find'
			role='search'
			onKeyDown={find.onKeyDown}
		>
			<Input
				aria-label={label}
				className={styles['input']}
				placeholder={label}
				ref={find.input}
				spellCheck={false}
				value={find.query}
				onChange={({ currentTarget, nativeEvent }) =>
					find.setQuery(
						currentTarget.value,
						nativeEvent instanceof InputEvent && nativeEvent.isComposing,
					)
				}
				onCompositionEnd={({ currentTarget }) => find.setQuery(currentTarget.value, false)}
				onKeyDown={onInputKeyDown}
			/>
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
					<TooltipContent side='bottom'>
						{name}
						<Kbd>{keys}</Kbd>
					</TooltipContent>
				</Tooltip>
			))}
		</section>
	);
}
