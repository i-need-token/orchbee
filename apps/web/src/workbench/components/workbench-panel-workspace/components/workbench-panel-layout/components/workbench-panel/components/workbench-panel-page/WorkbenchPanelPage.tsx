import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import type * as React from 'react';

import {
	webPageAddress,
	type PanelWebContent,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { webPageProfileName } from '../../../../../../../../web-pages/webPageProfileName';
import { WebPageCard } from './components/web-page-card/WebPageCard';
import styles from './WorkbenchPanelPage.module.css';

interface WorkbenchPanelPageProps {
	readonly content: PanelWebContent;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * The body of a Panel that shows a web page. Where the window runs without Desktop's pages, as the
 * website's demo does, the page shows as its card, as the TUI shows it: its address without query
 * and fragment and its machine, its title and its profile unless that is the Default one, and its
 * commands on its address.
 */
export function WorkbenchPanelPage({ content, view }: WorkbenchPanelPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const mark = view.machineMarks?.pages[content.contentId];
	const profile = webPageProfileName(content.profile, intl);
	const about = [
		content.title.trim(),
		profile === null ? '' : intl.formatMessage(webPageMessages.profile, { name: profile }),
	]
		.filter((part) => part !== '')
		.join(' · ');
	const commands = view.webPageMenu(content.contentId, 'button');
	const note = commands.find((command) => command.disabled === true)?.detail;
	return (
		<div className={styles['root']} data-slot='workbench-panel-page'>
			<WebPageCard
				buttons={commands.map((command) => ({
					disabled: command.disabled,
					icon: command.icon,
					id: command.id,
					label: command.label,
					onPress: command.onSelect,
				}))}
				details={about === '' ? [] : [{ id: 'about', text: about }]}
				heading={
					<>
						{webPageAddress(content.url)}
						{mark === undefined ? null : <WorkbenchMachineMarkText mark={mark} />}
					</>
				}
				note={note}
			/>
		</div>
	);
}
