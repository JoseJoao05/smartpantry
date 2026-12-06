# SmartPantry


App web responsiva (React + Vite) instalável como **PWA**. Os dados ficam no
`localStorage` do browser (`smartpantry:v1:household` para perfis e
`smartpantry:v1:pantry` para o inventário). O gerador de receitas com IA usa o
backend Express descrito abaixo.

Em **Mais → Exportar dados JSON**, podes guardar perfis, despensa, categorias
personalizadas, lista de compras e livro de receitas. A opção **Importar dados
JSON** permite substituir os dados atuais ou combiná-los com o ficheiro
selecionado; em caso de conflito de IDs, prevalece o registo importado.

## Desenvolvimento

```bash
npm install
npm run dev
```

## Sous-Chef com IA

O gerador de receitas usa o modelo Gemini 3.8 Flash através do servidor Express local. Copia
`.env.example` para `.env` e define `GEMINI_API_KEY` com a tua chave. Mantém
`.env` privado; a chave nunca é enviada ao browser. `npm run dev` inicia a app
Vite e o servidor da API.


