import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { WorkbenchStatusOffer } from '../workbench-status-offer/WorkbenchStatusOffer';
import { useLeavingNotice } from './hooks/useLeavingNotice';

interface WorkbenchUpdatedNoticeProps {
	/** The line has been read or followed. */
	readonly onEnd: () => void;
	/** Opens what each version changed; absent where nothing shows it. */
	readonly onShowReleaseNotes: (() => void) | undefined;
	readonly version: string;
}

/**
 * Says once that the window runs a newer version, and leads to what that version changed. It leaves
 * by itself after a while in front of the person, though not from under their pointer.
 */
export function WorkbenchUpdatedNotice({
	onEnd,
	onShowReleaseNotes,
	version,
}: WorkbenchUpdatedNoticeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { onBlur, onFocus, onPointerEnter, onPointerLeave } = useLeavingNotice(onEnd);
	return (
		<div
			onBlur={onBlur}
			onFocus={onFocus}
			onPointerEnter={onPointerEnter}
			onPointerLeave={onPointerLeave}
		>
			<WorkbenchStatusOffer
				answers={
					onShowReleaseNotes === undefined
						? []
						: [['notes', intl.formatMessage(releaseNotesMessages.title)]]
				}
				message={intl.formatMessage(releaseNotesMessages.updated, { version })}
				onAnswer={() => {
					onShowReleaseNotes?.();
					onEnd();
				}}
			/>
		</div>
	);
}
