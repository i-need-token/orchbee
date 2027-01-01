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
import { PanelRestoreButton } from '../panel-restore-button/PanelRestoreButton';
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
 * bar and one `⋯` as any other: the Panel's own rows follow the page's there. As every title bar, it
 * starts with what drags the Panel, here a grip, and ends with the Panel's Close beside other Panels.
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
	// As a title bar drags its Panel: a lone Panel has somewhere to go only where contents move between
	// Areas of Tabs.
	const canDrag = view.panelCount > 1 || view.contentDrags !== undefined;
	const closeShortcut = view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal);
	/** A split from the menu gives the keyboard to the new Panel's terminal. */
	const splitTookKeys = React.useRef(false);
	const entries = buildWorkbenchPanelMenuEntries({
		afterPageRows: true,
		close: { run: (source) => view.requestClose(panelId, source), shortcut: closeShortcut },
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
	const close =
		view.panelCount < 2 ? null : (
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
			buttons={<PanelRestoreButton panelId={panelId} tooltipSide='top' view={view} />}
			content={content}
			covered={covered}
			end={close}
			host={host}
			machineMenu={view.panelMachineMenu(panelId)}
			mark={view.machineMarks?.pages[content.contentId]}
			offer={
				view.processesPages === null ? null : (
					<WebPageServices contentId={content.contentId} host={view.processesPages} shown={shown} />
				)
			}
			panelMenu={{ entries, tookKeys }}
			shown={shown}
			start={
				canDrag ? (
					<WebPageGrip
						dragging={view.panelDrag.draggingPanelId !== null}
						onPointerDown={(event) => {
							if (event.button !== 0) return;
							view.startPanelDrag(panelId, event, <ProductIcon name='globe' />);
						}}
					/>
				) : null
			}
			onClose={() => view.requestClose(panelId, 'button')}
			// A press in the page reaches no element of the window, so its Panel takes focus here.
			onFocused={() => view.focusPanel(panelId, 'pointer')}
		/>
	);
}
