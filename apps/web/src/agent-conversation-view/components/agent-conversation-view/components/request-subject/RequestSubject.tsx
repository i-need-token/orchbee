import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationApprovalSubject } from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { fileName as pathName } from '../../utils/conversation-format';
import styles from './RequestSubject.module.css';

interface RequestSubjectProps {
	readonly subject: ConversationApprovalSubject;
	/** The words the subject stands in, as its `subject` value. */
	readonly frame: MessageDescriptor;
	/** Whether what it names stands a step stronger than its frame, as in a quiet line. */
	readonly emphasis: boolean;
	/** The frame's other values, such as the option a person chose. */
	readonly values?: Readonly<Record<string, string>>;
}

const messages = agentConversationRequestsMessages;

function fileName(path: string): string {
	return withoutDirectionControls(pathName(path));
}

/** A command's first line, marked where more lines follow. */
function firstLine(command: string): string {
	const end = command.indexOf('\n');
	return withoutDirectionControls(end < 0 ? command : `${command.slice(0, end)} …`);
}

function phrase(intl: IntlShape, subject: ConversationApprovalSubject): ReactNode {
	const name = (text: string, key = 'name'): ReactNode => (
		<span key={key} className={styles['name']}>
			{text}
		</span>
	);
	switch (subject.kind) {
		case 'access':
			return intl.formatMessage(subject.reads ? messages.subjectRead : messages.subjectAccess, {
				name: name(fileName(subject.path)),
			});
		case 'command':
			return intl.formatMessage(messages.subjectRun, {
				command: (
					<code key='command' className={styles['code']}>
						{firstLine(subject.command)}
					</code>
				),
			});
		case 'edit':
			return intl.formatMessage(messages.subjectEdit, { name: name(fileName(subject.path)) });
		case 'create':
			return intl.formatMessage(messages.subjectCreate, { name: name(fileName(subject.path)) });
		case 'delete':
			return intl.formatMessage(messages.subjectDelete, { name: name(fileName(subject.path)) });
		case 'move':
			return intl.formatMessage(messages.subjectMove, {
				name: name(fileName(subject.path)),
				target: name(fileName(subject.destination), 'target'),
			});
		case 'tool':
			return subject.server === null
				? intl.formatMessage(messages.subjectTool, { tool: name(subject.name) })
				: intl.formatMessage(messages.subjectMcp, {
						server: name(subject.server, 'server'),
						tool: name(subject.name),
					});
		case 'trust':
			return subject.path === null
				? intl.formatMessage(messages.subjectTrust)
				: intl.formatMessage(messages.subjectTrustPath, {
						path: name(withoutDirectionControls(subject.path)),
					});
		case 'other':
			return intl.formatMessage(messages.subjectQuestion, {
				question: withoutDirectionControls(subject.question),
			});
	}
}

/**
 * What a request asks to allow, in a person's words within a frame such as "Waiting for your OK:":
 * a command's first line in the code face, and a file by its name.
 */
export function RequestSubject({
	emphasis,
	frame,
	subject,
	values,
}: RequestSubjectProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['root']} data-emphasis={emphasis ? '' : undefined}>
			{intl.formatMessage(frame, { ...values, subject: phrase(intl, subject) })}
		</span>
	);
}
