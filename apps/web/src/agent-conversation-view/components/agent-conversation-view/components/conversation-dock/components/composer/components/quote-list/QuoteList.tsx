import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import { isCutShort } from '../../../../../../utils/isCutShort';
import type { ComposerQuote } from '../../types/composer-parts';
import { RemoveButton } from '../remove-button/RemoveButton';
import styles from './QuoteList.module.css';

interface QuoteListProps {
	readonly quotes: readonly ComposerQuote[];
	readonly onRemove: (key: number) => void;
}

/** How much of a quote its line and its tooltip hold, more than either has room for. */
const LINE_CHARACTERS = 300;
const TOOLTIP_CHARACTERS = 2_000;

/** The start of a quote on one line, whatever lines it has. */
function oneLine(text: string): string {
	return text.slice(0, TOOLTIP_CHARACTERS).replace(/\s+/gu, ' ').trim().slice(0, LINE_CHARACTERS);
}

/** A quote's words on one line, and on hover as they are where the line does not show all of them. */
function QuoteWords({ text }: { readonly text: string }): ReactNode {
	const [open, setOpen] = useState(false);
	const words = useRef<HTMLSpanElement>(null);
	const line = oneLine(text);
	return (
		<Tooltip
			open={open}
			onOpenChange={(next) => setOpen(next && (line !== text || isCutShort(words.current)))}
		>
			<TooltipTrigger render={<span ref={words} className={styles['words']} dir='auto' />}>
				{line}
			</TooltipTrigger>
			<TooltipContent>
				<span className={styles['whole']} dir='auto'>
					{text.slice(0, TOOLTIP_CHARACTERS)}
				</span>
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * What the next message quotes of the conversation, above the input box: each quote as a tag with the
 * start of its words, which on hover shows them as they are, and a way to take it out.
 */
export function QuoteList({ onRemove, quotes }: QuoteListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const remove = intl.formatMessage(agentConversationComposerMessages.quoteRemove);
	return (
		<ul
			aria-label={intl.formatMessage(agentConversationComposerMessages.quotesLabel)}
			className={styles['list']}
		>
			{quotes.map(({ key, text }) => (
				<li key={key} className={styles['quote']}>
					<ProductIcon name='quote' size='menu-leading' />
					<QuoteWords text={text} />
					<RemoveButton label={remove} tooltip={remove} onRemove={() => onRemove(key)} />
				</li>
			))}
		</ul>
	);
}
