"""Bundle a self-contained review tool from verified browser dependencies."""
import gzip
import argparse
import base64
import hashlib
import html
import io
from pathlib import Path
import re
import tarfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
PINS = {
    'exceljs': ('4.4.0', 'XctvKaEMaj1Ii9oDOqbW/6e1gXknSY4g/aLCDicOXqBE4M0nRWkUu0PTp++UPNzoFY12BNHMfs/VadKIS6llvg=='),
    'jspdf': ('4.2.1', 'YyAXyvnmjTbR4bHQRLzex3CuINCDlQnBqoSYyjJwTP2x9jDLuKDzy7aKUl0hgx3uhcl7xzg32agn5vlie6HIlQ=='),
    'pdfjs-dist': ('6.5.438', 'vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA=='),
}


def package(name, cache):
    version, digest = PINS[name]
    path = cache / (name + '.tgz') if cache else None
    if path:
        data = path.read_bytes()
    else:
        url = f'https://registry.npmjs.org/{name}/-/{name}-{version}.tgz'
        with urlopen(url, timeout=60) as response:
            data = response.read()
    if hashlib.sha512(data).digest() != base64.b64decode(digest):
        raise ValueError(f'Integrity check failed for {name}')
    return tarfile.open(fileobj=io.BytesIO(data), mode='r:gz')


def encode(archive, path):
    return base64.b64encode(archive.extractfile('package/' + path).read()).decode()


def bundle(cache):
    page = (ROOT / 'index.html').read_text(encoding='utf-8')
    ribbon_css = (ROOT / 'ribbon.css').read_text(encoding='utf-8')
    ribbon_css += '\n' + (ROOT / 'markup.css').read_text(encoding='utf-8')
    page = page.replace('<link rel="stylesheet" href="markup.css" />', '')
    page, links = re.subn(r'<link rel="stylesheet" href="ribbon\.css"\s*/?>',
                          lambda _: '<style>' + ribbon_css + '</style>', page)
    if links != 1 or '</style' in ribbon_css.lower():
        raise ValueError('Could not inline the ribbon stylesheet')
    app = (ROOT / 'app.js').read_text(encoding='utf-8')
    engine = (ROOT / 'engine.js').read_text(encoding='utf-8')
    with package('jspdf', cache) as writer, package('pdfjs-dist', cache) as reader, package('exceljs', cache) as xlsx:
        page = page.replace('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
                            'data:text/javascript;base64,' + encode(xlsx, 'dist/exceljs.min.js'))
        lib = encode(writer, 'dist/jspdf.umd.min.js')
        page = page.replace('https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
                            'data:text/javascript;base64,' + lib)
        for name in ('pdf.min.mjs', 'pdf.worker.min.mjs'):
            path = 'legacy/build/' + name
            url = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/' + path
            app = app.replace('"'+url+'"', 'moduleURL("'+encode(reader, path)+'")')
        licenses = '\n'.join(a.extractfile('package/LICENSE').read().decode()
                             for a in (writer, reader, xlsx))
    writer = gzip.decompress((ROOT / "vendor/pdf-writer.js.gz").read_bytes())
    page = page.replace("vendor/pdf-writer.js", "data:text/javascript;base64," + base64.b64encode(writer).decode())
    licenses += "\n" + (ROOT / "vendor/pdf-writer.LICENSE").read_text()
    helper = """function moduleURL(data){
      return URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],
        {type:'text/javascript'}))
    }"""
    register = (ROOT / 'register.js').read_text(encoding='utf-8')
    for name, source in [('app.js', helper + '\n' + app), ('engine.js', engine),
                         ('digits.js', (ROOT / 'digits.js').read_text(encoding='utf-8')),
                         ('optics.js', (ROOT / 'optics.js').read_text(encoding='utf-8')),
                         ('register.js', register),
                         ('classify.js', (ROOT / 'classify.js').read_text(encoding='utf-8')),
                         ('boq.js', (ROOT / 'boq.js').read_text(encoding='utf-8')),
                         ('workshop.js', (ROOT / 'workshop.js').read_text(encoding='utf-8')),
                         ('precision.js', (ROOT / 'precision.js').read_text(encoding='utf-8')),
                         ('annotations.js', (ROOT / 'annotations.js').read_text(encoding='utf-8')),
                         ('markup.js', (ROOT / 'markup.js').read_text(encoding='utf-8')),
                         ('desk.js', (ROOT / 'desk.js').read_text(encoding='utf-8')),
                         ('ribbon.js', (ROOT / 'ribbon.js').read_text(encoding='utf-8')),
                         ('projects.js', (ROOT / 'projects.js').read_text(encoding='utf-8'))]:
        if '</script' in source.lower():
            raise ValueError('Unexpected script terminator')
        page = page.replace(f'<script src="{name}"></script>', '<script>'+source+'</script>')
    if 'cdn.jsdelivr.net' in page or re.search(r'<script src="(?!data:)', page):
        raise ValueError('Unbundled dependency')
    policy = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: data:; style-src 'unsafe-inline'; worker-src blob:; img-src data: blob:; font-src blob: data:; connect-src blob: data:; base-uri 'none'; form-action 'none'">"""
    page = page.replace('<head>', '<head>'+policy).replace('LOCAL PROCESSING', 'OFFLINE BUILD')
    return page.replace('</body>', '<template id="licenses">'+html.escape(licenses)+'</template></body>')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='Directory with jspdf.tgz and pdfjs-dist.tgz')
    parser.add_argument('--output', type=Path, default=Path('Redline-Review.html'))
    args = parser.parse_args()
    args.output.write_text(bundle(args.cache), encoding='utf-8')
