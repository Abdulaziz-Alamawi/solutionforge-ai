def split_text(text: str, size: int = 1800, overlap: int = 200) -> list[str]:
    if size <= 0 or overlap < 0 or overlap >= size:
        raise ValueError("Chunk overlap must be smaller than the positive chunk size.")
    text = text.strip()
    if not text:
        return []
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + size)
        if end < len(text):
            lower = start + size // 2
            boundary = text.rfind("\n", lower, end)
            if boundary < 0:
                sentence = text.rfind(". ", lower, end)
                boundary = sentence + 1 if sentence >= 0 else text.rfind(" ", lower, end)
            if boundary >= 0:
                end = boundary + 1
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(text):
            break
        next_start = max(start + 1, end - overlap)
        if overlap and next_start < end:
            # Repeat complete lines when the overlap contains a line boundary.
            if text[end - 1] == "\n":
                if text[next_start - 1] != "\n":
                    newline = text.find("\n", next_start, end)
                    if newline >= 0:
                        next_start = newline + 1
            # Otherwise, avoid starting the next chunk in the middle of a word.
            if next_start < end and not text[next_start - 1].isspace() and not text[next_start].isspace():
                while next_start < end and not text[next_start].isspace():
                    next_start += 1
        start = next_start
    return chunks
