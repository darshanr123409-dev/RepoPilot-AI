from dataclasses import dataclass, field
from typing import Literal

Provenance = Literal["verified", "statically_inferred", "ai_hypothesized"]


@dataclass
class ParsedSymbol:
    symbol_type: str  # class, function, method, component, api_endpoint, database_model, interface, type, variable
    name: str
    qualified_name: str
    start_line: int
    end_line: int
    signature: str = ""
    docstring: str = ""
    provenance: Provenance = "verified"
    confidence: float = 1.0
    inherits: list[str] = field(default_factory=list)
    metadata: dict = field(default_factory=dict)


@dataclass
class ParsedImport:
    target_module: str
    line_number: int
    is_relative: bool = False
    imported_names: list[str] = field(default_factory=list)
    provenance: Provenance = "verified"
    confidence: float = 1.0


@dataclass
class ParsedCall:
    caller_name: str
    callee_name: str
    line_number: int
    provenance: Provenance = "statically_inferred"
    confidence: float = 0.75


@dataclass
class FileParseResult:
    file_path: str
    language: str
    symbols: list[ParsedSymbol] = field(default_factory=list)
    imports: list[ParsedImport] = field(default_factory=list)
    calls: list[ParsedCall] = field(default_factory=list)
    exports: list[str] = field(default_factory=list)
    cyclomatic_complexity: int = 1
    max_nesting_depth: int = 0
    comment_lines: int = 0
    parse_errors: list[str] = field(default_factory=list)
