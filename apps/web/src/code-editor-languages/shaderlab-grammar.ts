import type { languages } from 'monaco-editor/editor/editor.api';

/** Unity's shaders, whose blocks of code are HLSL's. */
export const SHADERLAB_GRAMMAR: languages.IMonarchLanguage = {
	defaultToken: '',
	ignoreCase: true,
	includeLF: true,
	properties: (
		'alphatest ambient any bind bindchannels blend blendop color colormask colormaterial ' +
		'combine comp compback compfront constantcolor cube cull customeditor density dependency ' +
		'diffuse emission fail fallback float fog grabpass int lighting lod material matrix mode ' +
		'name offset range readmask ref separatespecular settexture shininess specular stencil ' +
		'tags usepass vector writemask zfail ztest zwrite alphatomask 2d 3d'
	).split(' '),
	start: 'root',
	tokenizer: {
		code: [[/\bEND(?:CG|GLSL|HLSL)\b/u, { next: '@pop', nextEmbedded: '@pop', token: 'keyword' }]],
		root: [
			[/\/\/.*/u, 'comment'],
			[/\/\*/u, { next: '@comment', token: 'comment' }],
			[
				/(?:CG|GLSL|HLSL)(?:PROGRAM|INCLUDE)\b/u,
				{ next: '@code', nextEmbedded: 'hlsl', token: 'keyword' },
			],
			[/(?:category|pass|properties|shader|subshader)\b/u, 'keyword'],
			[/"[^"\n]*"?/u, 'string'],
			[/(\[)([A-Z_]\w*)(\])(?!\s*[A-Z_]\w*\s*\(")/u, ['', 'variable', '']],
			[/(\[)([A-Z]+)/u, ['', 'type']],
			[/[A-Z_]\w*(?=\s*\()/u, { cases: { '@properties': 'type', '@default': 'variable' } }],
			[/(?:2d|3d)\b/u, 'type'],
			[/\d+(?:\.\d*)?/u, 'number'],
			[/[A-Z_]\w*/u, { cases: { '@properties': 'type', '@values': 'string', '@default': '' } }],
			[/\s+|./u, ''],
		],
		comment: [
			[/[^*]+/u, 'comment'],
			[/\*\//u, { next: '@pop', token: 'comment' }],
			[/\*/u, 'comment'],
		],
	},
	unicode: true,
	values: (
		'add alpha always ambientanddiffuse back constant decrsat decrwrap double dstalpha ' +
		'dstcolor equal exp exp2 front gequal global greater incrsat incrwrap invert keep lequal ' +
		'lerp less linear max min never normal notequal off on one oneminusdstalpha ' +
		'oneminusdstcolor oneminussrcalpha oneminussrccolor previous primary quad replace revsub ' +
		'srcalpha srccolor sub tangent texcoord0 texcoord1 texture vertex zero'
	).split(' '),
};
