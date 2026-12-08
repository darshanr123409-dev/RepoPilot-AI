import re
from typing import Any

from app.parser.types import FileParseResult, ParsedCall, ParsedImport, ParsedSymbol

try:
    import tree_sitter_c  # type: ignore
    import tree_sitter_cpp  # type: ignore
    import tree_sitter_go  # type: ignore
    import tree_sitter_java  # type: ignore
    import tree_sitter_javascript  # type: ignore
    import tree_sitter_typescript  # type: ignore
    from tree_sitter import Language, Parser  # type: ignore

    TREE_SITTER_AVAILABLE = True
except Exception:  # pragma: no cover - fallback active if native grammar missing
    TREE_SITTER_AVAILABLE = False
    Language = Any  # type: ignore
    Parser = Any  # type: ignore


def _load_ts_language(lang_name: str):
    if not TREE_SITTER_AVAILABLE:
        return None
    mapping = {
        "javascript": lambda: Language(tree_sitter_javascript.language()),
        "typescript": lambda: Language(tree_sitter_typescript.language_typescript()),
        "tsx": lambda: Language(tree_sitter_typescript.language_tsx()),
        "java": lambda: Language(tree_sitter_java.language()),
        "c": lambda: Language(tree_sitter_c.language()),
        "cpp": lambda: Language(tree_sitter_cpp.language()),
        "go": lambda: Language(tree_sitter_go.language()),
    }
    loader = mapping.get(lang_name)
    if not loader:
        return None
    try:
        return loader()
    except Exception:
        return None


def _node_text(node: Any, source_bytes: bytes) -> str:
    return source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def _extract_line_complexity(content: str) -> tuple[int, int]:
    complexity = 1
    max_depth = 0
    depth = 0
    branch_re = re.compile(r"\b(if|else\s+if|for|while|case|catch)\b|&&|\|\||\?")
    for line in content.splitlines():
        stripped = line.strip()
        if stripped.startswith("//") or stripped.startswith("/*") or stripped.startswith("*"):
            continue
        complexity += len(branch_re.findall(stripped))
        depth += stripped.count("{") - stripped.count("}")
        if depth > max_depth:
            max_depth = depth
        if depth < 0:
            depth = 0
    return complexity, max_depth


