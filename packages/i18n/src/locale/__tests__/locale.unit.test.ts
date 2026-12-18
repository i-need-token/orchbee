import { describe, expect, it } from 'vitest';

import {
	DEFAULT_ORCHBEE_LOCALE,
	getOrchbeeTextDirection,
	ORCHBEE_LOCALES,
	resolveOrchbeeLocale,
} from '../locale';

describe('resolveOrchbeeLocale', () => {
	it('resolves exact locales and supported language variants', () => {
		expect(resolveOrchbeeLocale(['en-US'])).toBe('en-US');
		expect(resolveOrchbeeLocale(['en-GB'])).toBe('en-US');
		expect(resolveOrchbeeLocale(['zh'])).toBe('zh-CN');
		expect(resolveOrchbeeLocale(['zh-Hans-SG'])).toBe('zh-CN');
		expect(resolveOrchbeeLocale(['ja'])).toBe('ja-JP');
		expect(resolveOrchbeeLocale(['ko-KR'])).toBe('ko-KR');
		expect(resolveOrchbeeLocale(['de-AT'])).toBe('de-DE');
		expect(resolveOrchbeeLocale(['es-MX'])).toBe('es-ES');
		expect(resolveOrchbeeLocale(['fr-CA'])).toBe('fr-FR');
	});

	it('keeps Brazilian and European Portuguese apart', () => {
		expect(resolveOrchbeeLocale(['pt'])).toBe('pt-BR');
		expect(resolveOrchbeeLocale(['pt-BR'])).toBe('pt-BR');
		expect(resolveOrchbeeLocale(['pt-PT'])).toBe('pt-PT');
		expect(resolveOrchbeeLocale(['pt-AO'])).toBe('pt-PT');
	});

	it('continues through ordered preferences until it finds a supported locale', () => {
		expect(resolveOrchbeeLocale(['it-IT', 'zh-CN', 'en-US'])).toBe('zh-CN');
	});

	it('maps Traditional Chinese to Traditional Chinese, never to Simplified Chinese', () => {
		expect(resolveOrchbeeLocale(['zh-Hant'])).toBe('zh-TW');
		expect(resolveOrchbeeLocale(['zh-TW'])).toBe('zh-TW');
		expect(resolveOrchbeeLocale(['zh-HK'])).toBe('zh-TW');
		expect(resolveOrchbeeLocale(['zh-Hant-CN'])).toBe('zh-TW');
	});

	it('falls back for invalid, unsupported, and missing preferences', () => {
		expect(resolveOrchbeeLocale(['not_a_locale'])).toBe(DEFAULT_ORCHBEE_LOCALE);
		expect(resolveOrchbeeLocale(['it-IT'])).toBe(DEFAULT_ORCHBEE_LOCALE);
		expect(resolveOrchbeeLocale([])).toBe(DEFAULT_ORCHBEE_LOCALE);
	});
});

describe('getOrchbeeTextDirection', () => {
	it('defines a direction for every shipped locale', () => {
		for (const locale of ORCHBEE_LOCALES) {
			expect(getOrchbeeTextDirection(locale)).toBe('ltr');
		}
	});
});
