import type { ConversationControl } from '../../../../../../../../../../agent-conversation-model';
import { modelAlone } from '../../../../../../../utils/control-names';
import { listedEffort } from '../../../utils/listedEffort';

/**
 * What a model's button shows while the Agent changes to the option `chosen` of its list, named as the
 * Agent's screen will: the model chosen, or the model it has with the effort chosen. Null for any other
 * control, whose button says that it is switching, as a mode is one only once the Agent works in it.
 */
export function choosingValue(control: ConversationControl, chosen: string): string | null {
	const { category, current, list } = control;
	if (category !== 'model' || list === null || list === 'closed') return null;
	const model = list.options.find(({ id }) => id === chosen);
	if (model !== undefined) return model.original;
	const effort = listedEffort(list, chosen);
	if (effort === undefined || current.kind !== 'other' || current.name === null) return null;
	return `${modelAlone(current.name)} · ${effort.original}`;
}
