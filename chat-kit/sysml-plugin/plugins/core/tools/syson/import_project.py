"""Import a model into a new SysON project and create diagrams for named views (no browser needed).
Usage: python import_project.py <model.sysml> <project name> <view name>|<desc label> [...]"""
import json, sys, uuid, urllib.request

BASE = 'http://localhost:8080'


def g(q, v=None):
    req = urllib.request.Request(BASE + '/api/graphql', data=json.dumps({'query': q, 'variables': v or {}}).encode(),
                                 headers={'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=300))


def upload(ecid, path):
    text = open(path, 'rb').read()
    ops = json.dumps({'query': 'mutation uploadDocument($input: UploadDocumentInput!) {uploadDocument(input:$input){__typename ... on ErrorPayload{messages{body level}} ... on UploadDocumentSuccessPayload{report}}}',
                      'variables': {'input': {'id': str(uuid.uuid4()), 'editingContextId': ecid, 'file': None, 'readOnly': False}}})
    b = uuid.uuid4().hex
    parts = []
    for name, val, fn in (('operations', ops.encode(), None), ('map', b'{"0":"variables.file"}', None), ('0', text, path.split('/')[-1].split('\\')[-1])):
        h = f'--{b}\r\nContent-Disposition: form-data; name="{name}"' + (f'; filename="{fn}"\r\nContent-Type: text/plain' if fn else '') + '\r\n\r\n'
        parts.append(h.encode() + val + b'\r\n')
    body = b''.join(parts) + f'--{b}--\r\n'.encode()
    req = urllib.request.Request(BASE + '/api/graphql/upload', data=body, headers={'Content-Type': f'multipart/form-data; boundary={b}', 'X-XSRF-TOKEN': 'abc123', 'Cookie': 'XSRF-TOKEN=abc123'})
    return json.load(urllib.request.urlopen(req, timeout=600))


def main():
    model, pname, views = sys.argv[1], sys.argv[2], sys.argv[3:]
    cp = g('mutation c($input:CreateProjectInput!){createProject(input:$input){__typename ... on CreateProjectSuccessPayload{project{id}} ... on ErrorPayload{messages{body}}}}',
           {'input': {'id': str(uuid.uuid4()), 'name': pname, 'templateId': 'blank-project', 'libraryIds': []}})
    pid = cp['data']['createProject']['project']['id']
    ec = g('query q($p:ID!){viewer{project(projectId:$p){currentEditingContext{id}}}}', {'p': pid})
    ecid = ec['data']['viewer']['project']['currentEditingContext']['id']
    up = upload(ecid, model)
    rep = up.get('data', {}).get('uploadDocument', up)
    print('project', pid)
    print('upload', rep.get('__typename'), '| report:', (rep.get('report') or '')[:1500], rep.get('messages'))
    for item in views:
        name, label = item.split('|')
        f = g('query s($e:ID!,$q:SearchQuery!){viewer{editingContext(editingContextId:$e){search(query:$q){__typename ... on SearchSuccessPayload{result{matches{id label kind}}}}}}}',
              {'e': ecid, 'q': {'text': name, 'matchCase': True, 'matchWholeWord': True, 'useRegularExpression': False, 'searchInAttributes': False, 'searchInLibraries': False}})
        ms = [m for m in f['data']['viewer']['editingContext']['search']['result']['matches'] if m['kind'].endswith('ViewUsage')]
        if len(ms) > 1:   # whole-word search also finds longer names that contain this one ('UC-012 X' and 'UC-012 X - System')
            ms = [m for m in ms if m['label'] == name] or ms
        if len(ms) != 1:
            print(name, 'matches', len(ms)); continue
        d = g('query r($e:ID!,$o:ID!){viewer{editingContext(editingContextId:$e){representationDescriptions(objectId:$o){edges{node{id label}}}}}}', {'e': ecid, 'o': ms[0]['id']})
        desc = [e['node'] for e in d['data']['viewer']['editingContext']['representationDescriptions']['edges'] if e['node']['label'] == label]
        if not desc:
            print(name, 'no desc'); continue
        c = g('mutation c($input:CreateRepresentationInput!){createRepresentation(input:$input){__typename ... on CreateRepresentationSuccessPayload{representation{id label}} ... on ErrorPayload{messages{body}}}}',
              {'input': {'id': str(uuid.uuid4()), 'editingContextId': ecid, 'objectId': ms[0]['id'], 'representationDescriptionId': desc[0]['id'], 'representationName': name}})
        r = c['data']['createRepresentation']
        print(name, '->', r.get('representation', {}).get('id') if r.get('representation') else r)
    print(f'URL: {BASE}/projects/{pid}/edit')


main()
