import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Icon } from '../../../icon/Icon';
import { AttentionWindow } from './components/attention-window/AttentionWindow';
import { LeadWindow } from './components/lead-window/LeadWindow';
import { PageWindow } from './components/page-window/PageWindow';
import styles from './Demo.module.css';

// The three demos, in the order they play.
const DEMOS = [
	{
		line: messages.demoLead,
		picture: messages.demoLeadPicture,
		Window: LeadWindow,
	},
	{
		line: messages.demoNeedsYou,
		picture: messages.demoNeedsYouPicture,
		Window: AttentionWindow,
	},
	{
		line: messages.demoPoint,
		picture: messages.demoPointPicture,
		Window: PageWindow,
	},
] as const;

// Three short lines that say why a person would want Orchbee, and under them the product's window, which
// plays the one that is chosen. `activateDemo` plays them once, one after the other, and nothing depends
// on scrolling; it is the one thing on the page that moves by itself. Without script the window shows
// the picture that tells the first one best, and the lines are plain text.
export function Demo(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section
			className={styles['demo']}
			aria-label={t(messages.demoLabel)}
			data-demo=''
			data-rests=''
		>
			<div className={styles['head']}>
				<ol className={styles['lines']}>
					{DEMOS.map(({ line }, index) => (
						<li key={line.id}>
							<button
								className={styles['line']}
								type='button'
								disabled
								aria-current={index === 0 ? 'true' : undefined}
								data-demo-line=''
							>
								<span className={styles['track']}>
									<span className={styles['fill']} data-demo-fill='' />
								</span>
								{t(line)}
							</button>
						</li>
					))}
				</ol>
				<button
					className={styles['toggle']}
					type='button'
					hidden
					aria-label={t(messages.demoPlay)}
					data-demo-toggle=''
					data-pause-label={t(messages.demoPause)}
					data-play-label={t(messages.demoPlay)}
				>
					<span className={styles['pause']}>
						<Icon name='pause' />
					</span>
					<span className={styles['play']}>
						<Icon name='play' />
					</span>
				</button>
			</div>
			<div className={styles['stage']}>
				{DEMOS.map(({ line, picture, Window }, index) => (
					<div className={styles['window']} key={line.id}>
						<Window label={t(picture)} hidden={index !== 0} />
					</div>
				))}
			</div>
		</section>
	);
}
