import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { ProductIcon } from '../product-icon/ProductIcon';
import { cueOf, present, stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import styles from './DesktopPanel.module.css';

/** A Panel's child terminals as its bottom bar shows many of them: the state of each Agent that has an
 * item, in the order they started, and how many `more` its last item counts. */
interface DesktopPanelChildTerminals {
	readonly states: readonly AgentState[];
	readonly more: number;
}

/**
 * A Panel of the desktop application on its Tab's sheet: its header (an Agent's state glyph or the
 * terminal's icon and the title at the start, More and Close at the end), then the terminal, with the
 * rows its program keeps at the bottom (`pinned`), or what it shows instead (`children`). A Panel
 * without focus lies under the product's focus veil. A layout sizes it. `view` adds the switch between
 * an Agent's conversation and its terminal, on the side it shows, and before it, for a conversation, the
 * ways to another one, for which the Panel is wide enough. With `childTerminals`, the bottom bar
 * under the terminal has them, as the product draws a Panel whose Agent started sub-Agents.
 */
export function DesktopPanel({
	title,
	state,
	focus = false,
	rows = [],
	pinned,
	view,
	childTerminals,
	cue,
	children,
}: {
	title: string;
	state?: Changing<AgentState>;
	focus?: Flag;
	rows?: readonly TerminalRow[];
	pinned?: readonly TerminalRow[];
	view?: 'conversation' | 'terminal';
	childTerminals?: DesktopPanelChildTerminals;
	cue?: Cue;
	children?: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['panel']}
			data-focus={present(focus)}
			data-focuses={trackOf(focus)}
			data-cue={cueOf(cue)}
		>
			<header className={styles['header']}>
				<TitleGroup title={title} state={state} />
				<span className={styles['actions']}>
					{view === 'conversation' ? <ConversationWays state={state} /> : null}
					{view === undefined ? null : <ViewSwitch shown={view} />}
					<span className={styles['action']}>
						<ProductIcon name='ellipsis' />
					</span>
					<span className={styles['action']}>
						<ProductIcon name='close' />
					</span>
				</span>
			</header>
			{children ?? (
				<TerminalText rows={rows} pinned={pinned} agent={state !== undefined} host='desktop' />
			)}
			{childTerminals === undefined ? null : (
				<BottomBar states={childTerminals.states} more={childTerminals.more} />
			)}
		</div>
	);
}

/** The ways to another conversation of the Agent's: a new one, which waits while a turn goes on, and the
 * earlier ones. */
function ConversationWays({
	state = 'idle',
}: {
	state: Changing<AgentState> | undefined;
}): ReactElement {
	return (
		<span className={styles['ways']}>
			<span className={styles['action']} data-state={stillOf(state)} data-states={trackOf(state)}>
				<ProductIcon name='add' />
			</span>
			<span className={styles['action']}>
				<ProductIcon name='history' />
			</span>
		</span>
	);
}

/** The switch between an Agent's conversation and its terminal, with the side the Panel shows filled. */
function ViewSwitch({ shown }: { shown: 'conversation' | 'terminal' }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<span className={styles['views']}>
			<span className={styles['view']} data-shown={shown === 'conversation' ? '' : undefined}>
				{t(workbenchMessages.agentViewConversation)}
			</span>
			<span className={styles['view']} data-shown={shown === 'terminal' ? '' : undefined}>
				{t(workbenchMessages.agentViewTerminal)}
			</span>
		</span>
	);
}

/** A header's title after the glyph of the Agent its terminal runs, or the terminal's icon. */
function TitleGroup({
	title,
	state,
}: {
	title: string;
	state: Changing<AgentState> | undefined;
}): ReactElement {
	return (
		<span className={styles['titleGroup']}>
			<span className={styles['icon']}>
				{state === undefined ? (
					<ProductIcon name='terminal' />
				) : (
					<StateGlyph state={state} host='desktop' />
				)}
			</span>
			<span className={styles['title']}>{title}</span>
		</span>
	);
}

/** The bottom bar of a Panel with so many child terminals that each item is a glyph alone, as the
 * product lays them out: the items, the one that counts the rest, then + and ⌄. */
function BottomBar({ states, more }: DesktopPanelChildTerminals): ReactElement {
	return (
		<div className={styles['bar']}>
			{states.map((state, position) => (
				<span key={position} className={styles['item']}>
					<StateGlyph state={state} host='desktop' />
				</span>
			))}
			<span className={styles['more']}>+{more}</span>
			<span className={styles['add']}>
				<ProductIcon name='add' />
			</span>
			<span className={styles['addMenu']}>
				<ProductIcon name='chevron-down' />
			</span>
		</div>
	);
}
