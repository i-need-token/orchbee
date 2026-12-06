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

/**
 * A Panel of the desktop application: its header (an Agent's state glyph before the centered
 * title, More and Close at the end) on the application canvas, then the terminal. A Panel without
 * focus lies under the product's focus scrim. A layout sizes it; a column that carries
 * `data-panel-column` and lacks `data-open` holds the Tab's only Panel in the mini and phone
 * layouts, which then shows no header. `bind` names the scene values script writes into it.
 * `leaf` is the Panel's id when a PanelTree draws it: the Panel then follows the PanelTree's leaf
 * contract, hides its header while `alone`, and its Close button closes it. `machine` names the
 * saved machine its terminal runs on: `@` and the machine's name follow the title in the machine's
 * color, as the product marks a Panel on another computer.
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
}: {
	title: string;
	state?: AgentState;
	focus?: boolean;
	rows: readonly TerminalRow[];
	bind?: { readonly state?: string; readonly title?: string; readonly rows?: string };
	leaf?: number;
	alone?: boolean;
	machine?: DesktopPanelMachine;
}): ReactElement {
	return (
		<div
			className={styles['panel']}
			data-focus={focus ? '' : undefined}
			data-leaf={leaf}
			data-alone={alone ? '' : undefined}
		>
			<header className={styles['header']}>
				<span
					className={state === undefined ? styles['titleGroup'] : styles['titleGroupWithGlyph']}
				>
					{state === undefined ? null : (
						<StateGlyph state={state} bind={bind?.state} host='desktop' />
					)}
					<span className={styles['title']} data-scene-text={bind?.title}>
						{title}
					</span>
					{machine === undefined ? null : (
						<span className={styles['machine']} data-color={machine.color}>
							@{machine.name}
						</span>
					)}
				</span>
				<span className={styles['actions']}>
					<span className={styles['action']}>
						<Codicon name='ellipsis' />
					</span>
					<span className={styles['action']} data-panel-close={leaf === undefined ? undefined : ''}>
						<Codicon name='close' />
					</span>
				</span>
			</header>
			<TerminalText rows={rows} host='desktop' bind={bind?.rows} />
		</div>
	);
}
