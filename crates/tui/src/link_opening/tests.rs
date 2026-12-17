use super::{LinkOpening, local_address};

#[test]
fn local_addresses_are_the_ones_vs_code_counts_at_any_port() {
    for url in [
        "http://localhost",
        "http://localhost:5173/app?q=1",
        "https://LocalHost/",
        "http://api.localhost:8080",
        "http://user:secret@localhost:3000/",
        "http://127.0.0.1:8000",
        "http://127.42.0.9/",
        "http://0.0.0.0:4000",
        "http://[::1]:9229/json",
        "http://[::]/",
    ] {
        assert!(local_address(url), "{url} is local");
    }
    for url in [
        "https://example.com",
        "http://localhost.example.com/",
        "http://127.0.0.1.nip.io/",
        "http://128.0.0.1/",
        "http://[::2]/",
        "http://localhost@example.com/",
        "ftp://localhost/",
        "localhost:3000",
    ] {
        assert!(!local_address(url), "{url} is not local");
    }
}

#[test]
fn each_choice_sends_a_link_where_the_setting_says_and_a_remote_local_one_to_orchbee() {
    let local = "http://localhost:5173";
    let other = "https://example.com";
    for remote in [false, true] {
        assert!(LinkOpening::Orchbee.in_orchbee(local, remote));
        assert!(LinkOpening::Orchbee.in_orchbee(other, remote));
        assert!(LinkOpening::LocalInOrchbee.in_orchbee(local, remote));
        assert!(!LinkOpening::LocalInOrchbee.in_orchbee(other, remote));
        assert!(!LinkOpening::SystemBrowser.in_orchbee(other, remote));
    }
    assert!(!LinkOpening::SystemBrowser.in_orchbee(local, false));
    assert!(LinkOpening::SystemBrowser.in_orchbee(local, true));
}
