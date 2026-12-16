import { approvalScenarios } from './approval-scenarios';
import { planScenarios } from './plan-scenarios';
import type { PreviewScenario } from './preview-scenario';
import { questionScenarios } from './question-scenarios';

/** Scenarios of what the Agent asks of the person: approvals, questions, plans to review and plan progress. */
export const requestScenarios: readonly PreviewScenario[] = [
	...approvalScenarios,
	...questionScenarios,
	...planScenarios,
];
