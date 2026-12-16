import { agentConversationPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { ScenarioCapabilities } from '../../../../preview-scenario';
import type { PreviewScenarios } from '../../../../PreviewScenarios';
import { PREVIEW_SCENARIOS, SCENARIO_AREAS } from '../../../../scenario-registry';
import { SegmentedChoice } from '../segmented-choice/SegmentedChoice';
import styles from './ScenarioPanel.module.css';

interface ScenarioPanelProps {
	readonly scenarios: PreviewScenarios;
}

/**
 * The hand-written conversations by group, each of which shows in place of the record when chosen,
 * and starts afresh when chosen again; above them, what to take away from their Agent.
 */
export function ScenarioPanel({ scenarios }: ScenarioPanelProps): ReactNode {
	const intl = useOrchbeeIntl();
	const state = useSyncExternalStore(scenarios.subscribe, scenarios.state);
	const capabilities = useSyncExternalStore(scenarios.subscribe, scenarios.capabilities);
	const chosen = state.kind === 'shown' ? state.scenario.id : null;
	const messages = agentConversationPreviewMessages;
	const title = intl.formatMessage(messages.scenarioList);
	return (
		<section aria-label={title} className={styles['root']}>
			<h2 className={styles['title']}>{title}</h2>
			<SegmentedChoice<ScenarioCapabilities>
				label={intl.formatMessage(messages.capabilities)}
				options={[
					{ label: intl.formatMessage(messages.capabilitiesScenario), value: 'scenario' },
					{ label: intl.formatMessage(messages.capabilitiesNoModelList), value: 'no-model-list' },
					{ label: intl.formatMessage(messages.capabilitiesNoStop), value: 'no-stop' },
					{ label: intl.formatMessage(messages.capabilitiesNoQueue), value: 'no-queue' },
				]}
				value={capabilities}
				onChange={(next) => scenarios.limit(next)}
			/>
			{SCENARIO_AREAS.map(({ area, title: areaTitle }) => {
				const members = PREVIEW_SCENARIOS.filter((scenario) => scenario.area === area);
				if (members.length === 0) return null;
				const heading = intl.formatMessage(areaTitle);
				return (
					<div key={area} aria-label={heading} className={styles['area']} role='group'>
						<h3 className={styles['heading']}>{heading}</h3>
						{members.map((scenario) => (
							<button
								key={scenario.id}
								aria-pressed={scenario.id === chosen}
								className={styles['item']}
								type='button'
								onClick={() => scenarios.choose(scenario)}
							>
								{intl.formatMessage(scenario.title)}
							</button>
						))}
					</div>
				);
			})}
		</section>
	);
}
