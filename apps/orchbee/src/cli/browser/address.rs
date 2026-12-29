//! The address `browser open` loads, read from what the Agent typed as a page's address field
//! reads it: a port alone opens `localhost` on it, an `http`, `https` or `file` address opens as
//! written, an absolute path opens that file of the Session's machine, and a bare host gets `http`
//! where a development server would answer on it and `https` otherwise. The result is the address
//! in the form a browser serializes it, which the Server loads as given; anything else opens
//! nothing.

use orchbee_workbench_protocol::{
    MAXIMUM_WEB_CONTENT_URL_BYTES, WebContentAddress, WebContentFileUrl, WebContentUrl,
};

/// The page address `text` opens, or `None` for text that names none: blank text, text with spaces
/// that is no file, another scheme, an address without a host a page can load, or a file of a
/// computer it names.
pub(super) fn complete(text: &str) -> Option<WebContentAddress> {
    let trimmed = text.trim();
    if let Some(file) = File::written(trimmed) {
        return file.address().map(WebContentAddress::File);
    }
    if trimmed.is_empty() || trimmed.chars().any(char::is_whitespace) {
        return None;
    }
    if (1..=5).contains(&trimmed.len()) && trimmed.bytes().all(|byte| byte.is_ascii_digit()) {
        let port = trimmed.parse::<u16>().ok().filter(|port| *port != 0)?;
        return opened(&format!("http://localhost:{port}/"));
    }
    if let Some(scheme) = written_scheme(trimmed) {
        return (scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https"))
            .then(|| opened(trimmed))
            .flatten();
    }
    let host = Authority::parse(trimmed)?.host;
    let scheme = if speaks_plain_http(&host) {
        "http"
    } else {
        "https"
    };
    opened(&format!("{scheme}://{trimmed}"))
}

/// A file as somebody wrote it down.
enum File<'a> {
    /// What follows `file:` in an address.
    Address(&'a str),
    /// An absolute path, whose every character stands for itself: `/home/me/index.html`, or
    /// `C:\site\index.html` with either slash.
    Path(&'a str),
}

impl<'a> File<'a> {
    /// The file `text` names, where it names one. Windows copies a path between double quotes.
    fn written(text: &'a str) -> Option<Self> {
        if let Some((scheme, rest)) = text.split_once(':')
            && scheme.eq_ignore_ascii_case("file")
            && rest.starts_with(['/', '\\'])
        {
            return Some(Self::Address(rest));
        }
        let path = text
            .strip_prefix('"')
            .and_then(|quoted| quoted.strip_suffix('"'))
            .unwrap_or(text);
        (path.starts_with('/') || begins_with_drive(path)).then_some(Self::Path(path))
    }

    /// Its address as a browser serializes it; none where it names a computer, or holds what the
    /// path of an address cannot.
    fn address(self) -> Option<WebContentFileUrl> {
        let (path, tail) = match self {
            Self::Address(rest) => {
                let (place, tail) = rest.split_at(rest.find(['?', '#']).unwrap_or(rest.len()));
                let place = place.replace('\\', "/");
                let path = match place.strip_prefix("//") {
                    Some(named) => {
                        let (host, path) = named.split_at(named.find('/')?);
                        (host.is_empty() || host.eq_ignore_ascii_case("localhost"))
                            .then_some(path)?
                    }
                    None => place.as_str(),
                };
                (with_escapes(path), query_and_fragment(tail))
            }
            Self::Path(path) if begins_with_drive(path) => (
                format!("/{}", encoded(&path.replace('\\', "/"), outside_a_path)),
                String::new(),
            ),
            Self::Path(path) => (encoded(path, outside_a_path), String::new()),
        };
        let path = without_dot_segments(path.strip_prefix('/')?);
        WebContentFileUrl::parse(&format!("file:///{path}{tail}")).ok()
    }
}

/// Whether `path` begins with the root of a drive, as `C:\` and `C:/` do.
fn begins_with_drive(path: &str) -> bool {
    matches!(path.as_bytes(), [letter, b':', b'\\' | b'/', ..] if letter.is_ascii_alphabetic())
}

/// Whether `byte` of a file's name is written as an escape in an address.
const fn outside_a_path(byte: u8) -> bool {
    matches!(
        byte,
        b'"' | b'#' | b'%' | b'<' | b'>' | b'?' | b'\\' | b'^' | b'`' | b'{' | b'}'
    )
}

/// The path of an address with the escapes it holds kept, and a `%` that begins none escaped as
/// every other character a path cannot hold.
fn with_escapes(path: &str) -> String {
    let mut pieces = path.split('%');
    let mut out = encoded(pieces.next().unwrap_or_default(), outside_a_path);
    for piece in pieces {
        let escape = matches!(piece.as_bytes(), [high, low, ..]
            if high.is_ascii_hexdigit() && low.is_ascii_hexdigit());
        out.push_str(if escape { "%" } else { "%25" });
        out.push_str(&encoded(piece, outside_a_path));
    }
    out
}

/// `path`, what follows the first slash of a file's address, with its `.` and `..` segments
/// resolved as a browser resolves them: neither the root nor a drive has a folder above it.
fn without_dot_segments(path: &str) -> String {
    let mut segments = Vec::new();
    let mut ends_in_folder = false;
    for segment in path.split('/') {
        let plain = segment.to_ascii_lowercase().replace("%2e", ".");
        ends_in_folder = matches!(plain.as_str(), "." | "..");
        if !ends_in_folder {
            segments.push(segment);
        } else if plain == ".." && !matches!(segments.as_slice(), [only] if is_drive(only)) {
            segments.pop();
        }
    }
    if ends_in_folder {
        segments.push("");
    }
    segments.join("/")
}

/// Whether `segment` is a drive, as `C:` is.
fn is_drive(segment: &str) -> bool {
    matches!(segment.as_bytes(), [letter, b':'] if letter.is_ascii_alphabetic())
}

/// The scheme `text` writes out, as `http://` or `mailto:` does; a host and port, as
/// `localhost:5173` is, writes none.
fn written_scheme(text: &str) -> Option<&str> {
    let (scheme, rest) = text.split_once(':')?;
    let mut bytes = scheme.bytes();
    let named = bytes
        .next()
        .is_some_and(|first| first.is_ascii_alphabetic())
        && bytes.all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'.' | b'-'));
    let written = rest.starts_with("//") || !rest.starts_with(|next: char| next.is_ascii_digit());
    (named && written).then_some(scheme)
}

