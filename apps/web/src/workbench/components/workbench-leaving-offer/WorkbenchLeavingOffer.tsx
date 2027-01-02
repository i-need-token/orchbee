import type { ReactNode } from 'react';

import { WorkbenchStatusOffer } from '../workbench-status-offer/WorkbenchStatusOffer';
import { useLeavingNotice } from './hooks/useLeavingNotice';

interface WorkbenchLeavingOfferProps<Answer extends string> {
	/** Each answer and its button label, in order. */
	readonly answers: readonly (readonly [answer: Answer, label: string])[];
	readonly message: string;
	readonly onAnswer: (answer: Answer) => void;
	/** Nobody answered in the time it stands. */
	readonly onEnd: () => void;
}

/**
 * An offer that nobody has to answer: it leaves by itself after a while in front of the person,
 * though not from under their pointer.
 */
export function WorkbenchLeavingOffer<Answer extends string>({
	answers,
	message,
	onAnswer,
	onEnd,
}: WorkbenchLeavingOfferProps<Answer>): ReactNode {
	const { onBlur, onFocus, onPointerEnter, onPointerLeave } = useLeavingNotice(onEnd);
	return (
		<div
			onBlur={onBlur}
			onFocus={onFocus}
			onPointerEnter={onPointerEnter}
			onPointerLeave={onPointerLeave}
		>
			<WorkbenchStatusOffer answers={answers} message={message} onAnswer={onAnswer} />
		</div>
	);
}
