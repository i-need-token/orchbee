import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement, ReactNode } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Changing, Cue } from '../figure/tellStory';
import { ProductIcon, type ProductIconName } from '../product-icon/ProductIcon';
import { ChangedFiles, type DesktopChangedFile } from './components/changed-files/ChangedFiles';
import { CommandRequest } from './components/command-request/CommandRequest';
import { MessageBox, type DesktopMessageBox } from './components/message-box/MessageBox';
import { ProcessLine } from './components/process-line/ProcessLine';
import { StepWords, type DesktopAgentStep } from './components/step-words/StepWords';
import { WorkingLine, type DesktopAgentWork } from './components/working-line/WorkingLine';
import styles from './DesktopConversation.module.css';

/** A paragraph of an answer: plain words, or words and links in turn. */
type DesktopAnswerParagraph = string | readonly (string | { readonly link: string })[];

/** What a conversation holds, in its order: what the person `said`; a step of the Agent's in a turn that
 * goes on, and at its end what the Agent is at now (`works`), for how long by the `clock`; once the turn
 * is over, how many seconds the Agent `worked`, which is all that is left of its steps, what it
 * `answered`, a paragraph each, and the files it `changed`, by how many lines, with how many `more` it
 * leaves out. In a figure each shows during its `cue`. */
export type DesktopConversationEntry = { readonly cue?: Cue } & (
	| { readonly said: string }
	| DesktopAgentStep
	| { readonly works: readonly DesktopAgentWork[]; readonly clock: Changing<string> }
	| { readonly worked: number }
	| { readonly answered: readonly DesktopAnswerParagraph[] }
	| {
			readonly changed: readonly DesktopChangedFile[];
			readonly more?: number;
			readonly added: number;
			readonly removed: number;
	  }
);

/**
 * An Agent's conversation as the desktop application shows it in a Panel in place of the terminal: its
 * `entries` from the top, or once they need more room the last of them, and in the box under them the
 * command the Agent asks to run (`asks`) or the place to write to it (`writes`). What the two say is in
 * the language it was written in; the rest are the product's words.
 */
export function DesktopConversation({
	entries,
	asks,
	writes,
}: {
	entries: readonly DesktopConversationEntry[];
	asks?: string;
	writes?: DesktopMessageBox;
}): ReactElement {
	return (
		<div className={styles['conversation']}>
			<div className={styles['list']}>
				{entries.map((entry) => (
					<Entry entry={entry} key={JSON.stringify(entry)} />
				))}
			</div>
			<div className={styles['dock']}>
				{asks === undefined ? null : <CommandRequest command={asks} />}
				{writes === undefined ? null : (
					<MessageBox
						state={writes.state}
						context={writes.context}
						contextCue={writes.contextCue}
					/>
				)}
			</div>
		</div>
	);
}

function Entry({ entry }: { entry: DesktopConversationEntry }): ReactElement {
	const { cue } = entry;
	if ('works' in entry) return <WorkingLine works={entry.works} clock={entry.clock} cue={cue} />;
	if ('worked' in entry) return <FoldLine seconds={entry.worked} cue={cue} />;
	if ('said' in entry) {
		return (
			<Block kind='said' cue={cue}>
				<span className={styles['bubble']}>{entry.said}</span>
			</Block>
		);
	}
	if ('answered' in entry) {
		return (
			<Block kind='answer' cue={cue}>
				{entry.answered.map((paragraph) => (
					<p key={JSON.stringify(paragraph)}>
						<Paragraph paragraph={paragraph} />
					</p>
				))}
			</Block>
		);
	}
	if ('changed' in entry) {
		return (
			<Block kind='changes' cue={cue}>
				<ChangedFiles
					files={entry.changed}
					more={entry.more}
					added={entry.added}
					removed={entry.removed}
				/>
			</Block>
		);
	}
	return (
		<ProcessLine sign={<ProductIcon name={stepIcon(entry)} />} cue={cue}>
			<StepWords step={entry} />
		</ProcessLine>
	);
}

/** An entry that stands apart from those around it. */
function Block({
	kind,
	cue,
	children,
}: {
	kind: 'said' | 'answer' | 'changes';
	cue: Cue | undefined;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles[kind]} data-cut='' data-cue={cueOf(cue)}>
			{children}
		</div>
	);
}

/** The line a turn's steps fold into once it is over, which opens to them. */
function FoldLine({ seconds, cue }: { seconds: number; cue: Cue | undefined }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const duration =
		seconds < 60
			? t(agentConversationMessages.durationSeconds, { seconds })
			: t(agentConversationMessages.durationMinutes, {
					minutes: Math.floor(seconds / 60),
					seconds: seconds % 60,
				});
	return (
		<ProcessLine cue={cue}>
			{t(agentConversationMessages.foldWorked, { duration })}
			<ProductIcon name='chevron-right' size='disclosure' />
		</ProcessLine>
	);
}

function Paragraph({ paragraph }: { paragraph: DesktopAnswerParagraph }): ReactNode {
	if (typeof paragraph === 'string') return paragraph;
	return paragraph.map((part) =>
		typeof part === 'string' ? (
			part
		) : (
			<span className={styles['link']} key={part.link}>
				{part.link}
			</span>
		),
	);
}

/** The sign of what a step did. */
function stepIcon(step: DesktopAgentStep): ProductIconName {
	if ('read' in step) return 'eye';
	return 'ran' in step ? 'terminal' : 'edit';
}
