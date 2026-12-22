import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useRef, type ReactNode } from 'react';

import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import type { PageFormField } from '../../hooks/usePageForm';
import type { PageNote } from '../../utils/pageNotes';
import { PageField } from '../page-field/PageField';
import styles from './PageForm.module.css';

interface PageFormProps {
	readonly fields: readonly PageFormField[];
	/** Whether what is missing shows, as the person tried to go on. */
	readonly tried: boolean;
	/** Hands the whole form in. */
	readonly onEnter: () => void;
}

const messages = agentConversationPageMessages;

/** The fields of a form of the Agent's, all at once, each with what it is for. */
export function PageForm({ fields, onEnter, tried }: PageFormProps): ReactNode {
	const intl = useOrchbeeIntl();
	const root = useRef<HTMLDivElement>(null);
	/** Enter goes on to the next field that still lacks something, and hands the form in after them. */
	const enter = (index: number): void => {
		const next = fields.findIndex(({ lacks }, at) => at > index && lacks);
		if (next === -1) onEnter();
		else root.current?.querySelectorAll<HTMLElement>('[data-page-field]')[next]?.focus();
	};
	const noteOn = ({ field, lacks, text }: PageFormField): PageNote | null => {
		if (tried && lacks) return { failed: true, text: intl.formatMessage(messages.formMissing) };
		if (!field.cut || text !== '') return null;
		const held = withoutDirectionControls(field.text);
		return {
			failed: false,
			text:
				held.trim() === ''
					? intl.formatMessage(messages.formHeld)
					: intl.formatMessage(messages.formHeldPart, { text: held }),
		};
	};
	return (
		<div ref={root} className={styles['root']}>
			{fields.map((one, index) => (
				<PageField
					key={one.key}
					about={one.field.about === null ? null : withoutDirectionControls(one.field.about)}
					label={withoutDirectionControls(one.field.label)}
					note={noteOn(one)}
					placeholder={null}
					required={one.field.required}
					text={one.text}
					onChange={one.change}
					onEnter={() => enter(index)}
				>
					{null}
				</PageField>
			))}
		</div>
	);
}