/// Hosts a development server answers on, which speak plain HTTP: `localhost`, a `.localhost` or
/// `.local` name, an IP address and a one-word name.
fn speaks_plain_http(host: &str) -> bool {
    host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.starts_with('[')
        || is_ipv4(host)
        || !host.contains('.')
}

fn is_ipv4(host: &str) -> bool {
    let parts: Vec<&str> = host.split('.').collect();
    parts.len() == 4
        && parts.iter().all(|part| {
            (1..=3).contains(&part.len()) && part.bytes().all(|byte| byte.is_ascii_digit())
        })
}

/// `candidate`, an address with an `http` or `https` scheme, as a browser serializes it: the
/// scheme and host in lowercase, a default or empty port dropped, `/` for an empty path, and
/// characters a path, query or fragment cannot hold percent-encoded.
fn opened(candidate: &str) -> Option<WebContentAddress> {
    let (scheme, rest) = candidate.split_once(':')?;
    let scheme = scheme.to_ascii_lowercase();
    // A browser reads any run of slashes and backslashes after an http or https scheme as `//`.
    let rest = rest.trim_start_matches(['/', '\\']);
    let end = rest.find(['/', '\\', '?', '#']).unwrap_or(rest.len());
    let (authority, tail) = rest.split_at(end);
    let authority = Authority::parse(authority)?;
    let default_port = if scheme == "http" { 80 } else { 443 };
    let mut url = format!("{scheme}://");
    if let Some(user) = &authority.user {
        url.push_str(&encoded(user, |byte| {
            matches!(
                byte,
                b'"' | b'<' | b'>' | b'`' | b'{' | b'}' | b'/' | b'\\' | b'?' | b'#' | b'@'
            )
        }));
        url.push('@');
    }
    url.push_str(&authority.host);
    if let Some(port) = authority.port.filter(|port| *port != default_port) {
        url.push(':');
        url.push_str(&port.to_string());
    }
    let (path, tail) = tail.split_at(tail.find(['?', '#']).unwrap_or(tail.len()));
    if path.is_empty() {
        url.push('/');
    } else {
        url.push_str(&encoded(&path.replace('\\', "/"), |byte| {
            matches!(byte, b'"' | b'<' | b'>' | b'`' | b'{' | b'}')
        }));
    }
    url.push_str(&query_and_fragment(tail));
    if url.len() > MAXIMUM_WEB_CONTENT_URL_BYTES {
        return None;
    }
    WebContentUrl::parse(&url).ok().map(WebContentAddress::Web)
}

