//! The line protocol between the service and the engine (R/A §1.6; `sky-linux-behaviour.md` §1–2).
//!
//! One JSON object per line on stdin, `{id, command, input}`; one compact JSON line per request on stdout,
//! `{id, ok, output, error, restart}` in that key order, with cua's `notice` after them only while a drag's watch left
//! something pending (M4's T14), and cua's `meta` last only on a failure that posted none of its input (#604). `output`
//! is a JSON value, never a JSON-encoded string.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// A request as it arrives on stdin. Unknown keys are refused (behaviour §1).
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub id: Value,
    pub command: String,
    #[serde(default)]
    pub input: Option<Value>,
}

/// A response, serialized with its keys in the vendor's order.
#[derive(Debug, Serialize, PartialEq)]
pub struct Response {
    pub id: Value,
    pub ok: bool,
    pub output: Value,
    pub error: Option<String>,
    pub restart: bool,
    /// cua's addition after the vendor's keys (M4's T14, #264; the design session's rulings, 2026-11-02): what a drag's
    /// after-release watch left pending (`dnd::pending_notice`), on every reply until the first acting request, which
    /// is refused with it. Absent otherwise, so the line is the vendor's; the vendor's JavaScript ignores the key.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notice: Option<String>,
    /// cua's addition after the notice (#604): the failure's input record, only on a failure that posted none of its
    /// request's input ([`Response::before_input`]). Absent otherwise, so the line is what it was.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<InputMeta>,
}

/// A failure's input record (#604), as cua's macOS engine sends its own beside an error: `{"beforeInput":true}`, the
/// engine's positive record that none of the request's input went out (no key, no paste chord, no clipboard or
/// selection ownership taken), on which cua's secret wrapper says "nothing was entered" (ruling 1260). Only
/// [`Response::before_input`] makes it, so it is never `false` on the wire, and never a count, which would tell a
/// secret's length.
#[derive(Debug, Serialize, PartialEq)]
pub struct InputMeta {
    #[serde(rename = "beforeInput")]
    before_input: bool,
}

impl Response {
    pub fn success(id: Value, output: Value) -> Self {
        Response {
            id,
            ok: true,
            output,
            error: None,
            restart: false,
            notice: None,
            meta: None,
        }
    }

    pub fn failure(id: Value, error: String) -> Self {
        Response {
            id,
            ok: false,
            output: Value::Null,
            error: Some(error),
            restart: false,
            notice: None,
            meta: None,
        }
    }

    /// The failure carrying the record that none of its request's input was posted (#604).
    pub fn before_input(mut self) -> Self {
        self.meta = Some(InputMeta { before_input: true });
        self
    }

    /// The response carrying `notice`, if there is one.
    pub fn with_notice(mut self, notice: Option<String>) -> Self {
        self.notice = notice;
        self
    }

    /// One line, no trailing newline ([`jsonl`]).
    pub fn to_line(&self) -> String {
        jsonl(self)
    }
}

/// One JSONL line of `value`, no trailing newline, as every line the engine writes is (its answers on stdout, its
/// `--stats` lines on stderr): JSON with U+2028 and U+2029 written as the escapes `\u2028` and `\u2029`, the same JSON
/// value. Node 24+'s `readline` ends a line at either character, so a reader built on it would cut a raw one's message
/// in two (#572, #565, ruling 1192). Both can occur only inside a JSON string, where the escape is the same text.
pub fn jsonl(value: &impl serde::Serialize) -> String {
    escape_separators(serde_json::to_string(value).expect("a line always serializes"))
}

/// `line` with U+2028 and U+2029 escaped in one pass: the line itself, its buffer not copied, when neither occurs, as
/// in nearly every line (a `get_window_state` reply can be over 4 MiB), else a copy made at the first (#580).
fn escape_separators(line: String) -> String {
    const SEPARATORS: [char; 2] = ['\u{2028}', '\u{2029}'];
    let Some(first) = line.find(SEPARATORS) else {
        return line;
    };
    // each 3-byte character becomes a 6-byte escape: room for a few without growing
    let mut escaped = String::with_capacity(line.len() + 16);
    let mut kept = 0;
    for (at, separator) in line[first..].match_indices(SEPARATORS) {
        let at = first + at;
        escaped.push_str(&line[kept..at]);
        escaped.push_str(if separator == "\u{2028}" { "\\u2028" } else { "\\u2029" });
        kept = at + separator.len();
    }
    escaped.push_str(&line[kept..]);
    escaped
}

