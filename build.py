from pathlib import Path

root = Path(__file__).resolve().parent
src = root / 'src'


def read(path):
    return path.read_text(encoding='utf-8')


def embedded(name, path):
    data = read(path).replace('</', '<\\/')
    return f'<script type="application/json" id="{name}">{data}</script>'


styles = 'font style workspace local desk session'.split()
modules = 'icons english i18n music audio io producer ui editor panels desk desktop roll mixing analysis audio-tools mastering producer-actions handoff coproducer online separate session account'.split()
licenses = ''.join(read(root / f'{name}-LICENSE.txt') for name in ('Lucide', 'Manrope', 'fflate'))
parts = [
    '''<!doctype html><html lang="uk"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="theme-color" content="#151b25"><title>Universal Studio 0.17 · Offline</title>
<style>''',
    *(read(src / f'{name}.css') for name in styles),
    '''</style><body><div id="app"></div><div id="toast" role="status"></div>
<dialog id="modal"></dialog><input type="file" id="files" hidden multiple
accept=".wav,.mp3,.ogg,.flac,.m4a,.mp4,.webm,.mov,.zip,.mid,.midi,.json" onchange="importFiles(this).catch(fail)">''',
    embedded('pack', src / 'pack.json'),
    '<script>/*' + licenses + '*/' + read(src / 'fflate.js') + '</script><script>',
    read(src / 'mix-plan.mjs').replace('\nexport ', '\n'),
    *(read(src / f'{name}.js') for name in modules),
    '</script></body></html>',
]
(root / 'dist').mkdir(exist_ok=True)
(root / 'dist' / 'Studio.html').write_text('\n'.join(parts), encoding='utf-8', newline='\n')
