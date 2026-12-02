import { cFamilyGrammar } from './cFamilyGrammar';

const VECTORS = 'char uchar short ushort int uint long ulong longlong ulonglong float double'.split(
	' ',
);

/** C++ with what CUDA adds to it. */
export const CUDA_CPP_GRAMMAR = cFamilyGrammar({
	keywords: [
		...(
			'__asm__ __constant__ __device__ __forceinline__ __global__ __host__ __launch_bounds__ ' +
			'__managed__ __noinline__ __restrict__ __shared__ alignas alignof and and_eq asm auto ' +
			'bitand bitor blockDim blockIdx bool break case catch char char16_t char32_t char8_t ' +
			'class co_await co_return co_yield compl concept const const_cast consteval constexpr ' +
			'constinit continue decltype default defined delete dim3 do double dynamic_cast else ' +
			'enum explicit export extern false final float for friend goto gridDim if inline int ' +
			'int16_t int32_t int64_t int8_t long module mutable namespace new noexcept not not_eq ' +
			'nullptr operator or or_eq override private protected ptrdiff_t public register ' +
			'reinterpret_cast requires restrict return short signed size_t sizeof ssize_t static ' +
			'static_assert static_cast struct switch template this thread_local threadIdx throw ' +
			'true try typedef typeid typename uint16_t uint32_t uint64_t uint8_t uintptr_t union ' +
			'unsigned using virtual void volatile warpSize wchar_t while xor xor_eq __DATE__ ' +
			'__FILE__ __LINE__ __TIME__ __func__'
		).split(' '),
		...VECTORS.flatMap((scalar) => ['1', '2', '3', '4'].map((size) => `${scalar}${size}`)),
	],
	rules: [
		[
			/(class|enum(?:[^\S\n]+(?:class|struct))?|namespace|struct|union)([^\S\n]+)([A-Z_a-z]\w*)/u,
			['keyword', '', 'type'],
		],
		[/[A-Z_a-z]\w*(?=::)/u, 'type'],
	],
});
