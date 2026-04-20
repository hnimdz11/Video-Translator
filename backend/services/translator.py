"""
LLM-based translation service with context-aware translation.
Supports OpenAI, Google Gemini, and Ollama providers.
"""
import asyncio
import json
from typing import Callable, List, Optional

from models.schemas import TranscriptSegment, TranslatedSegment


LANGUAGE_NAMES = {
    "en": "English", "vi": "Vietnamese", "zh": "Chinese",
    "ja": "Japanese", "ko": "Korean", "fr": "French",
    "de": "German", "es": "Spanish", "pt": "Portuguese",
    "ru": "Russian", "th": "Thai", "ar": "Arabic", "hi": "Hindi",
}


async def translate_with_llm(
    segments: List[TranscriptSegment],
    source_language: str,
    target_language: str,
    bilingual: bool,
    llm_config,
    progress_callback: Optional[Callable] = None,
) -> List[TranslatedSegment]:
    """
    Translate transcript segments using LLM with context awareness.
    Sends batches of segments for better context understanding.
    """
    if progress_callback:
        await progress_callback(0.05, "Preparing translation...")

    src_name = LANGUAGE_NAMES.get(source_language, source_language)
    tgt_name = LANGUAGE_NAMES.get(target_language, target_language)

    # Process in batches of 10 segments for context
    batch_size = 10
    translated_segments = []

    for batch_start in range(0, len(segments), batch_size):
        batch_end = min(batch_start + batch_size, len(segments))
        batch = segments[batch_start:batch_end]

        # Build context: include previous 3 segments for context continuity
        context_start = max(0, batch_start - 3)
        context_segments = segments[context_start:batch_start]

        if llm_config.provider == "google-free":
            try:
                batch_translations = await _translate_with_google_free(batch, target_language)
            except Exception as e:
                batch_translations = [{"id": seg.id, "translated_text": f"[Translation error: {str(e)}]"} for seg in batch]
        else:
            prompt = _build_translation_prompt(
                batch, context_segments, src_name, tgt_name, bilingual
            )
            try:
                response = await _call_llm(prompt, llm_config)
                
                # Prevent rate-limiting for Gemini
                if llm_config.provider == "gemini":
                    await asyncio.sleep(2.0)
                    
                batch_translations = _parse_translation_response(response, batch)
            except Exception as e:
                # Fallback: use original text if translation fails
                batch_translations = [
                    {"id": seg.id, "translated_text": f"[Translation error: {str(e)}]"}
                    for seg in batch
                ]

        # Collect the current batch of translated segments
        current_batch_translated = []
        for seg, trans in zip(batch, batch_translations):
            translated_seg = TranslatedSegment(
                id=seg.id,
                original_text=seg.text,
                translated_text=trans.get("translated_text", seg.text),
                start=seg.start,
                end=seg.end,
            )
            translated_segments.append(translated_seg)
            current_batch_translated.append(translated_seg.model_dump())

        if progress_callback:
            pct = batch_end / len(segments)
            await progress_callback(
                0.05 + pct * 0.95, 
                f"Translating: {int(pct * 100)}%",
                {"translated_batch": current_batch_translated}
            )

    return translated_segments


def _build_translation_prompt(
    segments: List[TranscriptSegment],
    context_segments: List[TranscriptSegment],
    src_lang: str,
    tgt_lang: str,
    bilingual: bool,
) -> str:
    """Build the translation prompt with context."""
    context_text = ""
    if context_segments:
        context_lines = [f"  [{s.id}] {s.text}" for s in context_segments]
        context_text = f"""
Previous context (for reference only, do NOT translate these):
{chr(10).join(context_lines)}
"""

    segment_lines = [f"  [{s.id}] {s.text}" for s in segments]

    prompt = f"""You are a professional subtitle translator. Translate the following subtitle segments from {src_lang} to {tgt_lang}.

Rules:
1. Maintain natural, conversational tone appropriate for subtitles
2. Keep translations concise - suitable for subtitle display
3. Preserve the meaning and emotional tone of the original
4. Do NOT add or remove segments
5. Respond ONLY with a JSON array of objects with "id" and "translated_text" fields
{context_text}
Segments to translate:
{chr(10).join(segment_lines)}

Respond with ONLY a JSON array like:
[{{"id": 0, "translated_text": "translated text here"}}, ...]"""

    return prompt


