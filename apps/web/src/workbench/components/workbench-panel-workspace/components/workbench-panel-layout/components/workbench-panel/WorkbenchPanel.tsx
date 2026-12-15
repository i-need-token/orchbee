import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	panelContentTitle,
	panelShownContent,
	type PanelLeaf,
	type TerminalPresentation,
} from '../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../types/terminal-tab-presentation-layer';
import type { WorkbenchTerminalSurface } from '../../../../../../types/workbench-terminal-surface';
import type { WorkbenchTerminalFocusRequest } from '../../../../../../model/resolveWorkbenchFocusTarget';
import { ContentMoveMenu } from './components/content-move-menu/ContentMoveMenu';
import { WorkbenchChildTerminalDrawer } from './components/workbench-child-terminal-drawer/WorkbenchChildTerminalDrawer';
import { WorkbenchPanelBottomBar } from './components/workbench-panel-bottom-bar/WorkbenchPanelBottomBar';
import { WorkbenchPanelContentDrop } from './components/workbench-panel-content-drop/WorkbenchPanelContentDrop';
import { WorkbenchPanelContentTabs } from './components/workbench-panel-content-tabs/WorkbenchPanelContentTabs';
import { WorkbenchPanelDropPlaceholder } from './components/workbench-panel-drop-placeholder/WorkbenchPanelDropPlaceholder';
import { WorkbenchPanelFile } from './components/workbench-panel-file/WorkbenchPanelFile';
import { WorkbenchPanelFocusScrim } from './components/workbench-panel-focus-scrim/WorkbenchPanelFocusScrim';
import { WorkbenchPanelHeader } from './components/workbench-panel-header/WorkbenchPanelHeader';
import { WorkbenchPanelVisualSelectionTarget } from './components/workbench-panel-visual-selection-target/WorkbenchPanelVisualSelectionTarget';
import { WorkbenchTerminalViewport } from './components/workbench-terminal-viewport/WorkbenchTerminalViewport';
import { useWarmChildTerminals } from './hooks/useWarmChildTerminals';
import { useWorkbenchPanelContentDrop } from './hooks/useWorkbenchPanelContentDrop';
import styles from './WorkbenchPanel.module.css';

/** Where the file views draw into a Panel: its body, and the file's own place in its title bar. */
const FILE_VIEW_SLOTS =
	'[data-slot="workbench-panel-file"], [data-slot="workbench-panel-header-content-actions"]';

interface WorkbenchPanelProps {
	readonly layer: TerminalTabPresentationLayer;
	readonly layoutSettled: boolean;
	readonly panel: PanelLeaf;
	readonly terminalAutoFocusAllowed: boolean;
	readonly terminalFocusRequest: WorkbenchTerminalFocusRequest | null;
	readonly terminalSurface?: WorkbenchTerminalSurface | undefined;
	readonly view: WorkbenchPanelWorkspaceView;
}

