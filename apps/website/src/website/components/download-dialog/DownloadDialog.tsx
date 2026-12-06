import { useOrchbeeIntl, websiteShellMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { releaseNotesUrl, type Release } from '../../release';
import { DownloadOptions } from '../download-options/DownloadOptions';
import { Icon } from '../icon/Icon';
import styles from './DownloadDialog.module.css';

// The dialog that every Download button opens: its title, the release notes, and the download options. It is
// rendered only after a release is published, so nothing unshipped appears before one. activateDownloadDialog
// opens it for #download.
export function DownloadDialog({ release }: { release: Release }): ReactElement | null {
	const { formatMessage: t } = useOrchbeeIntl();
	if (!release.published) return null;
	return (
		<div className={styles['backdrop']} data-download-dialog='' hidden>
			<div
				className={styles['panel']}
				role='dialog'
				aria-modal='true'
				aria-labelledby='download-dialog-title'
				data-download-panel=''
			>
				<div className={styles['head']}>
					<div className={styles['titleRow']}>
						<h2 className={styles['title']} id='download-dialog-title'>
							{t(messages.downloadTitle)}
						</h2>
						<button
							className={styles['close']}
							type='button'
							aria-label={t(messages.downloadClose)}
							data-download-close=''
						>
							<Icon name='close' />
						</button>
					</div>
					<a
						className={styles['notes']}
						href={releaseNotesUrl(release.version)}
						target='_blank'
						rel='noreferrer'
					>
						{t(messages.downloadReleaseNotes, { version: release.version })} ↗
					</a>
				</div>
				<DownloadOptions release={release} />
			</div>
		</div>
	);
}
