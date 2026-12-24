import type { BackgroundTask } from '../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../agent-conversation-policy';
import { firstLine } from './conversation-format';

/** What names something in the background, in the words of the step that started it. */
export function backgroundName({ description, title }: BackgroundTask): string {
	return withoutDirectionControls(firstLine(description ?? title));
}
