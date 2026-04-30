//! Image processing layer — separate from `capture_win` so you can swap models/providers without touching WGC.

pub mod gemini;
pub mod types;

pub use gemini::GeminiAnalyzer;
pub use types::{TitleDescription, VisionFrameAnalyzer};
