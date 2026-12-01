# Geolocalização e mapas

Adaptação do material "Expo e Java: Geolocalização e Mapas" ao LabControl. O material usa uma entidade didática `Location` com backend Java/H2. Aqui o backend é a API ASP.NET do LabControl, e as coordenadas foram associadas aos modelos que já existem: **planta**, **máquina** e **ocorrência**.

O mapa não usa dados fictícios: toda posição vem da API ou de uma leitura feita no aparelho.

## O que a coordenada representa

| Dado | Significado | Onde fica |
|---|---|---|
| Posição atual | Onde o usuário está agora | Só na memória da tela do mapa. Não é gravada nem enviada. |
| Posição da planta | Onde fica o laboratório/planta | API: `Plant.latitude` e `Plant.longitude` |
| Posição exata da máquina | Onde o equipamento está, quando fixado | SQLite `machine_locations` (só no aparelho) |
| Posição da ocorrência | Onde o técnico estava ao registrar | SQLite `occurrences` e, no envio, a API |

A máquina na API só tem `posX`/`posY`, a posição na planta baixa, que não são coordenadas geográficas. Por isso a posição de uma máquina vem, nesta ordem:

1. **Fixada no aparelho** (`device`): posição exata gravada com "Fixar aqui".
2. **Planta** (`plant`): a posição da planta onde a máquina está.
3. Sem nenhuma das duas, a máquina aparece em "Máquinas sem localização".

## Telas

**Mapa das máquinas** (`app/(tabs)/MachineMap`), aberto pelo botão "Ver no mapa" na tela Máquinas:

1. **Minha localização**: pede a permissão e mostra a posição (marcador azul), a precisão e o círculo de precisão.
2. **Carregar máquinas**: busca as plantas (`GET /plants`) e as máquinas de cada uma (`GET /machines/plant/{id}`), com o cache offline já existente. Cada planta com posição vira um marcador verde-escuro com o número de máquinas. Máquinas fixadas no aparelho têm marcador próprio, colorido por status: verde ativo, laranja atenção, vermelho erro, cinza inativo. Máquinas na posição da planta não ganham marcador próprio, para não empilhar vários no mesmo ponto; elas aparecem na lista com a distância.
3. **Fixar planta aqui**: com o usuário na planta, grava a posição dela na API (`PUT /plants/{id}/location`). Fica salva no servidor e vale em qualquer aparelho. Hoje a API só lista as plantas do próprio dono (`GET /plants` filtra por usuário), então quem vê a posição é o dono. Leituras com precisão pior que 100 m são recusadas. Só o dono da planta pode gravar; para os outros a API responde 404 e a tela explica.
4. **Fixar aqui** (por máquina): com o usuário junto da máquina, grava a posição exata dela no aparelho. Avisa quando a precisão passa de 50 m.
5. **Distância**: Haversine, em linha reta, da mais próxima para a mais distante; empate por nome.

**Nova ocorrência**: interruptor "Anexar minha localização", **desligado por padrão**. Se a localização falhar (permissão negada, GPS desligado, mais de 20 s), a tela explica o motivo e a ocorrência pode ser salva sem ela.

**Ocorrências**: quem tem localização mostra as coordenadas e o link "Ver no mapa" (marcador roxo).

## Mapa: OpenStreetMap + Leaflet

Sem chave do Google Maps e sem cartão, como no material.

- Android/iOS: `components/geo/LocationMap.tsx`, uma WebView com Leaflet 1.9.4 (unpkg, com hash SRI) e tiles do OpenStreetMap. Os dados entram por `injectJavaScript`.
- Web: `components/geo/LocationMap.web.tsx`, Leaflet do npm direto no navegador. A importação é dinâmica porque o app gera páginas estáticas.
- Os popups usam `textContent`. Nomes vindos da API nunca são tratados como HTML.
- Sem internet não há mapa-base. A tela avisa, e a lista com coordenadas e distâncias continua funcionando.
- Atribuição do OpenStreetMap sempre visível. Não há download de tiles em massa nem mapa offline. Em produção, avaliar um serviço de tiles com capacidade e condições adequadas.

## Envio para a API

A API atual guarda só `machineId`, `eventType` e `message` no evento. A localização da ocorrência vai:

- em campos próprios no POST (`latitude`, `longitude`, `locationAccuracy`), ignorados hoje e prontos para o backend;
- dentro da `message`, antes da referência do app: `... | Local: -23.500300, -47.458200 (±8 m) | Ref. app: <uuid>`.

Ocorrências sem localização mandam exatamente o mesmo corpo de antes.

## Backend

Já existe na branch `feature/MOB-geolocalizacao` da API:

- `Plant.Latitude` e `Plant.Longitude` (opcionais), devolvidos em `GET /plants` e `GET /plants/{id}`.
- `PUT /plants/{id}/location` com `{ "latitude": ..., "longitude": ... }`, ambos obrigatórios e validados na faixa. Restrito ao dono da planta.

Pendências (sugestão, não implementado):

1. `MachineEvent`: `latitude`, `longitude` e `locationAccuracy` opcionais em `CreateMachineEventDto`, com HTTP 400 fora da faixa.
2. Se for preciso guardar no servidor a posição exata de cada máquina, um endpoint para gravá-la, para que "Fixar aqui" deixe de ser só local.

## Privacidade

- A localização só é lida por ação explícita: botão ou interruptor. Não existe rastreamento em segundo plano. O `app.json` desliga a localização em segundo plano e remove as permissões "Always" do iOS.
- A posição atual não sai da tela do mapa.
- A posição na ocorrência é dado pessoal do técnico. Só é registrada com o interruptor ligado e segue a mesma retenção das ocorrências (`docs/SQLITE_SCHEMA.md`).

## Testes

`npm test` cobre:

| Arquivo | O que verifica |
|---|---|
| `geoDistance.test.ts` | Haversine, faixas válidas, formatação, deslocamento |
| `geoLocation.test.ts` | Permissão concedida, negada ou bloqueada, GPS desligado, timeout de 20 s, coordenada inválida |
| `geoMachines.test.ts` | Prioridade aparelho > planta, plantas com e sem posição, ordenação por distância |
| `geoMap.test.ts` | Marcadores de planta e máquina, cores, escape do script injetado, página Leaflet (SRI, sem `innerHTML`) |
| `plants.test.ts` | `PUT /plants/{id}/location` envia só latitude e longitude |
| `geoPersistence.test.ts` | SQLite (salvar, substituir, isolar por usuário, `CHECK`), localização na ocorrência e no POST |
| `schemaMigration.test.ts` | Migração v1 → v3 sem perder ocorrências |

O teste no aparelho continua manual. Ver o roteiro abaixo.

### Roteiro no aparelho (Expo Go ou development build)

1. Máquinas → Ver no mapa → Minha localização → permitir. Conferir o marcador azul e a precisão.
2. Numa planta sem posição, tocar em "Fixar planta aqui". Conferir o marcador da planta, as máquinas dela na lista e a "Mais próxima". Desinstalar e reinstalar o app (ou consultar `GET /plants`) e conferir que a posição veio do servidor.
3. Numa máquina sem posição, tocar em "Fixar aqui". Fechar e reabrir o app e conferir que a posição continua.
4. Nova ocorrência → ligar "Anexar minha localização" → salvar. Em Ocorrências, tocar em "Ver no mapa".
5. Negar a permissão, desligar o GPS e ficar sem internet: a tela deve explicar cada caso sem travar.
