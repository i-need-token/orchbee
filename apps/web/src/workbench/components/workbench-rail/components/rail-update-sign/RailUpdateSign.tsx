import { useOrchbeeIntl, workbenchMessages, type MessageDescriptor } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import {
	describeClientUpdateStep,
	type ClientUpdateProgress,
	type ClientUpdateStopReason,
} from '../../../../../client-update-progress';
import type { WorkbenchClientUpdateView } from '../../../../hooks/useWorkbenchClientUpdate';
import type { WorkbenchUpdateOffer } from '../../../../types/workbench-client-update';
import styles from './RailUpdateSign.module.css';

interface RailUpdateSignProps {
	readonly onUpdate: () => void;
	readonly source: WorkbenchClientUpdateView['source'];
}

/** Why the last try stopped, in a few words: the notice said it whole, and About still does. */
const STOPPED: Readonly<Record<ClientUpdateStopReason, MessageDescriptor>> = {
	'background-programs': workbenchMessages.updateStoppedBackgroundPrograms,
	busy: workbenchMessages.updateStoppedBusy,
	'check-failed': workbenchMessages.updateStoppedCheckFailed,
	clients: workbenchMessages.updateStoppedClients,
	'download-failed': workbenchMessages.updateStoppedDownloadFailed,
	'host-required': workbenchMessages.updateStoppedHostRequired,
	'install-failed': workbenchMessages.updateStoppedInstallFailed,
	'launch-failed': workbenchMessages.updateStoppedLaunchFailed,
	other: workbenchMessages.updateStoppedOther,
	'session-stopped': workbenchMessages.updateStoppedLaunchFailed,
};

const NO_PROGRESS = (): null => null;

/**
 * The sign that an update is ready: the rail's one colored thing, a tile whose press updates at once.
 * From the press until the window switched it keeps its place, shows that the update goes on, with a
 * ring that fills where the arrived part of a download is known, and names the step; one that waits
 * or failed can be pressed again and says why.
 */
export function RailUpdateSign({ onUpdate, source }: RailUpdateSignProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const offer = React.useSyncExternalStore(
		source.subscribe,
		source.getSnapshot,
		source.getSnapshot,
	);
	const readProgress = source.getProgress ?? NO_PROGRESS;
	const progress = React.useSyncExternalStore(source.subscribe, readProgress, readProgress);
	if (offer === null || offer.kind === 'terminals-left') return null;
	const { version } = offer;
	const running = progress?.kind === 'running' ? progress : null;
	const name =
		running === null
			? intl.formatMessage(workbenchMessages.updateName, { version })
			: describeClientUpdateStep(intl, running, offer);
	const stopped = stopReason(offer, progress);
	const reason = stopped === null ? null : intl.formatMessage(STOPPED[stopped]);
	let picture = <ProductIcon name='arrow-up' />;
	if (running !== null) {
		picture =
			running.percent === null ? (
				<span className={styles['spinner']}>
					<ProductIcon name='loading' />
				</span>
			) : (
				// The loading sign's own circle, filled from the top by what has arrived.
				<svg aria-hidden='true' className={styles['ring']} viewBox='0 0 16 16'>
					<circle className={styles['ringTrack']} cx={8} cy={8} r={5.75} />
					<circle
						className={styles['ringArrived']}
						cx={8}
						cy={8}
						pathLength={100}
						r={5.75}
						strokeDasharray={`${running.percent} 100`}
					/>
				</svg>
			);
	}
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-description={reason ?? undefined}
						aria-disabled={running !== null}
						aria-label={name}
						className={styles['root']}
						data-running={running === null ? undefined : ''}
						data-slot='workbench-rail-update'
						type='button'
						onClick={running === null ? onUpdate : undefined}
					/>
				}
			>
				<span className={styles['tile']}>{picture}</span>
			</TooltipTrigger>
			<TooltipContent side='right'>
				{running !== null || reason !== null
					? name
					: intl.formatMessage(workbenchMessages.updateTooltip, { version })}
				{reason === null ? null : (
					<>
						<br />
						{reason}
					</>
				)}
			</TooltipContent>
		</Tooltip>
	);
}

/** Why the update onto `offer` stands still, or null while it runs or nobody has tried it yet. */
function stopReason(
	offer: WorkbenchUpdateOffer,
	progress: ClientUpdateProgress | null,
): ClientUpdateStopReason | null {
	if (progress !== null) return progress.kind === 'stopped' ? progress.reason : null;
	return offer.kind === 'session' && offer.state !== 'updating' ? offer.state : null;
}
