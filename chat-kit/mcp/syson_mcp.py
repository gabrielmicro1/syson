"""MCP server (stdio) that lets the agent act on a local SysON: find elements, read and upload the project's walkthrough.

The walkthrough is how the agent shows things: each step opens a view and selects elements by qualified name, and the
engineer walks it in SysON's Walkthrough panel (or from the Chat panel's "Show in SysON" button).

Standard library only. SysON address: env SYSON_URL (default http://localhost:8081). Run: python -I syson_mcp.py
"""
import json
import os
import sys
import urllib.request
import uuid

BASE = os.environ.get('SYSON_URL', 'http://localhost:8081').rstrip('/')
HEADERS = {'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'mcp', 'Cookie': 'XSRF-TOKEN=mcp'}
VIEW_TYPES = ['General View', 'Interconnection View', 'Action Flow View', 'State Transition View', 'Requirements Table View']


def gql(query, variables):
    req = urllib.request.Request(BASE + '/api/graphql', data=json.dumps({'query': query, 'variables': variables}).encode(), headers=HEADERS)
    with urllib.request.urlopen(req, timeout=600) as r:
        out = json.load(r)
    if out.get('errors'):
        raise RuntimeError('; '.join(e.get('message', '') for e in out['errors']))
    return out['data']


PINNED = os.environ.get('SYSON_EDITING_CONTEXT')


def check_project(ec):
    """A clear error when SysON has no such project (for example after its database was reset), before any tool runs."""
    if not ec:
        raise RuntimeError('No SysON project given (editing_context_id).')
    if not gql('query p($e:ID!){viewer{editingContext(editingContextId:$e){id}}}', {'e': ec})['viewer']['editingContext']:
        raise RuntimeError(f'SysON has no project with editing context id {ec}. It may have been rebuilt from its file; '
                           'use the id given in the chat system prompt.')


def search(ec, text, whole_word=False):
    d = gql('query s($e:ID!,$q:SearchQuery!){viewer{editingContext(editingContextId:$e){search(query:$q){__typename '
            '... on SearchSuccessPayload{result{matches{id label kind}}}}}}}',
            {'e': ec, 'q': {'text': text, 'matchCase': True, 'matchWholeWord': whole_word, 'useRegularExpression': False,
                            'searchInAttributes': False, 'searchInLibraries': False}})
    res = d['viewer']['editingContext']['search']
    return (res.get('result') or {}).get('matches', [])


def last_segment(qualified_name):
    parts, cur, quoted = [], '', False
    i = 0
    while i < len(qualified_name):
        c = qualified_name[i]
        if c == "'":
            quoted = not quoted
        elif not quoted and qualified_name.startswith('::', i):
            parts.append(cur); cur = ''; i += 2; continue
        else:
            cur += c
        i += 1
    parts.append(cur)
    return parts[-1]


def representation_labels(ec):
    labels, after = set(), None
    while True:
        d = gql('query r($e:ID!,$a:String){viewer{editingContext(editingContextId:$e){representations(first:200, after:$a){'
                'edges{node{label}} pageInfo{hasNextPage endCursor}}}}}', {'e': ec, 'a': after})
        con = d['viewer']['editingContext']['representations']
        labels.update(e['node']['label'] for e in con['edges'])
        if not con['pageInfo']['hasNextPage']:
            return labels
        after = con['pageInfo']['endCursor']


def ensure_diagram(ec, view_qn, view_type, existing):
    """Creates the diagram of a non-general view before the walkthrough does: the walkthrough's own creation leaves
    Interconnection, Action Flow and State Transition diagrams empty."""
    name = last_segment(view_qn)
    if name in existing:
        return None
    views = [m for m in search(ec, name) if m['kind'].endswith('ViewUsage') and m['label'] == name]
    if len(views) != 1:
        return f'{view_qn}: {len(views)} views of that name found'
    descs = gql('query r($e:ID!,$o:ID!){viewer{editingContext(editingContextId:$e){representationDescriptions(objectId:$o){'
                'edges{node{id label}}}}}}', {'e': ec, 'o': views[0]['id']})['viewer']['editingContext']['representationDescriptions']['edges']
    desc = [x['node'] for x in descs if x['node']['label'] == view_type]
    if not desc:
        return f'{view_qn}: no {view_type} for this view'
    r = gql('mutation c($i:CreateRepresentationInput!){createRepresentation(input:$i){__typename ... on ErrorPayload{messages{body}}}}',
            {'i': {'id': str(uuid.uuid4()), 'editingContextId': ec, 'objectId': views[0]['id'],
                   'representationDescriptionId': desc[0]['id'], 'representationName': name}})['createRepresentation']
    existing.add(name)
    return None if r['__typename'].endswith('SuccessPayload') else f'{view_qn}: {r}'


def upload_walkthrough(a):
    ec, wt = a['editing_context_id'], a['walkthrough']
    if isinstance(wt, str):
        wt = json.loads(wt)
    existing, notes = representation_labels(ec), []
    for step in wt.get('steps', []):
        vtype = step.pop('view_type', None)
        if step.get('view') and vtype and vtype != 'General View':
            note = ensure_diagram(ec, step['view'], vtype, existing)
            if note:
                notes.append(note)
    wt.setdefault('version', 1)
    r = gql('mutation u($i:UploadWalkthroughInput!){uploadWalkthrough(input:$i){__typename '
            '... on UploadWalkthroughSuccessPayload{notFound warnings} ... on ErrorPayload{messages{body}}}}',
            {'i': {'id': str(uuid.uuid4()), 'editingContextId': ec, 'content': json.dumps(wt)}})['uploadWalkthrough']
    if r['__typename'] == 'ErrorPayload':
        return {'uploaded': False, 'errors': [m['body'] for m in r['messages']]}
    return {'uploaded': True, 'steps': len(wt.get('steps', [])), 'notFound': r['notFound'], 'warnings': r['warnings'] + notes}


def get_walkthrough(a):
    d = gql('query w($e:ID!){viewer{editingContext(editingContextId:$e){walkthrough{title steps{title text representationId notFound}}}}}',
            {'e': a['editing_context_id']})
    return d['viewer']['editingContext']['walkthrough'] or {'walkthrough': None}


def find_elements(a):
    ms = search(a['editing_context_id'], a['text'], bool(a.get('whole_word')))
    for m in ms:
        m['kind'] = m['kind'].split('entity=')[-1]
    if a.get('kind'):
        ms = [m for m in ms if m['kind'].endswith(a['kind'])]
    return {'count': len(ms), 'matches': [{'label': m['label'], 'kind': m['kind']} for m in ms[:50]]}


EC = {'type': 'string', 'description': 'SysON editing context id of the project (given in the chat system prompt).'}
TOOLS = {
    'upload_walkthrough': (upload_walkthrough, {
        'description': 'Show the engineer something in SysON: set the project\'s walkthrough (it replaces the current one). '
                       'Each step opens a view and selects elements. view and select use full qualified names from the root '
                       "package, with quotes for names with spaces, e.g. Root::Pkg::'My View'. Give view_type (as typed in the file: "
                       f"{', '.join(VIEW_TYPES)}) for every step that has a view. text is markdown: say what it is and what to check. "
                       'After upload, check notFound: names that did not resolve. The engineer opens it with the Show in SysON button in the chat.',
        'inputSchema': {'type': 'object', 'required': ['editing_context_id', 'walkthrough'], 'properties': {
            'editing_context_id': EC,
            'walkthrough': {'type': 'object', 'required': ['title', 'steps'], 'properties': {
                'title': {'type': 'string'},
                'steps': {'type': 'array', 'items': {'type': 'object', 'required': ['title', 'text'], 'properties': {
                    'title': {'type': 'string'}, 'text': {'type': 'string'},
                    'view': {'type': 'string', 'description': 'Qualified name of a view usage'},
                    'view_type': {'type': 'string', 'enum': VIEW_TYPES},
                    'select': {'type': 'array', 'items': {'type': 'string'}, 'description': 'Qualified names to select'}}}}}}}}}),
    'get_walkthrough': (get_walkthrough, {
        'description': 'Read the project\'s current walkthrough as SysON resolved it (step titles, texts, names not found).',
        'inputSchema': {'type': 'object', 'required': ['editing_context_id'], 'properties': {'editing_context_id': EC}}}),
    'find_elements': (find_elements, {
        'description': 'Search the SysON project for elements whose name contains text (to check a name exists in SysON).',
        'inputSchema': {'type': 'object', 'required': ['editing_context_id', 'text'], 'properties': {
            'editing_context_id': EC, 'text': {'type': 'string'}, 'whole_word': {'type': 'boolean'},
            'kind': {'type': 'string', 'description': 'Optional kind suffix, e.g. ViewUsage, PartUsage, RequirementUsage'}}}}),
}


def unpinned_spec(spec):
    """The tool as Claude sees it when this server is pinned to one project: no project id to pass, it is this one."""
    schema = dict(spec['inputSchema'])
    schema['properties'] = {k: v for k, v in schema['properties'].items() if k != 'editing_context_id'}
    schema['required'] = [r for r in schema.get('required', []) if r != 'editing_context_id']
    return {**spec, 'inputSchema': schema}


def reply(mid, result=None, error=None):
    msg = {'jsonrpc': '2.0', 'id': mid}
    if error is not None:
        msg['error'] = error
    else:
        msg['result'] = result
    sys.stdout.write(json.dumps(msg) + '\n'); sys.stdout.flush()


def main():
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            m = json.loads(line)
        except ValueError:
            continue
        mid, method = m.get('id'), m.get('method')
        if method == 'initialize':
            reply(mid, {'protocolVersion': m.get('params', {}).get('protocolVersion', '2025-06-18'),
                        'capabilities': {'tools': {}}, 'serverInfo': {'name': 'syson', 'version': '0.1.0'}})
        elif method == 'tools/list':
            reply(mid, {'tools': [{'name': n, **(unpinned_spec(spec) if PINNED else spec)} for n, (_, spec) in TOOLS.items()]})
        elif method == 'tools/call':
            p = m.get('params', {})
            fn = TOOLS.get(p.get('name'), (None,))[0]
            if not fn:
                reply(mid, error={'code': -32602, 'message': 'unknown tool'}); continue
            args = p.get('arguments') or {}
            if PINNED:  # the bridge runs one server per SysON project: always that project
                args['editing_context_id'] = PINNED
            try:
                check_project(args.get('editing_context_id'))
                out, err = fn(args), False
            except Exception as e:  # reported to the agent, not raised
                out, err = {'error': str(e)}, True
            reply(mid, {'content': [{'type': 'text', 'text': json.dumps(out, ensure_ascii=False)}], 'isError': err})
        elif method == 'ping':
            reply(mid, {})
        elif mid is not None:
            reply(mid, error={'code': -32601, 'message': 'method not found'})


if __name__ == '__main__':
    main()