class TreeSitterMultiLanguageParser:
    """Tree-sitter powered parser for JS, TS, Java, C, C++, and Go with structured fallbacks."""

    def parse(self, file_path: str, content: str, language: str) -> FileParseResult:
        result = FileParseResult(file_path=file_path, language=language)
        lines = content.splitlines()
        result.comment_lines = sum(
            1 for ln in lines if ln.lstrip().startswith("//") or ln.lstrip().startswith("/*")
        )
        complexity, max_depth = _extract_line_complexity(content)
        result.cyclomatic_complexity = complexity
        result.max_nesting_depth = max_depth

        ts_lang_key = (
            "tsx" if file_path.lower().endswith((".tsx", ".jsx")) and language == "typescript" else language
        )
        ts_lang = _load_ts_language(ts_lang_key)
        if ts_lang is not None:
            try:
                parser = Parser(ts_lang)
                source_bytes = content.encode("utf-8")
                tree = parser.parse(source_bytes)
                if tree.root_node.has_error:
                    result.parse_errors.append("Partial syntax error detected by Tree-sitter.")
                self._walk_tree(tree.root_node, source_bytes, result, language)
            except Exception as exc:
                result.parse_errors.append(f"Tree-sitter fallback triggered: {exc}")
                self._regex_fallback(content, result, language)
        else:
            self._regex_fallback(content, result, language)

        # Supplement imports, inheritance, exports, calls & API endpoints deterministically
        self._extract_imports_and_endpoints(content, result, language)
        self._extract_calls_and_inheritance(content, result, language)
        return result

    def _extract_calls_and_inheritance(self, content: str, result: FileParseResult, language: str) -> None:
        """Extract inheritance/implements clauses, exports, and static call sites across JS/TS/Java/Go/C/C++."""
        lines = content.splitlines()
        sym_by_line = sorted(
            [s for s in result.symbols if s.symbol_type in {"function", "method", "component", "api_endpoint"}],
            key=lambda s: s.start_line,
        )

        def enclosing_symbol(line_no: int) -> str:
            for s in sym_by_line:
                if s.start_line <= line_no <= s.end_line:
                    return s.qualified_name
            return "<module>"

        # Inheritance & interface implementation
        inherit_patterns = {
            "typescript": re.compile(r"(?:class|interface)\s+([A-Za-z_]\w*)[^{]*?(?:extends|implements)\s+([A-Za-z0-9_,\s<>]+)"),
            "javascript": re.compile(r"class\s+([A-Za-z_]\w*)\s+extends\s+([A-Za-z0-9_.]+)"),
            "java": re.compile(r"(?:class|interface)\s+([A-Za-z_]\w*)[^{]*?(?:extends|implements)\s+([A-Za-z0-9_,\s<>]+)"),
            "cpp": re.compile(r"class\s+([A-Za-z_]\w*)\s*:\s*(?:public|private|protected)?\s*([A-Za-z0-9_,\s:]+)"),
        }
        pat = inherit_patterns.get(language)
        if pat:
            for m in pat.finditer(content):
                cls_name, bases_raw = m.group(1), m.group(2)
                bases = [b.strip().split("<")[0].split("::")[-1] for b in re.split(r"[,&]", bases_raw) if b.strip()]
                for sym in result.symbols:
                    if sym.name == cls_name:
                        sym.inherits = sorted(set(sym.inherits + bases))
                        sym.metadata["bases"] = sym.inherits

        # Exports (JS/TS) & public symbols
        if language in {"javascript", "typescript"}:
            for m in re.finditer(r"^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|const)\s+([A-Za-z_]\w*)", content, re.MULTILINE):
                if m.group(1) not in result.exports:
                    result.exports.append(m.group(1))
        elif language == "go":
            for sym in result.symbols:
                if sym.name[:1].isupper() and sym.name not in result.exports:
                    result.exports.append(sym.name)

        # Static call-site extraction (skipping control keywords and declarations)
        skip_callees = {"if", "for", "while", "switch", "catch", "return", "sizeof", "typeof", "function", "class", "new"}
        call_re = re.compile(r"\b([A-Za-z_][A-Za-z0-9_.]*)\s*\(")
        seen_calls: set[tuple[str, str, int]] = set()
        for idx, line in enumerate(lines, start=1):
            stripped = line.strip()
            if not stripped or stripped.startswith(("//", "/*", "*", "import ", "export ", "def ", "func ", "class ")):
                continue
            caller = enclosing_symbol(idx)
            for m in call_re.finditer(stripped):
                callee = m.group(1)
                leaf = callee.split(".")[-1]
                if leaf in skip_callees or callee == caller:
                    continue
                key = (caller, callee, idx)
                if key not in seen_calls:
                    seen_calls.add(key)
                    result.calls.append(
                        ParsedCall(
                            caller_name=caller,
                            callee_name=callee,
                            line_number=idx,
                            provenance="statically_inferred",
                            confidence=0.75,
                        )
                    )

    def _walk_tree(self, root: Any, source_bytes: bytes, result: FileParseResult, language: str) -> None:
        seen: set[tuple[str, str, int]] = set()

        def add_symbol(sym_type: str, name: str, node: Any, sig: str = "") -> None:
            if not name:
                return
            key = (sym_type, name, node.start_point[0] + 1)
            if key in seen:
                return
            seen.add(key)
            if sym_type == "function" and language in {"javascript", "typescript"} and name[:1].isupper():
                sym_type = "component"
            result.symbols.append(
                ParsedSymbol(
                    symbol_type=sym_type,
                    name=name,
                    qualified_name=name,
                    start_line=node.start_point[0] + 1,
                    end_line=node.end_point[0] + 1,
                    signature=sig or name,
                    provenance="verified",
                    confidence=0.95,
                )
            )

        def child_name(node: Any, field_names: tuple[str, ...]) -> str:
            for field in field_names:
                c = node.child_by_field_name(field)
                if c is not None:
                    return _node_text(c, source_bytes).strip()
            for ch in node.children:
                if ch.type in {"identifier", "type_identifier", "field_identifier", "property_identifier"}:
                    return _node_text(ch, source_bytes).strip()
            return ""

        stack = [root]
        while stack:
            node = stack.pop()
            ntype = node.type

            if ntype in {"class_declaration", "interface_declaration", "struct_specifier", "class_specifier"}:
                name = child_name(node, ("name",))
                add_symbol("class", name, node, f"{ntype.split('_')[0]} {name}")
            elif ntype == "type_spec" and language == "go":
                name = child_name(node, ("name",))
                add_symbol("class", name, node, f"type {name}")
            elif ntype in {
                "function_declaration",
                "method_declaration",
                "method_definition",
                "function_definition",
            }:
                name = child_name(node, ("name", "declarator"))
                if "(" in name:
                    name = name.split("(", 1)[0].split()[-1].lstrip("*&")
                sym_type = "method" if "method" in ntype else "function"
                add_symbol(sym_type, name, node, _node_text(node, source_bytes).splitlines()[0][:120])
            elif ntype == "variable_declarator" and language in {"javascript", "typescript"}:
                name = child_name(node, ("name",))
                val = node.child_by_field_name("value")
                if val is not None and val.type in {"arrow_function", "function_expression"}:
                    add_symbol("function", name, node, f"const {name} = (...)")

            for child in reversed(node.children):
                stack.append(child)

    def _regex_fallback(self, content: str, result: FileParseResult, language: str) -> None:
        lines = content.splitlines()
        patterns: list[tuple[str, re.Pattern[str]]] = []
        if language in {"javascript", "typescript"}:
            patterns = [
                ("class", re.compile(r"^\s*(?:export\s+)?class\s+([A-Za-z_]\w*)")),
                ("function", re.compile(r"^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_]\w*)")),
                ("function", re.compile(r"^\s*(?:export\s+)?const\s+([A-Za-z_]\w*)\s*=\s*(?:async\s+)?\(")),
            ]
        elif language == "java":
            patterns = [
                (
                    "class",
                    re.compile(
                        r"^\s*(?:public|private|protected)?\s*(?:class|interface|record)\s+([A-Za-z_]\w*)"
                    ),
                ),
                (
                    "method",
                    re.compile(
                        r"^\s*(?:public|private|protected)\s+(?:static\s+)?[\w<>\[\]]+\s+([A-Za-z_]\w*)\s*\("
                    ),
                ),
            ]
        elif language == "go":
            patterns = [
                ("class", re.compile(r"^\s*type\s+([A-Za-z_]\w*)\s+(?:struct|interface)")),
                ("function", re.compile(r"^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)\s*\(")),
            ]
        elif language in {"c", "cpp"}:
            patterns = [
                ("class", re.compile(r"^\s*(?:class|struct)\s+([A-Za-z_]\w*)")),
                ("function", re.compile(r"^\s*[\w:*&<>]+\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?")),
            ]

        for idx, line in enumerate(lines, start=1):
            for sym_type, pat in patterns:
                m = pat.match(line)
                if m:
                    name = m.group(1)
                    if name in {"if", "for", "while", "switch", "return"}:
                        continue
                    result.symbols.append(
                        ParsedSymbol(
                            symbol_type=sym_type,
                            name=name,
                            qualified_name=name,
                            start_line=idx,
                            end_line=idx,
                            signature=line.strip()[:120],
                            provenance="statically_inferred",
                            confidence=0.8,
                        )
                    )
                    break

    def _extract_imports_and_endpoints(self, content: str, result: FileParseResult, language: str) -> None:
        lines = content.splitlines()
        for idx, line in enumerate(lines, start=1):
            stripped = line.strip()
            if language in {"javascript", "typescript"}:
                m_imp = re.match(r"""^import\s+.*?\s+from\s+['"]([^'"]+)['"]""", stripped)
                if m_imp:
                    target = m_imp.group(1)
                    result.imports.append(
                        ParsedImport(
                            target_module=target,
                            line_number=idx,
                            is_relative=target.startswith("."),
                            provenance="verified",
                            confidence=1.0,
                        )
                    )
                m_req = re.search(r"""require\(\s*['"]([^'"]+)['"]\s*\)""", stripped)
                if m_req:
                    target = m_req.group(1)
                    result.imports.append(
                        ParsedImport(
                            target_module=target,
                            line_number=idx,
                            is_relative=target.startswith("."),
                            provenance="verified",
                            confidence=0.95,
                        )
                    )
                m_route = re.search(r"""\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]""", stripped)
                if m_route:
                    result.symbols.append(
                        ParsedSymbol(
                            symbol_type="api_endpoint",
                            name=f"{m_route.group(1).upper()} {m_route.group(2)}",
                            qualified_name=f"{m_route.group(1).upper()} {m_route.group(2)}",
                            start_line=idx,
                            end_line=idx,
                            signature=stripped[:120],
                            provenance="statically_inferred",
                            confidence=0.85,
                            metadata={"http_method": m_route.group(1).upper(), "route": m_route.group(2)},
                        )
                    )
            elif language == "java":
                m_java = re.match(r"^import\s+(?:static\s+)?([A-Za-z0-9_.*]+);", stripped)
                if m_java:
                    result.imports.append(
                        ParsedImport(
                            target_module=m_java.group(1),
                            line_number=idx,
                            provenance="verified",
                            confidence=1.0,
                        )
                    )
                m_spring = re.search(
                    r"""@(Get|Post|Put|Delete|Patch|Request)Mapping\(\s*['"]([^'"]+)['"]""", stripped
                )
                if m_spring:
                    result.symbols.append(
                        ParsedSymbol(
                            symbol_type="api_endpoint",
                            name=f"{m_spring.group(1).upper()} {m_spring.group(2)}",
                            qualified_name=f"{m_spring.group(1).upper()} {m_spring.group(2)}",
                            start_line=idx,
                            end_line=idx,
                            signature=stripped[:120],
                            provenance="verified",
                            confidence=0.95,
                        )
                    )
            elif language in {"c", "cpp"}:
                m_inc = re.match(r"""^#include\s+["<]([^">]+)[">]""", stripped)
                if m_inc:
                    result.imports.append(
                        ParsedImport(
                            target_module=m_inc.group(1),
                            line_number=idx,
                            is_relative=stripped.startswith('#include "'),
                            provenance="verified",
                            confidence=1.0,
                        )
                    )
            elif language == "go":
                m_go = re.match(r"""^(?:import\s+)?['"]([^'"]+)['"]$""", stripped)
                if m_go and "/" in m_go.group(1):
                    result.imports.append(
                        ParsedImport(
                            target_module=m_go.group(1),
                            line_number=idx,
                            provenance="verified",
                            confidence=0.95,
                        )
                    )
