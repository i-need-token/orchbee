import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { WorkbenchProcessesPageHost } from '../../../../types/workbench-processes-page';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { CutText } from '../../../workbench-processes-page/components/cut-text/CutText';
import { TerminalName } from '../../../workbench-processes-page/components/terminal-name/TerminalName';
import { WorkbenchWorkspaceIcon } from '../../../workbench-workspace-icon/WorkbenchWorkspaceIcon';
import { useOpenableServices } from '../../../workbench-processes-page/hooks/useOpenableServices';
import styles from './WebPageServices.module.css';

interface WebPageServicesProps {
	/** The page that opens the one pressed. */
	readonly contentId: string;
	readonly host: WorkbenchProcessesPageHost;
	/** Whether the Panel shows the page. */
	readonly shown: boolean;
}

/**
 * What a page without an address offers: the services the Session's terminals run, those of its own
 * Workspace first, each of which a press opens in the page. It offers none of a machine that is out
 * of reach, whose services may have ended, and shows nothing where none runs.
 */
export function WebPageServices({ contentId, host, shown }: WebPageServicesProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const groups = useOpenableServices(host, host.workspaceOf(contentId), shown);
	if (groups.length === 0) return null;
	return (
		<div className={styles['root']} data-slot='web-page-services'>
			<section
				aria-label={intl.formatMessage(processesPageMessages.webPageRunning)}
				className={styles['body']}
			>
				<h2 className={styles['heading']}>
					{intl.formatMessage(processesPageMessages.webPageRunning)}
				</h2>
				{groups.map(({ key, mark, name, rows, workspaceId: groupWorkspaceId }) => (
					<div key={key} className={styles['group']}>
						<h3 className={styles['workspace']}>
							<WorkbenchWorkspaceIcon workspaceId={groupWorkspaceId} />
							<span className={styles['workspaceName']}>{name}</span>
							{mark === null ? null : <WorkbenchMachineMarkText mark={mark} />}
						</h3>
						{rows.map(({ command, key: rowKey, mark: rowMark, service, terminal }) => (
							<button
								key={rowKey}
								className={styles['service']}
								type='button'
								onClick={(event) => {
									const { machine, port, process } = service;
									host.commands.openInPage(
										contentId,
										{ ...process, machine, port },
										event.detail === 0 ? 'keyboard' : 'pointer',
									);
								}}
							>
								<span className={styles['port']}>{service.port}</span>
								<span className={styles['program']}>
									<CutText text={service.program} />
									{rowMark === null ? null : <WorkbenchMachineMarkText mark={rowMark} />}
								</span>
								<span className={styles['terminal']}>
									<TerminalName terminal={terminal} />
								</span>
								<span className={styles['command']}>
									<CutText text={command} />
								</span>
							</button>
						))}
					</div>
				))}
			</section>
		</div>
	);
}
