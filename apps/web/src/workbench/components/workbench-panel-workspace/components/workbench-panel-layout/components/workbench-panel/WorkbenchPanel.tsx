import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { PanelConversationHeading } from '../../../../model/PanelConversationHeading';
import {
	firstPanel,
	type PanelLeaf,
	type TerminalPresentation,
} from '../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../types/terminal-tab-presentation-layer';
import type { WorkbenchAgentPanelView } from '../../../../../../../workbench-layout-storage';
import type { WorkbenchConversationAgent } from '../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../types/workbench-panel-agent-conversations';
import type {
	WorkbenchTerminalPresentationReadiness,
	WorkbenchTerminalSurface,
} from '../../../../../../types/workbench-terminal-surface';
import type { WorkbenchTerminalFocusRequest } from '../../../../../../model/resolveWorkbenchFocusTarget';
import { subscribeToNothing } from '../../../../../../utils/subscribeToNothing';
import {
	terminalPresentationEnded,
	workbenchUnreportedAgent,
} from '../../../../../../utils/workbench-unreported-agent';
import { ContentMoveMenu } from './components/content-move-menu/ContentMoveMenu';
import { PanelAgentStart } from './components/panel-agent-start/PanelAgentStart';
import { PanelConversation } from './components/panel-conversation/PanelConversation';
import { PanelMainView } from './components/panel-main-view/PanelMainView';
import { WorkbenchChildTerminalDrawer } from './components/workbench-child-terminal-drawer/WorkbenchChildTerminalDrawer';
import { WorkbenchPanelBottomBar } from './components/workbench-panel-bottom-bar/WorkbenchPanelBottomBar';
import { WorkbenchPanelContentDrop } from './components/workbench-panel-content-drop/WorkbenchPanelContentDrop';
import { WorkbenchPanelDropPlaceholder } from './components/workbench-panel-drop-placeholder/WorkbenchPanelDropPlaceholder';
import { WorkbenchPanelFile } from './components/workbench-panel-file/WorkbenchPanelFile';
import { WorkbenchPanelFocusScrim } from './components/workbench-panel-focus-scrim/WorkbenchPanelFocusScrim';
import { WorkbenchPanelHeader } from './components/workbench-panel-header/WorkbenchPanelHeader';
import { WorkbenchPanelPageCard } from './components/workbench-panel-page-card/WorkbenchPanelPageCard';
import { WorkbenchPanelProcesses } from './components/workbench-panel-processes/WorkbenchPanelProcesses';
import { WorkbenchPanelUsage } from './components/workbench-panel-usage/WorkbenchPanelUsage';
import { WorkbenchPanelVisualSelectionTarget } from './components/workbench-panel-visual-selection-target/WorkbenchPanelVisualSelectionTarget';
import { WorkbenchPanelWebPage } from './components/workbench-panel-web-page/WorkbenchPanelWebPage';
import { WorkbenchTerminalViewport } from './components/workbench-terminal-viewport/WorkbenchTerminalViewport';
import { useMainViewChange } from './hooks/useMainViewChange';
import { useWarmChildTerminals } from './hooks/useWarmChildTerminals';
import { useWorkbenchPanelContentDrop } from './hooks/useWorkbenchPanelContentDrop';
import styles from './WorkbenchPanel.module.css';

/** The version of what the Panels running Agents show, where nothing can show a conversation. */
const noViews = (): number => 0;

/** Whether a terminal stands ready beneath a conversation, where nothing can show one. */
const noneReadied = (): boolean => false;

