#![doc = include_str!("../README.md")]

/// Greets the trimmed name, or the world.
pub fn greet(name: &str) -> String {
    let name = name.trim();
    format!("Hello, {}!", if name.is_empty() { "world" } else { name })
}

#[cfg(test)]
mod tests {
    use super::greet;

    #[test]
    fn greets_the_trimmed_name_or_the_world() {
        assert_eq!(greet("  Hà  "), "Hello, Hà!");
        assert_eq!(greet("  "), "Hello, world!");
    }
}
