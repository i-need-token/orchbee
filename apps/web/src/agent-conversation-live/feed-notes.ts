import type { AgentScreenRow, ConversationRequestRecord } from '../agent-conversation-model';
import type { PlansDecided } from './LivePlans';
import type { RequestNotes } from './LiveRequests';
import type { LiveSettingsLines } from './LiveSettingsLines';
import type { SideQuestionNotes } from './LiveSideQuestions';
import type { Outgoing } from './outgoing-messages';
import type { SubagentStatesByStep } from './SubagentStates';

/**
 * A line the conversation leaves of what the person dealt with on the Agent's screen, which the
 * Agent's record keeps nothing of, where it stood then.
 */
export interface LeftLine {
	/** Whether it is about the item it stands after. */
	readonly about: boolean;
	/** The turn it stands in, after the item it was about or that was last then; at its start for null. */
	readonly afterItem: string | null;
	readonly record: ConversationRequestRecord;
	readonly turn: string;
}

/**
 * What the feed of a conversation knows that neither its Agent's record nor the Agent's screen tells
 * the next one, which starts with it where the conversation shows again.
 */
export interface FeedNotes {
	/** The background tasks that are over whatever the record says, by their ids, with when each started. */
	readonly endedTasks: ReadonlyMap<string, number | null>;
	readonly lines: readonly LeftLine[];
	/** What was sent and the Agent took, of which its record held no copy yet. */
	readonly messages: readonly Outgoing[];
	readonly plans: PlansDecided;
	readonly requests: RequestNotes | null;
	readonly settingsLines: LiveSettingsLines;
	readonly sideQuestions: SideQuestionNotes | null;
	/** The rows of the status line, as the Agent's screen drew it last; null for none. */
	readonly statusLine: readonly AgentScreenRow[] | null;
	readonly subagents: SubagentStatesByStep;
}
