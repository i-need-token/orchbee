//! Read-only host language capability: the Windows display language, which a native process
//! speaks under `system` when no locale variable names a language.

/// The registry values holding the Windows display language: the person's choice when they made
/// one, then the system's, as Windows caches it for the person.
#[cfg(windows)]
const DISPLAY_LANGUAGE: [(&str, &str); 2] = [
    (r"Control Panel\Desktop", "PreferredUILanguages"),
    (
        r"Control Panel\Desktop\MuiCached",
        "MachinePreferredUILanguages",
    ),
];

/// The first language tag of the Windows display language, such as `zh-CN`. Other systems, and a
/// registry that names none, return `None`.
pub fn read_windows_display_language() -> Option<String> {
    #[cfg(windows)]
    {
        use winsafe::{self as w, co};
        DISPLAY_LANGUAGE.iter().find_map(|(key, value)| {
            match w::HKEY::CURRENT_USER
                .RegGetValue(Some(key), Some(value), co::RRF::RT_REG_MULTI_SZ)
                .ok()?
            {
                w::RegistryValue::MultiSz(languages) => {
                    languages.into_iter().find(|language| !language.is_empty())
                }
                _ => None,
            }
        })
    }
    #[cfg(not(windows))]
    {
        None
    }
}
