import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { ProcessesPagePlace } from '../../../../../processes-page-place/ProcessesPagePlace';
import { UsagePagePlace } from '../../../../../usage-page-place/UsagePagePlace';
import { PanelConversationHeading } from '../../../../model/PanelConversationHeading';
import {
	firstPanel,
	type PanelLeaf,
	type TerminalPresentation,
} from '../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../types/terminal-tab-presentation-layer';
import type { WorkbenchAgentPanelView } from '../../../../../../../workbench-layout-storage';
import type {
	WorkbenchTerminalPresentationReadiness,
	WorkbenchTerminalSurface,
} from '../../../../../../types/workbench-terminal-surface';
import type { WorkbenchTerminalFocusRequest } from '../../../../../../model/resolveWorkbenchFocusTarget';
import { workbenchUnreportedAgent } from '../../../../../../utils/workbench-unreported-agent';
import { ContentMoveMenu } from './components/content-move-menu/ContentMoveMenu';
import { PanelAgentStart } from './components/panel-agent-start/PanelAgentStart';
import { PanelMainViews } from './components/panel-main-views/PanelMainViews';
import { WorkbenchChildTerminalDrawer } from './components/workbench-child-terminal-drawer/WorkbenchChildTerminalDrawer';
import { WorkbenchPanelBottomBar } from './components/workbench-panel-bottom-bar/WorkbenchPanelBottomBar';
import { WorkbenchPanelContentDrop } from './components/workbench-panel-content-drop/WorkbenchPanelContentDrop';
import { WorkbenchPanelDropPlaceholder } from './components/workbench-panel-drop-placeholder/WorkbenchPanelDropPlaceholder';
import { WorkbenchPanelFile } from './components/workbench-panel-file/WorkbenchPanelFile';
import { WorkbenchPanelFocusScrim } from './components/workbench-panel-focus-scrim/WorkbenchPanelFocusScrim';
import { WorkbenchPanelHeader } from './components/workbench-panel-header/WorkbenchPanelHeader';
import { WorkbenchPanelPageCard } from './components/workbench-panel-page-card/WorkbenchPanelPageCard';
import { WorkbenchPanelVisualSelectionTarget } from './components/workbench-panel-visual-selection-target/WorkbenchPanelVisualSelectionTarget';
import { WorkbenchPanelWebPage } from './components/workbench-panel-web-page/WorkbenchPanelWebPage';
import { WorkbenchTerminalViewport } from './components/workbench-terminal-viewport/WorkbenchTerminalViewport';
import { useMainViews } from './hooks/useMainViews';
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
	const shown = panel.content;
	// The terminal content the Panel shows; a file or a page the Panel shows draws no terminal.
	const content = shown.kind === 'terminal' ? shown : null;
	const machine =
		content === null
			? undefined
			: view.machineMarks?.shown[content.primaryPresentation.presentationId];
	// What stands in the main terminal's place: the conversation of the Agent there, the page a new one
	// starts on, or the terminal.
	const conversations = view.agentConversations;
	const starts = conversations?.starts;
	const presentation = content?.primaryPresentation ?? null;
	const mainViews = useMainViews(conversations, presentation);
	const agentView: WorkbenchAgentPanelView =
		mainViews.view === 'conversation' || mainViews.view === 'start' ? 'conversation' : 'terminal';
	const agentDraft = presentation?.agentDraft ?? null;
	const [terminalRequest, setTerminalRequest] = React.useState(0);
	// A press on either side gives the keys to what the Panel shows then. The terminal side of an Agent
	// that has not started starts it there, with what its page's input box holds.
	const showAgentView = useMemoizedFn((next: WorkbenchAgentPanelView) => {
		if (presentation === null || conversations === undefined) return;
		if (next !== agentView) {
			if (agentDraft !== null) setTerminalRequest((last) => last + 1);
			else conversations.views.set(presentation.presentationId, next);
		}
		view.requestTerminalFocus();
	});
	// Every Panel has its title bar, alone in its Tab or beside others, so that its menu, its Close and
	// its grip stand in one place whatever it shows. A running page's address bar is its title bar.
	const { webPages } = view;
	const showHeader = shown.kind !== 'web' || webPages === null;
	const warmChildren = useWarmChildTerminals(content);
	const [element, setElement] = React.useState<HTMLElement | null>(null);
	const [fileTitleActions, setFileTitleActions] = React.useState<HTMLDivElement | null>(null);
	const [fileMenuRows, setFileMenuRows] = React.useState<React.ReactNode>(null);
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
	// While its own Tab's layout carries its drag, the Panel stands as the place it would go.
	const isDropPlaceholder = view.panelDrag.draggingPanelId === panel.id;
	const [placeholder, setPlaceholder] = React.useState<HTMLElement | null>(null);
	const contentDrop = useWorkbenchPanelContentDrop(
		isDropPlaceholder ? placeholder : element,
		panel,
		view,
	);
	const isInactive =
		view.panelCount > 1 && view.activeTab !== null && view.activeTab.focusedPanelId !== panel.id;
	const visualSelectionTarget = view.panelVisualSelection?.targets.find(
		(target) => target.panelId === panel.id,
	);
	// The keyboard's Move to menu of the content here opens at the top of the body.
	const moveTarget = view.contentMoveTarget;
	const movedContentId =
		moveTarget !== null &&
		moveTarget.panelId === panel.id &&
		moveTarget.tabId === view.activeTab?.tabId
			? moveTarget.contentId
			: null;

	// Whether what the Panel shows takes the keyboard by itself, as the focused Panel of the shown Tab.
	const contentAutoFocus =
		terminalAutoFocusAllowed &&
		layoutSettled &&
		layer.mode === 'active' &&
		view.activeTab?.focusedPanelId === panel.id;
	const renderTerminal = (
		terminal: TerminalPresentation,
		terminalRole: 'child' | 'primary',
		displayed: boolean,
		of: TerminalTabPresentationLayer,
		reportReadiness?: (readiness: WorkbenchTerminalPresentationReadiness) => void,
	) => (
		<WorkbenchTerminalViewport
			displayed={displayed}
			layer={of}
			layoutSettled={layoutSettled}
			panelId={panel.id}
			terminal={terminal}
			terminalRole={terminalRole}
			terminalAutoFocusAllowed={terminalAutoFocusAllowed}
			terminalFocusRequest={terminalFocusRequest}
			terminalSurface={terminalSurface}
			view={view}
			reportReadiness={reportReadiness}
		/>
	);

	// Each number larger than the last gives the view in a terminal's place the keys.
	const focusRequestOf = ({ presentationId }: TerminalPresentation): number =>
		terminalFocusRequest?.presentationId === presentationId ? terminalFocusRequest.sequence : 0;
	// What names the conversation the Panel shows, and the ways from it, which its view tells the
	// header while it shows.
	const [conversationHeading] = React.useState(() => new PanelConversationHeading());
	const mainDisplayed = content?.activeChildPresentationId === null;
	const startPage =
		mainViews.view === 'start' &&
		presentation !== null &&
		conversations !== undefined &&
		starts !== undefined ? (
			<PanelAgentStart
				autoFocus={mainDisplayed && contentAutoFocus}
				conversations={conversations}
				draft={agentDraft}
				focusRequest={focusRequestOf(presentation)}
				layer={layer}
				layoutSettled={layoutSettled}
				panelId={panel.id}
				presentation={presentation}
				showHeading={conversationHeading.show}
				starts={starts}
				terminalRequest={terminalRequest}
				view={view}
			/>
		) : undefined;
	// The Panel is the color of the view in sight.
	const { surface } = mainViews;

	if (isDropPlaceholder) {
		return (
			<section
				className={styles['root']}
				data-drop-placeholder='true'
				data-panel-id={panel.id}
				data-slot='workbench-panel'
				ref={setPlaceholder}
			>
				<WorkbenchPanelDropPlaceholder
					ghost={view.panelDrag.dropTarget === null ? null : view.panelDrag.ghost}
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
			data-surface={surface}
			data-under-row={
				(view.activeTab !== null && firstPanel(view.activeTab.root)?.id === panel.id) || undefined
			}
			ref={setElement}
			onFocusCapture={() => view.focusPanel(panel.id, 'programmatic')}
			onPointerDown={(event) => {
				if (event.button === 0) view.focusPanel(panel.id, 'pointer');
			}}
		>
			{showHeader && (
				<WorkbenchPanelHeader
					agentView={
						mainViews.view === 'start' || mainViews.agent !== undefined
							? { shown: agentView, onShow: showAgentView }
							: undefined
					}
					fileMenuRows={fileMenuRows}
					conversation={surface === 'conversation' ? conversationHeading : undefined}
					fileTitleActions={shown.kind === 'file' ? setFileTitleActions : undefined}
					machine={machine}
					panel={panel}
					unreportedAgent={
						presentation === null
							? null
							: workbenchUnreportedAgent(presentation, starts?.starts, conversations?.views)
					}
					view={view}
				/>
			)}
			<div className={styles['body']} data-slot='workbench-panel-body'>
				{movedContentId === null ? null : (
					<ContentMoveMenu contentId={movedContentId} panelId={panel.id} view={view} />
				)}
				{shown.kind === 'file' ? (
					<WorkbenchPanelFile
						autoFocus={contentAutoFocus}
						content={shown}
						offerTitleMenu={setFileMenuRows}
						panelId={panel.id}
						titleActions={fileTitleActions}
						view={view}
						waits={layer.mode === 'incoming'}
					/>
				) : null}
				{shown.kind === 'web' && webPages === null ? (
					<WorkbenchPanelPageCard content={shown} view={view} />
				) : null}
				{shown.kind === 'web' && webPages !== null ? (
					<WorkbenchPanelWebPage
						autoFocus={contentAutoFocus}
						content={shown}
						covered={
							contentDrop !== null ||
							movedContentId !== null ||
							(view.panelVisualSelection !== null && visualSelectionTarget !== undefined)
						}
						host={webPages}
						panelId={panel.id}
						shown={layer.mode === 'active'}
						view={view}
					/>
				) : null}
				{shown.kind === 'processes' ? (
					<ProcessesPagePlace
						autoFocus={contentAutoFocus}
						contentId={shown.contentId}
						host={view.processesPages}
						shown={layer.mode === 'active'}
						view={shown.view}
					/>
				) : null}
				{shown.kind === 'usage' && view.usagePages !== null ? (
					<UsagePagePlace
						autoFocus={contentAutoFocus}
						contentId={shown.contentId}
						host={view.usagePages}
						shown={layer.mode === 'active'}
					/>
				) : null}
				{content === null ? null : (
					<React.Fragment key={content.primaryPresentation.presentationId}>
						<PanelMainViews
							autoFocus={mainDisplayed && contentAutoFocus}
							displayed={mainDisplayed}
							focusRequest={focusRequestOf(content.primaryPresentation)}
							heading={conversationHeading}
							layer={layer}
							layoutSettled={layoutSettled}
							panelId={panel.id}
							renderTerminal={(...how) =>
								renderTerminal(content.primaryPresentation, 'primary', ...how)
							}
							start={startPage}
							terminal={content.primaryPresentation}
							view={view}
							views={mainViews}
						/>
						{warmChildren.length === 0 ? null : (
							<WorkbenchChildTerminalDrawer
								autoFocus={contentAutoFocus}
								content={content}
								focusRequestOf={focusRequestOf}
								layer={layer}
								layoutSettled={layoutSettled}
								over={surface ?? 'terminal'}
								panelId={panel.id}
								renderTerminal={(child, ...how) => renderTerminal(child, 'child', ...how)}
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
			{contentDrop === null ? null : <WorkbenchPanelContentDrop place={contentDrop} />}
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
