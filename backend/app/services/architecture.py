from app.agents.schemas import ArchitectureOutput

DIAGRAMS = {
    "system": ("System architecture", None),
    "infrastructure": ("Infrastructure architecture", {"infrastructure", "storage"}),
    "network": ("Network architecture", {"network", "security"}),
    "cloud": ("Cloud architecture", {"cloud"}),
    "application": ("Application architecture", {"application", "external"}),
    "data_flow": ("Data flow", None),
}


def safe_label(value: str) -> str:
    replacements = {
        "#": "#35;",
        '"': "#quot;",
        "<": "#lt;",
        ">": "#gt;",
        "&": "#amp;",
        "`": "#96;",
        "[": "#91;",
        "]": "#93;",
        "{": "#123;",
        "}": "#125;",
        "|": "#124;",
    }
    return "".join(replacements.get(c, c) for c in " ".join(value.split()))[:180]


def generate_diagrams(data: dict) -> dict:
    architecture = ArchitectureOutput.model_validate(data)
    keys = [c.key for c in architecture.components]
    if len(keys) != len(set(keys)):
        raise ValueError("Architecture component keys must be unique.")
    ids = {key: f"n{index}" for index, key in enumerate(keys)}
    for connection in architecture.connections:
        if connection.source not in ids or connection.target not in ids:
            raise ValueError("Architecture contains a connection to an unknown component.")

    result = {}
    for key, (title, kinds) in DIAGRAMS.items():
        if key == "data_flow":
            connections = [c for c in architecture.connections if c.kind == "data_flow"]
            selected = {c.source for c in connections} | {c.target for c in connections}
        elif kinds is None:
            selected = set(keys)
            connections = list(architecture.connections)
        else:
            selected = {c.key for c in architecture.components if c.kind in kinds}
            connections = []
            if selected:
                # Include directly connected components to preserve context.
                connections = [
                    c for c in architecture.connections
                    if c.source in selected or c.target in selected
                ]
                for c in connections:
                    selected.update((c.source, c.target))
        if not selected:
            result[key] = {
                "title": title,
                "available": False,
                "mermaid": "",
                "explanation": f"The current architecture does not define components for the {title.lower()} view.",
            }
            continue
        lines = ["flowchart LR"]
        layers: dict[str, list] = {}
        for component in architecture.components:
            if component.key in selected:
                layers.setdefault(component.layer or "General", []).append(component)
        for index, (layer, components) in enumerate(layers.items()):
            lines.append(f'  subgraph layer{index}["{safe_label(layer)}"]')
            for component in components:
                lines.append(f'    {ids[component.key]}["{safe_label(component.name)}"]')
            lines.append("  end")
        names = {c.key: c.name for c in architecture.components}
        explanations = []
        for connection in connections:
            arrow = "-.->" if connection.kind == "data_flow" else "-->"
            lines.append(
                f'  {ids[connection.source]} {arrow}|"{safe_label(connection.label)}"| {ids[connection.target]}'
            )
            explanations.append(
                f"{names[connection.source]} → {names[connection.target]}: {connection.label}"
            )
        result[key] = {
            "title": title,
            "available": True,
            "mermaid": "\n".join(lines),
            "explanation": (
                f"{title} derived from the structured solution architecture. "
                + ("; ".join(explanations) + "." if explanations else "No connections are defined for this view.")
            ),
        }
    return result
