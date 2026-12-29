import { useMemoizedFn } from '@orchbee/foundation/react';
import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import { NAMED_SERIES } from '../../model/usage-series';
import { ChartFormSwitch } from '../chart-form-switch/ChartFormSwitch';
import { PageSwitch } from '../../../page-switch/PageSwitch';
import { usePictureCanvas } from './hooks/usePictureCanvas';
import styles from './ShareView.module.css';
import { PICTURE, type UsagePicture } from './utils/share-picture';
import { copyPicture, savePicture } from './utils/picture-file';

interface ShareViewProps<Split extends string> extends UsageChartLook {
	/** What the picture's file is called. */
	readonly fileName: string;
	readonly picture: UsagePicture;
	readonly split: Split;
	/** What the picture may be divided by. */
	readonly splits: readonly { readonly name: MessageDescriptor; readonly split: Split }[];
	readonly onSplit: (split: Split) => void;
}

type Look = 'dark' | 'light';
type Outcome = 'copied' | 'failed' | 'idle';

const SAID_MILLISECONDS = 1_500;

/** The picture a person shares, as it will be, with all that can be chosen about it below. */
export function ShareView<Split extends string>({
	chart,
	fileName,
	onChart,
	onSplit,
	picture,
	split,
	splits,
}: ShareViewProps<Split>): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [look, setLook] = React.useState<Look>(() =>
		document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
	);
	const [outcome, setOutcome] = React.useState<Outcome>('idle');
	const { canvas, frame, full, inks, width } = usePictureCanvas(picture);
	React.useEffect(() => {
		if (outcome === 'idle') return undefined;
		const timer = setTimeout(() => setOutcome('idle'), SAID_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [outcome]);
	const run = useMemoizedFn((share: (drawn: HTMLCanvasElement) => Promise<void>, then: Outcome) => {
		const drawn = full();
		if (drawn === null) return;
		share(drawn).then(
			() => setOutcome(then),
			() => setOutcome('failed'),
		);
	});
	return (
		<div className={styles['root']} data-slot='workbench-usage-share'>
			<div className={styles['stage']}>
				<div data-theme={look} ref={frame}>
					<canvas
						aria-label={`${intl.formatMessage(usagePageMessages.sharePicture)}: ${picture.amount} ${picture.what}, ${picture.about}`}
						className={styles['picture']}
						height={Math.round((width * PICTURE.height) / PICTURE.width)}
						ref={canvas}
						role='img'
						width={width}
					/>
					<div className={styles['inks']} hidden ref={inks}>
						<span className={styles['muted']} />
						<span className={styles['line']} />
						<span className={styles['edge']} />
						{Array.from({ length: NAMED_SERIES + 1 }, (_, part) => (
							<span
								key={part}
								className={styles['layer']}
								data-part={part === NAMED_SERIES ? 'rest' : part}
							/>
						))}
					</div>
				</div>
				<div className={styles['choices']}>
					<PageSwitch
						choices={[
							{ label: intl.formatMessage(usagePageMessages.shareLight), value: 'light' },
							{ label: intl.formatMessage(usagePageMessages.shareDark), value: 'dark' },
						]}
						label={intl.formatMessage(usagePageMessages.shareLook)}
						value={look}
						onChoose={setLook}
					/>
					<ChartFormSwitch chart={chart} onChart={onChart} />
					{splits.length < 2 ? null : (
						<PageSwitch
							choices={splits.map(({ name, split: value }) => ({
								label: intl.formatMessage(name),
								value,
							}))}
							label={intl.formatMessage(usagePageMessages.shareSplit)}
							value={split}
							onChoose={onSplit}
						/>
					)}
					<span className={styles['said']} role='status'>
						{outcome === 'failed' ? intl.formatMessage(usagePageMessages.shareFailed) : ''}
					</span>
					<Button
						size='sm'
						variant='ghost'
						onClick={() => run((drawn) => savePicture(drawn, fileName), 'idle')}
					>
						{intl.formatMessage(usagePageMessages.shareSave)}
					</Button>
					<Button size='sm' onClick={() => run(copyPicture, 'copied')}>
						{intl.formatMessage(
							outcome === 'copied' ? usagePageMessages.shareCopied : usagePageMessages.shareCopy,
						)}
					</Button>
				</div>
			</div>
		</div>
	);
}
