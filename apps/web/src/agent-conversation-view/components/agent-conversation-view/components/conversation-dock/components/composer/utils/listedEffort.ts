import type {
	ConversationControlList,
	ConversationControlOption,
} from '../../../../../../../../agent-conversation-model';

/** The effort `id` in the Agent's own list of its models; undefined where the list tells no such one. */
export function listedEffort(
	{ efforts }: ConversationControlList,
	id: string,
): ConversationControlOption | undefined {
	if (efforts === null || efforts === 'unread') return undefined;
	return efforts.options.find((effort) => effort.id === id);
}
