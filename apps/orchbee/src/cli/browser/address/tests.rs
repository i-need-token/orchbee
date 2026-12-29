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
        ("javascript:alert(1)", None),
        ("http://", None),
        ("http://:80/", None),
        ("http://exa%6dple.com/", None),
        ("http://example.com:65536/", None),
        ("http://例子.com/", None),
        ("", None),
    ];
    assert_opens(cases);
}

/// The web client's address field reads the same corpus. None of it opens a file of a computer the
/// text names: Windows would hand the person's login to that computer.
#[test]
fn reads_the_path_or_address_of_a_file_as_the_address_field_does() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../schemas/workbench/v1/web-content-file-url-conformance-v1.json"
    )))
    .unwrap();
    let cases = corpus["written"]
        .as_array()
        .unwrap()
        .iter()
        .map(|case| (case["text"].as_str().unwrap(), case["url"].as_str()))
        .collect::<Vec<_>>();
    assert_opens(&cases);
    // A host may have the scheme's name, as any other.
    assert_opens(&[("file:8080", Some("http://file:8080/"))]);
}

fn assert_opens(cases: &[(&str, Option<&str>)]) {
    for (typed, expected) in cases {
        assert_eq!(
            complete(typed).as_ref().map(|address| address.as_str()),
            *expected,
            "{typed:?}"
        );
    }
}
