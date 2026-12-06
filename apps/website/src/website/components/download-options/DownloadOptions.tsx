import { useOrchbeeIntl, websiteShellMessages as messages } from '@orchbee/i18n';
import { useId, type ReactElement } from 'react';

import { releaseCommands, releasePlatforms, type Release } from '../../release';
import { richText } from '../../rich-text';
import { CommandChip } from '../command-chip/CommandChip';
import { Icon } from '../icon/Icon';
import { LinkButton } from '../link-button/LinkButton';
import styles from './DownloadOptions.module.css';

// How to get a published release, in the order a visitor decides: the platform, among every platform of the
// catalog; that platform's desktop app, the recommended client, with its first installer as the main button; then
// the command line, npm first and then the install commands of every published platform together. A platform the
// release did not publish says it is not out yet. The install section and the download dialog both show these
// options.
//
// Without script every platform shows, one under another, and the choice stays hidden. activateDownloadOptions
// shows the choice, opens it on the visitor's platform and shows that platform alone; a visitor on a phone or a
// tablet, where Orchbee does not run, is told to download it on a computer instead.
export function DownloadOptions({ release }: { release: Release }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const id = useId();
	const commandsId = `${id}-commands`;
	return (
		<div className={styles['options']} data-download-options=''>
			<p className={styles['handheld']} data-download-handheld='' hidden>
				{t(messages.downloadHandheld)}
			</p>
			<div
				className={styles['choices']}
				role='group'
				aria-label={t(messages.downloadPlatform)}
				data-download-choices=''
				hidden
			>
				{releasePlatforms(release).map(({ platform }, index) => (
					<button
						className={styles['choice']}
						type='button'
						aria-pressed={index === 0 ? 'true' : 'false'}
						data-download-choice={platform.id}
						key={platform.id}
					>
						<Icon name={platform.icon} />
						{t(messages[platform.name])}
					</button>
				))}
			</div>
			{releasePlatforms(release).map(({ platform, variants }) => {
				const headingId = `${id}-${platform.id}`;
				return (
					<section
						className={styles['platform']}
						aria-labelledby={headingId}
						data-download-platform={platform.id}
						key={platform.id}
					>
						<h3 className={styles['title']} id={headingId}>
							{t(messages[platform.install.title])}
							{variants.length === 0 ? null : (
								<span className={styles['recommended']}>{t(messages.downloadRecommended)}</span>
							)}
						</h3>
						{variants.length === 0 ? (
							<p className={styles['detail']}>
								{t(messages.downloadUnavailable, { platform: t(messages[platform.name]) })}
							</p>
						) : (
							<>
								<p className={styles['detail']}>{t(messages.downloadIncludes)}</p>
								<div className={styles['installers']}>
									{variants.map(({ download, label, url }, index) => (
										<LinkButton
											href={url}
											icon='download'
											primary={index === 0}
											size={index === 0 ? 'regular' : 'small'}
											key={download}
										>
											{t(messages[label])}
										</LinkButton>
									))}
								</div>
								<p className={styles['detail']}>{t(messages[platform.install.detail], richText)}</p>
								{platform.install.note === undefined ? null : (
									<p className={styles['note']}>{t(messages[platform.install.note], richText)}</p>
								)}
							</>
						)}
					</section>
				);
			})}
			<section className={styles['commands']} aria-labelledby={commandsId}>
				<h3 className={styles['title']} id={commandsId}>
					{t(messages.downloadCommandLine)}
				</h3>
				<p className={styles['detail']}>{t(messages.downloadCommandLineLead)}</p>
				<div className={styles['methods']}>
					{releaseCommands(release).map(({ label, command }) => (
						<div className={styles['method']} key={command}>
							<span className={styles['label']}>{t(messages[label])}</span>
							<CommandChip command={command} tone='quiet' />
						</div>
					))}
				</div>
				<p className={styles['detail']}>{t(messages.downloadStart, richText)}</p>
			</section>
		</div>
	);
}
