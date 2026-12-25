import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import {
	offeredPlatforms,
	type OfferedPlatforms,
	releaseNotesUrl,
	SOURCE_COMMANDS,
	type Release,
} from '../../../../release';
import { CommandChip } from '../../../command-chip/CommandChip';
import { DownloadOptions } from '../../../download-options/DownloadOptions';
import { Phrases } from '../../../phrases/Phrases';
import { SectionHead } from '../../../section-head/SectionHead';
import styles from './Install.module.css';

// One step of the source build: its title and detail beside its commands.
function SourceRow({
	title,
	detail,
	children,
}: {
	title: ReactNode;
	detail?: ReactNode;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['row']}>
			<div>
				<b className={styles['title']}>{title}</b>
				{detail === undefined ? null : <small className={styles['detail']}>{detail}</small>}
			</div>
			{children}
		</div>
	);
}

// The install lead, by the platforms besides Windows the release offers.
const LEAD = {
	windows: messages.installLead,
	macos: messages.installLeadMacos,
	linux: messages.installLeadLinux,
	all: messages.installLeadAll,
} as const satisfies Record<OfferedPlatforms, unknown>;

// How to install Orchbee: once a release is published, the download options, with the release named; before a
// release, the source build.
export function Install({ release }: { release: Release }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['section']} id='install'>
			<div className={styles['install']} data-reveal=''>
				<SectionHead
					title={t(messages.installTitle)}
					lead={
						<>
							<Phrases>{t(LEAD[offeredPlatforms(release)])}</Phrases>
							{release.published ? (
								<a
									className={styles['release']}
									href={releaseNotesUrl(release.version)}
									target='_blank'
									rel='noreferrer'
								>
									{t(messages.installReleaseNotes, { version: release.version })} ↗
								</a>
							) : null}
						</>
					}
				/>
				{release.published ? (
					<DownloadOptions release={release} />
				) : (
					<div>
						<SourceRow
							title={t(messages.installSource)}
							detail={t(messages.installSourceRequirements)}
						>
							<div className={styles['commands']}>
								{SOURCE_COMMANDS.map((command) => (
									<CommandChip command={command} tone='quiet' key={command} />
								))}
							</div>
						</SourceRow>
						<SourceRow title={t(messages.installSourceStart)}>
							<CommandChip command='pnpm desktop' tone='quiet' />
						</SourceRow>
						<p className={styles['note']}>{t(messages.installSourceNote)}</p>
					</div>
				)}
			</div>
		</section>
	);
}