async def _call_llm(prompt: str, llm_config) -> str:
    """Call the configured LLM provider."""
    provider = llm_config.provider

    if provider == "openai":
        return await _call_openai(prompt, llm_config)
    elif provider == "gemini":
        return await _call_gemini(prompt, llm_config)
    elif provider == "ollama":
        return await _call_ollama(prompt, llm_config)
    else:
        raise ValueError(f"Unknown LLM provider: {provider}")


async def _call_openai(prompt: str, config) -> str:
    """Call OpenAI-compatible API."""
    from openai import AsyncOpenAI

    client = AsyncOpenAI(
        api_key=config.api_key,
        base_url=config.base_url if config.base_url else None,
    )

    response = await client.chat.completions.create(
        model=config.model,
        messages=[
            {"role": "system", "content": "You are a professional subtitle translator. Always respond with valid JSON."},
            {"role": "user", "content": prompt},
        ],
        temperature=config.temperature,
        max_tokens=config.max_tokens,
    )

    return response.choices[0].message.content


async def _call_gemini(prompt: str, config) -> str:
    """Call Google Gemini API."""
    import httpx
    
    api_keys = [k.strip() for k in config.api_key.split(",") if k.strip()] if config.api_key else []
    if not api_keys:
        raise ValueError("Gemini API key not configured")

    model = config.model or "gemini-2.5-flash"
    
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": config.temperature,
            "maxOutputTokens": config.max_tokens,
        }
    }

    max_retries = max(3, len(api_keys) * 2)
    async with httpx.AsyncClient(timeout=120.0) as client:
        for attempt in range(max_retries):
            current_key = api_keys[attempt % len(api_keys)]
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={current_key}"
            
            resp = await client.post(url, json=payload)
            if resp.status_code == 429:
                if attempt < max_retries - 1:
                    await asyncio.sleep(2 ** attempt + 1)
                    continue
                else:
                    resp.raise_for_status()
            else:
                resp.raise_for_status()
                break
                
        data = resp.json()
        try:
            return data["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError):
            raise ValueError(f"Invalid response from Gemini: {data}")


async def _translate_with_google_free(batch: List[TranscriptSegment], tgt_lang: str) -> List[dict]:
    """Translate using Google Translate free endpoint."""
    import httpx
    batch_translations = []
    
    # Send individually to ensure translation alignment
    async with httpx.AsyncClient(timeout=30.0) as client:
        for seg in batch:
            url = "https://translate.googleapis.com/translate_a/single"
            params = {
                "client": "gtx",
                "sl": "auto",
                "tl": tgt_lang,
                "dt": "t",
                "q": seg.text
            }
            # Adding a small delay to avoid rate limit from Google Translate free
            await asyncio.sleep(0.5)
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()
            
            # Extract translated text
            translated_text = "".join([d[0] for d in data[0] if d[0]])
            batch_translations.append({"id": seg.id, "translated_text": translated_text})
            
    return batch_translations


async def _call_ollama(prompt: str, config) -> str:
    """Call Ollama local API."""
    import httpx

    base_url = (config.base_url or "http://localhost:11434").rstrip("/")
    async with httpx.AsyncClient(timeout=120.0) as client:
        response = await client.post(
            f"{base_url}/api/generate",
            json={
                "model": config.model or "llama3.2",
                "prompt": prompt,
                "stream": False,
                "options": {
                    "temperature": config.temperature,
                    "num_predict": config.max_tokens,
                },
            },
        )
        response.raise_for_status()
        return response.json()["response"]


def _parse_translation_response(
    response: str, original_segments: List[TranscriptSegment]
) -> list:
    """Parse LLM response into translation results."""
    # Try to extract JSON from response
    text = response.strip()

    # Remove markdown code blocks if present
    if text.startswith("```"):
        lines = text.split("\n")
        text = "\n".join(lines[1:-1]) if lines[-1].strip() == "```" else "\n".join(lines[1:])
        text = text.strip()

    try:
        results = json.loads(text)
        if isinstance(results, list):
            return results
    except json.JSONDecodeError:
        pass

    # Try to find JSON array in response
    import re
    json_match = re.search(r'\[.*\]', text, re.DOTALL)
    if json_match:
        try:
            results = json.loads(json_match.group())
            if isinstance(results, list):
                return results
        except json.JSONDecodeError:
            pass

    # Fallback: return original text as translation
    return [{"id": seg.id, "translated_text": seg.text} for seg in original_segments]
