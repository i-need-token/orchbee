import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Checkbox,
	Input,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useId, type KeyboardEvent, type ReactNode } from 'react';

import type { ConversationFindView } from '../../hooks/useConversationFind';
import styles from './FindBar.module.css';

interface FindBarProps {
	readonly find: ConversationFindView;
}

/**
 * The conversation's find box in the corner under its header, as VS Code's find widget: the text,
 * which match of how many the conversation is at, the ways to the matches and out, and whether find
 * also looks in what commands printed and in the Agent's thinking.
 */
export function FindBar({ find }: FindBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const messages = agentConversationNavigationMessages;
	const positionId = useId();
	const label = intl.formatMessage(messages.findLabel);
	const { done, hits } = find.state;
	let position = '';
	if (find.query !== '' && find.state.query === find.query) {
		if (find.position !== null) {
			position = intl.formatMessage(messages.findPosition, {
				index: find.position + 1,
				total: hits.length,
			});
		} else if (!done) {
			position = intl.formatMessage(messages.findSearching, { total: hits.length });
		} else if (hits.length === 0) {
			position = intl.formatMessage(messages.findNone);
		}
	}
	const buttons = [
		{
			icon: 'arrow-up',
			keys: '⇧↵',
			label: intl.formatMessage(messages.findPrevious),
			run: () => find.step('previous'),
		},
		{
			icon: 'arrow-down',
			keys: '↵',
			label: intl.formatMessage(messages.findNext),
			run: () => find.step('next'),
		},
		{
			icon: 'close',
			keys: 'Esc',
			label: intl.formatMessage(messages.findClose),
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
			ref={find.bar}
			aria-label={label}
			className={styles['root']}
			role='search'
			onKeyDown={find.onKeyDown}
		>
			<div className={styles['line']}>
				<Input
					aria-describedby={positionId}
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
				<span className={styles['position']} id={positionId}>
					{position}
				</span>
				{buttons.map(({ icon, keys, label: name, run }) => (
					<Tooltip key={icon}>
						<TooltipTrigger
							render={
								<Button
									aria-label={name}
									className={styles['action']}
									disabled={icon !== 'close' && hits.length === 0}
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
			</div>
			<label className={styles['option']}>
				<Checkbox checked={find.outputs} onCheckedChange={(next) => find.setOutputs(next)} />
				{intl.formatMessage(messages.findOutputs)}
			</label>
		</section>
	);
}
