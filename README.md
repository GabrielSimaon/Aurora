# Aurora MIDI

Player MIDI e karaokê para Windows 10/11 x64. O Aurora reúne reprodução,
playlists, mixagem e ferramentas de acompanhamento em uma aplicação desktop
offline. Versão 0.15.2. O modo econômico entra automaticamente em máquinas com até 8 GB de RAM, até quatro processadores lógicos ou CPU Celeron. Também pode ser ativado com `--low-spec`.

### Reprodução contínua

A saída MIDI nativa do Windows aplica as mudanças do mixer sem recarregar
a música. A prévia usa o sintetizador do navegador e depende da interface.
Durante a reprodução, remover a faixa da lista ou esvaziar a lista deixa a
música atual seguir até o fim. Abrir um backup Aurora durante a execução
cria outra lista e preserva os ajustes em uso. Para restaurar também as
preferências do backup, abra o arquivo com a música parada.

### Pacote portátil abaixo de 500 MB

O pacote de distribuição é gerado separadamente da pasta de desenvolvimento.
Na pasta `resources/app`, execute `npm run build:portable`; a saída fica em
`dist/AuroraMIDI_Leve`, na raiz do projeto. Para escolher outra pasta nova, use
`npm run build:portable -- --out CAMINHO`. O gerador usa apenas Node.js,
recusa sobrescrever pastas existentes e verifica o limite de 500.000.000 bytes
para a pasta **descompactada**.

O pacote mantém o runtime Electron, o motor MIDI, as DLLs gráficas e de áudio,
as licenças e todas as ferramentas musicais. Inclui os idiomas pt-BR, pt-PT e
en-US. Histórico Git, cópias de trabalho, backups, testes e ferramentas de
desenvolvimento ficam fora da distribuição.
Um manifesto SHA-256 permite conferir os arquivos distribuídos.

Para conferir tamanho, hashes e recursos locais do pacote sem dependências:
`npm run test:portable -- ../../dist/AuroraMIDI_Leve --static`.
Sem `--static`, o teste também usa Playwright para abrir o executável,
testar a reprodução da demonstração e verificar os painéis disponíveis.

> **Pacote portátil:** o repositório inclui `AuroraMIDI.exe` e os recursos do
> runtime Electron para Windows. O executável é armazenado com Git LFS; instale
> Git LFS antes de clonar ou execute `git lfs pull` após o clone. Os fontes para
> desenvolvimento ficam em `resources/app`.

## Funcionalidades

- Reproduz MIDI formato 0/1, KAR e RMI, com letras sincronizadas quando
  presentes no arquivo.
- Mantém playlists VPL compatíveis com o VanBasco, listas nomeadas, busca,
  filtros, ordenação, fila “Tocar a seguir” e reprodução contínua.
  A lista rola até a última faixa e aceita VPLs com mais de 500 músicas.
  Use **Abrir VPL** para reler uma lista atualizada e **Localizar MIDIs**
  para procurar arquivos movidos nas subpastas da pasta escolhida.
- Encerra notas e pedais da faixa anterior ao terminar a virada.
- Oferece controles de velocidade e tom, repetição, reprodução aleatória,
  prévia, loop A-B e entrada rápida que ignora silêncios no início e no fim.
- Inclui mixer de 16 canais com volume, panorâmica, mute/solo e programas
  General MIDI; permite guardar mixes e exportar uma cópia MIDI ajustada.
- Exibe letras e análise aproximada de acordes, com cifras,
  diagramas de violão e contagem para a próxima troca.
- Organiza Player, Playlist, Controles, Mixer, Karaokê e Acordes em
  painéis encaixados. Temas, layouts e ajustes são salvos localmente.
- A virada MIDI conecta músicas da fila ou da playlist: estima o andamento
  efetivo de ambas, toca uma variação de dois tempos e procura a entrada do
  acompanhamento na próxima faixa. A entrada pode ser ajustada manualmente.

## Como funciona

O aplicativo é construído com Electron. A interface e os módulos de música
ficam em `resources/app`; `main.cjs` gerencia janelas e operações locais,
enquanto `preload.cjs` expõe à interface uma ponte IPC restrita. O motor MIDI
analisa eventos, tempos, sustain e letras; a saída nativa do Windows usa WinMM
por meio de `midi-bridge.ps1`. A prévia Web Audio é simplificada e pode soar
diferente do sintetizador ou teclado MIDI escolhido.

As músicas e listas são lidas localmente; o aplicativo não envia os arquivos
para servidores. Arquivos de backup `.aurora` preservam dados da sessão e
mixagens; VPL e MIDI exportado são formatos separados e não guardam todos os
ajustes visuais ou de mixagem do backup.

## Como usar

### Executar a versão portátil

No Windows 10/11 x64, abra `AuroraMIDI.exe` na raiz do pacote. O pacote inclui
o runtime necessário e não é um instalador.

### Executar a versão de desenvolvimento

Requisitos: Windows 10/11 x64, Node.js e npm.

```powershell
cd resources/app
npm install
npm start
```

O Aurora abre como aplicação desktop. Para começar, abra um MIDI (`Ctrl+O`)
ou importe uma lista VPL. Use os controles de transporte para reproduzir e
pausar; os painéis de Playlist, Mixer, Karaokê e Acordes ficam
disponíveis pela interface. Na Playlist, use `+` para colocar uma faixa na
fila “Tocar a seguir”. Para uma transição, clique em **Virada** para aguardar
o fim da faixa atual ou em **Confirmar** para iniciá-la imediatamente.

### Testes

Na pasta `resources/app`:

```powershell
npm test
npm run test:leve
npm run test:transport
```

Os testes automatizados usam o Edge e verificam a saída MIDI do Windows. Complete a
verificação de áudio, janelas nativas e dispositivos MIDI em um Windows real.

## Compatibilidade e limites

- A saída de áudio depende do sintetizador Windows ou do dispositivo MIDI
  selecionado; latência e timbres variam entre dispositivos.
- A análise de acordes e a detecção automática do acompanhamento são
  aproximadas. Arranjos ambíguos podem exigir a seleção manual do canal ou
  ajuste do ponto de entrada.
- MIDI formato 2, geração automática de letras e skins/plugins binários do
  VanBasco não são suportados.
- O repositório inclui o executável portátil e o runtime Electron/Chromium;
  respeite também os avisos de licença incluídos no pacote ao redistribuí-lo.

## Autoria e licença

Autoria indicada nos metadados do pacote: **Gabriel Simão**.
Conta associada ao repositório: [@GabrielSimaon](https://github.com/GabrielSimaon).
O código do Aurora é distribuído sob a licença MIT; consulte
[`LICENSE`](LICENSE) e `resources/app/LICENSE_AURORA.txt`.

