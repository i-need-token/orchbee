import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { WorkbenchLeavingOffer } from '../workbench-leaving-offer/WorkbenchLeavingOffer';

interface WorkbenchUpdatedNoticeProps {
	/** The line has been read or followed. */
	readonly onEnd: () => void;
	/** Opens what the version changed; absent where nothing shows it. */
	readonly onShowReleaseNotes: (() => void) | undefined;
	readonly version: string;
}

/** Says once that the window runs a newer version, and leads to what that version changed. */
export function WorkbenchUpdatedNotice({
	onEnd,
	onShowReleaseNotes,
	version,
}: WorkbenchUpdatedNoticeProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<WorkbenchLeavingOffer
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
			onEnd={onEnd}
		/>
	);
}
