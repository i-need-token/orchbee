import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationPageMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
	screenText,
	type AgentPageStep,
	type AgentScreen,
	type AgentScreenRow,
} from '../../../../../../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationActions,
	UnreadAgentScreen,
} from '../../../../../../../../agent-conversation-view-ports';
import { trimmedRows } from '../../../../utils/trimmedRows';
import { ScreenRows } from '../../../screen-rows/ScreenRows';
import { useEndFollowed } from '../../hooks/useEndFollowed';
import { usePageSteps, type PageTrouble } from '../../hooks/usePageSteps';
import styles from './UnreadPage.module.css';

interface UnreadPageProps {
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly act: ConversationActions['actOnPage'];
	/** Has the person report such a screen; undefined where nothing can. */
	readonly report: AgentConversationViewPorts['reportScreen'];
	readonly shown: UnreadAgentScreen;
	/** Shows the terminal in place of the conversation; undefined where nothing can. */
	readonly showTerminal: AgentConversationViewPorts['showTerminal'];
	/** Stops the turn the screen holds up; null while the Agent rests. */
	readonly stop: ConversationActions['stop'] | null;
}

const messages = agentConversationPageMessages;
const NO_ROWS: readonly AgentScreenRow[] = [];

/**
 * What to do about the screen, null where the words by the buttons say all that is left: `told` where
 * its rows show below, `stands` where closing it had no effect.
 */
function advice(working: boolean, stands: boolean, told: boolean): MessageDescriptor | null {
	if (stands) return told ? messages.unreadShown : null;
	if (working) return told ? messages.unreadWorking : messages.unreadWorkingUntold;
	return told ? messages.unreadBody : messages.unreadBodyUntold;
}

/** The letters a screen shows, which stay while a clock, a count or a spinner on it goes on. */
function lettersOf(rows: readonly AgentScreenRow[]): string {
	return screenText(rows).replace(/\P{L}+/gu, '');
}

function troubleText(intl: IntlShape, trouble: PageTrouble): string {
	if (trouble.kind === 'unconfirmed') return intl.formatMessage(messages.unconfirmed);
	return trouble.reason === null
		? intl.formatMessage(messages.failedPlain)
		: intl.formatMessage(messages.failed, { reason: trouble.reason });
}

/**
 * Stands for a screen of the Agent's that nothing here can read, and takes no messages while it
 * shows: what it shows, as text, and the ways out of it. The terminal always takes the person's
 * answer; closing it from here is one key, so where the screen stays as it was, the terminal alone is
 * left. During a turn such a screen may ask something that cannot be answered from here, and only the
 * end of the turn takes it away. A report on it goes no further than the clipboard, for the person to
 * paste. A subagent's request that cannot be read has no way out but the time after which the Agent
 * drops it.
 */
export function UnreadPage({
	act,
	agent,
	report,
	showTerminal,
	shown,
	stop,
}: UnreadPageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = useId();
	const toTerminal = useRef<HTMLButtonElement>(null);
	const leave = useMemoizedFn((step: AgentPageStep) => (stop === null ? act(step) : stop()));
	const { run, slow, trouble } = usePageSteps(leave, '');
	/** What the screen said as the person closed it last; null before they did. */
	const [closed, setClosed] = useState<string | null>(null);
	/** Whether the report the person asked for last is in the clipboard; null for none. */
	const [copied, setCopied] = useState<boolean | null>(null);
	const screen = shown.kind === 'screen' ? shown.shown : null;
	const rows = useMemo(() => (screen === null ? NO_ROWS : trimmedRows(screen.rows)), [screen]);
	const box = useEndFollowed(rows);
	const letters = useMemo(() => lettersOf(rows), [rows]);
	const unclosed = trouble?.kind === 'unconfirmed' && closed !== null;
	const stands = stop === null && unclosed && closed === letters;
	useLayoutEffect(() => {
		// The button that the person pressed took the keys along as it went.
		if (stands && document.activeElement === document.body) toTerminal.current?.focus();
	}, [stands]);
	if (shown.kind === 'request') {
		return (
			<section className={styles['card']} data-card=''>
				<div className={styles['words']} role='status'>
					<h3 className={styles['title']}>{intl.formatMessage(messages.unreadRequest)}</h3>
					<p className={styles['said']}>{intl.formatMessage(messages.unreadRequestBody)}</p>
				</div>
			</section>
		);
	}
	const close = (): void => {
		setClosed(stop === null ? letters : null);
		setCopied(null);
		run({ kind: 'close' });
	};
	const reportOn = (unread: AgentScreen): void => {
		report?.(agent, unread)
			.catch(() => false)
			.then(setCopied);
	};
	let status: string | null = null;
	if (slow) status = intl.formatMessage(messages.working);
	else if (copied !== null) {
		status = intl.formatMessage(copied ? messages.unreadReported : messages.failedPlain);
	} else if (stands) status = intl.formatMessage(messages.unreadStands);
	else if (trouble !== null && !unclosed) status = troubleText(intl, trouble);
	const told = rows.length > 0;
	const said = advice(stop !== null, stands, told);
	return (
		<section aria-labelledby={titleId} className={styles['card']} data-card=''>
			<div className={styles['words']}>
				<h3 className={styles['title']} id={titleId}>
					{intl.formatMessage(messages.unread, { agent })}
				</h3>
				{said === null ? null : <p className={styles['said']}>{intl.formatMessage(said)}</p>}
			</div>
			{told ? (
				<div
					ref={box}
					aria-labelledby={titleId}
					className={styles['screen']}
					data-page-body=''
					role='group'
					tabIndex={0}
				>
					<ScreenRows rows={rows} />
				</div>
			) : null}
			<p aria-live='polite' className={styles['status']}>
				{status}
			</p>
			<div className={styles['foot']}>
				{report === undefined || screen === null || !told ? null : (
					<Button size='sm' variant='ghost' onClick={() => reportOn(screen)}>
						{intl.formatMessage(messages.unreadReport)}
					</Button>
				)}
				<div className={styles['ways']}>
					{stands ? null : (
						<Button size='sm' variant='secondary' onClick={close}>
							{intl.formatMessage(stop === null ? messages.unreadClose : messages.unreadStop)}
						</Button>
					)}
					{showTerminal === undefined ? null : (
						<Button ref={toTerminal} size='sm' onClick={showTerminal}>
							{intl.formatMessage(messages.unreadTerminal)}
						</Button>
					)}
				</div>
			</div>
		</section>
	);
}
