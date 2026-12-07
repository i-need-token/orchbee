import type { ReactElement } from 'react';

import { Codicon } from '../codicon/Codicon';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import styles from './DesktopPanel.module.css';

/** The colors the product gives saved machines, by their names in its palette. */
type MachineColor =
	| 'blue'
	| 'brown'
	| 'cyan'
	| 'grey'
	| 'indigo'
	| 'magenta'
	| 'pink'
	| 'purple'
	| 'sky'
	| 'slate'
	| 'teal'
	| 'violet';

/** A saved machine a Panel's terminal runs on: its name and color. */
export interface DesktopPanelMachine {
	readonly name: string;
	readonly color: MachineColor;
}

/** A Panel's child terminal: its title, the state of the Agent it runs, or none where it runs no
 * Agent, and its unread dot. */
interface DesktopPanelChildTerminal {
	readonly title: string;
	readonly state?: AgentState;
	readonly unread?: boolean;
}

/** A Panel's child terminals in their order, with its drawer open on one of them (`shown`, its
 * place among them) and that child's rows. Their items share the bottom bar up to 164 px each,
 * room for a name and a close button; where so many share it that each is under 74 px, as the
 * product lays them out, `narrow` draws them as it does then: the glyph and dot alone, and the
 * close button only on the selected item. */
export interface DesktopPanelChildTerminals {
	readonly terminals: readonly DesktopPanelChildTerminal[];
	readonly shown: number;
	readonly rows: readonly TerminalRow[];
	readonly narrow?: boolean;
}

/** The scene values script writes into a Panel. */
interface DesktopPanelBind {
	readonly state?: string;
	readonly title?: string;
	readonly rows?: string;
}

/**
 * A Panel of the desktop application: its header (an Agent's state glyph before the centered
 * title, More and Close at the end) on the application canvas, then the terminal. A Panel without
 * focus lies under the product's focus scrim. A layout sizes it; a column that carries
 * `data-panel-column` and lacks `data-open` holds the Tab's only Panel in the mini and phone
 * layouts, which then shows no header. `bind` names the scene values script writes into it.
 * `leaf` is the Panel's id when a PanelTree draws it: the Panel then follows the PanelTree's leaf
 * contract, hides its header while `alone`, and its Close button closes it. `machine` names the
 * saved machine its terminal runs on: `@` and the machine's name follow the title in the machine's
 * color, as the product marks a Panel on another computer. With `childTerminals`, the bottom bar
 * under the terminal lists them, and the drawer stands open over the main terminal on the one it
 * shows, as the product draws a Panel whose Agent started sub-Agents.
 */
export function DesktopPanel({
	title,
	state,
	focus = false,
	rows,
	bind,
	leaf,
	alone = false,
	machine,
	childTerminals,
}: {
	title: string;
	state?: AgentState;
	focus?: boolean;
	rows: readonly TerminalRow[];
	bind?: DesktopPanelBind;
	leaf?: number;
	alone?: boolean;
	machine?: DesktopPanelMachine;
	childTerminals?: DesktopPanelChildTerminals;
}): ReactElement {
	const terminal = <TerminalText rows={rows} host='desktop' bind={bind?.rows} />;
	return (
		<div
			className={styles['panel']}
			data-focus={focus ? '' : undefined}
			data-leaf={leaf}
			data-alone={alone ? '' : undefined}
		>
			<header className={styles['header']}>
				<TitleGroup title={title} state={state} machine={machine} bind={bind} />
				<span className={styles['actions']}>
					<span className={styles['action']}>
						<Codicon name='ellipsis' />
					</span>
					<span className={styles['action']} data-panel-close={leaf === undefined ? undefined : ''}>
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

/** A header's centered title: the glyph of the Agent its terminal runs, the title, and the mark of
 * the machine it runs on. */
function TitleGroup({
	title,
	state,
	machine,
	bind,
}: {
	title: string;
	state: AgentState | undefined;
	machine?: DesktopPanelMachine | undefined;
	bind?: DesktopPanelBind | undefined;
}): ReactElement {
	return (
		<span className={state === undefined ? styles['titleGroup'] : styles['titleGroupWithGlyph']}>
			{state === undefined ? null : <StateGlyph state={state} bind={bind?.state} host='desktop' />}
			<span className={styles['title']} data-scene-text={bind?.title}>
				{title}
			</span>
			{machine === undefined ? null : (
				<span className={styles['machine']} data-color={machine.color}>
					@{machine.name}
				</span>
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
		<div className={styles['drawer']}>
			<div className={styles['drawerGap']} />
			<div className={styles['sheet']}>
				<header className={styles['header']}>
					<TitleGroup title={shown.title} state={shown.state} />
					<span className={styles['actions']}>
						<span className={styles['action']}>
							<Codicon name='close' />
						</span>
					</span>
				</header>
				<TerminalText rows={childTerminals.rows} host='desktop' />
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
					<BarItem key={child.title} child={child} selected={position === childTerminals.shown} />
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
	selected: boolean;
}): ReactElement {
	return (
		<span className={styles['item']} data-selected={selected ? '' : undefined}>
			<span className={styles['itemBody']}>
				<span className={styles['itemGlyph']}>
					{child.state === undefined ? (
						<Codicon name='terminal' />
					) : (
						<StateGlyph state={child.state} host='desktop' />
					)}
				</span>
				<span className={styles['itemName']}>{child.title}</span>
				{child.unread === true ? <span className={styles['dot']} /> : null}
			</span>
			<span className={styles['itemClose']}>
				<Codicon name='close' />
			</span>
		</span>
	);
}
