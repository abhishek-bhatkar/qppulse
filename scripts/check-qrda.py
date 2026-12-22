"""Run the pinned CMS 2026 QRDA III schema and both Schematron phases locally."""
import argparse
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from lxml import etree, isoschematron

SHA256 = "e37006a9c356a7ffd061e1982444077016462b84bdecc08e1d7c82b9c036e5e3"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("support_zip", type=Path)
parser.add_argument("files", nargs="*", type=Path, help="Omit to test CMS examples and synthetic demos")
args = parser.parse_args()
if hashlib.sha256(args.support_zip.read_bytes()).hexdigest() != SHA256:
    parser.error("Unexpected support archive. Review CMS version and digest before changing the pin.")


def compile_rules(folder, phase):
    source, = folder.glob("*.sch")
    rules = isoschematron.Schematron(etree.parse(str(source)), phase=phase, store_xslt=True)
    # Resolve the CMS vocabulary relative to the compiled stylesheet.
    path = folder / (phase + ".xsl")
    rules.validator_xslt.write(str(path))
    return etree.XSLT(etree.parse(str(path)), access_control=etree.XSLTAccessControl(
        read_network=False, write_network=False, write_file=False, create_dir=False))


def check(path):
    doc = etree.parse(str(path), etree.XMLParser(resolve_entities=False, no_network=True))
    if doc.docinfo.doctype:
        raise ValueError("DOCTYPE is unsupported")
    valid = schema.validate(doc)
    print(path.name, "XSD", "pass" if valid else "fail")
    for issue in schema.error_log:
        print("  line", issue.line, issue.type_name)
    for phase, transform in phases.items():
        result = transform(doc)
        if not result.xpath('count(//*[local-name()="fired-rule"])'):
            raise ValueError("No rules fired")
        issues = result.xpath('//*[local-name()="failed-assert"]')
        print(" ", phase, len(issues))
        if issues and phase == "errors":
            valid = False
            for issue in issues[:3]:
                print("   ", " ".join("".join(issue.itertext()).split())[:200])
    return valid


with TemporaryDirectory() as directory:
    root = Path(directory)
    with ZipFile(args.support_zip) as archive:
        archive.extractall(root)
    schema = etree.XMLSchema(etree.parse(str(root / "Schema/CDA/infrastructure/cda/CDA_SDTC.xsd")))
    phases = {name: compile_rules(root / "Schematron", name) for name in ("errors", "warnings")}
    if args.files:
        checks = [check(path) for path in args.files]
    else:
        examples = sorted((root / "Sample Files").glob("*.xml"))
        demos = sorted((Path(__file__).resolve().parents[1] / "public/samples").glob("*.xml"))
        positive = Path(__file__).resolve().parents[1] / "public/samples/verified-quality.xml"
        demos.remove(positive)
        if len(examples) != 5 or len(demos) != 4:
            parser.error("Review the changed fixture set")
        checks = [check(path) for path in [*examples, positive]] + [not check(path) for path in demos]
    raise SystemExit(0 if all(checks) else 1)