export function WorkbenchPanel({
	layer,
	layoutSettled,
	panel,
	terminalAutoFocusAllowed,
	terminalFocusRequest,
	terminalSurface,
	view,
}: WorkbenchPanelProps): React.ReactNode {
	const shown = panelShownContent(panel);
	// The terminal content the Panel shows; a file the Panel shows draws no terminal.
	const content = shown.kind === 'terminal' ? shown : null;
	const machine =
		content === null
			? undefined
			: view.machineMarks?.shown[content.primaryPresentation.presentationId];
	// A lone Panel needs no header: its child terminal drawer names the child it shows. Only a main
	// terminal on another machine than its Tab's gets one, to name that machine, a Panel of several
	// contents, whose tabs are the only sign of the others, and a Panel that shows a file, whose bar
	// carries the file's own title actions, as VS Code's editor title does.
	const severalContents = panel.contents.length > 1;
	const showHeader =
		view.panelCount > 1 || machine !== undefined || severalContents || shown.kind === 'file';
	const warmChildren = useWarmChildTerminals(content);
	const [element, setElement] = React.useState<HTMLElement | null>(null);
	const [fileTitleActions, setFileTitleActions] = React.useState<HTMLDivElement | null>(null);
	// The file views draw into the body and the title bar from their own tree, through which React
	// passes their presses and focus instead of through this Panel, so the Panel hears them from the
	// page: a press or focus there makes it the focused Panel, as anywhere else in it.
	const focusFromFileViews = useMemoizedFn((source: 'pointer' | 'programmatic') =>
		view.focusPanel(panel.id, source),
	);
	React.useEffect(() => {
		if (element === null) return undefined;
		const fromFileViews = (event: Event): boolean =>
			event.target instanceof Element && event.target.closest(FILE_VIEW_SLOTS) !== null;
		const onFocusIn = (event: FocusEvent): void => {
			if (fromFileViews(event)) focusFromFileViews('programmatic');
		};
		const onPointerDown = (event: PointerEvent): void => {
			if (event.button === 0 && fromFileViews(event)) focusFromFileViews('pointer');
		};
		element.addEventListener('focusin', onFocusIn);
		element.addEventListener('pointerdown', onPointerDown);
		return () => {
			element.removeEventListener('focusin', onFocusIn);
			element.removeEventListener('pointerdown', onPointerDown);
		};
	}, [element, focusFromFileViews]);
	const contentDrop = useWorkbenchPanelContentDrop(element, panel, view);
	const isDropPlaceholder = view.panelDrag.draggingPanelId === panel.id;
	const isInactive =
		view.panelCount > 1 && view.activeTab !== null && view.activeTab.focusedPanelId !== panel.id;
	const visualSelectionTarget = view.panelVisualSelection?.targets.find(
		(target) => target.panelId === panel.id,
	);
	// The keyboard's Move to menu of a content here opens below the shown content's tab, which the
	// tabs always show, else at the top of the body.
	const moveTarget = view.contentMoveTarget;
	const movedContentId =
		moveTarget !== null &&
		moveTarget.panelId === panel.id &&
		moveTarget.tabId === view.activeTab?.tabId
			? moveTarget.contentId
			: null;
	const moveMenuAtTab = severalContents && movedContentId === panel.shownContentId;

	const renderTerminal = (
		terminal: TerminalPresentation,
		terminalRole: 'child' | 'primary',
		displayed: boolean,
	) => (
		<WorkbenchTerminalViewport
			displayed={displayed}
			layer={layer}
			layoutSettled={layoutSettled}
			panelId={panel.id}
			terminal={terminal}
			terminalRole={terminalRole}
			terminalAutoFocusAllowed={terminalAutoFocusAllowed}
			terminalFocusRequest={terminalFocusRequest}
			terminalSurface={terminalSurface}
			view={view}
		/>
	);

	if (isDropPlaceholder) {
		return (
			<section
				className={styles['root']}
				data-drop-placeholder='true'
				data-panel-id={panel.id}
				data-slot='workbench-panel'
			>
				<WorkbenchPanelDropPlaceholder
					direction={
						view.panelDrag.ghost === null ? null : (view.panelDrag.dropTarget?.direction ?? null)
					}
					messages={view.messages.contentDrop}
				/>
			</section>
		);
	}

	return (
		<section
			className={styles['root']}
			data-focused={view.activeTab?.focusedPanelId === panel.id || undefined}
			data-inactive={isInactive || undefined}
			data-panel-id={panel.id}
			data-slot='workbench-panel'
			ref={setElement}
			onFocusCapture={() => view.focusPanel(panel.id, 'programmatic')}
			onPointerDown={(event) => {
				if (event.button === 0) view.focusPanel(panel.id, 'pointer');
			}}
		>
			{showHeader && (
				<WorkbenchPanelHeader
					contentTabs={
						severalContents ? (
							<WorkbenchPanelContentTabs
								dropIndex={contentDrop?.kind === 'tabs' ? contentDrop.index : null}
								moveMenuContentId={moveMenuAtTab ? movedContentId : null}
								panel={panel}
								view={view}
							/>
						) : undefined
					}
					fileTitleActions={shown.kind === 'file' ? setFileTitleActions : undefined}
					machine={machine}
					panel={panel}
					view={view}
				/>
			)}
			<div className={styles['body']}>
				{movedContentId === null || moveMenuAtTab ? null : (
					<ContentMoveMenu at='body' contentId={movedContentId} panelId={panel.id} view={view} />
				)}
				{shown.kind === 'file' ? (
					<WorkbenchPanelFile
						autoFocus={
							terminalAutoFocusAllowed &&
							layoutSettled &&
							layer.mode === 'active' &&
							view.activeTab?.focusedPanelId === panel.id
						}
						content={shown}
						panelId={panel.id}
						titleActions={fileTitleActions}
						view={view}
					/>
				) : null}
				{content === null ? null : (
					<React.Fragment key={content.primaryPresentation.presentationId}>
						{renderTerminal(
							content.primaryPresentation,
							'primary',
							content.activeChildPresentationId === null,
						)}
						{warmChildren.length === 0 ? null : (
							<WorkbenchChildTerminalDrawer
								content={content}
								panelId={panel.id}
								renderTerminal={(child, displayed) => renderTerminal(child, 'child', displayed)}
								view={view}
								warmChildren={warmChildren}
							/>
						)}
					</React.Fragment>
				)}
			</div>
			{content !== null && content.childPresentations.length > 0 && (
				<WorkbenchPanelBottomBar content={content} panelId={panel.id} view={view} />
			)}
			{isInactive && <WorkbenchPanelFocusScrim />}
			{contentDrop === null ? null : (
				<WorkbenchPanelContentDrop
					messages={view.messages.contentDrop}
					name={panelContentTitle(shown)}
					zone={contentDrop}
				/>
			)}
			{view.panelVisualSelection !== null && visualSelectionTarget !== undefined && (
				<WorkbenchPanelVisualSelectionTarget
					label={visualSelectionTarget.label}
					messages={view.messages}
					mode={view.panelVisualSelection.mode}
					panelId={panel.id}
					prefix={view.panelVisualSelection.prefix}
				/>
			)}
		</section>
	);
}
