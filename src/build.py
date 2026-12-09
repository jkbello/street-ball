# Builds ../index.html (one self-contained page) from these sources.
# Needs: npm i @supabase/supabase-js esbuild @fontsource/baloo-2   (run inside src/)
import base64, pathlib, subprocess
d = pathlib.Path(__file__).parent
subprocess.run(['node_modules/.bin/esbuild', 'app.js', '--bundle', '--minify', '--format=iife', '--target=es2019', '--outfile=dist/app.js'], cwd=d, check=True)
fonts = d/'node_modules/@fontsource/baloo-2/files'
html = (d/'index.src.html').read_text()
for w in ('600', '700', '800'):
    html = html.replace(f'__F{w}__', base64.b64encode((fonts/f'baloo-2-latin-{w}-normal.woff2').read_bytes()).decode())
html = html.replace('__APP__', (d/'dist/app.js').read_text().replace('</script>', '<\\/script>'))
(d.parent/'index.html').write_text(html)
print('index.html', len(html)//1024, 'KB')
