# Builds the site from these sources:
#   ../index.html  one page with the app (home, picking, menus), fonts inlined
#   ../game.js     the match (trimmed Phaser + pitch), fetched in the background
# Needs: npm i phaser@3 @supabase/supabase-js esbuild @fontsource/lilita-one @fontsource/nunito
import base64, hashlib, pathlib, subprocess, sys
d = pathlib.Path(__file__).parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else d.parent / 'index.html'
game = out.parent / 'game.js'
es = 'node_modules/.bin/esbuild'
flags = ['--bundle', '--minify', '--target=es2019', '--define:process.env.NODE_ENV="production"']
subprocess.run(['node', 'build-game.mjs', str(game)], cwd=d, check=True)
v = hashlib.sha1(game.read_bytes()).hexdigest()[:10]
subprocess.run([es, 'app.js', *flags, '--format=iife', f'--define:GAME_V="{v}"', '--outfile=dist/app.js'], cwd=d, check=True)
f = lambda p: base64.b64encode((d / 'node_modules/@fontsource' / p).read_bytes()).decode()
html = (d / 'index.src.html').read_text()
html = html.replace('__LILITA__', f('lilita-one/files/lilita-one-latin-400-normal.woff2'))
for w in ('600', '800', '900'):
    html = html.replace(f'__N{w}__', f(f'nunito/files/nunito-latin-{w}-normal.woff2'))
html = html.replace('__APP__', (d / 'dist/app.js').read_text().replace('</script>', '<\\/script>'))
out.write_text(html)
print(out, len(html) // 1024, 'KB +', game.name, game.stat().st_size // 1024, 'KB')
