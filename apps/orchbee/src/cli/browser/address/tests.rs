use super::complete;

/// What a page's address field opens for typed text, as `browser open` must read it too: the
/// scheme a bare host gets, a port alone, written schemes, and the hosts and ports no page loads.
#[test]
fn reads_typed_text_as_the_address_field_does() {
    let cases: &[(&str, Option<&str>)] = &[
        ("5173", Some("http://localhost:5173/")),
        (" 3000 ", Some("http://localhost:3000/")),
        ("80", Some("http://localhost/")),
        ("0", None),
        ("65536", None),
        ("localhost:5173", Some("http://localhost:5173/")),
        (
            "devbox:3000/app?q=1#top",
            Some("http://devbox:3000/app?q=1#top"),
        ),
        ("192.168.1.5:8080", Some("http://192.168.1.5:8080/")),
        ("[::1]:3000", Some("http://[::1]:3000/")),
        ("printer.local", Some("http://printer.local/")),
        ("example.com", Some("https://example.com/")),
        ("Example.COM/Path", Some("https://example.com/Path")),
        ("HTTP://Example.com:80", Some("http://example.com/")),
        ("https://example.com:443/a", Some("https://example.com/a")),
        (
            "https://example.com:8443",
            Some("https://example.com:8443/"),
        ),
        ("http://example.com/a b", None),
        (
            "https://example.com/路径",
            Some("https://example.com/%E8%B7%AF%E5%BE%84"),
        ),
        ("mailto:someone@example.com", None),
        ("file:///etc/hosts", None),
        ("javascript:alert(1)", None),
        ("http://", None),
        ("http://:80/", None),
        ("http://exa%6dple.com/", None),
        ("http://example.com:65536/", None),
        ("http://例子.com/", None),
        ("", None),
    ];
    for (typed, expected) in cases {
        assert_eq!(
            complete(typed).as_ref().map(|url| url.as_str()),
            *expected,
            "{typed:?}"
        );
    }
}
