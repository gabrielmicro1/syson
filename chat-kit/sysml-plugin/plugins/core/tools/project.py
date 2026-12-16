"""Read project.yaml (a flat subset: `key: value` plus one nested `models:` map). Standard library only."""
from dataclasses import dataclass
from pathlib import Path

class ProjectError(Exception):
    pass

@dataclass
class Project:
    root: Path
    name: str
    model_file: Path
    model_package: str
    system_usage: str
    language: str

def parse(text):
    data, models, current, model_indent = {}, {}, None, None
    in_models = False
    for raw in text.split('\n'):
        line = raw.split(' #')[0].rstrip()
        if not line.strip() or line.lstrip().startswith('#'): continue
        indent = len(line) - len(line.lstrip())
        key, _, value = line.strip().partition(':')
        value = value.strip().strip('"\'')
        if indent == 0:
            in_models = key == 'models' and not value
            if not in_models: data[key] = value
        elif in_models and not value and indent <= (model_indent or indent):
            model_indent = indent
            current = models.setdefault(key, {})
        elif in_models and current is not None:
            current[key] = value
    return data, models

def load(start=None, model=None):
    start = Path(start or '.').resolve()
    for root in (start, *start.parents):
        if (root / 'project.yaml').is_file(): break
    else:
        raise ProjectError(f'No project.yaml in {start} or above it. Run /sysml:intake to create the project.')
    data, models = parse((root / 'project.yaml').read_text(encoding='utf-8-sig'))
    if not models: raise ProjectError(f'{root / "project.yaml"} lists no model. Run /sysml:intake.')
    if model is None:
        if len(models) > 1: raise ProjectError(f'Several models: {", ".join(models)}. Say which one (--model <name>).')
        model = next(iter(models))
    if model not in models: raise ProjectError(f'No model "{model}". Models: {", ".join(models)}.')
    m = models[model]
    if not m.get('file'): raise ProjectError(f'Model "{model}" has no "file" in project.yaml.')
    return Project(root, model, (root / m['file']).resolve(), m.get('package', ''), m.get('system_usage', ''), data.get('language', 'English'))
