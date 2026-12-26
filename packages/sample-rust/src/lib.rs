#![doc = include_str!("../README.md")]

use unicode_width::UnicodeWidthStr;
#[cfg(feature = "wasm")]
use wasm_bindgen::prelude::wasm_bindgen;

/// Greets the trimmed name, or the world.
pub fn greet(name: &str) -> String {
    let name = name.trim();
    format!("Hello, {}!", if name.is_empty() { "world" } else { name })
}

/// Draws a box around the text, as wide as a terminal shows its longest line.
#[cfg_attr(feature = "wasm", wasm_bindgen)]
pub fn frame(text: &str) -> String {
    let width = text.lines().map(UnicodeWidthStr::width).max().unwrap_or(0);
    let border = "─".repeat(width + 2);

    let mut framed = format!("╭{border}╮\n");
    for line in text.lines() {
        let padding = " ".repeat(width - line.width());
        framed += &format!("│ {line}{padding} │\n");
    }
    framed + &format!("╰{border}╯")
}

#[cfg(test)]
mod tests {
    use super::{frame, greet};

    #[test]
    fn greets_the_trimmed_name_or_the_world() {
        assert_eq!(greet("  Hà  "), "Hello, Hà!");
        assert_eq!(greet("  "), "Hello, world!");
    }

    #[test]
    fn frames_every_line_by_its_width_in_a_terminal() {
        // Each of these characters takes two columns.
        assert_eq!(
            frame("Xin chào\n你好"),
            "╭──────────╮\n│ Xin chào │\n│ 你好     │\n╰──────────╯"
        );
        assert_eq!(frame(""), "╭──╮\n╰──╯");
    }
}
