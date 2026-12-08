import ast
from typing import Any

from app.parser.types import FileParseResult, ParsedCall, ParsedImport, ParsedSymbol

HTTP_DECORATOR_METHODS = frozenset({"get", "post", "put", "patch", "delete", "options", "route", "api_route"})
MODEL_BASES = frozenset({"Base", "DeclarativeBase", "BaseModel", "Model", "SQLModel"})


def _get_name(node: ast.AST) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        prefix = _get_name(node.value)
        return f"{prefix}.{node.attr}" if prefix else node.attr
    if isinstance(node, ast.Call):
        return _get_name(node.func)
    return ""


def _calc_complexity_and_nesting(node: ast.AST) -> tuple[int, int]:
    complexity = 1
    max_depth = 0
    control_types = (
        ast.If,
        ast.For,
        ast.AsyncFor,
        ast.While,
        ast.With,
        ast.AsyncWith,
        ast.Try,
        ast.ExceptHandler,
    )

    def visit(n: ast.AST, depth: int) -> None:
        nonlocal complexity, max_depth
        next_depth = depth
        if isinstance(n, control_types):
            complexity += 1
            next_depth = depth + 1
            if next_depth > max_depth:
                max_depth = next_depth
        elif isinstance(n, ast.BoolOp):
            complexity += max(0, len(n.values) - 1)
        elif isinstance(n, ast.IfExp):
            complexity += 1
        elif isinstance(n, ast.comprehension):
            complexity += 1 + len(n.ifs)
        for child in ast.iter_child_nodes(n):
            visit(child, next_depth)

    visit(node, 0)
    return complexity, max_depth


class PythonAstParser:
    """Accurate Python AST parser extracting classes, functions, endpoints, models, imports, and complexity."""

    def parse(self, file_path: str, content: str) -> FileParseResult:
        result = FileParseResult(file_path=file_path, language="python")
        result.comment_lines = sum(1 for line in content.splitlines() if line.lstrip().startswith("#"))

        try:
            tree = ast.parse(content, filename=file_path)
        except SyntaxError as exc:
            result.parse_errors.append(f"SyntaxError at line {exc.lineno}: {exc.msg}")
            return result

        complexity, max_depth = _calc_complexity_and_nesting(tree)
        result.cyclomatic_complexity = complexity
        result.max_nesting_depth = max_depth

        for node in tree.body:
            self._extract_top_level(node, result)

        return result

    def _extract_top_level(self, node: ast.AST, result: FileParseResult) -> None:
        if isinstance(node, ast.Import):
            for alias in node.names:
                result.imports.append(
                    ParsedImport(
                        target_module=alias.name,
                        line_number=node.lineno,
                        is_relative=False,
                        imported_names=[alias.asname or alias.name],
                        provenance="verified",
                        confidence=1.0,
                    )
                )
        elif isinstance(node, ast.ImportFrom):
            module = node.module or ""
            prefix = "." * node.level
            target = f"{prefix}{module}" if module else prefix
            result.imports.append(
                ParsedImport(
                    target_module=target,
                    line_number=node.lineno,
                    is_relative=node.level > 0,
                    imported_names=[a.name for a in node.names],
                    provenance="verified",
                    confidence=1.0,
                )
            )
        elif isinstance(node, ast.ClassDef):
            base_names = [_get_name(b).split(".")[-1] for b in node.bases]
            is_model = any(b in MODEL_BASES for b in base_names)
            symbol_type = "database_model" if is_model else "class"
            doc = ast.get_docstring(node) or ""
            bases_str = f"({', '.join(base_names)})" if base_names else ""
            result.symbols.append(
                ParsedSymbol(
                    symbol_type=symbol_type,
                    name=node.name,
                    qualified_name=node.name,
                    start_line=node.lineno,
                    end_line=node.end_lineno or node.lineno,
                    signature=f"class {node.name}{bases_str}",
                    docstring=doc,
                    provenance="verified",
                    confidence=1.0,
                    inherits=base_names,
                    metadata={"bases": base_names},
                )
            )
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    self._extract_function(item, result, class_name=node.name)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            self._extract_function(node, result, class_name=None)
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id.isupper():
                    result.symbols.append(
                        ParsedSymbol(
                            symbol_type="variable",
                            name=target.id,
                            qualified_name=target.id,
                            start_line=node.lineno,
                            end_line=node.end_lineno or node.lineno,
                            signature=target.id,
                            provenance="verified",
                            confidence=1.0,
                        )
                    )

    def _extract_function(
        self,
        node: ast.FunctionDef | ast.AsyncFunctionDef,
        result: FileParseResult,
        *,
        class_name: str | None,
    ) -> None:
        args = [a.arg for a in node.args.args]
        prefix = "async def " if isinstance(node, ast.AsyncFunctionDef) else "def "
        qualified = f"{class_name}.{node.name}" if class_name else node.name
        fn_complexity, fn_nesting = _calc_complexity_and_nesting(node)

        endpoint_info: dict[str, Any] | None = None
        for dec in node.decorator_list:
            if isinstance(dec, ast.Call):
                dec_name = _get_name(dec.func)
                method = dec_name.split(".")[-1].lower()
                if method in HTTP_DECORATOR_METHODS:
                    route_path = ""
                    if (
                        dec.args
                        and isinstance(dec.args[0], ast.Constant)
                        and isinstance(dec.args[0].value, str)
                    ):
                        route_path = dec.args[0].value
                    endpoint_info = {"http_method": method.upper(), "route": route_path}
                    break

        sym_type = "api_endpoint" if endpoint_info else ("method" if class_name else "function")
        result.symbols.append(
            ParsedSymbol(
                symbol_type=sym_type,
                name=node.name,
                qualified_name=qualified,
                start_line=node.lineno,
                end_line=node.end_lineno or node.lineno,
                signature=f"{prefix}{node.name}({', '.join(args)})",
                docstring=ast.get_docstring(node) or "",
                provenance="verified",
                confidence=1.0,
                metadata={
                    "complexity": fn_complexity,
                    "max_nesting": fn_nesting,
                    **(endpoint_info or {}),
                },
            )
        )

        # Extract static call edges inside function body
        seen_calls: set[tuple[str, int]] = set()
        for child in ast.walk(node):
            if isinstance(child, ast.Call):
                callee = _get_name(child.func)
                if callee and (callee, child.lineno) not in seen_calls:
                    seen_calls.add((callee, child.lineno))
                    result.calls.append(
                        ParsedCall(
                            caller_name=qualified,
                            callee_name=callee,
                            line_number=child.lineno,
                            provenance="statically_inferred",
                            confidence=0.8,
                        )
                    )
