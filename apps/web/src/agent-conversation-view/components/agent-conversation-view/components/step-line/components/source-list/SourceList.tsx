import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

import type { ConversationSource } from '../../../../../../../agent-conversation-model';
import {
	type StepRow,
	withoutDirectionControls,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { OutputCutNote } from '../../../output-cut-note/OutputCutNote';
import { OutputLines } from '../../../output-lines/OutputLines';
import styles from './SourceList.module.css';

interface SourceListProps {
	readonly row: StepRow;
}

/** An address a link may carry, which the pointer and the system's menu for links show. */
const WEB_PAGE = /^https?:\/\//iu;

/** The host of a page's address, which says whose page it is; null for an address that is no URL. */
function domainOf(url: string): string | null {
	if (!URL.canParse(url)) return null;
	const { hostname } = new URL(url);
	return hostname === '' ? null : hostname.replace(/^www\./u, '');
}

function Source({ source }: { readonly source: ConversationSource }): ReactNode {
	const { ports } = useConversationView();
	const domain = domainOf(source.url);
	const title = source.title === null || source.title.trim() === '' ? null : source.title;
	const follow = (event: KeyboardEvent | MouseEvent): void => {
		event.preventDefault();
		ports.openLink(source.url);
	};
	return (
		<li className={styles['source']}>
			<ProductIcon name='globe' size='menu-leading' />
			{WEB_PAGE.test(source.url) ? (
				<a
					className={styles['link']}
					draggable={false}
					href={source.url}
					onAuxClick={(event) => {
						if (event.button === 1) follow(event);
					}}
					onClick={follow}
					// Chromium starts scrolling on a middle press before the click that follows the link.
					onMouseDown={(event) => {
						if (event.button === 1) event.preventDefault();
					}}
				>
					{withoutDirectionControls(title ?? domain ?? source.url)}
				</a>
			) : (
				<a
					className={styles['link']}
					role='link'
					tabIndex={0}
					onClick={follow}
					onKeyDown={(event) => {
						if (event.key === 'Enter') follow(event);
					}}
				>
					{withoutDirectionControls(title ?? domain ?? source.url)}
				</a>
			)}
			{title === null || domain === null ? null : (
				<span className={styles['domain']}>{withoutDirectionControls(domain)}</span>
			)}
		</li>
	);
}

/**
 * The pages a web step found or opened, a line each with its title and whose page it is, each of
 * which opens; what the step fetched from them stays folded until someone shows it.
 */
export function SourceList({ row }: SourceListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart } = useConversationView();
	const { step } = row;
	const fetched = row.parts.has('fetched');
	return (
		<div className={styles['root']}>
			{step.sources.length > 0 ? (
				<ul className={styles['sources']}>
					{step.sources.map((source, index) => (
						// The pages keep the order the step found them in and may repeat.
						<Source key={index} source={source} />
					))}
				</ul>
			) : null}
			{step.output === null ? null : (
				<>
					<button
						aria-expanded={fetched}
						className={styles['toggle']}
						type='button'
						onClick={() => togglePart(row, 'fetched', !fetched)}
					>
						{intl.formatMessage(
							fetched
								? agentConversationMessages.detailsHideFetched
								: agentConversationMessages.detailsFetched,
						)}
					</button>
					{fetched ? (
						<div className={styles['box']}>
							<OutputLines
								quiet
								part='output'
								row={row}
								tail={false}
								terminal={false}
								text={step.output}
							/>
						</div>
					) : null}
					{fetched && step.outputCut !== null ? <OutputCutNote cut={step.outputCut} /> : null}
				</>
			)}
		</div>
	);
}
