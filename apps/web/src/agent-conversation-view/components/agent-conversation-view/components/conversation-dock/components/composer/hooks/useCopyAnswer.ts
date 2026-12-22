import { useMemoizedFn } from '@orchbee/foundation/react';

import { lastAnswer } from '../../../../../../../../agent-conversation-policy';
import type { ComposerHost } from '../../../types/dock-parts';

/** What became of copying the Agent's last answer: there may be none yet. */
export type CopiedAnswer = 'copied' | 'failed' | 'none';

/** Copies the Agent's last answer as it wrote it, reading what of it the conversation does not hold. */
export function useCopyAnswer({
	conversation,
	ports,
}: Pick<ComposerHost, 'conversation' | 'ports'>): () => Promise<CopiedAnswer> {
	return useMemoizedFn(async () => {
		const answer = lastAnswer(conversation());
		if (answer.length === 0) return 'none';
		try {
			const texts = await Promise.all(
				answer.map(async ({ text }) => {
					if (text.kind === 'inline') return text.text;
					const read = await ports.readContent(text.reference);
					return read.kind === 'read' ? read.text : null;
				}),
			);
			if (texts.includes(null)) return 'failed';
			await navigator.clipboard.writeText(texts.join('\n\n'));
			return 'copied';
		} catch {
			return 'failed';
		}
	});
}
