use super::*;

#[test]
fn rgb_forms_scale_to_rgb8_and_reject_malformed_components() {
    assert_eq!(parse_rgb(b"rgb:0000/8080/ffff"), Some([0, 128, 255]));
    assert_eq!(parse_rgb(b"rgb:00/80/ff"), Some([0, 128, 255]));
    assert_eq!(parse_rgb(b"#102030"), Some([16, 32, 48]));
    for invalid in [
        b"rgb:ffff/ffff".as_slice(),
        b"rgb:ffff//ffff",
        b"rgb:gggg/0000/0000",
        b"rgb:00000/0000/0000",
        b"#12345",
    ] {
        assert_eq!(parse_rgb(invalid), None, "{invalid:?}");
    }
}
