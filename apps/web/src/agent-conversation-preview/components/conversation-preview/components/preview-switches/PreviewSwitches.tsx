import {
	agentConversationPreviewMessages,
	terminalSettingsMessages,
	useOrchbeeIntl,
	type OrchbeeLocale,
} from '@orchbee/i18n';
import { Switch } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { PreviewSettings, PreviewTheme, PreviewWidth } from '../../../../PreviewSettings';
import { SegmentedChoice } from '../segmented-choice/SegmentedChoice';
import styles from './PreviewSwitches.module.css';

interface PreviewSwitchesProps {
	readonly settings: PreviewSettings;
}

const WIDTHS: readonly PreviewWidth[] = [320, 480, 760, 'full'];

/**
 * The theme, language and width the conversation shows in, whether internal steps show, whether it
 * shows as on a touch screen, and whether the conversation is hidden.
 */
export function PreviewSwitches({ settings }: PreviewSwitchesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const state = useSyncExternalStore(settings.subscribe, settings.state);
	const messages = agentConversationPreviewMessages;
	return (
		<section className={styles['root']}>
			<SegmentedChoice<PreviewTheme>
				label={intl.formatMessage(messages.theme)}
				options={[
					{ label: intl.formatMessage(messages.themeLight), value: 'light' },
					{ label: intl.formatMessage(messages.themeDark), value: 'dark' },
				]}
				value={state.theme}
				onChange={(theme) => settings.change({ theme })}
			/>
			<SegmentedChoice<OrchbeeLocale>
				label={intl.formatMessage(messages.language)}
				options={[
					{
						label: intl.formatMessage(terminalSettingsMessages.languageSimplifiedChinese),
						value: 'zh-CN',
					},
					{ label: intl.formatMessage(terminalSettingsMessages.languageEnglish), value: 'en-US' },
				]}
				value={state.locale}
				onChange={(locale) => settings.change({ locale })}
			/>
			<SegmentedChoice<PreviewWidth>
				label={intl.formatMessage(messages.width)}
				options={WIDTHS.map((width) => ({
					label:
						width === 'full'
							? intl.formatMessage(messages.widthFull)
							: intl.formatMessage(messages.widthPixels, { width }),
					value: width,
				}))}
				value={state.width}
				onChange={(width) => settings.change({ width })}
			/>
			<label className={styles['switch']}>
				<Switch
					checked={state.internalSteps}
					size='sm'
					onCheckedChange={(internalSteps) => settings.change({ internalSteps })}
				/>
				{intl.formatMessage(messages.internalSteps)}
			</label>
			<label className={styles['switch']}>
				<Switch
					checked={state.touch}
					size='sm'
					onCheckedChange={(touch) => settings.change({ touch })}
				/>
				{intl.formatMessage(messages.touch)}
			</label>
			<label className={styles['switch']}>
				<Switch
					checked={state.hidden}
					size='sm'
					onCheckedChange={(hidden) => settings.change({ hidden })}
				/>
				{intl.formatMessage(messages.hidden)}
			</label>
		</section>
	);
}
