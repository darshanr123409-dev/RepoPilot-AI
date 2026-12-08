import re

INJECTION_MARKERS = re.compile(
    r"(ignore\s+previous\s+instructions|system\s*:\s*|</?untrusted_repository_data>)",
    re.IGNORECASE,
)


def sanitize_untrusted_repo_text(text: str) -> str:
    """Escape XML-like boundary tags inside repository content to preserve isolation."""
    cleaned = text.replace("</untrusted_repository_data>", "[/untrusted_repository_data]")
    cleaned = cleaned.replace("<untrusted_repository_data>", "[untrusted_repository_data]")
    return cleaned


def wrap_untrusted_context(file_path: str, start_line: int, end_line: int, content: str) -> str:
    """Wrap repository source snippet inside explicit untrusted-data boundaries."""
    safe_content = sanitize_untrusted_repo_text(content)
    return (
        f'<untrusted_repository_data file="{file_path}" lines="{start_line}-{end_line}">\n'
        f"{safe_content}\n"
        f"</untrusted_repository_data>"
    )


def contains_suspicious_prompt_directive(text: str) -> bool:
    return bool(INJECTION_MARKERS.search(text))