/// What one stdin line means.
#[derive(Debug)]
pub enum Line {
    /// Blank after trimming: skipped with no response.
    Blank,
    Request(Request),
    /// Not a request at all. The vendor's answer is open (behaviour §22.11); cua answers with its own sentence.
    Malformed(String),
}

/// Parses one line with its line ending already removed or not (`\n` and `\r\n` are stripped here).
pub fn parse_line(raw: &str) -> Line {
    let line = raw.strip_suffix('\n').unwrap_or(raw);
    let line = line.strip_suffix('\r').unwrap_or(line);
    if line.trim().is_empty() {
        return Line::Blank;
    }
    match serde_json::from_str::<Request>(line) {
        Ok(request) => Line::Request(request),
        Err(error) => Line::Malformed(format!("failed to parse server request: {error}")),
    }
}

/// Deserializes a command's input. serde's own message follows the vendor's context (behaviour §1): the input is
/// read from a `Value`, so the message carries no line and column, as the vendor's traced messages do not.
pub fn parse_input<T: for<'de> Deserialize<'de>>(input: Option<Value>) -> anyhow::Result<T> {
    let value = input.unwrap_or_else(|| Value::Object(Default::default()));
    serde_json::from_value(value).map_err(|error| anyhow::anyhow!("failed to parse command input: {error}"))
}

