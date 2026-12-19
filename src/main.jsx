import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import Paginas from './Paginas.jsx'
import { ROTAS } from './MenuRodape.jsx'

// Páginas do menu do rodapé (/nos-somos, /direitos, /editorial, /loja, /contatos);
// qualquer outro caminho abre o site como sempre.
let slug = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase()
if (slug === 'noticias') slug = 'editorial'   // endereço antigo continua funcionando

// Página de leitura de uma obra com texto (/obra/<id>): o servidor já escreveu a página
// inteira; o site não abre por cima, para o leitor (e o Google) verem o texto.
const raiz = document.getElementById('root')
if (raiz.dataset.pagina !== 'texto') ReactDOM.createRoot(raiz).render(
  <React.StrictMode>
    {ROTAS.includes(slug) ? <Paginas slug={slug} /> : <App />}
  </React.StrictMode>
)
