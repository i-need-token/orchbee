import type { ActionRuntime, UnboundActionInvocation } from '@orchbee/actions';
import type { IntlShape } from '@orchbee/i18n';

import { searchNames } from '../../../../search-match';
import { WORKBENCH_ACTION_IDS } from '../../../actions/workbench-action-ids';
import type { WorkbenchSearchSetting } from '../../../types/workbench-search-settings';
import type { WorkbenchSearchResult } from './workbench-search-result';

interface ProjectWorkbenchSearchSettingsOptions {
	readonly intl: IntlShape;
	/** Open Setting, unbound until Search binds it to each setting; null where the host lacks it. */
	readonly openSetting: UnboundActionInvocation | null;
	readonly runtime: Pick<ActionRuntime, 'prepareInvocation'>;
	readonly settings: readonly WorkbenchSearchSetting[];
}

/**
 * The settings the Settings window shows as results, in its order: each named in both languages and
 * found by its aliases in both, its category after its name and what it is set to at its end, bound
 * to Open Setting at its row. Without Open Setting none is listed, since none could open.
 */
export function projectWorkbenchSearchSettings({
	intl,
	openSetting,
	runtime,
	settings,
}: ProjectWorkbenchSearchSettingsOptions): readonly WorkbenchSearchResult[] {
	if (openSetting === null) return [];
	return settings.flatMap((setting, order): WorkbenchSearchResult[] => {
		const prepared = runtime.prepareInvocation(openSetting, { settingId: setting.id });
		if (prepared === null) return [];
		const names = searchNames(intl, setting.label, ...setting.aliases);
		const category = intl.formatMessage(setting.category.label);
		const { value } = setting;
		let end: WorkbenchSearchResult['end'];
		if (value !== null) {
			const text = 'text' in value ? value.text : intl.formatMessage(value.message, value.values);
			end = { text, tone: 'secondary' };
		}
		return [
			{
				actionId: WORKBENCH_ACTION_IDS.openSetting,
				aliases: names.aliases,
				...(names.alternateName === names.name ? {} : { alternateLabel: names.alternateName }),
				availability: prepared.availability,
				description: category,
				end,
				groupId: setting.category.id,
				groupLabel: category,
				groupOrder: setting.category.order,
				icon: { kind: 'product', name: 'settings' },
				id: `setting:${setting.id}`,
				invocation: { kind: 'ready', prepared: prepared.invocation },
				kind: 'settings',
				label: names.name,
				order,
				providerId: 'settings',
			},
		];
	});
}
