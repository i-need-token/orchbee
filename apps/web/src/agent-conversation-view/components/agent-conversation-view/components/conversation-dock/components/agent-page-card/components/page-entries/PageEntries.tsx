import { useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type {
	AgentPage,
	AgentPageStep,
	ConversationFileChange,
} from '../../../../../../../../../agent-conversation-model';
import type { EditDiff } from '../../../../../../../../../agent-conversation-policy';
import { BusyIcon } from '../../../../../busy-icon/BusyIcon';
import { ChangeDiff } from '../../../../../change-diff/ChangeDiff';
import { LinkedText } from '../../../../../linked-text/LinkedText';
import type { PageChoice, PageEntry, PageFact } from '../../types/page-layout';
import {
	actionWords,
	busyText,
	factText,
	factWords,
	headingWords,
	lineText,
} from '../../utils/page-words';
import { PageChoiceRow } from '../page-choice-row/PageChoiceRow';
import { PageWebLink } from '../page-web-link/PageWebLink';
import styles from './PageEntries.module.css';

interface PageEntriesProps {
	readonly page: AgentPage;
	readonly entries: readonly PageEntry[];
	/** Whether what stands beside the choices describes them, which then stands under each. */
	readonly described: boolean;
	/** The step under way; null for none. */
	readonly running: AgentPageStep | null;
	readonly run: (step: AgentPageStep) => void;
	readonly openLink: (href: string) => void;
}

/** The changes of one file, all of its lines or the first of them. */
function PageChanges({
	diff: { added, diff, removed, unshown },
	path,
}: {
	readonly diff: EditDiff;
	readonly path: string;
}): ReactNode {
	const [all, setAll] = useState(false);
	const change: ConversationFileChange = {
		added,
		change: 'edited',
		diff: { kind: 'inline', text: diff },
		movedTo: null,
		path,
		removed,
		unshown,
	};
	return <ChangeDiff all={all} change={change} onShowAll={setAll} />;
}

/** What a page tells by name, a line each. */
function PageFacts({ facts }: { readonly facts: readonly PageFact[] }): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<dl className={styles['facts']}>
			{facts.map((fact) => {
				const { label } = fact;
				const name = factWords(label);
				return (
					<div key={label} className={styles['fact']}>
						<dt className={styles['label']}>{name === null ? label : intl.formatMessage(name)}</dt>
						<dd className={styles['value']} data-code={label === 'Command' ? '' : undefined}>
							{factText(intl, fact)}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}

/**
 * What a page of the Agent's holds, in order: its choices in lists, under the titles they stand
 * under, and its text, facts, output and changes as each reads best. An open choice holds what the
 * Agent says of it, then what it offers.
 */
export function PageEntries({
	described,
	entries,
	openLink,
	page,
	run,
	running,
}: PageEntriesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const offeredRow = (choice: PageChoice): ReactNode => (
		<PageChoiceRow
			key={choice.key}
			choice={choice}
			described={false}
			offered
			page={page}
			run={run}
			running={running}
		>
			{null}
		</PageChoiceRow>
	);
	const offers = (options: readonly PageChoice[]): ReactNode => {
		if (options.length === 0) return null;
		// What can be done with a choice stands on buttons, what it can be set to in a list.
		const worded = options.map(({ text }) => actionWords(text));
		if (worded.includes(null) || options.some(({ current, value }) => current || value !== null)) {
			return <ul className={styles['list']}>{options.map(offeredRow)}</ul>;
		}
		return (
			<div className={styles['offers']}>
				{options.map(({ at, key, text }, index) => {
					const words = worded[index] ?? null;
					return (
						<Button
							key={key}
							size='xs'
							variant='secondary'
							onClick={() => run({ key: 'enter', kind: 'press', page: page.title, row: at })}
						>
							{words === null ? text : intl.formatMessage(words)}
						</Button>
					);
				})}
			</div>
		);
	};
	const draw = (parts: readonly PageEntry[]): ReactNode[] => {
		const nodes: ReactNode[] = [];
		let rows: ReactNode[] = [];
		const endList = (): void => {
			if (rows.length === 0) return;
			nodes.push(
				<ul key={`list:${String(nodes.length)}`} className={styles['list']}>
					{rows}
				</ul>,
			);
			rows = [];
		};
		for (const part of parts) {
			if (part.kind !== 'choice') endList();
			switch (part.kind) {
				case 'changes':
					nodes.push(<PageChanges key={part.key} diff={part.diff} path={page.title} />);
					break;
				case 'choice': {
					const { choice } = part;
					rows.push(
						<PageChoiceRow
							key={part.key}
							choice={choice}
							described={described}
							offered={false}
							page={page}
							run={run}
							running={running}
						>
							{draw(choice.details)}
							{offers(choice.options)}
						</PageChoiceRow>,
					);
					break;
				}
				case 'facts':
					nodes.push(<PageFacts key={part.key} facts={part.facts} />);
					break;
				case 'heading': {
					const words = headingWords(part.text);
					nodes.push(
						<h4 key={part.key} className={styles['heading']}>
							{words === null ? part.text : intl.formatMessage(words)}
						</h4>,
					);
					break;
				}
				case 'links':
					nodes.push(
						<div key={part.key} className={styles['links']}>
							{part.links.map((link) => (
								<PageWebLink key={link.href} link={link} openLink={openLink} />
							))}
						</div>,
					);
					break;
				case 'output':
					nodes.push(
						<pre key={part.key} className={styles['output']}>
							{part.text}
						</pre>,
					);
					break;
				case 'text': {
					const [line = '', ...others] = part.lines;
					const alone = others.length === 0;
					const busy = alone ? busyText(intl, line) : null;
					if (busy !== null) {
						nodes.push(
							<p key={part.key} className={styles['busy']} dir='auto' role='status'>
								<BusyIcon />
								{busy}
							</p>,
						);
						break;
					}
					const said = alone ? lineText(intl, line) : null;
					nodes.push(
						<p key={part.key} className={styles['text']}>
							{said ?? <LinkedText openLink={openLink} text={part.lines.join('\n')} />}
						</p>,
					);
				}
			}
		}
		endList();
		return nodes;
	};
	return draw(entries);
}
