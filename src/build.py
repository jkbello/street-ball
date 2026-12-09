# Builds ../index.html (one self-contained page) from these sources.
# Needs: npm i phaser@3 @supabase/supabase-js esbuild @fontsource/lilita-one @fontsource/nunito
import base64, pathlib, subprocess, sys
d = pathlib.Path(__file__).parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else d.parent / 'index.html'
subprocess.run(['node_modules/.bin/esbuild', 'app.js', '--bundle', '--minify', '--format=iife', '--target=es2019', '--outfile=dist/app.js', '--define:process.env.NODE_ENV="production"'], cwd=d, check=True)
f = lambda p: base64.b64encode((d / 'node_modules/@fontsource' / p).read_bytes()).decode()
html = (d / 'index.src.html').read_text()
html = html.replace('__LILITA__', f('lilita-one/files/lilita-one-latin-400-normal.woff2'))
for w in ('600', '800', '900'):
    html = html.replace(f'__N{w}__', f(f'nunito/files/nunito-latin-{w}-normal.woff2'))
html = html.replace('__APP__', (d / 'dist/app.js').read_text().replace('</script>', '<\\/script>'))
out.write_text(html)
print(out, len(html) // 1024, 'KB')
