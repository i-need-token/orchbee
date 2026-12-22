import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import type * as React from 'react';

import {
	webPageAddress,
	type PanelWebContent,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { webPageProfileName } from '../../../../../../../../web-pages/webPageProfileName';
import { WebPageCard } from '../../../../../../../web-page-card/WebPageCard';

interface WorkbenchPanelPageCardProps {
	readonly content: PanelWebContent;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * A page where the window runs without Desktop's pages, as the website's demo does, shown as its
 * card, as the TUI shows it: its address without query and fragment, or that it is a new page, and its
 * machine, its title and its profile unless that is the Default one, and its commands on its address.
 */
export function WorkbenchPanelPageCard({
	content,
	view,
}: WorkbenchPanelPageCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const mark = view.machineMarks?.pages[content.contentId];
	const profile = webPageProfileName(content.profile, intl);
	const { url } = content;
	const about = [
		url === null ? '' : content.title.trim(),
		profile === null ? '' : intl.formatMessage(webPageMessages.profile, { name: profile }),
	]
		.filter((part) => part !== '')
		.join(' · ');
	const commands = view.webPageMenu(content.contentId, 'button');
	const note = commands.find((command) => command.disabled === true)?.detail;
	return (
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
					{url === null ? content.title : webPageAddress(url)}
					{mark === undefined ? null : <WorkbenchMachineMarkText mark={mark} />}
				</>
			}
			note={note}
		/>
	);
}
