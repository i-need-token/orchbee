//! Checks on staged layers for the tests of hosts that read and stage them.

use super::Layer;

/// Asserts that `layer` holds the pixels of `expected`, and when `shared` the same decoded buffer:
/// a layer staged from a cached resource keeps that resource's allocation.
pub fn assert_same_pixels(layer: &Layer, expected: &Layer, shared: bool) {
    assert_eq!(layer.pixels.as_slice(), expected.pixels.as_slice());
    if shared {
        assert_eq!(layer.pixels.as_ptr(), expected.pixels.as_ptr());
    }
}
