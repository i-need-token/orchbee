import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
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
	readonly navigate: (glyph: StatusLineGlyph) => void;
}

function StatusGlyph({
	glyph,
	navigate,
}: {
	readonly glyph: StatusLineGlyph;
	readonly navigate: (glyph: StatusLineGlyph) => void;
}): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={glyph.accessibleLabel}
						className={styles['glyph']}
						data-current={glyph.current || undefined}
						data-navigation-reorder-excluded='true'
						tabIndex={-1}
						type='button'
						// A press on a glyph never starts a drag of the row it sits in.
						onPointerDown={(event) => event.stopPropagation()}
						// Nor does a double click mark the row's own Agent turn as read.
						onDoubleClick={(event) => event.stopPropagation()}
						onClick={(event) => {
							event.stopPropagation();
							navigate(glyph);
						}}
					/>
				}
			>
				{glyph.kind === 'agent' ? (
					<WorkbenchAgentStateGlyph status={glyph} />
				) : (
					<ProductIcon name='terminal' />
				)}
			</TooltipTrigger>
			<TooltipContent align='start' side='bottom'>
				<span className={styles['agent']}>
					{glyph.kind === 'agent' ? (
						<>
							<WorkbenchAgentStateGlyph status={glyph} />
							<span className={styles['agentState']}>{glyph.statusReason ?? glyph.status}</span>
							<span className={styles['agentIdentity']}>{glyph.identity}</span>
						</>
					) : (
						<span className={styles['agentState']}>{glyph.identity}</span>
					)}
				</span>
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * A status line: state glyphs that stand in for folded rows, wrapping onto further lines so each one
 * shows. In a folded Workspace a main Agent row's line starts with its main terminal's glyph, or the
 * terminal icon where it runs no Agent, and a thin divider before its sub-Agents' glyphs, and its
 * further lines start after the divider; where no main Agent row has sub-Agents, one line lists the
 * main terminals' glyphs alone. A click on a glyph opens that terminal, as its row would, and its tooltip names it
 * alone: its state word, or why a confirmation waits, then its identity. The glyph of the shown terminal, whose row is hidden,
 * carries a short underline.
 */
export function WorkspaceAgentStatusLine({
	glyphs,
	main,
	navigate,
}: WorkspaceAgentStatusLineProps): ReactNode {
	return (
		<span className={styles['line']} data-slot='workbench-workspace-agent-status'>
			{main === undefined ? null : (
				<span className={styles['lead']}>
					<StatusGlyph glyph={main} navigate={navigate} />
					{glyphs.length === 0 ? null : <span aria-hidden='true' className={styles['divider']} />}
				</span>
			)}
			{glyphs.length === 0 ? null : (
				<span className={styles['glyphs']}>
					{glyphs.map((glyph) => (
						<StatusGlyph glyph={glyph} key={glyph.presentationId} navigate={navigate} />
					))}
				</span>
			)}
		</span>
	);
}
