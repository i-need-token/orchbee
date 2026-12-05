import type { MessageDescriptor } from '@orchbee/i18n';

/** What a setting is set to, in words: a message, or text such as a font's own name. */
type WorkbenchSearchSettingValue =
	| {
			readonly message: MessageDescriptor;
			readonly values?: Readonly<Record<string, string>> | undefined;
	  }
	| { readonly text: string };

/**
 * A setting the Settings window shows now, which Search lists under its category with what it is
 * set to, and opens Settings at. The application composition reads them from Settings.
 */
export interface WorkbenchSearchSetting {
	/** Messages of words parted by commas that also find it, in either language; never shown. */
	readonly aliases: readonly MessageDescriptor[];
	readonly category: {
		readonly id: string;
		readonly label: MessageDescriptor;
		/** The category's place in the Settings window's navigation. */
		readonly order: number;
	};
	/** The row's id, which Open Setting names. */
	readonly id: string;
	readonly label: MessageDescriptor;
	/** What it is set to; null for a row that shows no value. */
	readonly value: WorkbenchSearchSettingValue | null;
}
