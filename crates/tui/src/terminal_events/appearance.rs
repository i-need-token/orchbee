//! Pure dynamic-color reply values and their RGB grammar; `osc` frames the reply.

/// Which dynamic color a terminal returned for one OSC query.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ColorTarget {
    Foreground,
    Background,
    Cursor,
    Palette(u8),
}

/// One complete OSC color reply. `None` means the response was malformed or over-bound.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ColorReply {
    pub target: ColorTarget,
    pub rgb: Option<[u8; 3]>,
}

/// Parses the bounded RGB forms reported for xterm dynamic colors.
pub(crate) fn parse_rgb(specification: &[u8]) -> Option<[u8; 3]> {
    if let Some(hex) = specification.strip_prefix(b"#") {
        if hex.len() != 6 {
            return None;
        }
        let mut rgb = [0; 3];
        for (component, bytes) in rgb.iter_mut().zip(hex.chunks_exact(2)) {
            *component = u8::from_str_radix(std::str::from_utf8(bytes).ok()?, 16).ok()?;
        }
        return Some(rgb);
    }
    let components = specification
        .strip_prefix(b"rgb:")?
        .split(|byte| *byte == b'/')
        .collect::<Vec<_>>();
    if components.len() != 3 {
        return None;
    }
    let mut rgb = [0; 3];
    for (component, bytes) in rgb.iter_mut().zip(components) {
        if bytes.is_empty() || bytes.len() > 4 || !bytes.iter().all(u8::is_ascii_hexdigit) {
            return None;
        }
        let digits = u16::from_str_radix(std::str::from_utf8(bytes).ok()?, 16).ok()?;
        let maximum = (1_u32 << (bytes.len() * 4)) - 1;
        *component = u8::try_from((u32::from(digits) * 255 + maximum / 2) / maximum).ok()?;
    }
    Some(rgb)
}

#[cfg(test)]
mod tests;
