# Site privado de resumos (Netlify + Hotmart)

Cada pessoa só abre os resumos que comprou. Você publica e organiza tudo por um painel, sem mexer em código. O login é por **link enviado ao e-mail da compra** (via Resend): só quem tem acesso àquela caixa de entrada consegue entrar.

## Como as peças se encaixam

- **Pacote** = o que a pessoa compra. Normalmente é um produto da Hotmart (o ID do produto vira o ID do pacote).
- **Eixo** = a matéria/tema que organiza a biblioteca (ex.: "História do Brasil"). Você digita ao publicar; não precisa cadastrar antes.
- **Resumo** = um arquivo HTML. Pertence a **um eixo** e é liberado por **um ou mais pacotes**.

Exemplo: o produto "Idade Média" (ID 111) libera os resumos marcados com o pacote 111. Para um produto liberar resumos de vários eixos, marque o mesmo pacote em todos eles. Para um "combo", crie um pacote para o produto do combo e marque-o nos resumos que ele inclui (um resumo pode ter vários pacotes marcados).

Na biblioteca, a pessoa vê os resumos que não comprou **trancados**, com o botão "Desbloquear" (se você colocou o link de compra do pacote).

## Painel do administrador: `seusite.netlify.app/admin/`

Entra com a senha `ADMIN_PASSWORD` (você define no Netlify). Quem erra a senha 5 vezes fica 15 minutos bloqueado.

**Aba Pacotes:** crie um pacote para cada produto à venda. Preencha o ID do produto na Hotmart e, se quiser, o link de compra.

**Aba Resumos:**
- Escolha o eixo, marque os pacotes que liberam e selecione um ou vários HTMLs. O título vem do `<title>` de cada arquivo.
- Em cada resumo: **Ver** (abre como administrador), **Editar** (título, eixo, pacotes, trocar o arquivo), **Ocultar/Publicar** (oculto = ninguém vê, nem quem comprou) e **Excluir**.
- Limite de 5 MB por arquivo. Se um resumo tiver muitas imagens embutidas, reduza as imagens.

**Aba Alunos:**
- **Bloquear/Desbloquear** uma pessoa (perde tudo até você desbloquear).
- **Tirar/Devolver** um pacote específico dela.
- **Dar acesso à mão** (presente, e-mail digitado errado, suporte). Acessos dados à mão não são removidos por reembolso da Hotmart.
- A lista mostra 200 por vez; use a busca por e-mail.

## Publicar o site (uma vez só)

### 1. GitHub e Netlify
1. Crie um repositório **privado** no GitHub e envie todo o conteúdo desta pasta (não envie `node_modules`).
2. No Netlify: **Add new site → Import an existing project → GitHub**, escolha o repositório e publique. O `netlify.toml` já tem as configurações.
3. Não use o "arrastar e soltar" do Netlify: o site precisa das funções, e o caminho confiável é o GitHub.

### 2. Chaves secretas
Em **Site configuration → Environment variables**, crie:

| Nome | Valor |
|---|---|
| `SESSION_SECRET` | Texto longo e aleatório (30+ caracteres). Ninguém mais pode saber |
| `ADMIN_PASSWORD` | A senha do seu painel (longa, só sua) |
| `HOTMART_HOTTOK` | O Hottok da Hotmart (passo 3) |
| `RESEND_API_KEY` | A chave do Resend (passo 3) |
| `RESEND_FROM` | O remetente dos e-mails, no formato `Resum.IA <acesso@seudominio.com.br>` (use um endereço do domínio verificado no Resend) |
| `SITE_URL` | (Opcional) O endereço do site, ex.: `https://meusresumos.com.br`. Se ficar vazio, usa o endereço pelo qual a pessoa acessou |

Depois: **Deploys → Trigger deploy**.

### 3. Configurar o Resend (e-mail do link de acesso)
1. Crie uma conta em resend.com.
2. Em **Domains → Add Domain**, cadastre um domínio seu (ex.: `seudominio.com.br`) e adicione no painel do seu domínio (onde você o comprou) os registros DNS que o Resend mostrar. Depois clique em **Verify**.
3. Em **API Keys → Create API Key** (permissão de envio), copie a chave para `RESEND_API_KEY` no Netlify.
4. Em `RESEND_FROM`, use um endereço desse domínio, por exemplo `Resum.IA <acesso@seudominio.com.br>`.

> Sem domínio verificado, o Resend só entrega para o e-mail da sua própria conta. Ou seja: para os alunos receberem, o domínio é necessário. Confira no Resend os limites de envio do plano gratuito.

### 4. Ligar a Hotmart
1. Na Hotmart: **Ferramentas → Webhook (API e Notificações) → Cadastrar Webhook**.
2. URL: `https://SEU-SITE.netlify.app/api/hotmart-webhook`
3. Versão **2.0.0**. Eventos: **Compra aprovada, Compra completa, Compra reembolsada, Chargeback, Compra cancelada**. Use o mesmo webhook para todos os seus produtos.
4. Na aba de autenticação, copie o **Hottok** para `HOTMART_HOTTOK` no Netlify.
5. No produto, use o endereço do seu site como link de acesso, e avise na página de venda que o login é com **o e-mail usado na compra**.

### 5. Descobrir o ID do produto
Use o número de identificação do produto que a Hotmart mostra para ele. Se tiver dúvida, faça uma compra de teste e abra o histórico do webhook na Hotmart: no conteúdo enviado (payload), o campo `product` → `id` é o número que vai no pacote.

### 6. Ordem para colocar no ar
1. Entre em `/admin/` → crie os pacotes.
2. Publique os resumos de cada pacote.
3. Faça uma compra de teste e confira: o webhook responde `200`, o link chega no e-mail da compra (olhe o spam), a pessoa entra e só vê o que o pacote libera.
4. Teste um reembolso: a pessoa deve perder o acesso ao pacote reembolsado (e continuar com os outros).

## O que acontece em cada situação

| Situação | Resultado |
|---|---|
| Compra aprovada | Libera o pacote daquele produto para o e-mail da compra |
| Reembolso / chargeback | Remove só aquele pacote; os outros continuam |
| Pessoa sem nenhum pacote ativo | Não recebe o link (a tela responde igual, para ninguém descobrir quem é aluno) |
| Resumo "oculto" | Some da biblioteca de todos |
| Pessoa bloqueada | Perde o acesso na hora, mesmo logada |

## Limites que você precisa conhecer

- **O link de acesso vale 15 minutos e só uma vez.** Cada pessoa pode receber até 3 links por e-mail a cada 15 minutos. Se alguém repassar o link a outra pessoa antes de usar, quem usar primeiro entra: o comprador deve usar o link logo que chegar.
- **A sessão dura 30 dias** no aparelho. Quem passar um aparelho logado a outra pessoa dá acesso; reembolso, remoção do pacote ou bloqueio no painel cortam o acesso na hora.
- **Quem tem acesso consegue salvar a página.** Nenhum site impede isso por completo. Cada resumo aberto mostra uma marca discreta ("Licenciado para …") com o e-mail, o que desencoraja repassar prints e PDFs.
- Os resumos HTML que você publica rodam dentro do seu site. Publique só arquivos seus ou de confiança.
- O Netlify tem limites mensais de uso no plano gratuito (funções, banda e armazenamento). Confira os limites atuais do seu plano e acompanhe em **Usage** depois que as vendas começarem.

## Para quem for mexer no código

`npm test` roda os testes das regras de acesso, do painel e do webhook. Os dados ficam no Netlify Blobs (lojas `alunos`, `pacotes`, `resumos-meta`, `resumos-html`, `links`, `seguranca`).