/// A request's `window`: only `id` is read; every other field the JavaScript sends is ignored (behaviour §3).
#[derive(Debug, Deserialize, Clone, Copy)]
pub struct Target {
    pub id: u32,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NoInput {}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GetWindowStateInput {
    pub window: Target,
    #[serde(default)]
    pub query: Option<String>,
    #[serde(default)]
    pub include_screenshot: Option<bool>,
    /// cua's addition (#228): false when the caller throws the tree away (the facade's `getScreenshot`), so the
    /// engine asks no application to turn its accessibility on for it (`ask.rs`). The tree is read and answered as
    /// ever. Absent is true.
    #[serde(default)]
    tree_wanted: Option<bool>,
}

impl GetWindowStateInput {
    pub fn tree_wanted(&self) -> bool {
        self.tree_wanted.unwrap_or(true)
    }
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
pub enum MouseButton {
    #[serde(rename = "left", alias = "l")]
    Left,
    #[serde(rename = "right", alias = "r")]
    Right,
    #[serde(rename = "middle", alias = "m")]
    Middle,
}

impl MouseButton {
    pub fn button(self) -> u8 {
        match self {
            MouseButton::Left => 1,
            MouseButton::Middle => 2,
            MouseButton::Right => 3,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ClickInput {
    #[serde(default)]
    pub window: Option<Target>,
    #[serde(default)]
    pub element_id: Option<String>,
    #[serde(default)]
    pub x: Option<i16>,
    #[serde(default)]
    pub y: Option<i16>,
    #[serde(default)]
    pub mouse_button: Option<MouseButton>,
    #[serde(default)]
    pub click_count: Option<u32>,
    #[serde(default)]
    pub key: Option<String>,
    #[serde(default)]
    pub duration: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PressKeyInput {
    #[serde(default)]
    pub window: Option<Target>,
    pub key: String,
    #[serde(default)]
    pub duration: Option<u64>,
}

/// `key_down` and `key_up`.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KeyInput {
    #[serde(default)]
    pub window: Option<Target>,
    pub key: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MoveInput {
    #[serde(default)]
    pub window: Option<Target>,
    pub x: i16,
    pub y: i16,
    #[serde(default)]
    pub key: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MoveRelativeInput {
    pub dx: i16,
    pub dy: i16,
    #[serde(default)]
    pub key: Option<String>,
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    #[serde(rename = "up", alias = "u")]
    Up,
    #[serde(rename = "down", alias = "d")]
    Down,
    #[serde(rename = "left", alias = "l")]
    Left,
    #[serde(rename = "right", alias = "r")]
    Right,
}

impl Direction {
    /// The wheel button (behaviour §10.3).
    pub fn button(self) -> u8 {
        match self {
            Direction::Up => 4,
            Direction::Down => 5,
            Direction::Left => 6,
            Direction::Right => 7,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScrollInput {
    #[serde(default)]
    pub window: Option<Target>,
    #[serde(default)]
    pub element_id: Option<String>,
    pub direction: Direction,
    #[serde(default)]
    pub pixels: Option<u16>,
    #[serde(default)]
    pub x: Option<i16>,
    #[serde(default)]
    pub y: Option<i16>,
    #[serde(default)]
    pub key: Option<String>,
}

#[derive(Debug, Deserialize, Clone, Copy)]
#[serde(deny_unknown_fields)]
pub struct Point {
    pub x: i16,
    pub y: i16,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DragInput {
    #[serde(default)]
    pub window: Option<Target>,
    pub path: Vec<Point>,
    #[serde(default)]
    pub key: Option<String>,
}

/// `drag_handle`'s input, tagged on `action` (behaviour §10.5).
#[derive(Debug, Deserialize)]
#[serde(tag = "action", deny_unknown_fields)]
pub enum DragHandleInput {
    #[serde(rename = "start")]
    Start { x: i16, y: i16 },
    #[serde(rename = "move_to")]
    MoveTo { x: i16, y: i16 },
    #[serde(rename = "end")]
    End,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SecondaryActionInput {
    pub window: Target,
    pub element_id: String,
    pub action: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WindowInput {
    pub window: Target,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ClipboardReleaseInput {
    pub handle: String,
}

/// `type_text` (behaviour §2, §12): no window is desktop input, into whatever has the focus.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TypeTextInput {
    #[serde(default)]
    pub window: Option<Target>,
    #[serde(default)]
    pub element_id: Option<String>,
    pub text: String,
}

/// `type_characters` (the newest build's, behaviour §11.4): a window is required.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TypeCharactersInput {
    pub window: Target,
    pub text: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ClipboardWriteInput {
    pub window: Target,
    pub handle: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LaunchAppInput {
    pub app: String,
}

/// The pinned helper's 20 commands, the newest build's `type_characters` and cua's `capabilities`, `preflight` and
/// `release_handle` (behaviour §2). Those this build does not answer yet answer [`not_available`].
pub const COMMANDS: &[&str] = &[
    "perform_secondary_action",
    "click",
    "clipboard_read",
    "clipboard_release",
    "clipboard_write",
    "drag",
    "drag_handle",
    "activate_window",
    "get_screenshot",
    "list_apps",
    "list_windows",
    "move",
    "move_relative",
    "press_key",
    "key_down",
    "key_up",
    "scroll",
    "type_text",
    "launch_app",
    "get_window_state",
    "type_characters",
    "capabilities",
    "preflight",
    "release_handle",
];

/// cua's bounded sentence for a known command this build does not answer (the M1a pattern,
/// `type_text is not available in this engine build`).
pub fn not_available(command: &str) -> String {
    format!("{command} is not available in this engine build")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// #572 (ruling 1192): a line holding U+2028 or U+2029 in a string writes each as its escape, so it is one line to
    /// a reader that splits at them, and reads back as the same value: an answer, and a `--stats` line's value.
    #[test]
    fn every_jsonl_line_escapes_ls_and_ps_and_reads_back_the_same_value() {
        let name = format!("a{}b{}c", '\u{2028}', '\u{2029}');
        let answer = Response::success(json!(1), json!({ "name": name }));
        let stats = json!({ "stats": { "id": 1, "window": { "title": name } } });
        for (line, value) in [
            (answer.to_line(), serde_json::to_value(&answer).unwrap()),
            (jsonl(&stats), stats.clone()),
        ] {
            assert!(!line.contains('\u{2028}') && !line.contains('\u{2029}'), "{line:?}");
            assert!(line.contains("a\\u2028b\\u2029c"), "{line:?}");
            assert!(!line.contains('\n'), "{line:?}");
            assert_eq!(serde_json::from_str::<Value>(&line).unwrap(), value);
        }
    }

    /// #580: a line with neither U+2028 nor U+2029 is the serialized string itself, its buffer not copied, as a
    /// `get_window_state` reply over 4 MiB is (`str::replace` copied it twice).
    #[test]
    fn a_line_with_nothing_to_escape_is_returned_as_it_was_serialized() {
        let line = format!("{{\"text\":\"{}\u{e9}\u{2027}\u{202a}\"}}", "x".repeat(1 << 16));
        let (at, capacity) = (line.as_ptr(), line.capacity());
        let escaped = escape_separators(line.clone());
        assert_eq!(escaped, line);
        let kept = escape_separators(line);
        assert_eq!(
            (kept.as_ptr(), kept.capacity()),
            (at, capacity),
            "the same buffer, not a copy"
        );
    }

    /// #580: the one-pass escape writes what `str::replace` wrote, wherever the characters fall: first, last, side by
    /// side, between other multi-byte characters, and repeated.
    #[test]
    fn the_one_pass_escape_writes_what_two_replaces_wrote() {
        let (ls, ps) = ('\u{2028}', '\u{2029}');
        for line in [
            format!("{ls}"),
            format!("{ps}"),
            format!("{ls}a{ps}"),
            format!("{ls}{ps}{ps}{ls}"),
            format!("\"\u{e9}{ls}\u{1f600}{ps}\u{2027}\u{202a}\""),
            format!("{}{ps}{}", "x".repeat(1 << 16), "y".repeat(3)),
        ] {
            let two_replaces = line.replace(ls, "\\u2028").replace(ps, "\\u2029");
            assert_eq!(escape_separators(line.clone()), two_replaces, "{line:?}");
        }
    }

    #[test]
    fn response_keys_are_in_the_vendor_order() {
        let ok = Response::success(json!(1), json!([{"a": 1}]));
        assert_eq!(
            ok.to_line(),
            r#"{"id":1,"ok":true,"output":[{"a":1}],"error":null,"restart":false}"#
        );
        let failed = Response::failure(json!(7), "key must be a non-empty string".into());
        assert_eq!(
            failed.to_line(),
            r#"{"id":7,"ok":false,"output":null,"error":"key must be a non-empty string","restart":false}"#
        );
    }

    #[test]
    fn a_pending_notice_follows_the_vendor_s_keys_and_is_absent_otherwise() {
        let read = Response::success(json!(4), json!([])).with_notice(Some("Pending from your last drag".into()));
        assert_eq!(
            read.to_line(),
            r#"{"id":4,"ok":true,"output":[],"error":null,"restart":false,"notice":"Pending from your last drag"}"#
        );
        assert_eq!(
            Response::success(json!(5), Value::Null).with_notice(None).to_line(),
            r#"{"id":5,"ok":true,"output":null,"error":null,"restart":false}"#,
            "no notice: the vendor's line, byte for byte"
        );
    }

    /// #604: the record that none of a request's input was posted rides on the failure's `meta`, after the vendor's keys
    /// and a pending notice, as `{"beforeInput":true}`; with no record there is no `meta` at all, never a false one.
    #[test]
    fn a_failure_that_posted_none_of_its_input_carries_its_record_after_every_other_key() {
        let refused = Response::failure(json!(8), "window 9 is gone".into()).before_input();
        assert_eq!(
            refused.to_line(),
            r#"{"id":8,"ok":false,"output":null,"error":"window 9 is gone","restart":false,"meta":{"beforeInput":true}}"#
        );
        let noticed = Response::failure(json!(9), "refused".into())
            .with_notice(Some("Pending from your last drag".into()))
            .before_input();
        assert_eq!(
            noticed.to_line(),
            r#"{"id":9,"ok":false,"output":null,"error":"refused","restart":false,"notice":"Pending from your last drag","meta":{"beforeInput":true}}"#
        );
        assert_eq!(
            Response::failure(json!(7), "typed".into()).to_line(),
            r#"{"id":7,"ok":false,"output":null,"error":"typed","restart":false}"#,
            "no record: no meta"
        );
    }

    #[test]
    fn output_is_a_json_value_not_a_string() {
        let line = Response::success(json!(2), json!({"ax_tree_source": "at_spi"})).to_line();
        let back: Value = serde_json::from_str(&line).unwrap();
        assert!(back["output"].is_object());
        assert_eq!(
            Response::success(json!(3), Value::Null).to_line(),
            r#"{"id":3,"ok":true,"output":null,"error":null,"restart":false}"#
        );
    }

    #[test]
    fn line_endings_are_stripped_and_blank_lines_skipped() {
        assert!(matches!(parse_line("\n"), Line::Blank));
        assert!(matches!(parse_line("   \r\n"), Line::Blank));
        match parse_line("{\"id\":1,\"command\":\"list_windows\",\"input\":{}}\r\n") {
            Line::Request(r) => {
                assert_eq!(r.id, json!(1));
                assert_eq!(r.command, "list_windows");
            }
            other => panic!("expected a request, got {other:?}"),
        }
    }

    #[test]
    fn the_id_is_any_json_value_echoed_back() {
        match parse_line(r#"{"id":"abc","command":"list_windows"}"#) {
            Line::Request(r) => {
                assert_eq!(r.id, json!("abc"));
                assert!(r.input.is_none());
                assert_eq!(
                    Response::success(r.id, json!([])).to_line(),
                    r#"{"id":"abc","ok":true,"output":[],"error":null,"restart":false}"#
                );
            }
            other => panic!("expected a request, got {other:?}"),
        }
    }

    #[test]
    fn unknown_request_keys_are_refused() {
        match parse_line(r#"{"id":1,"command":"list_windows","input":{},"extra":1}"#) {
            Line::Malformed(message) => assert!(
                message.starts_with("failed to parse server request: unknown field `extra`"),
                "{message}"
            ),
            other => panic!("expected malformed, got {other:?}"),
        }
        assert!(matches!(parse_line("not json"), Line::Malformed(_)));
    }

    #[test]
    fn input_errors_carry_the_vendor_context_without_a_position() {
        let error = parse_input::<PressKeyInput>(Some(json!({"key": "a", "x": 1})))
            .unwrap_err()
            .to_string();
        assert_eq!(
            error,
            "failed to parse command input: unknown field `x`, expected one of `window`, `key`, `duration`"
        );
        let error = parse_input::<GetWindowStateInput>(None).unwrap_err().to_string();
        assert_eq!(error, "failed to parse command input: missing field `window`");
        let error = parse_input::<ClickInput>(Some(json!({"x": 70000})))
            .unwrap_err()
            .to_string();
        assert!(
            error.starts_with("failed to parse command input: invalid value: integer `70000`"),
            "{error}"
        );
    }

    #[test]
    fn the_window_target_ignores_every_field_but_id() {
        let input: GetWindowStateInput = parse_input(Some(
            json!({"window": {"id": 18874616, "title": "x", "app": "y"}, "include_screenshot": false}),
        ))
        .unwrap();
        assert_eq!(input.window.id, 18874616);
        assert_eq!(input.include_screenshot, Some(false));
    }

    #[test]
    fn a_state_read_says_whether_its_tree_is_wanted_and_wants_it_unless_it_says_not() {
        let window = json!({"id": 7});
        let read = |input: Value| parse_input::<GetWindowStateInput>(Some(input)).unwrap().tree_wanted();
        assert!(read(json!({"window": window})));
        assert!(read(json!({"window": window, "tree_wanted": true})));
        assert!(!read(
            json!({"window": window, "include_screenshot": true, "tree_wanted": false})
        ));
    }

    #[test]
    fn drag_handle_is_tagged_on_its_action() {
        let start: DragHandleInput = parse_input(Some(json!({"action": "start", "x": 3, "y": 4}))).unwrap();
        assert!(matches!(start, DragHandleInput::Start { x: 3, y: 4 }));
        let end: DragHandleInput = parse_input(Some(json!({"action": "end"}))).unwrap();
        assert!(matches!(end, DragHandleInput::End));
        assert!(parse_input::<DragHandleInput>(Some(json!({"action": "move_to", "x": 1}))).is_err());
        assert!(parse_input::<DragHandleInput>(Some(json!({"action": "drop"}))).is_err());
    }

    #[test]
    fn scroll_directions_accept_the_short_names() {
        for (name, button) in [
            ("up", 4),
            ("u", 4),
            ("down", 5),
            ("d", 5),
            ("left", 6),
            ("l", 6),
            ("right", 7),
            ("r", 7),
        ] {
            let input: ScrollInput = parse_input(Some(json!({"direction": name}))).unwrap();
            assert_eq!(input.direction.button(), button);
        }
        let error = parse_input::<MoveRelativeInput>(Some(json!({"dx": 1, "dy": 1, "x": 3})))
            .unwrap_err()
            .to_string();
        assert_eq!(
            error, "failed to parse command input: unknown field `x`, expected one of `dx`, `dy`, `key`",
            "the vendor's traced sentence"
        );
    }

    #[test]
    fn mouse_buttons_accept_the_short_names() {
        for (name, button) in [("left", 1), ("l", 1), ("right", 3), ("r", 3), ("middle", 2), ("m", 2)] {
            let input: ClickInput = parse_input(Some(json!({"mouse_button": name}))).unwrap();
            assert_eq!(input.mouse_button.unwrap().button(), button);
        }
        assert!(parse_input::<ClickInput>(Some(json!({"mouse_button": "Left"}))).is_err());
    }
}
