# @gamehub/data

Camada de persistência: schema Prisma, migrations e repositórios.

## Banco

SQLite local, offline. O caminho vem de `DATABASE_URL` (veja `.env.example`).
O arquivo `.env` real **não é versionado** (está no `.gitignore`), assim como o
próprio `.db`.

## Primeira execução (na sua máquina)

```bash
# 1. Copie o env de exemplo
cp .env.example .env

# 2. Gere o Prisma Client
npm run db:generate

# 3. Crie a primeira migration e aplique no banco local
npm run db:migrate -- --name init
```

O passo 3 cria `prisma/migrations/<timestamp>_init/` — **essa pasta é
versionada** e descreve a evolução do schema. Em outra máquina, `prisma migrate
deploy` aplica as migrations existentes sem recriá-las.

## Modelo de dados

Ver `prisma/schema.prisma`. Princípio central: **definição vs. execução**.

- **Definição** (editável): `Quiz`, `Question`, `QuestionOption`.
- **Execução** (imutável): `GameRun`, `RunQuestion`, `Response`, `RunScore`.

Editar uma pergunta não altera partidas já jogadas, porque cada partida guarda
um snapshot (`RunQuestion`). Isso mantém o ranking histórico correto.

## Nota sobre o ambiente offline

Se `prisma generate`/`migrate` reclamar de download de engine em ambiente sem
rede, defina `PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING=1`. Em máquina com internet
o engine é baixado automaticamente no `npm install`.
