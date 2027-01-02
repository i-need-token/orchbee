import * as React from 'react';

import { ViewSectionSash } from '../../../../../../../../../view-section';
import type { WorkbenchTerminalPresentationReadiness } from '../../../../../../../../types/workbench-terminal-surface';
import {
	getTerminalDisplayTitle,
	type PanelTerminalContent,
	type TerminalPresentation,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import { DrawerChildTerminal } from './components/drawer-child-terminal/DrawerChildTerminal';
import styles from './WorkbenchChildTerminalDrawer.module.css';
import { useWorkbenchChildTerminalDrawerEdge } from './hooks/useWorkbenchChildTerminalDrawerEdge';

interface WorkbenchChildTerminalDrawerProps {
	/** Whether what the Panel shows takes the keys by itself, as the focused Panel of the shown Tab. */
	readonly autoFocus: boolean;
	readonly content: PanelTerminalContent;
	/** The last request for a child to take the keys; each is a number larger than the one before. */
	readonly focusRequestOf: (child: TerminalPresentation) => number;
	readonly layer: TerminalTabPresentationLayer;
	readonly layoutSettled: boolean;
	/** What the Panel shows in the main terminal's place, whose surface the rows above fade into. */
	readonly over: 'conversation' | 'terminal';
	readonly panelId: string;
	/** Draws one child terminal, `displayed` while the drawer is open on it. */
	readonly renderTerminal: (
		child: TerminalPresentation,
		displayed: boolean,
		layer: TerminalTabPresentationLayer,
		reportReadiness?: (readiness: WorkbenchTerminalPresentationReadiness) => void,
	) => React.ReactNode;
	readonly view: WorkbenchPanelWorkspaceView;
	/** The child terminals kept mounted, in the Panel's order. */
	readonly warmChildren: readonly TerminalPresentation[];
}

/**
 * A Panel's child terminal drawer. While the Panel shows a child terminal, the drawer lies over the
 * main terminal, which keeps its size beneath it, rising from the bottom bar to just below the
 * Panel's top so the main terminal's first rows still show, fading toward it; it slides up as it
 * opens and down as it collapses, which leaves the child running. A press on the main terminal's rows
 * above it collapses it as its header's Collapse does, and either gives the keyboard back to the main
 * terminal. Each child the Panel keeps mounted takes the whole drawer with its own header, only the
 * shown one visible, so the drawer changes child in place and every child has the same size. A shown
 * child that closes takes the drawer away at once. Dragging its top edge moves it up or down, as the
 * Panel-divider keys' Up and Down do one step at a time; every drawer in the window then starts at
 * that share of its terminal area.
 */
export function WorkbenchChildTerminalDrawer({
	autoFocus,
	content,
	focusRequestOf,
	layer,
	layoutSettled,
	over,
	panelId,
	renderTerminal,
	view,
	warmChildren,
}: WorkbenchChildTerminalDrawerProps): React.ReactNode {
	const shown = content.childPresentations.find(
		(child) => child.presentationId === content.activeChildPresentationId,
	);
	// The drawer keeps showing the last child it showed until it has slid down, which closes its
	// conversation.
	const [lastShown, setLastShown] = React.useState(shown);
	if (shown !== undefined && shown !== lastShown) setLastShown(shown);
	const headed = shown ?? lastShown;
	const open = shown !== undefined;
	const closed =
		!open &&
		lastShown !== undefined &&
		!content.childPresentations.some((child) => child.presentationId === lastShown.presentationId);
	const collapse = () => {
		view.showPrimaryTerminal(panelId, 'button');
		view.requestTerminalFocus();
	};
	const start = view.childTerminalDrawerStart;
	const { edgeReference, endDrag, gapReference, moveDrag, rootReference, startDrag } =
		useWorkbenchChildTerminalDrawerEdge({
			open,
			panelId: panelId,
			parentScope: view.actionScope,
			resize: view.resizeChildTerminalDrawer,
			runtime: view.actionRuntime,
		});

	React.useEffect(() => {
		if (open) return;
		let wanted = true;
		const slides = rootReference.current?.getAnimations() ?? [];
		void Promise.allSettled(slides.map((slide) => slide.finished)).then(() => {
			if (wanted) setLastShown(undefined);
		});
		return () => {
			wanted = false;
		};
	}, [open, rootReference]);

	return (
		<div
			className={styles['root']}
			data-closed={closed || undefined}
			data-open={open || undefined}
			data-over={over}
			data-slot='workbench-child-terminal-drawer'
			ref={rootReference}
			style={{
				'--ob-comp-workbench-child-terminal-drawer-block-start':
					start === null ? undefined : `${start * 100}%`,
			}}
		>
			<div className={styles['lift']}>
				{/* The main terminal's rows above the drawer: a press there collapses it, as Collapse does. */}
				<div aria-hidden='true' className={styles['gap']} onClick={collapse} ref={gapReference} />
				<div className={styles['edge']} ref={edgeReference}>
					<ViewSectionSash onDrag={moveDrag} onDragEnd={endDrag} onDragStart={startDrag} />
				</div>
				<div
					aria-label={headed === undefined ? undefined : getTerminalDisplayTitle(headed)}
					className={styles['sheet']}
					role='group'
				>
					{warmChildren.map((child) => {
						const displayed = child.presentationId === content.activeChildPresentationId;
						return (
							<DrawerChildTerminal
								key={child.presentationId}
								autoFocus={displayed && autoFocus}
								child={child}
								collapse={collapse}
								displayed={displayed}
								focusRequest={focusRequestOf(child)}
								layer={layer}
								layoutSettled={layoutSettled}
								panelId={panelId}
								renderTerminal={(...how) => renderTerminal(child, ...how)}
								shown={child.presentationId === headed?.presentationId}
								view={view}
							/>
						);
					})}
				</div>
			</div>
		</div>
	);
}
