import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { WorkbenchAgentStateGlyph } from '../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import type {
	WorkbenchAgentStatusGlyphView,
	WorkbenchTerminalGlyphView,
} from '../../../../../../types/workbench-agent-overview';
import styles from './WorkspaceAgentStatusLine.module.css';

type StatusLineGlyph = WorkbenchAgentStatusGlyphView | WorkbenchTerminalGlyphView;

interface WorkspaceAgentStatusLineProps {
	/** A folded Workspace's line starts with its main terminal's glyph and a divider. */
	readonly main?: StatusLineGlyph | undefined;
	/** Sub-Agents most urgent first, or main terminals without sub-Agents in canonical order. */
	readonly glyphs: readonly StatusLineGlyph[];
}

function StatusGlyph({ glyph }: { readonly glyph: StatusLineGlyph }): ReactNode {
	return (
		<span className={styles['glyph']} data-current={glyph.current || undefined}>
			{glyph.kind === 'agent' ? (
				<WorkbenchAgentStateGlyph status={glyph} />
			) : (
				<ProductIcon name='terminal' />
			)}
		</span>
	);
}

/**
 * A status line: state glyphs that stand in for folded rows, wrapping onto further lines so each one
 * shows. In a folded Workspace a main Agent row's line starts with its main terminal's glyph, or the
 * terminal icon where it runs no Agent, and a thin divider before its sub-Agents' glyphs, and its
 * further lines start after the divider; where no main Agent row has sub-Agents, one line lists the
 * main terminals' glyphs alone. The line holds no target of its own: a press on it is a press on the
 * row it stands in, whose accessible name says these states, so the glyphs are hidden from assistive
 * technology. The glyph of the shown terminal, whose row is hidden, carries a short underline.
 */
export function WorkspaceAgentStatusLine({
	glyphs,
	main,
}: WorkspaceAgentStatusLineProps): ReactNode {
	return (
		<span
			aria-hidden='true'
			className={styles['line']}
			data-slot='workbench-workspace-agent-status'
		>
			{main === undefined ? null : (
				<span className={styles['lead']}>
					<StatusGlyph glyph={main} />
					{glyphs.length === 0 ? null : <span className={styles['divider']} />}
				</span>
			)}
			{glyphs.length === 0 ? null : (
				<span className={styles['glyphs']}>
					{glyphs.map((glyph) => (
						<StatusGlyph glyph={glyph} key={glyph.presentationId} />
					))}
				</span>
			)}
		</span>
	);
}
