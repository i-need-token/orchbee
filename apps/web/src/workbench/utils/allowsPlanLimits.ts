import { readSetting, type UserSettingsControl } from '../../user-settings';

/**
 * Whether the person lets happen what the switch `key` stands for. Until their settings were read
 * nothing does, so what they turned off never shows for a moment.
 */
export function allowsPlanLimits(
	settings: UserSettingsControl | undefined,
	key: 'agents.plan_limits' | 'agents.plan_limits_auto_refresh',
): boolean {
	if (settings === undefined) return true;
	const { failure, snapshot } = settings.getSnapshot();
	return (snapshot !== null || failure !== null) && readSetting(snapshot, key);
}
