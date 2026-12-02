import { cFamilyGrammar } from './cFamilyGrammar';

const SCALARS = ['bool', 'double', 'fixed', 'float', 'half', 'int', 'min10float', 'min12int'];
const SIZES = [
	'',
	'1',
	'2',
	'3',
	'4',
	...['1', '2', '3', '4'].flatMap((rows) =>
		['1', '2', '3', '4'].map((columns) => `${rows}x${columns}`),
	),
];

/** The shading language of Direct3D. */
export const HLSL_GRAMMAR = cFamilyGrammar({
	keywords: [
		...(
			'FALSE NULL TRUE Technique break case cbuffer centroid class column_major compile const ' +
			'continue default discard do dword else export extern false for globallycoherent ' +
			'groupshared if in inline inout interface line lineadj linear matrix namespace ' +
			'nointerpolation noperspective out packoffset pass point precise register return ' +
			'row_major sample shared snorm static struct switch tbuffer technique technique10 ' +
			'technique11 triangle triangleadj true typedef uniform unorm unsigned vector void ' +
			'volatile while'
		).split(' '),
		...[...SCALARS, 'min16float', 'min16int', 'min16uint', 'uint'].flatMap((scalar) =>
			SIZES.map((size) => `${scalar}${size}`),
		),
	],
	rules: [
		// What a value means to the pipeline follows its colon.
		[
			/(:[^\S\n]*)((?:BINORMAL|BLENDINDICES|BLENDWEIGHT|COLOR|DEPTH|FOG|NORMAL|POSITIONT?|PSIZE|SV_[A-Za-z]+|TANGENT|TESSFACTOR|TEXCOORD|VFACE|VPOS)\d*)(?!\w)/u,
			['', 'variable'],
		],
	],
	types: (
		'AppendStructuredBuffer BlendState Buffer ByteAddressBuffer ConstantBuffer ' +
		'ConsumeStructuredBuffer DepthStencilState Input InputPatch LineStream OutputPatch ' +
		'PointStream RWBuffer RWByteAddressBuffer RWStructuredBuffer RWTexture1D ' +
		'RWTexture1DArray RWTexture2D RWTexture2DArray RWTexture3D RasterizerOrderedBuffer ' +
		'RasterizerOrderedByteAddressBuffer RasterizerOrderedStructuredBuffer ' +
		'RasterizerOrderedTexture1D RasterizerOrderedTexture1DArray RasterizerOrderedTexture2D ' +
		'RasterizerOrderedTexture2DArray RasterizerOrderedTexture3D RasterizerState ' +
		'SamplerComparisonState SamplerState StructuredBuffer SurfaceOutput ' +
		'SurfaceOutputStandard SurfaceOutputStandardSpecular Texture1D Texture1DArray Texture2D ' +
		'Texture2DArray Texture2DMS Texture2DMSArray Texture3D TextureCube TextureCubeArray ' +
		'TriangleStream appdata_base appdata_full appdata_img appdata_tan sampler sampler1D ' +
		'sampler2D sampler3D samplerCUBE sampler_state string texture2D textureCUBE'
	).split(' '),
});
