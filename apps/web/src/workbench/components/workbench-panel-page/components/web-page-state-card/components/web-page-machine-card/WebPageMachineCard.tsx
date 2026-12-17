import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchMachineConnections } from '../../../../../../types/workbench-other-machines';
import { subscribeToNothing } from '../../../../../../utils/subscribeToNothing';
import { WebPageCard } from '../../../../../web-page-card/WebPageCard';

/**
 * How long a page may take to start loading on a connected machine before the page says it waits, as
 * VS Code waits before it shows progress.
 */
const PROGRESS_DELAY_MILLISECONDS = 800;

interface WebPageMachineCardProps {
	/** Change machine, where the window offers it. */
	readonly changeMachine: React.ComponentProps<typeof WebPageCard>['buttons'];
	readonly connections: WorkbenchMachineConnections | undefined;
	readonly machine: string;
	/** What the window calls the machine; absent until it has read the saved machines. */
	readonly name: string | undefined;
}

/**
 * What a page shows while its machine is not connected: why, as the machine's page in Settings ›
 * Machines says it, and Connect, which does what the machine's button there does to connect it and
 * waits while it connects. Once the machine is connected the page loads by itself. Where something
 * else must come first, as an update of this computer, the card says so and has no Connect; a page
 * whose machine was deleted can only change it.
 */
export function WebPageMachineCard({
	changeMachine,
	connections,
	machine,
	name,
}: WebPageMachineCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const connection = React.useSyncExternalStore(
		connections?.subscribe ?? subscribeToNothing,
		() => connections?.read(machine) ?? null,
	);
	if (connection?.kind === 'deleted') {
		return (
			<WebPageCard
				buttons={changeMachine}
				heading={intl.formatMessage(webPageMessages.cardMachineDeleted)}
			/>
		);
	}
	if (connection?.kind === 'connected') return <WebPageMachineWait />;
	if (name === undefined) return null;
	const away = connection?.kind === 'away' ? connection : null;
	const connecting = connection?.kind === 'connecting';
	const reason = connecting
		? intl.formatMessage(webPageMessages.cardMachineConnecting)
		: (away?.reason ?? null);
	return (
		<WebPageCard
			live
			buttons={
				connecting || away?.connects === true
					? [
							{
								disabled: connecting,
								id: 'connect',
								label: intl.formatMessage(webPageMessages.cardConnect),
								onPress: () => connections?.connect(machine),
								primary: true,
							},
						]
					: []
			}
			details={reason === null ? [] : [{ id: 'reason', text: reason }]}
			heading={intl.formatMessage(webPageMessages.cardMachineNotConnected, { machine: name })}
		/>
	);
}

/** A page about to load on its connected machine, which says so only where that takes a while. */
function WebPageMachineWait(): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [late, setLate] = React.useState(false);
	React.useEffect(() => {
		const timer = setTimeout(() => setLate(true), PROGRESS_DELAY_MILLISECONDS);
		return () => clearTimeout(timer);
	}, []);
	return late ? (
		<WebPageCard buttons={[]} heading={intl.formatMessage(webPageMessages.cardMachineConnecting)} />
	) : null;
}
