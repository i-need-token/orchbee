import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import type { WorkbenchWebPageHost } from '../../../../../../../../types/workbench-web-pages';
import { WebPageGrip } from '../../../../../../../workbench-panel-page/components/web-page-grip/WebPageGrip';
import { WebPageServices } from '../../../../../../../workbench-panel-page/components/web-page-services/WebPageServices';
import { WorkbenchPanelPage } from '../../../../../../../workbench-panel-page/WorkbenchPanelPage';
import type { PanelWebContent } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import styles from './WorkbenchPanelWebPage.module.css';

interface WorkbenchPanelWebPageProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	readonly content: PanelWebContent;
	/** Whether the Panel draws over its body, as its drop zone and Move to menu do. */
	readonly covered: boolean;
	readonly host: WorkbenchWebPageHost;
	readonly panelId: string;
	/** Whether the Panel shows its Tab, which a Tab being replaced does not. */
	readonly shown: boolean;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * A Panel's web page, whose address bar is the Panel's title bar too, so that a page's Panel has one
 * bar and one `⋯` as any other: the Panel's own rows follow the page's there. Beside other Panels the
 * bar is as tall as their title bars, starts with the grip that drags the Panel, and ends with its
 * Close; alone in its Tab, the Tab drags and closes it.
 */
export function WorkbenchPanelWebPage({
	autoFocus,
	content,
	covered,
	host,
	panelId,
	shown,
	view,
}: WorkbenchPanelWebPageProps): React.ReactNode {
	const beside = view.panelCount > 1;
	const closeShortcut = view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal);
	/** A split from the menu gives the keyboard to the new Panel's terminal. */
	const splitTookKeys = React.useRef(false);
	const entries = buildWorkbenchPanelMenuEntries({
		afterPageRows: true,
		close: beside
			? { run: (source) => view.requestClose(panelId, source), shortcut: closeShortcut }
			: undefined,
		panelId,
		source: 'menu',
		split: (direction) => {
			splitTookKeys.current = view.splitPanel(panelId, direction, 'menu') !== null;
		},
		view,
	});
	const tookKeys = (): boolean => {
		const took = splitTookKeys.current;
		splitTookKeys.current = false;
		return took;
	};
	const close = (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={view.messages.close}
						className={styles['close']}
						size='icon-xs'
						variant='ghost'
						onClick={() => view.requestClose(panelId, 'button')}
					/>
				}
			>
				<ProductIcon name='close' />
			</TooltipTrigger>
			{/* Above the bar, since what covers the page makes it a still. */}
			<TooltipContent side='top'>
				{view.messages.close}
				{closeShortcut === undefined ? null : <Kbd>{closeShortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
	return (
		<WorkbenchPanelPage
			autoFocus={autoFocus}
			content={content}
			covered={covered}
			end={beside ? close : undefined}
			host={host}
			machineMenu={view.panelMachineMenu(panelId)}
			mark={view.machineMarks?.pages[content.contentId]}
			offer={
				view.processesPages === null ? null : (
					<WebPageServices contentId={content.contentId} host={view.processesPages} shown={shown} />
				)
			}
			panelMenu={{ entries, tookKeys }}
			profile={content.profile}
			shown={shown}
			start={
				beside ? (
					<WebPageGrip
						dragging={view.panelDrag.draggingPanelId !== null}
						onPointerDown={(event) => {
							if (event.button !== 0) return;
							view.startPanelDrag(panelId, event, <ProductIcon name='globe' />);
						}}
					/>
				) : undefined
			}
			titleBar={beside}
			onClose={() => view.requestClose(panelId, 'button')}
			// A press in the page reaches no element of the window, so its Panel takes focus here.
			onFocused={() => view.focusPanel(panelId, 'pointer')}
		/>
	);
}
