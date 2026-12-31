import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { serviceHost } from '../../../../../../../../processes-page/service-address';
import type { WorkbenchWorkspaceServices } from '../../../../../../../../types/workbench-processes-page';
import { SidebarCardLine } from '../../../../../../../sidebar-card-line/SidebarCardLine';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { useOpenableServices } from '../../../../../../../workbench-processes-page/hooks/useOpenableServices';
import styles from './CardServices.module.css';

interface CardServicesProps {
	/** Takes the card away. */
	readonly close: () => void;
	readonly services: WorkbenchWorkspaceServices;
	readonly workspaceId: string;
}

/**
 * The card's line with the services the Workspace's terminals run, by port. A press on one opens its
 * page in that Workspace. They are read while the card shows, and where none runs there is no line.
 */
export function CardServices({ close, services, workspaceId }: CardServicesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [group] = useOpenableServices(services, workspaceId, true);
	if (group?.workspaceId !== workspaceId) return null;
	return (
		<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardServices)}>
			<div className={styles['services']}>
				{group.rows.map(({ key, mark, service }) => (
					<button
						key={key}
						className={styles['service']}
						data-slot='workbench-sidebar-card-service'
						type='button'
						onClick={(event) => {
							const { machine, port, process } = service;
							close();
							services.open(
								workspaceId,
								{ ...process, machine, port },
								event.detail === 0 ? 'keyboard' : 'pointer',
							);
						}}
					>
						<span className={styles['address']}>{serviceHost(service)}</span>
						<span className={styles['program']}>{service.program}</span>
						{mark === null ? null : <WorkbenchMachineMarkText mark={mark} />}
					</button>
				))}
			</div>
		</SidebarCardLine>
	);
}
