//! #604: which failures carry the record that none of a request's input was posted (`"meta":{"beforeInput":true}`,
//! `Posted`), on which cua's secret wrapper says "nothing was entered". A text-input request (`type_text`,
//! `clipboard_write`, `type_characters`) carries it on every refusal before its input began: its input parsed or
//! checked, its target unresolved, its window minimized; and none from the moment its input began, the paste's take
//! of CLIPBOARD or the first key, whatever then fails, even a press the server rejected. Every other request is
//! untracked and never carries it. The refusals between a paste's focusing click and its take are
//! `refusal_faults.rs`'s.
//!
//! They need `--features live` (an X display, AT-SPI and yad), as the engine-linux gate runs them.

use serde_json::{Value, json};
use x11rb::connection::Connection;
use x11rb::protocol::xproto::{ConnectionExt as _, CreateWindowAux, PropMode, WindowClass};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

use super::Engine;
use super::identity_faults::request_recorded;
use super::paste_faults::{TEXT, read, setup};
use crate::clipboard::tests::{intern, serial};
use crate::fault::{self, Faults};

/// A window of the test's own client, unmapped, that the engine reads as minimized (`WM_STATE` iconic), or, once
/// destroyed, one that no longer exists. The connection is kept, so the id is never handed to another client.
struct Own {
    conn: RustConnection,
    window: u32,
}

impl Own {
    fn new() -> Own {
        let (conn, screen) = x11rb::connect(None).unwrap();
        let window = conn.generate_id().unwrap();
        conn.create_window(
            0,
            window,
            conn.setup().roots[screen].root,
            0,
            0,
            200,
            100,
            0,
            WindowClass::INPUT_OUTPUT,
            0,
            &CreateWindowAux::new(),
        )
        .unwrap();
        conn.sync().unwrap();
        Own { conn, window }
    }

    fn iconic(self) -> Own {
        let wm_state = intern(&self.conn, "WM_STATE");
        self.conn
            .change_property32(PropMode::REPLACE, self.window, wm_state, wm_state, &[3, 0])
            .unwrap();
        self.conn.sync().unwrap();
        self
    }

    fn destroyed(self) -> Own {
        self.conn.destroy_window(self.window).unwrap();
        self.conn.sync().unwrap();
        self
    }
}

/// `command` with `input` refused, and whether its failure carried the record.
fn refused(engine: &mut Engine, command: &str, input: &Value) -> (String, bool) {
    match request_recorded(engine, command, input.clone()) {
        (Err(error), recorded) => (error, recorded),
        (Ok(output), _) => panic!("{command} {input} succeeded: {output}"),
    }
}

#[test]
#[cfg_attr(
    not(feature = "live"),
    ignore = "needs an X display, AT-SPI and yad (--features live)"
)]
fn a_text_request_refused_before_its_input_began_carries_the_record() {
    let _serial = serial();
    let (mut engine, _yad, id) = setup("record-before");
    let window = json!({"id": id});
    let gone = Own::new().destroyed();
    let minimized = Own::new().iconic();
    let frame = request_recorded(
        &mut engine,
        "get_window_state",
        json!({"window": window, "include_screenshot": false}),
    )
    .0
    .unwrap()["ax_tree"]["id"]
        .clone();
    fault::arm(Faults::default());
    for (command, input) in [
        // its input refused as it is parsed or checked
        ("type_text", json!({"window": window, "text": 5})),
        ("type_text", json!({"element_id": "1", "text": "x"})),
        (
            "type_text",
            json!({"window": window, "text": "x".repeat(crate::paste::MAX_TEXT_BYTES + 1)}),
        ),
        ("clipboard_write", json!({"window": window, "handle": "no-such-handle"})),
        ("type_characters", json!({"window": window, "text": "a\u{1}"})),
        // a target it cannot resolve: a window gone, an element the window never had, one that is not editable
        ("type_text", json!({"window": {"id": gone.window}, "text": "x"})),
        ("type_characters", json!({"window": {"id": gone.window}, "text": "x"})),
        (
            "type_text",
            json!({"window": window, "element_id": "999999", "text": "x"}),
        ),
        ("type_text", json!({"window": window, "element_id": frame, "text": "x"})),
        // refused before any check of the request's own: a minimized window
        ("type_text", json!({"window": {"id": minimized.window}, "text": "x"})),
        (
            "type_characters",
            json!({"window": {"id": minimized.window}, "text": "x"}),
        ),
    ] {
        let (error, recorded) = refused(&mut engine, command, &input);
        assert!(recorded, "{command} {input}: {error}");
    }
    assert_eq!(fault::sent(), [], "no key went out");
    assert_eq!(read(&mut engine, id).map(|(t, _)| t).as_deref(), Some(TEXT));
}

#[test]
#[cfg_attr(
    not(feature = "live"),
    ignore = "needs an X display, AT-SPI and yad (--features live)"
)]
fn a_text_request_that_failed_once_its_input_began_carries_no_record() {
    let _serial = serial();
    let (mut engine, _yad, id) = setup("record-after");
    let window = json!({"id": id});
    // the paste chord's first press rejected: CLIPBOARD held the text for it; and its second, once Ctrl went out
    for press in [1, 2] {
        fault::arm(Faults {
            reject_press: Some(press),
            ..Faults::default()
        });
        let (error, recorded) = refused(&mut engine, "type_text", &json!({"window": window, "text": "X"}));
        assert!(error.starts_with("the X server refused the paste chord"), "{error}");
        assert!(!recorded, "press {press}: {error}");
    }
    // a typed character's press rejected: the first, none typed yet, and the second, once one was
    for press in [1, 2] {
        fault::arm(Faults {
            reject_press: Some(press),
            ..Faults::default()
        });
        let (error, recorded) = refused(&mut engine, "type_characters", &json!({"window": window, "text": "ab"}));
        assert!(error.starts_with("typing interrupted after"), "{error}");
        assert!(!recorded, "press {press}: {error}");
    }
    fault::arm(Faults::default());
}

#[test]
#[cfg_attr(
    not(feature = "live"),
    ignore = "needs an X display, AT-SPI and yad (--features live)"
)]
fn a_request_the_engine_does_not_track_never_carries_the_record() {
    let _serial = serial();
    let (mut engine, _yad, id) = setup("record-untracked");
    let gone = Own::new().destroyed();
    let minimized = Own::new().iconic();
    fault::arm(Faults::default());
    for (command, input) in [
        ("press_key", json!({"window": {"id": id}, "key": ""})),
        ("press_key", json!({"window": {"id": gone.window}, "key": "a"})),
        ("press_key", json!({"window": {"id": minimized.window}, "key": "a"})),
        ("click", json!({"window": {"id": gone.window}, "x": 1, "y": 1})),
        ("unknown_command", json!({})),
    ] {
        let (error, recorded) = refused(&mut engine, command, &input);
        assert!(!recorded, "{command} {input}: {error}");
    }
    assert_eq!(fault::sent(), [], "no key went out");
}
