//! What a page gives the interface it starts, as `TuiOptions` declares it, read into the browser
//! host's window and options. Every value of its declared type is checked here, so a malformed one
//! refuses the start.

use crate::clock::PageClock;
use orchbee_client_server_protocol::HostEpoch;
use orchbee_connection_handshake::{CapabilityName, CapabilitySet};
use orchbee_tui::browser_host::Options;
use orchbee_tui::host_capabilities::{Capabilities, Capability};
use orchbee_tui::host_graphics::WindowDimensions;
use orchbee_tui::localization::Locale;
use orchbee_tui::machines::Catalog;
use orchbee_tui::workbench_client::host_facts::HostFacts;
use orchbee_user_settings::session_name::SessionName;
use std::rc::Rc;
use wasm_bindgen::{JsError, prelude::wasm_bindgen};

#[wasm_bindgen(typescript_custom_section)]
const OPTIONS_INTERFACE: &str = r#"
/** What a page gives the interface it starts. */
export interface TuiOptions {
	/** The window's width in cells. */
	columns: number;
	/** The window's height in cells. */
	rows: number;
	/** The window's width in pixels. */
	pixelWidth: number;
	/** The window's height in pixels. */
	pixelHeight: number;
	/** The page's monotonic clock now, in milliseconds, which every deadline of the interface runs on. */
	now: number;
	/**
	 * The wall clock at `now`, in Unix milliseconds. Without it, the interface leaves out what
	 * compares the Session's times with the present.
	 */
	unixMillis?: number;
	/** The interface's language. */
	locale: 'en-US' | 'zh-CN';
	/** The folder the page names as its home, which the interface shows as `~`. */
	homeFolder?: string;
	/**
	 * The page's keyboard is a Mac's: a key's Option types characters unless the key reports that
	 * it acts as Alt, and key labels show the Mac's modifier symbols.
	 */
	macKeyboard: boolean;
	/**
	 * Sixteen random bytes, where the interface's own identities count from; a page that scripts
	 * its answers may fix them.
	 */
	identitySeed: Uint8Array;
	/** The capabilities that the page's Session serves, as a Session's handshake answer lists them. */
	session: readonly string[];
	/**
	 * The name of the page's Session, which the Session switcher lists alone; every change the
	 * switcher asks for fails. Without it, the interface offers no switcher.
	 */
	sessionName?: string;
	/** Read-only saved-machine catalog (JSON) for machine names and colors in this Session. */
	machineCatalog?: string;
	/**
	 * The epoch of the host that serves the page's terminals, in 32 lowercase hexadecimal digits:
	 * the frames of every viewer the page attaches carry it, and so do the bindings of the Agents
	 * it reports. Without it, the epoch is one.
	 */
	hostEpoch?: string;
	/** The optional host effects that the page offers. */
	effects: readonly TuiHostEffect[];
}

/** An optional host effect that a page may offer. */
export type TuiHostEffect =
	| 'clipboard'
	| 'browser'
	| 'saved-machines'
	| 'directory-input'
	| 'worktrees'
	| 'agent-launch'
	| 'position-storage'
	| 'configuration-file'
	| 'system-notification'
	| 'window-title'
	| 'graphics';
"#;

/// The epoch of the host that serves the page's terminals when the page names none.
const DEFAULT_HOST_EPOCH: &str = "00000000000000000000000000000001";

// The page's options, as `OPTIONS_INTERFACE` declares them.
#[wasm_bindgen]
extern "C" {
    /// What a page gives the interface it starts.
    #[wasm_bindgen(typescript_type = "TuiOptions")]
    pub type TuiOptions;

    #[wasm_bindgen(method, getter)]
    fn columns(this: &TuiOptions) -> f64;

    #[wasm_bindgen(method, getter)]
    fn rows(this: &TuiOptions) -> f64;

    #[wasm_bindgen(method, getter = pixelWidth)]
    fn pixel_width(this: &TuiOptions) -> f64;

    #[wasm_bindgen(method, getter = pixelHeight)]
    fn pixel_height(this: &TuiOptions) -> f64;

    #[wasm_bindgen(method, getter)]
    fn now(this: &TuiOptions) -> f64;

    #[wasm_bindgen(method, getter = unixMillis)]
    fn unix_millis(this: &TuiOptions) -> Option<f64>;

    #[wasm_bindgen(method, getter)]
    fn locale(this: &TuiOptions) -> String;

    #[wasm_bindgen(method, getter = homeFolder)]
    fn home_folder(this: &TuiOptions) -> Option<String>;

    #[wasm_bindgen(method, getter = macKeyboard)]
    fn mac_keyboard(this: &TuiOptions) -> bool;

    #[wasm_bindgen(method, getter = identitySeed)]
    fn identity_seed(this: &TuiOptions) -> Vec<u8>;

    #[wasm_bindgen(method, getter)]
    fn session(this: &TuiOptions) -> Vec<String>;

    #[wasm_bindgen(method, getter = sessionName)]
    fn session_name(this: &TuiOptions) -> Option<String>;

    #[wasm_bindgen(method, getter = machineCatalog)]
    fn machine_catalog(this: &TuiOptions) -> Option<String>;

    #[wasm_bindgen(method, getter = hostEpoch)]
    fn host_epoch(this: &TuiOptions) -> Option<String>;

    #[wasm_bindgen(method, getter)]
    fn effects(this: &TuiOptions) -> Vec<String>;
}

