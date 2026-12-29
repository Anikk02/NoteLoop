def language_instruction(code: str | None) -> str:
    if code == "hi":
        return "Respond entirely in natural Hindi (Devanagari script, हिन्दी). Keep JSON keys in English."
    if code == "bn":
        return "Respond entirely in natural Bengali (Bengali script, বাংলা). Keep JSON keys in English."
    return "Respond in clear English."
