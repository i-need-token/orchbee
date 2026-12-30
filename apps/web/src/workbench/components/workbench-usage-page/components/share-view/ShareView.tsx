import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	type IntlShape,
	type MessageDescriptor,
	usagePageMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button, DialogFooter } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import { ChartFormSwitch } from '../chart-form-switch/ChartFormSwitch';
import { PageSwitch } from '../../../page-switch/PageSwitch';
import { GaugeInks } from './components/gauge-inks/GaugeInks';
import { useAgentMarks } from './hooks/useAgentMarks';
import { usePictureCanvas } from './hooks/usePictureCanvas';
import styles from './ShareView.module.css';
import { drawLimits, type LimitsPicture } from './utils/drawLimits';
import { copyPicture, savePicture } from './utils/picture-file';
import { PICTURE } from './utils/picture-frame';
import { drawPicture, type UsagePicture } from './utils/drawPicture';

type Look = 'dark' | 'light';
type Subject = 'limits' | 'usage';

interface ShareViewProps<Split extends string> extends UsageChartLook {
	/** The button that copies the picture, as most people do. */
	readonly copy: React.RefObject<HTMLButtonElement | null>;
	/** What the picture's file is called, after what it shows. */
	readonly fileName: (subject: Subject) => string;
	/** What is used of the accounts' plans, which a person can share too; null where nobody knows. */
	readonly limits: LimitsPicture | null;
	readonly picture: UsagePicture;
	readonly split: Split;
	/** What the picture may be divided by. */
	readonly splits: readonly { readonly name: MessageDescriptor; readonly split: Split }[];
	readonly onSplit: (split: Split) => void;
}

type Outcome = 'copied' | 'failed' | 'idle';

const SAID_MILLISECONDS = 1_500;

/** The picture a person shares, as it will be, between all that can be chosen about it and its use. */
export function ShareView<Split extends string>({
	chart,
	copy,
	fileName,
	limits,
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
	const [subject, setSubject] = React.useState<Subject>('usage');
	const shared = subject === 'limits' ? limits : null;
	const agents = [...new Set(shared?.accounts.map(({ agent }) => agent))];
	const marked = React.useRef<HTMLDivElement>(null);
	const marks = useAgentMarks(marked, agents.join(' '), look);
	const { canvas, frame, full, inks, width } = usePictureCanvas((drawn, colors) => {
		if (shared === null) drawPicture(drawn, picture, colors);
		else drawLimits(drawn, shared, colors, marks);
	});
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
			<div className={styles['choices']}>
				{limits === null ? null : (
					<PageSwitch
						choices={[
							{ label: intl.formatMessage(usagePageMessages.shareUsage), value: 'usage' },
							{ label: intl.formatMessage(usagePageMessages.quota), value: 'limits' },
						]}
						label={intl.formatMessage(usagePageMessages.shareSubject)}
						value={subject}
						onChoose={setSubject}
					/>
				)}
				<PageSwitch
					choices={[
						{ label: intl.formatMessage(usagePageMessages.shareLight), value: 'light' },
						{ label: intl.formatMessage(usagePageMessages.shareDark), value: 'dark' },
					]}
					label={intl.formatMessage(usagePageMessages.shareLook)}
					value={look}
					onChoose={setLook}
				/>
				{shared === null ? <ChartFormSwitch chart={chart} onChart={onChart} /> : null}
				{shared !== null || splits.length < 2 ? null : (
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
			</div>
			<div className={styles['stage']}>
				<div className={styles['frame']} data-theme={look} ref={frame}>
					<canvas
						aria-label={shared === null ? usageInWords(intl, picture) : limitsInWords(shared)}
						className={styles['picture']}
						height={Math.round((width * PICTURE.height) / PICTURE.width)}
						ref={canvas}
						role='img'
						width={width}
					/>
					<div className={styles['inks']} hidden ref={inks}>
						<span className={styles['muted']} />
						<span className={styles['line']} data-hue={picture.lineHue} />
						<span className={styles['edge']} />
						<span className={styles['scarce']} />
						<GaugeInks agents={agents} />
						{picture.colors.map(({ hue, part, step }) => (
							<span
								key={part}
								className={styles['layer']}
								data-hue={hue}
								data-part={part}
								data-step={step}
							/>
						))}
					</div>
					<div className={styles['inks']} hidden ref={marked}>
						{agents.map((agent) => (
							<span key={agent} data-mark-of={agent}>
								<AgentProviderIcon agents={[agent]} gradientPrefix='usage-share' />
							</span>
						))}
					</div>
				</div>
			</div>
			<DialogFooter className={styles['foot']}>
				<span className={styles['said']} role='status'>
					{outcome === 'failed' ? intl.formatMessage(usagePageMessages.shareFailed) : ''}
				</span>
				<Button
					variant='outline'
					onClick={() =>
						run(
							(drawn) => savePicture(drawn, fileName(shared === null ? 'usage' : 'limits')),
							'idle',
						)
					}
				>
					{intl.formatMessage(usagePageMessages.shareSave)}
				</Button>
				<Button ref={copy} onClick={() => run(copyPicture, 'copied')}>
					{intl.formatMessage(
						outcome === 'copied' ? usagePageMessages.shareCopied : usagePageMessages.shareCopy,
					)}
				</Button>
			</DialogFooter>
		</div>
	);
}

function usageInWords(intl: IntlShape, { about, amount, what }: UsagePicture): string {
	return `${intl.formatMessage(usagePageMessages.sharePicture)}: ${amount} ${what}, ${about}`;
}

function limitsInWords({ about, accounts, title }: LimitsPicture): string {
	const said = accounts.map(({ name, plan, windows }) =>
		[
			`${name} ${plan}`.trim(),
			...windows.flatMap((window) => (window === null ? [] : `${window.name} ${window.share}`)),
		].join(' '),
	);
	return `${title}: ${[...said, about].join(', ')}`;
}
