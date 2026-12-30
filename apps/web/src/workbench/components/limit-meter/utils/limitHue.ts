import { agentHue } from '../../workbench-usage-page/model/usage-colors';

/** The color of an Agent's gauges, which is that of its part in the usage page. */
export function limitHue(agent: string): string {
	return `var(--ob-comp-usage-hue-${agentHue(agent)})`;
}
