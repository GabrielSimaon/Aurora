// Build with Node.js only. Never copy the checkout, backups or development tools.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const source = path.resolve(__dirname, '../../..');
const appSource = path.join(source, 'resources/app');
const limit = 500_000_000; // Decimal MB: also below the 500 MiB shown by Windows.
const runtimeFiles = [
  'AuroraMIDI.exe', 'chrome_100_percent.pak', 'chrome_200_percent.pak',
  'd3dcompiler_47.dll', 'dxcompiler.dll', 'electron_wer.dll', 'ffmpeg.dll',
  'icudtl.dat', 'resources.pak', 'snapshot_blob.bin', 'v8_context_snapshot.bin',
  'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll',
  'LICENSE', 'LICENSE_AURORA.txt', 'LICENSES.chromium.html', 'version'
];
const locales = ['en-US.pak', 'pt-BR.pak', 'pt-PT.pak'];
const appDirectories = new Set(['assets']);

function walk(root, prefix = '') {
  return fs.readdirSync(path.join(root, prefix), {withFileTypes: true})
    .flatMap(entry => {
      const relative = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink()) throw Error('Link inesperado: ' + relative);
      return entry.isDirectory() ? walk(root, relative) : [relative];
    }).sort();
}

function build(output) {
  output = path.resolve(output);
  // Permit a new dist directory, but never write over application sources.
  const relative = path.relative(source, output);
  if (!relative || (!relative.startsWith('..' + path.sep) &&
      !path.isAbsolute(relative) && relative.split(path.sep)[0] !== 'dist')) {
    throw Error('Escolha uma pasta nova fora dos fontes ou dentro de dist.');
  }
  if (source.startsWith(output + path.sep)) throw Error('Destino contem os fontes.');
  if (fs.existsSync(output)) throw Error('A pasta de destino ja existe: ' + output);

  const applicationFiles = walk(appSource).filter(file => {
    if (file.includes('/')) return appDirectories.has(file.split('/')[0]);
    return !file.startsWith('tests') && !file.endsWith('.md') &&
      /\.(?:js|cjs|css|html|ps1|cs|json|txt)$/.test(file);
  });
  const files = [
    ...runtimeFiles,
    ...locales.map(file => 'locales/' + file),
    ...applicationFiles.map(file => 'resources/app/' + file)
  ];
  let plannedBytes = 0;
  for (const file of files) {
    const stat = fs.statSync(path.join(source, file));
    if (!stat.isFile()) throw Error('Arquivo obrigatorio invalido: ' + file);
    plannedBytes += stat.size;
  }
  if (plannedBytes >= limit - 1_000_000) throw Error('O pacote ultrapassa o limite de 500 MB.');

  fs.mkdirSync(path.dirname(output), {recursive: true});
  const staging = fs.mkdtempSync(path.join(path.dirname(output), '.aurora-portable-'));
  try {
    for (const file of files) {
      const target = path.join(staging, file);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.copyFileSync(path.join(source, file), target);
    }
    const pkg = JSON.parse(fs.readFileSync(path.join(appSource, 'package.json'), 'utf8'));
    delete pkg.devDependencies;
    delete pkg.scripts;
    fs.writeFileSync(path.join(staging, 'resources/app/package.json'), JSON.stringify(pkg, null, 2) + '\n');
    fs.writeFileSync(path.join(staging, 'COMO_USAR.txt'),
      'Aurora MIDI ' + pkg.version + ' - Portatil leve\r\n\r\n' +
      'Extraia a pasta inteira e abra AuroraMIDI.exe com dois cliques.\r\n' +
      'Mantenha o executavel junto das pastas resources e locales e das DLLs.\r\n' +
      'Nao precisa instalar Node.js, npm ou baixar componentes para tocar MIDI.\r\n' +
      'Copie seus VPLs de uma vez para Documentos\\Aurora MIDI\\Playlists.\r\n' +
      'No painel Playlist, use Atualizar VPLs para mostrar arquivos adicionados com o Aurora aberto.\r\n' +
      'Use Abrir VPL para reler a lista. Se moveu as musicas, use Localizar MIDIs e indique a pasta principal.\r\n' +
      'Inclui o audio nativo do Windows, karaoke, mixer, playlists e acordes de violao.\r\n' +
      'Com ate 8 GB de RAM ou ate 4 processadores logicos, o modo economico e automatico.\r\n' +
      'Para reduzir o trabalho visual, feche os paineis que nao usa ou amplie o karaoke.\r\n' +
      'Para tocar com o relogio independente da interface, mantenha a saida MIDI do Windows.\r\n' +
      'Para interromper a musica, use Pausar ou Parar. Limpar a playlist preserva a faixa em curso.\r\n' +
      'Os timbres MIDI e o motor de audio sao os mesmos da versao original.\r\n' +
      'Nao inclui historico Git, backups, testes nem ferramentas de desenvolvimento.\r\n' +
      'Recursos de idioma do runtime: portugues do Brasil/Portugal e ingles.\r\n');
    const manifest = walk(staging).map(file => {
      const bytes = fs.readFileSync(path.join(staging, file));
      return {file, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex')};
    });
    fs.writeFileSync(path.join(staging, 'package-manifest.json'), JSON.stringify({
      version: pkg.version, maxBytes: limit, locales, files: manifest
    }, null, 2) + '\n');
    const bytes = walk(staging).reduce((sum, file) => sum + fs.statSync(path.join(staging, file)).size, 0);
    if (bytes >= limit) throw Error('O pacote ultrapassa o limite de 500 MB.');
    fs.renameSync(staging, output);
    return {output, bytes, MB: +(bytes / 1_000_000).toFixed(2), files: manifest.length + 1};
  } catch (error) {
    // Delete only the temporary directory this invocation just created.
    fs.rmSync(staging, {recursive: true, force: true});
    throw error;
  }
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--out')) {
      throw Error('Uso: node dev-tools/build-portable.cjs [--out PASTA_NOVA]');
    }
    console.log(JSON.stringify(build(args[1] || path.join(source, 'dist/AuroraMIDI_Leve')), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {build};
