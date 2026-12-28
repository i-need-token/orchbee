import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import {
	ClientUpdateButton,
	describeClientUpdateStep,
	describeClientUpdateStop,
	type ClientUpdateProgress,
	type ClientUpdateStopReason,
} from '../../../../../client-update-progress';
import { chooseReleaseHighlights, useUpdateNotes } from '../../../../../release-notes';
import type { WorkbenchClientUpdateView } from '../../../../hooks/useWorkbenchClientUpdate';
import type { WorkbenchUpdateOffer } from '../../../../types/workbench-client-update';
import { RailUpdateCard } from '../rail-update-card/RailUpdateCard';
import styles from './RailUpdateSign.module.css';

interface RailUpdateSignProps {
	readonly onShowReleaseNotes: (() => void) | undefined;
	readonly onUpdate: () => void;
	readonly source: WorkbenchClientUpdateView['source'];
}

const NO_PROGRESS = (): null => null;

/**
 * The sign that an update is ready: the rail's one colored thing, a tile whose press updates at once.
 * From the press until the window switched it keeps its place, shows that the update goes on, with a
 * ring that fills where the arrived part of a download is known, and names the step; one that waits
 * or failed can be pressed again and says why. Where the host has notes of what the update brings,
 * the pointer shows them in a card in the tooltip's place.
 */
export function RailUpdateSign({
	onShowReleaseNotes,
	onUpdate,
	source,
}: RailUpdateSignProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const signReference = React.useRef<HTMLButtonElement>(null);
	const offer = React.useSyncExternalStore(
		source.subscribe,
		source.getSnapshot,
		source.getSnapshot,
	);
	const readProgress = source.getProgress ?? NO_PROGRESS;
	const progress = React.useSyncExternalStore(source.subscribe, readProgress, readProgress);
	const notes = useUpdateNotes(source, source.ownVersion, offer?.version);
	const highlights = React.useMemo(() => chooseReleaseHighlights(notes), [notes]);
	if (offer === null || offer.kind === 'terminals-left') return null;
	const { version } = offer;
	const running = progress?.kind === 'running' ? progress : null;
	const name =
		running === null
			? intl.formatMessage(workbenchMessages.updateName, { version })
			: describeClientUpdateStep(intl, running, offer);
	const stopped = stopReason(offer, progress);
	const reason = stopped === null ? null : describeClientUpdateStop(intl, stopped);
	const title =
		running !== null || reason !== null
			? name
			: intl.formatMessage(workbenchMessages.updateTooltip, { version });
	let picture = <ProductIcon name='arrow-up' size='menu-leading' />;
	if (running !== null) {
		picture =
			running.percent === null ? (
				<span className={styles['spinner']}>
					<ProductIcon name='loading' size='menu-leading' />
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
		<>
			<Tooltip
				onOpenChange={(open, details) => {
					// The card says the same under the pointer; the keys, which it does not take, have the tooltip.
					if (open && highlights.length > 0 && details.reason === 'trigger-hover') details.cancel();
				}}
			>
				<TooltipTrigger
					render={
						<button
							ref={signReference}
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
					{title}
					{reason === null ? null : (
						<>
							<br />
							{reason}
						</>
					)}
				</TooltipContent>
			</Tooltip>
			{highlights.length === 0 ? null : (
				<RailUpdateCard
					action={<ClientUpdateButton updating={running !== null} onUpdate={onUpdate} />}
					highlights={highlights}
					reason={reason}
					signReference={signReference}
					title={title}
					onShowReleaseNotes={onShowReleaseNotes}
				/>
			)}
		</>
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