/// What the page's options start: its window, the browser host's options, and the page's clock
/// that those options read.
pub(crate) struct Start {
    pub(crate) dimensions: WindowDimensions,
    pub(crate) options: Options,
    pub(crate) clock: Rc<PageClock>,
}

/// Reads the page's `options`.
///
/// # Errors
/// Refuses a malformed option, naming it.
pub(crate) fn read(options: &TuiOptions) -> Result<Start, JsError> {
    let dimensions = window(
        options.columns(),
        options.rows(),
        options.pixel_width(),
        options.pixel_height(),
    )?;
    let clock = PageClock::start(options.now(), options.unix_millis())?;
    let locale = match options.locale().as_str() {
        "en-US" => Locale::EnUs,
        "zh-CN" => Locale::ZhCn,
        other => {
            return Err(JsError::new(&format!(
                "locale {other:?} is not a language of the interface"
            )));
        }
    };
    let seed = <[u8; 16]>::try_from(options.identity_seed())
        .map_err(|_| JsError::new("identitySeed must hold sixteen bytes"))?;
    let session = options
        .session()
        .into_iter()
        .map(|name| {
            CapabilityName::new(name.as_str())
                .map_err(|error| JsError::new(&format!("session capability {name:?}: {error}")))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let session = CapabilitySet::new(session)
        .map_err(|error| JsError::new(&format!("session capabilities: {error}")))?;
    let session_name = options
        .session_name()
        .map(|name| {
            SessionName::parse(&name)
                .map_err(|_| JsError::new(&format!("sessionName {name:?} is no Session name")))
        })
        .transpose()?;
    let host_epoch = HostEpoch::parse(
        options
            .host_epoch()
            .as_deref()
            .unwrap_or(DEFAULT_HOST_EPOCH),
    )
    .map_err(|_| JsError::new("hostEpoch must be 32 lowercase hexadecimal digits"))?;
    let mut effects = Capabilities::none();
    for name in options.effects() {
        let effect = Capability::ALL
            .into_iter()
            .find(|capability| effect_name(*capability) == name)
            .ok_or_else(|| JsError::new(&format!("{name:?} is no host effect")))?;
        effects = effects.admitting(effect);
    }
    let machines = match options.machine_catalog() {
        Some(json) => {
            Catalog::parse(json.as_bytes())
                .ok_or_else(|| JsError::new("Invalid machine catalog"))?
                .profiles
        }
        None => Vec::new(),
    };
    Ok(Start {
        dimensions,
        options: Options {
            clock: clock.clock(),
            session,
            session_name,
            machines,
            host_epoch,
            effects,
            facts: HostFacts {
                locale,
                ..HostFacts::default()
            },
            identity_seed: u128::from_be_bytes(seed),
            home_folder: options.home_folder(),
            mac_keyboard: options.mac_keyboard(),
        },
        clock,
    })
}

/// A window `columns` by `rows` cells and `pixel_width` by `pixel_height` pixels.
///
/// # Errors
/// Refuses a size that is not a whole number from 0 to 65535.
pub(crate) fn window(
    columns: f64,
    rows: f64,
    pixel_width: f64,
    pixel_height: f64,
) -> Result<WindowDimensions, JsError> {
    Ok(WindowDimensions {
        columns: whole(columns, "columns")?,
        rows: whole(rows, "rows")?,
        pixel_width: whole(pixel_width, "pixelWidth")?,
        pixel_height: whole(pixel_height, "pixelHeight")?,
    })
}

/// `value`, which the page names `name`, as a whole number from 0 to 65535.
///
/// # Errors
/// Refuses any other number.
pub(crate) fn whole(value: f64, name: &str) -> Result<u16, JsError> {
    if value.fract() == 0.0 && (0.0..=f64::from(u16::MAX)).contains(&value) {
        // A whole number in the range of u16, so the cast is exact.
        Ok(value as u16)
    } else {
        Err(JsError::new(&format!(
            "{name} must be a whole number from 0 to 65535"
        )))
    }
}

/// The name a page gives `capability` in its options.
const fn effect_name(capability: Capability) -> &'static str {
    match capability {
        Capability::Clipboard => "clipboard",
        Capability::Browser => "browser",
        Capability::SavedMachines => "saved-machines",
        Capability::DirectoryInput => "directory-input",
        Capability::Worktrees => "worktrees",
        Capability::AgentLaunch => "agent-launch",
        Capability::PositionStorage => "position-storage",
        Capability::ConfigurationFile => "configuration-file",
        Capability::SystemNotification => "system-notification",
        Capability::WindowTitle => "window-title",
        Capability::Graphics => "graphics",
    }
}
