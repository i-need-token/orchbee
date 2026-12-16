import { useMemoizedFn } from '@orchbee/foundation/react';
import type { ReactNode } from 'react';

import type { ConversationFileChange } from '../../../../../agent-conversation-model';
import type { ConversationRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { ChangeDiff } from '../change-diff/ChangeDiff';

interface FileChangeBodyProps {
	readonly change: ConversationFileChange;
	readonly row: ConversationRow;
	/** The part of the row under which all of the change's lines show. */
	readonly part: string;
}

/** One change to a file in a row, which keeps whether all of a long change's lines show. */
export function FileChangeBody({ change, part, row }: FileChangeBodyProps): ReactNode {
	const { togglePart } = useConversationView();
	const showAll = useMemoizedFn((all: boolean) => togglePart(row, part, all));
	return <ChangeDiff all={row.parts.has(part)} change={change} onShowAll={showAll} />;
}
