"""Build browser validation resources from the reviewed CMS archive and converter."""
import hashlib
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

archive, converter = map(Path, sys.argv[1:])
if hashlib.sha256(archive.read_bytes()).hexdigest() != 'e37006a9c356a7ffd061e1982444077016462b84bdecc08e1d7c82b9c036e5e3':
    raise ValueError('Unreviewed CMS support archive')
out = Path(__file__).resolve().parents[1] / 'src/core/cms'
out.mkdir(exist_ok=True)
with ZipFile(archive) as z:
    schemas = {Path(f).name: re.sub(r'schemaLocation="[^"]*/', 'schemaLocation="', z.read(f).decode())
               for f in z.namelist() if f.endswith('.xsd')}
    source = z.read(next(f for f in z.namelist() if f.endswith('.sch'))).decode()
    sch = ET.fromstring(source)
    voc = ET.fromstring(z.read('Schematron/voc.xml'))

namespaces = {n.get('prefix'): n.get('uri') for n in sch.findall('{*}ns')}
vocabulary = {s.get('valueSetOid'): [c.get('value') for c in s.findall('{*}code')] for s in voc}


def lookup(match):
    attr, oid = match.groups()
    return '(' + ' or '.join(f"@{attr}='{value}'" for value in vocabulary[oid]) + ')'


# Expand the pinned document's XPath 1.0 lets and local vocabulary predicates.
checks = []
for phase in sch.findall('{*}phase'):
    for active in phase.findall('{*}active'):
        pattern = sch.find("{*}pattern[@id='%s']" % active.get('pattern'))
        for rule in pattern.findall('{*}rule'):
            variables = {}
            def expand(expr):
                return re.sub(r'\$([\w-]+)', lambda m: '(' + variables[m[1]] + ')', expr)
            for var in pattern.findall('{*}let') + rule.findall('{*}let'):
                variables[var.get('name')] = expand(var.get('value'))
            paths = [x.strip() for x in rule.get('context').split('|')]
            context = '|'.join(x if x.startswith('/') else '//' + x for x in paths)
            for assertion in rule.findall('{*}assert'):
                test = re.sub(r"@(\w+)=document\('voc.xml'\)/voc:systems/voc:system\[@valueSetOid='([\d.]+)'\]/voc:code/@value",
                              lookup, expand(assertion.get('test')))
                if 'document(' in test:
                    raise ValueError(test)
                checks.append(dict(phase=phase.get('id'), id=assertion.get('id'),
                                   query=f'({context})[not({test})]', message=' '.join(assertion.itertext()).strip()))
if len(checks) != 425 or len(schemas) != 8:
    raise ValueError('Review changed CMS rules')
notice = source.split('<!--')[1].split('-->')[0]
(out / 'structure.json').write_text(json.dumps(dict(notice=notice, namespaces=namespaces, schemas=schemas, checks=checks), indent=2)+'\n')

mapping = dict(initialPopulationUuid='IPOP', denominatorUuid='DENOM', numeratorUuid='NUMER',
               denominatorExclusionUuid='DENEX', denominatorExceptionUuid='DENEXCEP')
population_ids = {}
measures = converter / 'commons/src/main/resources/measures-data.json'
if hashlib.sha256(measures.read_bytes()).hexdigest() != '90502a8cf9122b79777f0a97218427f01e8d724d9867f30de845fa57f5247d18':
    raise ValueError('Unreviewed CMS population mapping')
for m in json.loads(measures.read_text()):
    if m.get('eMeasureUuid') and m['metricType'] == 'singlePerformanceRate' and len(m['strata']) == 1:
        ids = {k: v for k, v in m['strata'][0]['eMeasureUuids'].items() if k != 'strata'}
        if set(ids) <= mapping.keys():
            population_ids[m['eMeasureUuid'].upper()] = {mapping[k]: v.upper() for k, v in ids.items()}
(out / 'populations.json').write_text(json.dumps(population_ids, indent=2, sort_keys=True)+'\n')
