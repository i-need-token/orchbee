export {};

declare module 'react' {
	interface CSSProperties {
		'--ob-comp-color-picker-area'?: string | undefined;
		'--ob-comp-color-picker-color'?: string | undefined;
		'--ob-comp-color-picker-hue'?: string | undefined;
		'--ob-comp-color-picker-hues'?: string | undefined;
		'--ob-comp-color-picker-saturation'?: string | undefined;
		'--ob-comp-color-picker-value'?: string | undefined;
	}
}
