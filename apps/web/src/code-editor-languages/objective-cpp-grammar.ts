import { cFamilyGrammar } from './cFamilyGrammar';

/** C++ with what Objective-C adds to it. */
export const OBJECTIVE_CPP_GRAMMAR = cFamilyGrammar({
	keywords: (
		'BOOL Class FALSE IBAction IBOutlet IMP NO NULL Nil SEL TRUE YES __block __bridge ' +
		'__strong __unsafe_unretained __weak _cmd alignas alignof and and_eq asm auto bitand ' +
		'bitor bool break case catch char char16_t char32_t char8_t class compl const const_cast ' +
		'constexpr continue decltype default defined delete do double dynamic_cast else enum ' +
		'explicit export extern false final float for friend goto id if in inline instancetype ' +
		'int int16_t int32_t int64_t int8_t long mutable namespace new nil noexcept nonnull not ' +
		'not_eq nullable nullptr operator or or_eq override private protected public register ' +
		'reinterpret_cast restrict return self short signed size_t sizeof static static_assert ' +
		'static_cast struct super switch template this thread_local throw true try typedef ' +
		'typeid typename uint16_t uint32_t uint64_t uint8_t union unsigned using virtual void ' +
		'volatile wchar_t while xor xor_eq'
	).split(' '),
	rules: [
		[/@"/u, { next: '@string', token: 'string' }],
		[
			/(@(?:class|implementation|interface|protocol))([^\S\n]+)([A-Z_a-z]\w*)/u,
			['keyword', '', 'type'],
		],
		[/@[A-Z_a-z]\w*/u, 'keyword'],
		[
			/(class|enum(?:[^\S\n]+(?:class|struct))?|namespace|struct|union)([^\S\n]+)([A-Z_a-z]\w*)/u,
			['keyword', '', 'type'],
		],
		[/[A-Z_a-z]\w*(?=::)/u, 'type'],
		// The names of Cocoa's classes are followed by a name, a star or the end of what they type.
		[/NS[A-Z]\w*(?=[^\S\n]*[*>)]|[^\S\n]+[\w(])/u, 'type'],
		[/^[-+][^\S\n]*(?=\()/u, { next: '@method', token: '' }],
	],
	states: {
		// A method's declaration, in which the types of its parameters come before their names.
		method: [
			[/[;{]/u, { next: '@pop', token: '' }],
			[/:[^\S\n]*\(/u, { next: '@parameter', token: '' }],
			{ include: '@tokens' },
			[/\n/u, ''],
		],
		parameter: [
			[/(\)[^\S\n]*)([A-Z_a-z]\w*)/u, ['', { next: '@pop', token: 'variable' }]],
			[/\)/u, { next: '@pop', token: '' }],
			[/(?=[;{])/u, { next: '@pop', token: '' }],
			{ include: '@tokens' },
			[/\n/u, ''],
		],
	},
});
