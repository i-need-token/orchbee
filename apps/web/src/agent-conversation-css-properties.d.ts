export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-agent-conversation-${string}`]: string | number | undefined;
	}
}