/** What a conversation that leaves tells the header, which goes on naming it while its picture shows. */
const keepHeading = (): void => undefined;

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
	// The Agent in the main terminal whose conversation the Panel can show in the terminal's place,
	// and which of the two it shows; a Panel whose Agent leaves shows its terminal again, unless the
	// Agent exited by itself and it showed a conversation that outlives that one.
	const conversations = view.agentConversations;
	const viewsVersion = conversations?.views.getSnapshot ?? noViews;
	React.useSyncExternalStore(
		conversations?.views.subscribe ?? subscribeToNothing,
		viewsVersion,
		viewsVersion,
	);
	const starts = conversations?.starts;
	const startsVersion = starts?.starts.getSnapshot ?? noViews;
	React.useSyncExternalStore(
		starts?.starts.subscribe ?? subscribeToNothing,
		startsVersion,
		startsVersion,
	);
	// An Agent that starts from its conversation's page is that conversation's from the start, before
	// the Session reports it, until its terminal ends.
	const presentation = content?.primaryPresentation ?? null;
	const unreportedAgent =
		presentation === null || terminalPresentationEnded(presentation.lifecycle)
			? undefined
			: (starts?.starts.agentOf(presentation.presentationId) ??
				conversations?.views.leftOf(presentation.presentationId));
	const conversationAgent =
		presentation === null || conversations === undefined
			? undefined
			: (conversations.agents.get(presentation.presentationId) ?? unreportedAgent);
	const agentView: WorkbenchAgentPanelView =
		content === null || conversations === undefined || conversationAgent === undefined
			? 'terminal'
			: conversations.views.of(content.primaryPresentation.presentationId);
	// A press on either side gives the keys to what the Panel shows then.
	const showAgentView = useMemoizedFn((next: WorkbenchAgentPanelView) => {
		if (content === null || conversations === undefined) return;
		if (next !== agentView)
			conversations.views.set(content.primaryPresentation.presentationId, next);
		view.requestTerminalFocus();
	});
	// The main Presentation's Agent that has not started, whose conversation's page shows in the
	// terminal's place until its Agent runs, and while it starts unless the person switched to the
	// terminal. Its terminal side starts a draft there, with what its input box holds.
	const agentDraft = content?.primaryPresentation.agentDraft ?? null;
	const startShown =
		content !== null &&
		conversations !== undefined &&
		starts !== undefined &&
		(agentDraft !== null ||
			(starts.starts.shows(content.primaryPresentation.presentationId) &&
				conversations.views.of(content.primaryPresentation.presentationId) === 'conversation'));
	const [terminalRequest, setTerminalRequest] = React.useState(0);
	const showStartView = useMemoizedFn((next: WorkbenchAgentPanelView) => {
		if (next === 'terminal' && content !== null && conversations !== undefined) {
			if (agentDraft !== null) setTerminalRequest((last) => last + 1);
			else conversations.views.set(content.primaryPresentation.presentationId, 'terminal');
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

	let mainView: 'conversation' | 'start' | 'terminal' | null = null;
	if (startShown) mainView = 'start';
	else if (content !== null) mainView = agentView;
	const readied = conversations?.sessions.readied;
	const isReadied =
		readied === undefined || presentation === null
			? noneReadied
			: () => readied.stands(presentation.presentationId);
	const standsReady = React.useSyncExternalStore(
		readied?.subscribe ?? subscribeToNothing,
		isReadied,
		isReadied,
	);
	const terminalReadied = standsReady && mainView === 'conversation';
	const mainChange = useMainViewChange(
		presentation?.presentationId ?? null,
		mainView,
		conversationAgent,
		terminalReadied,
	);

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
		reportReadiness?: (readiness: WorkbenchTerminalPresentationReadiness) => void,
		of = layer,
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

	let headerAgentView: React.ComponentProps<typeof WorkbenchPanelHeader>['agentView'];
	if (startShown) headerAgentView = { shown: 'conversation', onShow: showStartView };
	else if (conversationAgent !== undefined)
		headerAgentView = { shown: agentView, onShow: showAgentView };
	// What names the conversation the Panel shows, and the ways from it, which its view tells the
	// header while it shows.
	const [conversationHeading] = React.useState(() => new PanelConversationHeading());

	// The main terminal's place: the page of a new conversation before its Agent runs, the Agent's
	// conversation, or the terminal. The conversation takes the main terminal's place, which leaves
	// this window's view of the terminal; the terminal keeps running at its size. The one of the two
	// that leaves lies over the one that comes until that shows something, and holds nothing any more.
	let primary: React.ReactNode = null;
	let leaving: React.ReactNode = null;
	// The terminal of an Agent that the person has exit stands ready beneath the conversation.
	let beneath: React.ReactNode = null;
	const incoming: TerminalTabPresentationLayer = { ...layer, mode: 'incoming' };
	const retained: TerminalTabPresentationLayer = { ...layer, mode: 'retained' };
	if (content !== null) {
		const mainAutoFocus = content.activeChildPresentationId === null && contentAutoFocus;
		const mainFocusRequest =
			terminalFocusRequest?.presentationId === content.primaryPresentation.presentationId
				? terminalFocusRequest.sequence
				: 0;
		const renderConversation = (
			agent: WorkbenchConversationAgent,
			of: WorkbenchPanelAgentConversations,
			leaves: boolean,
		) => (
			<PanelConversation
				agent={agent}
				autoFocus={mainAutoFocus && !leaves}
				conversations={of}
				focusRequest={mainFocusRequest}
				layer={leaves ? retained : layer}
				layoutSettled={layoutSettled}
				panelId={panel.id}
				presentation={content.primaryPresentation}
				reportShown={leaves ? undefined : mainChange.reportShown}
				showHeading={leaves ? keepHeading : conversationHeading.show}
				view={view}
			/>
		);
		if (startShown && conversations !== undefined && starts !== undefined) {
			primary = (
				<PanelAgentStart
					autoFocus={mainAutoFocus}
					conversations={conversations}
					draft={agentDraft}
					focusRequest={mainFocusRequest}
					layer={layer}
					layoutSettled={layoutSettled}
					panelId={panel.id}
					presentation={content.primaryPresentation}
					showHeading={conversationHeading.show}
					starts={starts}
					terminalRequest={terminalRequest}
					view={view}
				/>
			);
		} else if (
			agentView === 'conversation' &&
			conversations !== undefined &&
			conversationAgent !== undefined
		) {
			primary = renderConversation(conversationAgent, conversations, false);
		} else {
			primary = renderTerminal(
				content.primaryPresentation,
				'primary',
				content.activeChildPresentationId === null,
				mainChange.reportTerminal,
			);
		}
		if (terminalReadied) {
			const { presentationId } = content.primaryPresentation;
			const reportReadied = (readiness: WorkbenchTerminalPresentationReadiness): void => {
				mainChange.reportTerminal(readiness);
				if (readiness === 'redraw-ready') readied?.isReady(presentationId);
			};
			beneath = renderTerminal(
				content.primaryPresentation,
				'primary',
				false,
				reportReadied,
				incoming,
			);
		}
		if (mainChange.leaves?.view === 'terminal') {
			leaving = renderTerminal(content.primaryPresentation, 'primary', false, undefined, retained);
		} else if (mainChange.leaves !== null && conversations !== undefined) {
			leaving = renderConversation(mainChange.leaves.agent, conversations, true);
		}
	}
	// The Panel is the color of the view in sight.
	const inSight = mainChange.leaves?.view ?? mainView;
	let surface: 'conversation' | 'terminal' | undefined;
	if (inSight !== null) surface = inSight === 'terminal' ? 'terminal' : 'conversation';
	React.useEffect(() => {
		if (surface !== 'conversation') conversationHeading.show(null);
	}, [conversationHeading, surface]);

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
					agentView={headerAgentView}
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
					<WorkbenchPanelProcesses
						autoFocus={contentAutoFocus}
						content={shown}
						host={view.processesPages}
						shown={layer.mode === 'active'}
					/>
				) : null}
				{shown.kind === 'usage' && view.usagePages !== null ? (
					<WorkbenchPanelUsage
						autoFocus={contentAutoFocus}
						content={shown}
						host={view.usagePages}
						shown={layer.mode === 'active'}
					/>
				) : null}
				{content === null ? null : (
					<React.Fragment key={content.primaryPresentation.presentationId}>
						{terminalReadied ? (
							<PanelMainView beneath key='terminal'>
								{beneath}
							</PanelMainView>
						) : null}
						<PanelMainView key={mainView}>{primary}</PanelMainView>
						{mainChange.leaves === null ? null : (
							<PanelMainView
								key={mainChange.leaves.view}
								leaves={mainChange.leaves.view === 'conversation' ? 'picture' : 'view'}
							>
								{leaving}
							</PanelMainView>
						)}
						{warmChildren.length === 0 ? null : (
							<WorkbenchChildTerminalDrawer
								content={content}
								over={surface ?? 'terminal'}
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
