import type { ProductIconName } from '@orchbee/ui/components';

import type { ConversationControl } from '../../../../../../../../../../agent-conversation-model';
import type { ConversationActionResult } from '../../../../../../../../../agent-conversation-view-ports';

/** A control as its button shows it. */
export interface ShownControl {
	readonly control: ConversationControl;
	/** What the control is, as "Mode". */
	readonly group: string;
	/** Its value, the group where the Agent has not told one, or that it is switching. */
	readonly label: string;
	/** The label where the bar is narrow: a model's without the effort that its name ends with. */
	readonly brief: string;
	/** Whether the value lets the Agent act without asking. */
	readonly danger: boolean;
	/** Whether the value goes without saying on the button, as the effort a model has by itself. */
	readonly plain: boolean;
	readonly icon: ProductIconName | null;
	/** The value the person chose that the Agent has not answered for. */
	readonly choosing: string | null;
}

/** What a control's menu does with the Agent's own list of its values, which opens and closes with it. */
export interface ControlListActions {
	readonly open: (control: ConversationControl) => Promise<ConversationActionResult>;
	readonly close: (control: ConversationControl) => void;
}
