import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { Icon } from '../../../icon/Icon';
import { StarLink } from '../../../star-link/StarLink';
import styles from './Story.module.css';
import type { WebsiteLocale } from '../../../../pages';

// One caption per step of the demo's story, in the story's order.
const CAPTIONS = [
	messages.storyOnePrompt,
	messages.storyWork,
	messages.storySidebar,
	messages.storyBuild,
	messages.storyNeedsYou,
	messages.storyVerified,
	messages.storyReview,
	messages.storyPullRequest,
	messages.storyTerminalInterface,
	messages.storyCommandLine,
] as const;

// A caption's lead, in bold before the rest of it.
const bold = (chunks: readonly ReactNode[]): ReactNode => <strong>{chunks}</strong>;

// The demo, played by scrolling. The stage holds the two windows the site serves from /demo/, the
// Desktop app's and a terminal's beside it, each on a panel of its own color, which `activateStory`
// frames once the section nears the screen; until then, and without script, two quiet panels and
// windows stand in for them. They settle into place as the page opens. Every caption is a stretch of the
// scroll: with script the stage stays put while the stretches pass, the step under the screen plays
// in both windows, and its caption shows under them beside the dots that lead to each step. Once the
// story has played to its end, a line beside the dots asks for a star on GitHub. Without script the
// captions are a list under the stage.
export function Story({ locale }: { locale: WebsiteLocale }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['story']} aria-label={t(messages.storyLabel)} data-story=''>
			<div className={styles['pin']} data-story-pin=''>
				<div
					className={styles['stage']}
					data-story-stage=''
					data-story-source={`/demo/?lang=${locale}`}
					data-story-title={t(messages.storyLabel)}
				>
					<div className={styles['windows']} data-story-windows=''>
						<div className={styles['placeholder']} aria-hidden='true'>
							<div className={styles['desk']}>
								<div className={styles['deskWindow']} />
							</div>
							<div className={styles['terminal']}>
								<div className={styles['terminalWindow']} />
							</div>
						</div>
					</div>
				</div>
				<div className={styles['below']}>
					<p className={styles['caption']} aria-live='polite' data-story-caption='' hidden>
						<span className={styles['now']} data-story-now='' />
						<span className={styles['was']} aria-hidden='true' data-story-was='' />
					</p>
					<div className={styles['controls']} data-story-controls='' hidden>
						<div className={styles['dots']} role='group' aria-label={t(messages.storySteps)}>
							{CAPTIONS.map((caption, index) => (
								<button
									className={styles['dot']}
									type='button'
									aria-label={t(messages.storyStep, { number: index + 1 })}
									data-story-dot={index + 1}
									key={caption.id}
								/>
							))}
						</div>
						<p className={styles['invite']} data-story-invite='' hidden>
							<span className={styles['ask']}>{t(messages.storyStarLead)}</span>
							<StarLink label={t(messages.starOnGitHub)} size='small' />
						</p>
						<button
							className={styles['dark']}
							type='button'
							aria-pressed='false'
							aria-label={t(messages.storyDark)}
							title={t(messages.storyDark)}
							data-story-dark=''
						>
							<Icon name='moon' />
						</button>
					</div>
				</div>
			</div>
			<ol className={styles['steps']} data-story-steps=''>
				{CAPTIONS.map((caption) => (
					<li className={styles['step']} key={caption.id}>
						{t(caption, { b: bold })}
					</li>
				))}
			</ol>
		</section>
	);
}
