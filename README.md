# Programa Planilhas

Interface web em Node.js para planilha JSON com:

- Login.
- CRUD completo de linhas da planilha.
- 20 colunas fictícias.
- Colunas 01-04 tratadas em campo unificado com máscara `000.000.000-00`.
- CRUD de cadastros de usuários na aba `Configurações`.
- Aba de logs em português.
- Importação de JSON.
- Exportação em `.xlsm`.

## Como iniciar

### Opção 1 (recomendada no Windows)

Execute o arquivo:

`iniciar_programa.bat`

Ele instala dependências (na primeira vez), inicia o Node e abre o navegador.

### Opção 2 (manual)

```bash
npm install
npm start
```

Acesse: `http://localhost:3000`

Se a porta 3000 estiver em uso:

```bash
set PORT=3210 && npm start
```

## Credencial inicial

- Usuário: `admin`
- Senha: `admin123`

## Exemplo para importação JSON

Use o arquivo `exemplo_importacao.json`.
