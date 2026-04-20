"""
Subtitle formatter - generates ASS (Advanced SubStation Alpha) subtitles
with full style customization and bilingual support.
"""
from typing import List, Optional
from models.schemas import TranslatedSegment


def generate_ass_subtitle(
    segments: List[TranslatedSegment],
    video_width: int,
    video_height: int,
    position: str = "bottom",
    bilingual: bool = False,
    style_config=None,
) -> str:
    """Generate ASS subtitle content with styling."""
    play_res_x = video_width
    play_res_y = video_height

    def get_style(key, default):
        if not style_config:
            return default
        if isinstance(style_config, dict):
            return style_config.get(key, default)
        return getattr(style_config, key, default)

    # Default style values
    font = get_style("font_name", "Arial")
    font_size = get_style("font_size", 24)
    primary = get_style("primary_color", "#FFFFFF")
    secondary = get_style("secondary_color", "#FFFF00")
    outline_c = get_style("outline_color", "#000000")
    back_c = get_style("back_color", "#80000000")
    outline_w = get_style("outline_width", 2)
    shadow = get_style("shadow_depth", 1)
    bold = -1 if get_style("bold", False) else 0
    italic = -1 if get_style("italic", False) else 0

    # Scale font for vertical video
    is_vertical = video_height > video_width
    if is_vertical:
        font_size = int(font_size * 0.85)

    # ASS color format: &HAABBGGRR
    primary_ass = _hex_to_ass_color(primary)
    secondary_ass = _hex_to_ass_color(secondary)
    outline_ass = _hex_to_ass_color(outline_c)
    back_ass = _hex_to_ass_color(back_c)

    # Alignment: 2=bottom-center, 8=top-center
    alignment = 8 if position == "top" else 2

    # Build ASS content
    header = f"""[Script Info]
Title: Video Translator Subtitles
ScriptType: v4.00+
PlayResX: {play_res_x}
PlayResY: {play_res_y}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Translated,{font},{font_size},{primary_ass},{secondary_ass},{outline_ass},{back_ass},{bold},{italic},0,0,100,100,0,0,1,{outline_w},{shadow},{alignment},20,20,30,1"""

    if bilingual:
        # Original text style (slightly smaller, different color)
        orig_size = int(font_size * 0.8)
        orig_align = 8 if alignment == 2 else 2  # Opposite position
        header += f"""
Style: Original,{font},{orig_size},{secondary_ass},{primary_ass},{outline_ass},{back_ass},{bold},{italic},0,0,100,100,0,0,1,{outline_w},{shadow},{orig_align},20,20,30,1"""

    # Events
    events = "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"

    for seg in segments:
        start = _seconds_to_ass_time(seg.start)
        end = _seconds_to_ass_time(seg.end)
        # Escape special characters
        text = seg.translated_text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")
        events += f"Dialogue: 0,{start},{end},Translated,,0,0,0,,{text}\n"

        if bilingual:
            orig_text = seg.original_text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")
            events += f"Dialogue: 0,{start},{end},Original,,0,0,0,,{orig_text}\n"

    return header + events


def _seconds_to_ass_time(seconds: float) -> str:
    """Convert seconds to ASS time format H:MM:SS.CC"""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    cs = int((seconds % 1) * 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _hex_to_ass_color(hex_color: str) -> str:
    """Convert hex color (#RRGGBB or #AARRGGBB) to ASS format (&HAABBGGRR)."""
    color = hex_color.lstrip("#")
    if len(color) == 6:
        r, g, b = color[0:2], color[2:4], color[4:6]
        return f"&H00{b}{g}{r}"
    elif len(color) == 8:
        a, r, g, b = color[0:2], color[2:4], color[4:6], color[6:8]
        return f"&H{a}{b}{g}{r}"
    return "&H00FFFFFF"
