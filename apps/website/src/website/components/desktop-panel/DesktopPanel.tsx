import type { ReactElement } from 'react';

import { Codicon } from '../codicon/Codicon';
import { cueOf, present, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { MachineMark, type Machine } from '../machine-mark/MachineMark';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import styles from './DesktopPanel.module.css';

/** A Panel's child terminal: its title, the state of the Agent it runs, or none where it runs no
 * Agent, and its unread dot. */
interface DesktopPanelChildTerminal {
	readonly title: string;
	readonly state?: Changing<AgentState>;
	readonly unread?: boolean | Cue | undefined;
	readonly cue?: Cue | undefined;
	/** Names its item for a figure's pointer. */
	readonly place?: string | undefined;
}

/** A Panel's child terminals in their order, with its drawer open (`open`) on one of them (`shown`,
 * its place among them) and that child's rows. Their items share the bottom bar up to 164 px each,
 * room for a name and a close button; where so many share it that each is under 74 px, as the
 * product lays them out, `narrow` draws them as it does then: the glyph and dot alone, and the
 * close button only on the selected item. */
export interface DesktopPanelChildTerminals {
	readonly terminals: readonly DesktopPanelChildTerminal[];
	readonly shown: number;
	readonly open?: Flag;
	readonly rows: readonly TerminalRow[];
	readonly narrow?: boolean;
	/** Names the drawer's collapse button for a figure's pointer. */
	readonly closePlace?: string;
}

/**
 * A Panel of the desktop application: its header (an Agent's state glyph and the title at the
 * start, More and Close at the end) on the application canvas, then the terminal, with the rows its
 * program keeps at the bottom (`pinned`). A Panel without focus lies under the product's focus veil.
 * A layout sizes it. A Panel `alone` in its Tab shows no header. `machine` names the machine its main
 * terminal runs on, where that differs from its Tab's: its mark follows the title.
 * With `childTerminals`, the bottom bar under the terminal lists them, and the drawer stands open
 * over the main terminal on the one it shows, as the product draws a Panel whose Agent started
 * sub-Agents.
 */
export function DesktopPanel({
	title,
	state,
	focus = false,
	rows,
	pinned,
	alone = false,
	machine,
	childTerminals,
	cue,
}: {
	title: string;
	state?: Changing<AgentState>;
	focus?: Flag;
	rows: readonly TerminalRow[];
	pinned?: readonly TerminalRow[];
	alone?: Flag;
	machine?: Machine;
	childTerminals?: DesktopPanelChildTerminals;
	cue?: Cue;
}): ReactElement {
	const terminal = (
		<TerminalText rows={rows} pinned={pinned} agent={state !== undefined} host='desktop' />
	);
	return (
		<div
			className={styles['panel']}
			data-focus={present(focus)}
			data-focuses={trackOf(focus)}
			data-alone={present(alone)}
			data-alones={trackOf(alone)}
			data-cue={cueOf(cue)}
		>
			<header className={styles['header']}>
				<TitleGroup title={title} state={state} machine={machine} />
				<span className={styles['actions']}>
					<span className={styles['action']}>
						<Codicon name='ellipsis' />
					</span>
					<span className={styles['action']}>
						<Codicon name='close' />
					</span>
				</span>
			</header>
			{childTerminals === undefined ? (
				terminal
			) : (
				<>
					<div className={styles['content']}>
						{terminal}
						<ChildTerminalDrawer childTerminals={childTerminals} />
					</div>
					<BottomBar childTerminals={childTerminals} />
				</>
			)}
		</div>
	);
}

/** A header's title: the glyph of the Agent its terminal runs, the title, and the mark of the
 * machine it runs on. */
function TitleGroup({
	title,
	state,
	machine,
}: {
	title: string;
	state: Changing<AgentState> | undefined;
	machine?: Machine | undefined;
}): ReactElement {
	return (
		<span className={styles['titleGroup']}>
			{state === undefined ? null : <StateGlyph state={state} host='desktop' />}
			<span className={styles['title']}>{title}</span>
			{machine === undefined ? null : (
				<MachineMark machine={machine} besideGlyph={state !== undefined} />
			)}
		</span>
	);
}

/** The drawer, open over the main terminal on the child it shows: a sheet with a header like a
 * Panel's, the child's title centered and the collapse button at the end, over the child's rows. */
function ChildTerminalDrawer({
	childTerminals,
}: {
	childTerminals: DesktopPanelChildTerminals;
}): ReactElement | null {
	const shown = childTerminals.terminals[childTerminals.shown];
	if (shown === undefined) return null;
	return (
		<div
			className={styles['drawer']}
			data-open={present(childTerminals.open ?? true)}
			data-opens={trackOf(childTerminals.open)}
		>
			<div className={styles['drawerGap']} />
			<div className={styles['sheet']}>
				<header className={styles['header']}>
					<TitleGroup title={shown.title} state={shown.state} />
					<span className={styles['actions']}>
						<span className={styles['action']} data-place={childTerminals.closePlace}>
							<Codicon name='close' />
						</span>
					</span>
				</header>
				<TerminalText rows={childTerminals.rows} agent host='desktop' />
			</div>
		</div>
	);
}

/** The bottom bar: an item for each child terminal, then + and ⌄, as the product pairs them while
 * it offers more than one kind of terminal. */
function BottomBar({
	childTerminals,
}: {
	childTerminals: DesktopPanelChildTerminals;
}): ReactElement {
	return (
		<div className={styles['bar']} data-narrow={childTerminals.narrow === true ? '' : undefined}>
			<div className={styles['items']}>
				{childTerminals.terminals.map((child, position) => (
					<BarItem
						key={child.title}
						child={child}
						selected={position === childTerminals.shown && (childTerminals.open ?? true)}
					/>
				))}
			</div>
			<span className={styles['add']}>
				<Codicon name='add' />
			</span>
			<span className={styles['addMenu']}>
				<Codicon name='chevron-down' />
			</span>
		</div>
	);
}

/** A child's item: its glyph, or the terminal icon where it runs no Agent, its title, its unread
 * dot and its close button. The selected item is the child the drawer shows. */
function BarItem({
	child,
	selected,
}: {
	child: DesktopPanelChildTerminal;
	selected: Flag;
}): ReactElement {
	return (
		<span
			className={styles['item']}
			data-selected={present(selected)}
			data-selects={trackOf(selected)}
			data-place={child.place}
			data-cue={cueOf(child.cue)}
		>
			<span className={styles['itemBody']}>
				<span className={styles['itemGlyph']}>
					{child.state === undefined ? (
						<Codicon name='terminal' />
					) : (
						<StateGlyph state={child.state} host='desktop' />
					)}
				</span>
				<span className={styles['itemName']}>{child.title}</span>
				{child.unread === undefined || child.unread === false ? null : (
					<span
						className={styles['dot']}
						data-cue={child.unread === true ? undefined : cueOf(child.unread)}
					/>
				)}
			</span>
			<span className={styles['itemClose']}>
				<Codicon name='close' />
			</span>
		</span>
	);
}
