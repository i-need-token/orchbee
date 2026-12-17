//! What a web page's address must name beyond its grammar for a page to load it.
use orchbee_workbench_protocol::WebContentUrl;

/// Whether `url` names a host a page can load. The protocol admits only an `http` or `https`
/// address whose authority follows at once; after any user information, its host must be a name of
/// letters, digits, hyphens, dots and underscores or a bracketed IPv6 address, and a port, when it
/// names one, at most 65535. Browsers end the authority at a backslash as at a slash.
pub(super) fn names_host(url: &WebContentUrl) -> bool {
    let rest = url.as_str().split_once("://").map_or("", |(_, rest)| rest);
    let authority = rest.split(['/', '\\', '?', '#']).next().unwrap_or_default();
    let place = authority
        .rsplit_once('@')
        .map_or(authority, |(_, place)| place);
    let (host, port) = if let Some(literal) = place.strip_prefix('[') {
        let Some((address, after)) = literal.split_once(']') else {
            return false;
        };
        let port = match after.strip_prefix(':') {
            Some(port) => Some(port),
            None if after.is_empty() => None,
            None => return false,
        };
        if !address
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() || matches!(byte, b':' | b'.'))
        {
            return false;
        }
        (address, port)
    } else {
        let (host, port) = place
            .split_once(':')
            .map_or((place, None), |(host, port)| (host, Some(port)));
        if !host
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_'))
        {
            return false;
        }
        (host, port)
    };
    !host.is_empty()
        && port.is_none_or(|port| {
            port.is_empty()
                || (port.len() <= 5
                    && port.bytes().all(|byte| byte.is_ascii_digit())
                    && port.parse::<u32>().is_ok_and(|port| port <= 65_535))
        })
}
