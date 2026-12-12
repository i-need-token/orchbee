use super::*;

/// A stored image's path reaches the shell as the window types it; the window's own formatter
/// cases are the reference.
#[test]
fn a_stored_path_is_typed_as_the_window_types_it() {
    assert_eq!(
        typed_path(r"C:\a\b.txt", FilePathStyle::Windows),
        r"C:\a\b.txt"
    );
    assert_eq!(
        typed_path(r"C:\My Files\项目", FilePathStyle::Windows),
        r#""C:\My Files\项目""#
    );
    assert_eq!(
        typed_path("/Users/me/My File (1)'s.txt", FilePathStyle::Posix),
        r"/Users/me/My\ File\ \(1\)\'s.txt "
    );
    assert_eq!(typed_path("/tmp/项目", FilePathStyle::Posix), "/tmp/项目 ");
    assert_eq!(
        typed_path("/tmp/a\nb's", FilePathStyle::Posix),
        "'/tmp/a\nb'\\''s' "
    );
}
