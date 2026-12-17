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
	/** Takes the window's focus from the button, which changes or leaves before the page loads. */
	readonly holdFocus: () => void;
	readonly machine: string;
	/** What the window calls the machine; absent until it has read the saved machines. */
	readonly name: string | undefined;
	/** Whether the machine's Orchbee is too old to open pages, rather than out of reach. */
	readonly tooOld: boolean;
}

/**
 * What a page shows while its machine is not connected, or its Orchbee there is too old for pages:
 * why, as the machine's page in Settings › Machines says it, and one button, which does what the
 * machine's button there does: Connect, which waits while the machine connects, or, in that button's
 * words, an install or an update. Where that button would only disconnect it, the card has none. Once
 * the machine is connected the page loads by itself; a page whose machine was deleted can only
 * change it.
 */
export function WebPageMachineCard({
	changeMachine,
	connections,
	holdFocus,
	machine,
	name,
	tooOld,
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
	if (connection?.kind === 'connected' && !tooOld) return <WebPageMachineWait />;
	if (name === undefined) return null;
	const connecting = connection?.kind === 'connecting';
	const away = connection?.kind === 'away' ? connection : null;
	const action = connecting ? ({ act: 'connect' } as const) : (away?.action ?? null);
	let reason = away?.reason ?? null;
	if (connecting) reason = intl.formatMessage(webPageMessages.cardMachineConnecting);
	else if (tooOld) {
		reason ??= intl.formatMessage(webPageMessages.cardMachineTooOldDetail, { machine: name });
	}
	return (
		<WebPageCard
			live
			buttons={
				action === null
					? []
					: [
							{
								disabled: connecting,
								id: action.act,
								label:
									action.act === 'connect'
										? intl.formatMessage(webPageMessages.cardConnect)
										: action.label,
								onPress: () => {
									holdFocus();
									connections?.act(machine, action.act);
								},
								primary: true,
							},
						]
			}
			details={reason === null ? [] : [{ id: 'reason', text: reason }]}
			heading={intl.formatMessage(
				tooOld ? webPageMessages.cardMachineTooOld : webPageMessages.cardMachineNotConnected,
				{ machine: name },
			)}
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
