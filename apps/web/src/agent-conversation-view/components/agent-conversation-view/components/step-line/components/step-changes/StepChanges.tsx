import { useMemo, type ReactNode } from 'react';

import { changedFiles, type StepRow } from '../../../../../../../agent-conversation-policy';
import type { ShownChangesCard } from '../../../../../../ShownChanges';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { ChangesCard } from '../../../changes-card/ChangesCard';

interface StepChangesProps {
	readonly card: ShownChangesCard;
	readonly row: StepRow;
}

/** The card of what a step changed, at its line: that step's changes alone, not all of its turn's. */
export function StepChanges({ card, row }: StepChangesProps): ReactNode {
	const { workspace } = useConversationView();
	const { step } = row;
	const { files } = useMemo(() => changedFiles([step], workspace), [step, workspace]);
	return <ChangesCard card={card} files={files} row={row} />;
}
