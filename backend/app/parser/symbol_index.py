from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from app.parser.types import FileParseResult


@dataclass
class SymbolDefinition:
    file_path: str
    name: str
    qualified_name: str
    symbol_type: str
    start_line: int
    end_line: int
    language: str
    inherits: list[str] = field(default_factory=list)


@dataclass
class SymbolReference:
    source_file: str
    source_symbol: str
    target_file: str
    target_symbol: str
    ref_type: str  # calls | inherits | imports_symbol | tests
    line_number: int
    provenance: str  # verified | statically_inferred
    confidence: float


@dataclass
class SymbolIndexResult:
    definitions: list[SymbolDefinition]
    references: list[SymbolReference]
    unresolved_calls: list[dict[str, Any]]
    orphaned_symbols: list[dict[str, Any]]
    resolution_stats: dict[str, Any]


class CrossFileSymbolIndex:
    """SCIP-style repository symbol table and cross-file reference resolver."""

    def build(
        self,
        *,
        parse_results: list[FileParseResult],
        resolved_imports_by_file: dict[str, set[str]],
        file_meta: dict[str, dict[str, Any]],
    ) -> SymbolIndexResult:
        definitions: list[SymbolDefinition] = []
        defs_by_file: dict[str, dict[str, SymbolDefinition]] = defaultdict(dict)
        defs_by_name: dict[str, list[SymbolDefinition]] = defaultdict(list)

        for pr in parse_results:
            for sym in pr.symbols:
                sdef = SymbolDefinition(
                    file_path=pr.file_path,
                    name=sym.name,
                    qualified_name=sym.qualified_name,
                    symbol_type=sym.symbol_type,
                    start_line=sym.start_line,
                    end_line=sym.end_line,
                    language=pr.language,
                    inherits=list(sym.inherits),
                )
                definitions.append(sdef)
                defs_by_file[pr.file_path][sym.name] = sdef
                defs_by_file[pr.file_path][sym.qualified_name] = sdef
                defs_by_name[sym.name].append(sdef)

        references: list[SymbolReference] = []
        unresolved_calls: list[dict[str, Any]] = []
        referenced_targets: set[tuple[str, str]] = set()
        seen_refs: set[tuple[str, str, str, str, str]] = set()

        def add_ref(ref: SymbolReference) -> None:
            key = (ref.source_file, ref.source_symbol, ref.target_file, ref.target_symbol, ref.ref_type)
            if key not in seen_refs:
                seen_refs.add(key)
                references.append(ref)
                if ref.source_file != ref.target_file:
                    referenced_targets.add((ref.target_file, ref.target_symbol))

        # 1. Resolve explicit imported symbol names -> definitions
        for pr in parse_results:
            imported_files = resolved_imports_by_file.get(pr.file_path, set())
            for imp in pr.imports:
                for imp_name in imp.imported_names:
                    for tf in imported_files:
                        if imp_name in defs_by_file[tf]:
                            target_def = defs_by_file[tf][imp_name]
                            is_test = bool(file_meta.get(pr.file_path, {}).get("is_test"))
                            add_ref(
                                SymbolReference(
                                    source_file=pr.file_path,
                                    source_symbol="<module>",
                                    target_file=tf,
                                    target_symbol=target_def.qualified_name,
                                    ref_type="tests" if is_test else "imports_symbol",
                                    line_number=imp.line_number,
                                    provenance="verified",
                                    confidence=0.98,
                                )
                            )

        # 2. Resolve inheritance / interface implementation
        for sdef in definitions:
            imported_files = resolved_imports_by_file.get(sdef.file_path, set())
            for base_name in sdef.inherits:
                if base_name in defs_by_file[sdef.file_path]:
                    target_def = defs_by_file[sdef.file_path][base_name]
                    add_ref(
                        SymbolReference(
                            source_file=sdef.file_path,
                            source_symbol=sdef.qualified_name,
                            target_file=sdef.file_path,
                            target_symbol=target_def.qualified_name,
                            ref_type="inherits",
                            line_number=sdef.start_line,
                            provenance="verified",
                            confidence=0.95,
                        )
                    )
                    continue
                matched = [defs_by_file[tf][base_name] for tf in imported_files if base_name in defs_by_file[tf]]
                if matched:
                    tdef = matched[0]
                    add_ref(
                        SymbolReference(
                            source_file=sdef.file_path,
                            source_symbol=sdef.qualified_name,
                            target_file=tdef.file_path,
                            target_symbol=tdef.qualified_name,
                            ref_type="inherits",
                            line_number=sdef.start_line,
                            provenance="verified",
                            confidence=0.92,
                        )
                    )
                elif len(defs_by_name.get(base_name, [])) == 1:
                    tdef = defs_by_name[base_name][0]
                    add_ref(
                        SymbolReference(
                            source_file=sdef.file_path,
                            source_symbol=sdef.qualified_name,
                            target_file=tdef.file_path,
                            target_symbol=tdef.qualified_name,
                            ref_type="inherits",
                            line_number=sdef.start_line,
                            provenance="statically_inferred",
                            confidence=0.72,
                        )
                    )

        # 3. Resolve static call sites
        resolved_call_count = 0
        total_call_count = 0
        for pr in parse_results:
            imported_files = resolved_imports_by_file.get(pr.file_path, set())
            is_test = bool(file_meta.get(pr.file_path, {}).get("is_test"))
            for call in pr.calls:
                total_call_count += 1
                leaf = call.callee_name.split(".")[-1]
                target_def: SymbolDefinition | None = None
                prov = "statically_inferred"
                conf = 0.70

                if leaf in defs_by_file[pr.file_path]:
                    target_def = defs_by_file[pr.file_path][leaf]
                    prov = "verified"
                    conf = 0.92
                else:
                    imp_matches = [defs_by_file[tf][leaf] for tf in imported_files if leaf in defs_by_file[tf]]
                    if len(imp_matches) == 1:
                        target_def = imp_matches[0]
                        prov = "verified"
                        conf = 0.88
                    elif len(imp_matches) > 1:
                        target_def = imp_matches[0]
                        prov = "statically_inferred"
                        conf = 0.65
                    elif len(defs_by_name.get(leaf, [])) == 1:
                        target_def = defs_by_name[leaf][0]
                        prov = "statically_inferred"
                        conf = 0.68

                if target_def is not None:
                    resolved_call_count += 1
                    add_ref(
                        SymbolReference(
                            source_file=pr.file_path,
                            source_symbol=call.caller_name,
                            target_file=target_def.file_path,
                            target_symbol=target_def.qualified_name,
                            ref_type="tests" if (is_test and target_def.file_path != pr.file_path) else "calls",
                            line_number=call.line_number,
                            provenance=prov,
                            confidence=conf,
                        )
                    )
                else:
                    if len(unresolved_calls) < 100:
                        unresolved_calls.append(
                            {
                                "source_file": pr.file_path,
                                "caller": call.caller_name,
                                "callee": call.callee_name,
                                "line_number": call.line_number,
                            }
                        )

        # 4. Detect orphaned public symbols (zero incoming cross-file references)
        orphaned: list[dict[str, Any]] = []
        for sdef in definitions:
            meta = file_meta.get(sdef.file_path, {})
            if (
                meta.get("is_test")
                or meta.get("is_entry_point")
                or sdef.symbol_type in {"api_endpoint", "database_model", "variable"}
                or sdef.name.startswith("_")
                or sdef.name in {"main", "create_app", "App"}
            ):
                continue
            if (sdef.file_path, sdef.qualified_name) not in referenced_targets and (
                sdef.file_path,
                sdef.name,
            ) not in referenced_targets:
                orphaned.append(
                    {
                        "file_path": sdef.file_path,
                        "symbol": sdef.qualified_name,
                        "symbol_type": sdef.symbol_type,
                        "start_line": sdef.start_line,
                        "confidence": 0.65,
                        "note": "No static cross-file callers or importers found; may be dynamically invoked or unused.",
                    }
                )

        return SymbolIndexResult(
            definitions=definitions,
            references=references,
            unresolved_calls=unresolved_calls,
            orphaned_symbols=orphaned[:60],
            resolution_stats={
                "total_definitions": len(definitions),
                "total_references": len(references),
                "total_calls": total_call_count,
                "resolved_calls": resolved_call_count,
                "unresolved_calls_count": len(unresolved_calls),
                "orphaned_symbols_count": len(orphaned),
            },
        )
