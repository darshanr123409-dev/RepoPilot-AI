import re

from app.parser.languages.python_parser import PythonAstParser
from app.parser.languages.ts_tree_sitter import TreeSitterMultiLanguageParser
from app.parser.types import FileParseResult, ParsedImport, ParsedSymbol

SUPPORTED_CODE_LANGUAGES = frozenset({
    "python",
    "javascript",
    "typescript",
    "java",
    "c",
    "cpp",
    "go",
})


class WebAssetParser:
    """Extracts asset links, forms, and style rules from HTML and CSS files."""

    def parse(self, file_path: str, content: str, language: str) -> FileParseResult:
        result = FileParseResult(file_path=file_path, language=language)
        lines = content.splitlines()
        if language == "html":
            for idx, line in enumerate(lines, start=1):
                for m in re.finditer(r"""(?:href|src)=["']([^"'#?]+)["']""", line, re.IGNORECASE):
                    target = m.group(1).strip()
                    if target and not target.startswith(("http://", "https://", "mailto:", "data:")):
                        result.imports.append(
                            ParsedImport(
                                target_module=target,
                                line_number=idx,
                                is_relative=True,
                                provenance="verified",
                                confidence=1.0,
                            )
                        )
                for m in re.finditer(r"""<(form|section|header|main|footer|nav)\b[^>]*id=["']([^"']+)["']""", line, re.IGNORECASE):
                    result.symbols.append(
                        ParsedSymbol(
                            symbol_type="component",
                            name=f"{m.group(1)}#{m.group(2)}",
                            qualified_name=f"{m.group(1)}#{m.group(2)}",
                            start_line=idx,
                            end_line=idx,
                            signature=line.strip()[:120],
                            provenance="verified",
                            confidence=0.95,
                        )
                    )
        elif language == "css":
            for idx, line in enumerate(lines, start=1):
                m_imp = re.search(r"""@import\s+["']([^"']+)["']""", line)
                if m_imp:
                    result.imports.append(
                        ParsedImport(target_module=m_imp.group(1), line_number=idx, is_relative=True)
                    )
                m_cls = re.match(r"^\s*([.#][A-Za-z_-][A-Za-z0-9_-]*)\s*\{", line)
                if m_cls:
                    result.symbols.append(
                        ParsedSymbol(
                            symbol_type="component",
                            name=m_cls.group(1),
                            qualified_name=m_cls.group(1),
                            start_line=idx,
                            end_line=idx,
                            signature=line.strip()[:120],
                            provenance="verified",
                            confidence=0.9,
                        )
                    )
        return result


class ParserRegistry:
    """Modular parser registry dispatching files to Python AST, Tree-sitter, or web parsers."""

    def __init__(self) -> None:
        self.python_parser = PythonAstParser()
        self.multi_parser = TreeSitterMultiLanguageParser()
        self.web_parser = WebAssetParser()

    def parse_file(self, file_path: str, content: str, language: str) -> FileParseResult:
        if language == "python":
            return self.python_parser.parse(file_path, content)
        if language in SUPPORTED_CODE_LANGUAGES:
            return self.multi_parser.parse(file_path, content, language)
        if language in {"html", "css"}:
            return self.web_parser.parse(file_path, content, language)
        return FileParseResult(file_path=file_path, language=language)
