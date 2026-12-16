"""Import a .sysml model into a new SysON project, for the setup of the chat panel.
Usage: python -I import_model.py <model.sysml> <project name> [--syson http://localhost:8081]
Prints one line of JSON: {"project": <project id>, "editingContext": <editing context id>}. The editing context id is
what the bridge needs for live sync."""
import json, sys, uuid, urllib.request

args = sys.argv[1:]
BASE = 'http://localhost:8081'
if '--syson' in args:
    i = args.index('--syson'); BASE = args[i + 1].rstrip('/'); del args[i:i + 2]
if len(args) != 2:
    sys.exit(__doc__)
MODEL, NAME = args


def gql(query, variables):
    req = urllib.request.Request(BASE + '/api/graphql', data=json.dumps({'query': query, 'variables': variables}).encode(),
                                 headers={'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=300))


def upload(ec, path):
    text = open(path, 'rb').read()
    ops = json.dumps({'query': 'mutation uploadDocument($input: UploadDocumentInput!) {uploadDocument(input:$input){__typename '
                               '... on ErrorPayload{messages{body level}} ... on UploadDocumentSuccessPayload{report}}}',
                      'variables': {'input': {'id': str(uuid.uuid4()), 'editingContextId': ec, 'file': None, 'readOnly': False}}})
    b = uuid.uuid4().hex
    name = path.replace('\\', '/').split('/')[-1]
    parts = []
    for field, val, fn in (('operations', ops.encode(), None), ('map', b'{"0":"variables.file"}', None), ('0', text, name)):
        h = f'--{b}\r\nContent-Disposition: form-data; name="{field}"' + (f'; filename="{fn}"\r\nContent-Type: text/plain' if fn else '') + '\r\n\r\n'
        parts.append(h.encode() + val + b'\r\n')
    body = b''.join(parts) + f'--{b}--\r\n'.encode()
    req = urllib.request.Request(BASE + '/api/graphql/upload', data=body, headers={
        'Content-Type': f'multipart/form-data; boundary={b}', 'X-XSRF-TOKEN': 'abc123', 'Cookie': 'XSRF-TOKEN=abc123'})
    return json.load(urllib.request.urlopen(req, timeout=600))


cp = gql('mutation c($input:CreateProjectInput!){createProject(input:$input){__typename ... on CreateProjectSuccessPayload{project{id}} '
         '... on ErrorPayload{messages{body}}}}',
         {'input': {'id': str(uuid.uuid4()), 'name': NAME, 'templateId': 'blank-project', 'libraryIds': []}})
created = cp.get('data', {}).get('createProject', {})
if 'project' not in created:
    sys.exit(f'Could not create the SysON project: {created or cp}')
pid = created['project']['id']
ec = gql('query q($p:ID!){viewer{project(projectId:$p){currentEditingContext{id}}}}', {'p': pid})
ec = ec['data']['viewer']['project']['currentEditingContext']['id']
up = upload(ec, MODEL).get('data', {}).get('uploadDocument', {})
if up.get('__typename') != 'UploadDocumentSuccessPayload':
    sys.exit(f'SysON did not take the model: {up}')
print(json.dumps({'project': pid, 'editingContext': ec}))