/// `tail`, an address's query and fragment with the `?` and `#` that begin them, as a browser
/// serializes them.
fn query_and_fragment(tail: &str) -> String {
    let (query, fragment) = tail.split_at(tail.find('#').unwrap_or(tail.len()));
    let query = encoded(query, |byte| matches!(byte, b'"' | b'<' | b'>' | b'\''));
    query + &encoded(fragment, |byte| matches!(byte, b'"' | b'<' | b'>' | b'`'))
}

/// `text` with every byte outside printable ASCII, and every byte `reserved` names, written as
/// `%XX`.
fn encoded(text: &str, reserved: impl Fn(u8) -> bool) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_graphic() && !reserved(byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// An address's authority: user information, a host a page can load and a port.
struct Authority {
    user: Option<String>,
    /// A lowercase name of letters, digits, hyphens, dots and underscores, or a bracketed IPv6
    /// address.
    host: String,
    port: Option<u16>,
}

impl Authority {
    /// The authority that leads `text`, up to its path, query or fragment; `None` when its host
    /// is empty or holds characters no host name holds, as a name outside ASCII does, or its port
    /// is not a number up to 65535.
    fn parse(text: &str) -> Option<Self> {
        let end = text.find(['/', '\\', '?', '#']).unwrap_or(text.len());
        let authority = &text[..end];
        let (user, place) = authority
            .rsplit_once('@')
            .map_or((None, authority), |(user, place)| (Some(user), place));
        let (host, port) = if let Some(literal) = place.strip_prefix('[') {
            let (address, after) = literal.split_once(']')?;
            if address.is_empty()
                || !address
                    .bytes()
                    .all(|byte| byte.is_ascii_hexdigit() || matches!(byte, b':' | b'.'))
            {
                return None;
            }
            let port = match after.strip_prefix(':') {
                Some(port) => Some(port),
                None if after.is_empty() => None,
                None => return None,
            };
            (format!("[{}]", address.to_ascii_lowercase()), port)
        } else {
            let (host, port) = place
                .split_once(':')
                .map_or((place, None), |(host, port)| (host, Some(port)));
            if host.is_empty()
                || !host
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_'))
            {
                return None;
            }
            (host.to_ascii_lowercase(), port)
        };
        let port = match port {
            None | Some("") => None,
            Some(port) if port.bytes().all(|byte| byte.is_ascii_digit()) => {
                // Leading zeros name the same port.
                let digits = port.trim_start_matches('0');
                if digits.len() > 5 {
                    return None;
                }
                Some(u16::try_from(digits.parse::<u32>().unwrap_or(0)).ok()?)
            }
            Some(_) => return None,
        };
        Some(Self {
            user: user.map(str::to_owned),
            host,
            port,
        })
    }
}

#[cfg(test)]
mod tests;
