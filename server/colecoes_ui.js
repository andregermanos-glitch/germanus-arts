// server/colecoes_ui.js — Coleções editoriais do GERMANUS.Art
// ─────────────────────────────────────────────────────────────────────────────
// Ala é permanente e classificatória; coleção é editorial e SEQUENCIADA: reúne
// obras de várias alas numa ordem escolhida. A ordem importa — trocar duas obras
// de lugar muda o que a sequência diz. Por isso a tabela tem coluna `ordem`.
//
// Cria as tabelas sozinho no boot (como o curadoria_ui faz com status/curado).
//
// COMO LIGAR (1 linha no server.js, ANTES do app.get("*")):
//     require("./colecoes_ui").montarColecoes(app, pool);
// ─────────────────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// ─── Textos de abertura nos seis idiomas ─────────────────────────────────────
// Escritos para soar nativos em cada língua, não como tradução literal. Entram sozinhos no
// boot quando o texto em português no banco é este (a comparação ignora acentos, pontuação e
// espaços) e o idioma ainda está vazio — o que André escrever no painel nunca é sobrescrito.
const fr = t => t.replace(/ ([:;?!])/g, " $1"); // pontuação francesa
const TEXTOS_EXPOSICOES = {
  olhares: {
    pt:
`Olhares é uma exposição que busca o atemporal em obras que carregam a marca do seu tempo.

Muitos dizem que estas obras estão carregadas do olhar masculino sobre as mulheres. Olhares mostra que as mulheres são importantes, mas também o canal que expressa o olhar almejado por quem olha — o artista e o seu público.

O fato de as mulheres representarem aquele tempo nas telas demonstra a mudança na percepção do seu lugar: elas não apenas expressam valores ou histórias clássicas, mas aparecem emolduradas no seu tempo, revelando a sociedade e o pensamento da época. Pensar era o ápice daquele tempo, e o olhar revela a carga psicológica e emocional do pensamento de quem vê.

O debate é denso e esconde, para além da técnica ou do olhar masculino, o olhar representado por mulheres ao expressar sentimentos e momentos sociais carregados de simbologia temporal e de carga psicológica.

Um pensar não domado — eis a resposta à crítica de que as mulheres seriam apenas olhadas por homens —, um pensar que revela o instante, adornado pela emoção e expresso pelo olhar.

Quem pensa apenas no que se vê esquece que o olho expressa o pensador naquele instante — rápido como um pensamento, mas eternizado em tinta e técnica.

Não por acaso, o impressionismo valorizou o registro do instante, em oposição aos temas da Academia, que serviam para eternizar valores e histórias.

Os temas das obras de Olhares se desenrolam no instante e levam para a tela a emoção, a sociedade e a psicologia, mostrando o quanto as ciências e a velocidade da vida nas cidades já marcavam a sensibilidade artística. A escolha da mulher como persona central revela essa sutileza do seu papel numa sociedade em plena transformação.

Assim, o olhar condiciona a tela — não apenas o de quem olha, mas o de quem pinta. E quem pintou se preocupou com a marca atemporal das obras, pois o olhar carrega o traço distinto da expressão humana, que o tempo não apaga.

Olhares busca captar o pensamento das obras e a perspectiva das artes plásticas naquele período, revelando que o olhar do artista é uma provocação velada: entrega, através do tempo, o imutável — o olhar humano tem valor próprio.

O olhar circula de várias formas: o olhar para si, diante do espelho; o olhar para o outro, na conversa e na cumplicidade; o olhar através de um limiar, pela janela; o olhar ausente, que desce para a mesa; o olhar direto, que devolve ao visitante a sua própria condição de observador.

Os cenários funcionam como dispositivos de enquadramento: toucadores, cafés, janelas, barcos, praias, salões. A luz impressionista ou a precisão acadêmica servem ao mesmo propósito — tornar visível a qualidade daquele olhar.

As obras já estão olhando umas para as outras — e, através do tempo, olham para nós.`,
    en:
`Gazes is an exhibition in search of the timeless, in works that bear the mark of their own time.

Many say these works are steeped in the male gaze upon women. Gazes shows that the women matter — but also that they are the channel for the gaze sought by those who look: the artist and the artist's public.

That women came to stand for their era on canvas reveals a shift in how their place was perceived. No longer merely embodying values or classical stories, they appear framed within their own time, revealing the society and the thinking of the age. Thought was the summit of that era, and the gaze lays bare the psychological and emotional weight of the mind of the one who sees.

The debate is dense, and beyond technique or the male gaze it obscures the gaze embodied by women as they express feelings and social moments charged with the symbolism of their time and with psychological weight.

Thought, untamed — this is the answer to the critique that women were only ever looked at by men: a thought that reveals the instant, adorned by emotion and expressed through the gaze.

Those who think only about what is seen forget that the eye expresses the thinker in that very instant — fleeting as a thought, yet made eternal in paint and craft.

It is no accident that Impressionism prized the capture of the instant, in contrast to the subjects of the Academy, which existed to immortalize values and stories.

The subjects of the works in Gazes unfold in an instant and carry emotion, society and psychology onto the canvas, showing how deeply science and the speed of city life were already shaping artistic sensibility. Choosing the woman as the central figure reveals this subtlety of her role in a society in the midst of transformation.

The gaze, then, shapes the canvas — not only the gaze of the one who looks, but also that of the one who paints. And those who painted took care to leave a timeless mark on their works, for the gaze carries the distinctive trace of human expression, which time does not erase.

Gazes sets out to capture the thinking within these works and the outlook of the visual arts in that period, revealing the artist's gaze as a veiled provocation: across time, it hands down what does not change — the human gaze has a value of its own.

The gaze travels in many directions: inward, before the mirror; toward another, in conversation and quiet complicity; across a threshold, through a window; absent, drifting down to the table; and direct, turning visitors back into what they already are — observers.

The settings work as framing devices: dressing tables, cafés, windows, boats, beaches, drawing rooms. Impressionist light and academic precision serve the same end — to make the quality of each gaze visible.

The works are already looking at one another — and, across time, they look at us.`,
    fr: fr(
`Regards est une exposition en quête de l'intemporel, à travers des œuvres qui portent la marque de leur temps.

Beaucoup disent que ces œuvres sont imprégnées du regard masculin posé sur les femmes. Regards montre que les femmes comptent, mais qu'elles sont aussi le canal par lequel passe le regard que recherchent ceux qui regardent : l'artiste et son public.

Que les femmes incarnent leur époque sur la toile témoigne d'un changement dans la perception de leur place : elles n'expriment plus seulement des valeurs ou des récits classiques, elles apparaissent ancrées dans leur propre temps et révèlent la société et la pensée de l'époque. Penser était alors le sommet de ce temps, et le regard révèle la charge psychologique et émotionnelle de la pensée de celui qui voit.

Le débat est dense et occulte, au-delà de la technique ou du regard masculin, le regard qu'incarnent des femmes lorsqu'elles expriment des sentiments et des moments de sociabilité chargés de la symbolique de leur temps et d'une charge psychologique.

Une pensée indomptée — voilà la réponse à la critique selon laquelle les femmes n'auraient été que regardées par des hommes —, une pensée qui révèle l'instant, parée d'émotion et exprimée par le regard.

Qui ne pense qu'à ce qu'il voit oublie que l'œil exprime le penseur dans l'instant même — fugace comme une pensée, mais éternisé par la peinture et le métier.

Ce n'est pas un hasard si l'impressionnisme a privilégié la saisie de l'instant, à rebours des sujets de l'Académie, qui servaient à éterniser des valeurs et des récits.

Les sujets des œuvres de Regards se déploient dans l'instant et portent sur la toile l'émotion, la société et la psychologie, montrant à quel point les sciences et la vitesse de la vie urbaine marquaient déjà la sensibilité artistique. Le choix de la femme comme figure centrale révèle cette subtilité de son rôle dans une société en pleine transformation.

Ainsi, le regard conditionne la toile — non seulement celui de qui regarde, mais aussi celui de qui peint. Et ceux qui ont peint ont veillé à laisser dans leurs œuvres une empreinte intemporelle, car le regard porte la trace singulière de l'expression humaine, que le temps n'efface pas.

Regards cherche à saisir la pensée des œuvres et la vision des arts plastiques de cette période, en révélant que le regard de l'artiste est une provocation voilée : il transmet, à travers le temps, ce qui ne change pas — le regard humain a une valeur propre.

Le regard circule de bien des manières : le regard sur soi, devant le miroir ; le regard vers l'autre, dans la conversation et la complicité ; le regard qui franchit un seuil, par la fenêtre ; le regard absent, qui glisse vers la table ; le regard direct, qui renvoie le visiteur à sa propre condition d'observateur.

Les décors agissent comme des dispositifs de cadrage : coiffeuses, cafés, fenêtres, barques, plages, salons. La lumière impressionniste ou la précision académique servent un même dessein : rendre visible la qualité de ce regard.

Les œuvres se regardent déjà les unes les autres — et, à travers le temps, elles nous regardent.`),
    es:
`Miradas es una exposición que busca lo atemporal en obras que llevan la huella de su tiempo.

Muchos dicen que estas obras están cargadas de la mirada masculina sobre las mujeres. Miradas muestra que las mujeres importan, pero que también son el cauce por el que se expresa la mirada que buscan quienes miran: el artista y su público.

Que las mujeres representen aquel tiempo en los lienzos demuestra un cambio en la percepción de su lugar: ya no solo encarnan valores o historias clásicas, sino que aparecen enmarcadas en su propio tiempo y revelan la sociedad y el pensamiento de la época. Pensar era la cumbre de aquel tiempo, y la mirada revela la carga psicológica y emocional del pensamiento de quien ve.

El debate es denso y oculta, más allá de la técnica o de la mirada masculina, la mirada que encarnan las mujeres al expresar sentimientos y momentos sociales cargados de la simbología de su tiempo y de carga psicológica.

Un pensar no domado —esa es la respuesta a la crítica de que las mujeres solo eran miradas por los hombres—, un pensar que revela el instante, adornado por la emoción y expresado por la mirada.

Quien piensa solo en lo que se ve olvida que el ojo expresa al pensador en ese instante: fugaz como un pensamiento, pero eternizado en pintura y oficio.

No es casual que el impresionismo valorara el registro del instante, frente a los temas de la Academia, que servían para eternizar valores e historias.

Los temas de las obras de Miradas transcurren en un instante y llevan al lienzo la emoción, la sociedad y la psicología, mostrando hasta qué punto las ciencias y la velocidad de la vida en las ciudades ya marcaban la sensibilidad artística. La elección de la mujer como figura central revela esa sutileza de su papel en una sociedad en plena transformación.

Así, la mirada condiciona el lienzo: no solo la de quien mira, sino también la de quien pinta. Y quienes pintaron se ocuparon de dejar una huella atemporal en sus obras, porque la mirada lleva el rasgo singular de la expresión humana, que el tiempo no borra.

Miradas busca captar el pensamiento de las obras y la perspectiva de las artes plásticas de aquel periodo, y revela que la mirada del artista es una provocación velada: entrega, a través del tiempo, lo inmutable —la mirada humana tiene un valor propio.

La mirada circula de muchas maneras: la mirada sobre sí, ante el espejo; la mirada hacia el otro, en la conversación y la complicidad; la mirada que cruza un umbral, a través de la ventana; la mirada ausente, que se pierde en la mesa; la mirada directa, que le devuelve al visitante su propia condición de observador.

Los escenarios funcionan como dispositivos de encuadre: tocadores, cafés, ventanas, barcas, playas, salones. La luz impresionista o la precisión académica sirven al mismo propósito: hacer visible la calidad de esa mirada.

Las obras ya se están mirando entre sí y, a través del tiempo, nos miran a nosotros.`,
    it:
`Sguardi è una mostra che cerca ciò che non ha tempo in opere che portano il segno del loro tempo.

Molti sostengono che queste opere siano intrise dello sguardo maschile sulle donne. Sguardi mostra che le donne contano, ma che sono anche il tramite attraverso cui si esprime lo sguardo cercato da chi guarda: l'artista e il suo pubblico.

Il fatto che siano le donne a rappresentare quel tempo sulle tele rivela un cambiamento nella percezione del loro ruolo: non incarnano più soltanto valori o storie classiche, ma appaiono calate nel proprio tempo e restituiscono la società e il pensiero dell'epoca. Pensare era il culmine di quel tempo, e lo sguardo rivela il peso psicologico ed emotivo del pensiero di chi vede.

Il dibattito è denso e nasconde, al di là della tecnica o dello sguardo maschile, lo sguardo incarnato dalle donne quando esprimono sentimenti e momenti di vita sociale carichi della simbologia del loro tempo e di peso psicologico.

Un pensiero non addomesticato — ecco la risposta alla critica secondo cui le donne sarebbero state soltanto guardate dagli uomini —, un pensiero che rivela l'istante, ornato dall'emozione ed espresso dallo sguardo.

Chi pensa soltanto a ciò che si vede dimentica che l'occhio esprime il pensatore in quell'istante: rapido come un pensiero, ma reso eterno dalla pittura e dal mestiere.

Non a caso l'impressionismo ha privilegiato la registrazione dell'istante, in contrapposizione ai soggetti dell'Accademia, che servivano a eternare valori e storie.

I soggetti delle opere di Sguardi si svolgono in un istante e portano sulla tela l'emozione, la società e la psicologia, mostrando quanto le scienze e la velocità della vita in città segnassero già la sensibilità artistica. La scelta della donna come figura centrale rivela questa sottigliezza del suo ruolo in una società in piena trasformazione.

Così lo sguardo condiziona la tela: non solo quello di chi guarda, ma anche quello di chi dipinge. E chi ha dipinto si è preoccupato di lasciare nelle opere un segno senza tempo, perché lo sguardo porta il tratto distintivo dell'espressione umana, che il tempo non cancella.

Sguardi cerca di cogliere il pensiero delle opere e la visione delle arti figurative di quel periodo, rivelando che lo sguardo dell'artista è una provocazione velata: consegna, attraverso il tempo, ciò che non muta — lo sguardo umano ha un valore proprio.

Lo sguardo si muove in molti modi: lo sguardo su di sé, davanti allo specchio; lo sguardo verso l'altro, nella conversazione e nella complicità; lo sguardo che varca una soglia, oltre la finestra; lo sguardo assente, che scivola sul tavolo; lo sguardo diretto, che restituisce al visitatore la sua stessa condizione di osservatore.

Gli ambienti funzionano come dispositivi di inquadratura: toelette, caffè, finestre, barche, spiagge, salotti. La luce impressionista o la precisione accademica servono allo stesso scopo: rendere visibile la qualità di quello sguardo.

Le opere si stanno già guardando tra loro — e, attraverso il tempo, guardano noi.`,
    de:
`Blicke ist eine Ausstellung auf der Suche nach dem Zeitlosen – in Werken, die das Zeichen ihrer Zeit tragen.

Viele sagen, diese Werke seien vom männlichen Blick auf die Frauen durchdrungen. Blicke zeigt: Die Frauen sind wichtig, aber sie sind auch der Kanal für den Blick, den die Betrachtenden suchen – der Künstler und sein Publikum.

Dass Frauen auf der Leinwand für ihre Zeit stehen, zeigt, wie sich die Wahrnehmung ihres Platzes wandelt: Sie verkörpern nicht mehr nur Werte oder klassische Geschichten, sondern erscheinen eingebettet in ihre eigene Zeit und machen die Gesellschaft und das Denken der Epoche sichtbar. Das Denken war der Höhepunkt jener Zeit, und der Blick legt die psychologische und emotionale Last der Gedanken dessen offen, der sieht.

Die Debatte ist dicht und verdeckt – jenseits der Technik oder des männlichen Blicks – den Blick, den Frauen verkörpern, wenn sie Gefühle und gesellschaftliche Momente ausdrücken, aufgeladen mit der Symbolik ihrer Zeit und mit psychologischer Tiefe.

Ein ungezähmtes Denken – das ist die Antwort auf den Vorwurf, Frauen seien von Männern bloß angesehen worden –, ein Denken, das den Augenblick offenbart, geschmückt von Gefühl und ausgedrückt im Blick.

Wer nur an das denkt, was man sieht, vergisst, dass das Auge den Denkenden in diesem Augenblick ausdrückt – flüchtig wie ein Gedanke, doch verewigt in Farbe und Handwerk.

Nicht zufällig schätzte der Impressionismus das Festhalten des Augenblicks, im Gegensatz zu den Themen der Akademie, die Werte und Geschichten verewigen sollten.

Die Themen der Werke in Blicke entfalten sich im Augenblick und tragen Gefühl, Gesellschaft und Psychologie auf die Leinwand. Sie zeigen, wie sehr die Wissenschaften und das Tempo des städtischen Lebens die künstlerische Empfindsamkeit bereits prägten. Dass die Frau zur zentralen Figur wird, offenbart diese Feinheit ihrer Rolle in einer Gesellschaft im Umbruch.

So bestimmt der Blick das Bild – nicht nur der Blick dessen, der schaut, sondern auch der dessen, der malt. Und wer malte, achtete darauf, den Werken ein zeitloses Zeichen einzuschreiben, denn der Blick trägt die unverwechselbare Spur menschlichen Ausdrucks, die keine Zeit auslöscht.

Blicke will das Denken der Werke und die Sichtweise der bildenden Kunst jener Zeit erfassen und zeigt, dass der Blick des Künstlers eine verdeckte Provokation ist: Er überliefert über die Zeit hinweg das Unveränderliche – der menschliche Blick hat einen eigenen Wert.

Der Blick bewegt sich auf vielerlei Weise: der Blick auf sich selbst, vor dem Spiegel; der Blick auf den anderen, im Gespräch und im stillen Einverständnis; der Blick über eine Schwelle, durch das Fenster; der abwesende Blick, der sich auf den Tisch senkt; der direkte Blick, der den Besucher auf seine eigene Rolle als Betrachter zurückwirft.

Die Schauplätze dienen als Rahmen: Frisiertische, Cafés, Fenster, Boote, Strände, Salons. Impressionistisches Licht und akademische Präzision verfolgen dasselbe Ziel – die Eigenart dieses Blicks sichtbar zu machen.

Die Werke blicken einander längst an – und über die Zeit hinweg blicken sie uns an.`,
  },
};

// ─── Atualizações de texto aplicadas UMA vez (sobrescrevem) ──────────────────
// Para quando André aprova um texto novo: grava os seis idiomas e o curador.
// Registrado em `colecoes_sementes`; depois disso o painel /colecoes manda.
const ATUALIZACOES_TEXTO = [
  { chave: "olhares-manifesto-2026-12-01", slug: "olhares", curador: "André Germano",
    textos: TEXTOS_EXPOSICOES.olhares },
];

// Trocas pontuais de palavras no texto de abertura (aplicadas UMA vez). Mexem só
// no trecho indicado, em cada idioma, preservando o resto do que está no banco.
const SUBSTITUICOES_TEXTO = [
  { chave: "olhares-manifesto-praias-2026-12-06", slug: "olhares", trocas: {
      pt: [["campos de trigos", "praias"], ["campos de trigo", "praias"]],
      en: [["wheat fields", "beaches"]],
      fr: [["champs de blé", "plages"]],
      es: [["campos de trigo", "playas"]],
      it: [["campi di grano", "spiagge"]],
      de: [["Weizenfelder", "Strände"]],
  } },
];

async function aplicarSubstituicoesTexto(pool) {
  for (const a of SUBSTITUICOES_TEXTO) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [a.chave]);
    if (ja.rows[0]) continue;
    let n = 0;
    for (const [L, pares] of Object.entries(a.trocas)) {
      if (!/^(pt|en|fr|es|it|de)$/.test(L)) continue;
      for (const [de, para] of pares) {
        const r = await pool.query(
          `UPDATE colecoes SET texto_${L} = REPLACE(texto_${L}, $2, $3)
            WHERE slug=$1 AND POSITION($2 IN COALESCE(texto_${L}, '')) > 0`, [a.slug, de, para]);
        n += r.rowCount;
      }
    }
    await pool.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`, [a.chave, `${n} idioma(s) ajustado(s)`]);
    console.log(`🖼️  Coleções — ${a.chave}: ${n} idioma(s) ajustado(s)`);
  }
}

async function aplicarAtualizacoesTexto(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS colecoes_sementes (
    chave TEXT PRIMARY KEY, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), relatorio TEXT)`);
  for (const a of ATUALIZACOES_TEXTO) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [a.chave]);
    if (ja.rows[0]) continue;
    const r = await pool.query(`
      UPDATE colecoes SET texto_pt=$2, texto_en=$3, texto_fr=$4, texto_es=$5, texto_it=$6, texto_de=$7,
                          curador=COALESCE($8, curador)
       WHERE slug=$1`,
      [a.slug, a.textos.pt, a.textos.en, a.textos.fr, a.textos.es, a.textos.it, a.textos.de, a.curador || null]);
    if (!r.rowCount) { console.log(`🖼️  Coleções — "${a.slug}" não existe; texto adiado`); continue; }
    await pool.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`,
      [a.chave, `texto em 6 idiomas${a.curador ? " · curador " + a.curador : ""}`]);
    console.log(`🖼️  Coleções — texto ${a.chave} aplicado`);
  }
}

// ─── Sequências definidas no código (aplicadas UMA vez) ─────────────────────
// Cada chave roda uma única vez no boot e fica registrada em `colecoes_sementes`.
// Depois disso, o que André mudar no painel /colecoes nunca é sobrescrito.
// Cada posição aceita ids alternativos: vale o primeiro que existir com imagem
// (preferindo os publicados). Obras que já estavam na coleção e não constam da
// lista vão para o fim, na ordem em que estavam — nada é removido.
const SEQUENCIAS = [
  {
    chave: "olhares-2026-11-27",
    colecao: "olhares",
    obras: [
      ["seed_met_436162"],                        // Degas — Sulking
      ["seed_met_436001"],                        // Courbet — Jo, la belle Irlandaise
      ["commons_14688814"],                       // Pagliano — A Reclining Lady with a Fan
      ["commons_132663096"],                      // Madrazo — Confidences
      ["seed_met_760942"],                        // Whistler — The Yellow Room
      ["wikidata_Q50772913", "cleveland_135382"], // Monet — The Red Kerchief
      ["wikidata_Q38045762"],                     // Grigorescu — A Flower among the Flowers
      ["wikidata_Q130520928"],                    // Morisot — moça no barco, com cisnes
      ["wikidata_Q125582625"],                    // Zandomeneghi — Conversation at the Table
      ["wikidata_Q1167907"],                      // Renoir — Le Déjeuner des canotiers
      ["wikidata_Q1239950"],                      // Degas — L'Absinthe
      ["seed_met_436579"],                        // Greuze — Broken Eggs
      ["commons_13274671"],                       // Monogrammist AS — Das Blumenmädchen
      ["commons_160683150"],                      // Ridgway Knight — Jeannine Gleaning
      ["commons_140259298"],                      // Andreotti — Welcomed Attention
      ["wikidata_Q63928690"],                     // Morisot — Julie Manet et son lévrier Laërte
      ["commons_137907074"],                      // Tito — Fisherwomen
      ["commons_2129783"],                        // Bracquemond — On the Terrace at Sèvres
    ],
  },
];

async function aplicarSequencias(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS colecoes_sementes (
    chave TEXT PRIMARY KEY, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), relatorio TEXT)`);
  for (const s of SEQUENCIAS) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [s.chave]);
    if (ja.rows[0]) continue;
    const col = await pool.query(`SELECT 1 FROM colecoes WHERE slug=$1`, [s.colecao]);
    if (!col.rows[0]) { console.log(`🖼️  Coleções — "${s.colecao}" não existe; sequência adiada`); continue; }

    const ids = [], faltam = [];
    for (const cands of s.obras) {
      const { rows } = await pool.query(`
        SELECT id FROM artworks
         WHERE id = ANY($1) AND image_url IS NOT NULL AND image_url <> ''
         ORDER BY (COALESCE(status,'publicada') = 'publicada') DESC, array_position($1, id)
         LIMIT 1`, [cands]);
      if (rows[0]) { if (!ids.includes(rows[0].id)) ids.push(rows[0].id); }
      else faltam.push(cands[0]);
    }
    const atuais = await pool.query(
      `SELECT obra_id FROM colecao_obras WHERE colecao=$1 ORDER BY ordem`, [s.colecao]);
    const extras = atuais.rows.map(r => r.obra_id).filter(id => !ids.includes(id));
    const final = [...ids, ...extras];

    const cli = await pool.connect();
    try {
      await cli.query("BEGIN");
      for (let i = 0; i < final.length; i++)
        await cli.query(`
          INSERT INTO colecao_obras (colecao, obra_id, ordem) VALUES ($1,$2,$3)
          ON CONFLICT (colecao, obra_id) DO UPDATE SET ordem = EXCLUDED.ordem`,
          [s.colecao, final[i], i + 1]);
      const rel = `${final.length} obras` + (faltam.length ? ` · sem imagem/ausentes: ${faltam.join(", ")}` : "");
      await cli.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`, [s.chave, rel]);
      await cli.query("COMMIT");
      console.log(`🖼️  Coleções — sequência ${s.chave}: ${rel}`);
    } catch (e) { await cli.query("ROLLBACK"); throw e; }
    finally { cli.release(); }
  }
}

// ─── Fichas revisadas à mão (aplicadas UMA vez) ─────────────────────────────
// Conferidas nas fontes primárias (Met, Cleveland, Clark, Marmottan, FAMM,
// catálogos de leilão) em 02/12/2026. Ao gravar: a ficha anterior vai para
// `ficha_anterior` (o "desfazer" do /fichas continua valendo) e a obra fica com
// ficha_manual=TRUE, para o agente de fichas não sobrescrever.
// `museu: null` = coleção particular ou paradeiro não confirmado (melhor nada
// do que "Wikimedia Commons", que é a origem da imagem, não um museu).
// `data: ""` = sem data confiável (o ano antigo era o da morte do pintor).
const MET = "The Metropolitan Museum of Art, New York";
const FICHAS_REVISADAS = [{
  chave: "olhares-fichas-praia-cantora-2026-12-06",
  obras: [
    { id: ["seed_aic_84076", "aic_84076"], artista: "Edgar Degas", data: "1879",
      tecnica: "Oil on canvas", medidas: "53.5 × 41.8 cm", museu: "Art Institute of Chicago",
      url: "https://www.artic.edu/artworks/84076",
      t: { pt: "Cantora de café-concerto", en: "Café Singer", fr: "Chanteuse de café-concert",
           es: "Cantante de café-concierto", it: "Cantante di café-chantant", de: "Café-Sängerin" } },
    { id: "commons_57965651", artista: "Nicolae Grigorescu", data: "1881–82", museu: null,
      t: { pt: "À beira-mar", en: "By the Sea", fr: "Au bord de la mer",
           es: "A la orilla del mar", it: "In riva al mare", de: "Am Meer" } },
  ],
}, {
  chave: "previa-olhares-fichas-2026-12-06",
  obras: [
    { id: ["seed_aic_15401", "aic_15401"], artista: "William Glackens", data: "1905",
      tecnica: "Oil on canvas", medidas: "122.4 × 92.1 cm", museu: "Art Institute of Chicago",
      url: "https://www.artic.edu/artworks/15401/at-mouquin-s",
      t: { pt: "No Mouquin's", en: "At Mouquin's", fr: "Chez Mouquin",
           es: "En Mouquin's", it: "Da Mouquin", de: "Bei Mouquin" } },
    { id: "wikidata_Q111803475", artista: "Giuseppe De Nittis", data: "1878",
      tecnica: "Oil on canvas", medidas: "150 × 90 cm", museu: "Museo Revoltella, Trieste",
      url: "https://museorevoltella.it/opere/signora-del-cane-ritorno-dalle-corse/",
      t: { pt: "A senhora do cão (Volta das corridas)", en: "Lady with a Dog (Return from the Races)",
           fr: "La Dame au chien (Retour des courses)", es: "La dama del perro (Regreso de las carreras)",
           it: "Signora del cane (Ritorno dalle corse)", de: "Dame mit Hund (Rückkehr vom Rennen)" } },
    { id: "europeana_90402_SK_A_3584", artista: "George Hendrik Breitner", data: "1894",
      tecnica: "Oil on canvas", medidas: "59 × 57 cm", museu: "Rijksmuseum, Amsterdam",
      url: "https://www.rijksmuseum.nl/en/collection/SK-A-3584",
      t: { pt: "Moça de quimono branco", en: "Girl in a White Kimono", fr: "Jeune fille au kimono blanc",
           es: "Muchacha con quimono blanco", it: "Ragazza in kimono bianco", de: "Mädchen im weißen Kimono" } },
  ],
}, {
  chave: "olhares-fichas-2026-12-02",
  obras: [
    { id: "seed_met_436162", artista: "Edgar Degas", data: "c. 1870",
      tecnica: "Oil on canvas", medidas: "32.4 × 46.4 cm", museu: MET,
      url: "https://www.metmuseum.org/art/collection/search/436162",
      t: { pt: "Amuo", en: "Sulking", fr: "Bouderie", es: "El enfado", it: "Il broncio", de: "Verstimmung" } },
    { id: "seed_met_436001", artista: "Gustave Courbet", data: "1865–66",
      tecnica: "Oil on canvas", medidas: "55.9 × 66 cm", museu: MET,
      url: "https://www.metmuseum.org/art/collection/search/436001",
      t: { pt: "Jo, a bela irlandesa", en: "Jo, La Belle Irlandaise", fr: "Jo, la belle Irlandaise",
           es: "Jo, la bella irlandesa", it: "Jo, la bella irlandese", de: "Jo, die schöne Irin" } },
    { id: "commons_14688814", artista: "Eleuterio Pagliano", data: "1876",
      tecnica: "Watercolour and black chalk on paper", medidas: "29.7 × 44 cm", museu: null,
      t: { pt: "Dama reclinada com leque", en: "A Reclining Lady with a Fan", fr: "Dame allongée à l'éventail",
           es: "Dama recostada con abanico", it: "Dama distesa con ventaglio", de: "Liegende Dame mit Fächer" } },
    { id: "commons_132663096", artista: "Raimundo de Madrazo y Garreta", data: "c. 1870",
      tecnica: "Oil on canvas", medidas: "92 × 73 cm", museu: "Clark Art Institute, Williamstown",
      url: "https://www.clarkart.edu/artpiece/detail/confidences",
      t: { pt: "Confidências", en: "Confidences", fr: "Confidences",
           es: "Confidencias", it: "Confidenze", de: "Vertraulichkeiten" } },
    { id: "seed_met_760942", artista: "James McNeill Whistler", data: "c. 1883–84",
      tecnica: "Watercolor and gouache on paperboard", medidas: "24.8 × 17.8 cm", museu: MET,
      url: "https://www.metmuseum.org/art/collection/search/760942",
      t: { pt: "O quarto amarelo", en: "The Yellow Room", fr: "La Chambre jaune",
           es: "La habitación amarilla", it: "La stanza gialla", de: "Das gelbe Zimmer" } },
    { id: ["wikidata_Q50772913", "cleveland_135382"], artista: "Claude Monet", data: "c. 1868–73",
      tecnica: "Oil on canvas", medidas: "99 × 79.8 cm", museu: "The Cleveland Museum of Art",
      url: "https://www.clevelandart.org/art/1958.39",
      t: { pt: "A capa vermelha", en: "The Red Kerchief", fr: "La Capeline rouge",
           es: "La capa roja", it: "La mantellina rossa", de: "Der rote Umhang" } },
    { id: "wikidata_Q38045762", artista: "Nicolae Grigorescu", data: "1870", museu: null,
      t: { pt: "Uma flor entre as flores", en: "A Flower among Flowers", fr: "Une fleur parmi les fleurs",
           es: "Una flor entre las flores", it: "Un fiore tra i fiori", de: "Eine Blume unter Blumen" } },
    { id: "wikidata_Q130520928", artista: "Berthe Morisot", data: "1892",
      tecnica: "Oil on canvas", medidas: "61 × 50.5 cm", museu: "FAMM – Femmes Artistes du Musée de Mougins",
      url: "https://collection.famm.com/en/collection/CL1331",
      t: { pt: "Jeanne Fourmanoir no lago", en: "Jeanne Fourmanoir on the Lake", fr: "Jeanne Fourmanoir sur le lac",
           es: "Jeanne Fourmanoir en el lago", it: "Jeanne Fourmanoir sul lago", de: "Jeanne Fourmanoir auf dem See" } },
    { id: "wikidata_Q125582625", artista: "Federico Zandomeneghi", data: "1890", museu: null,
      t: { pt: "Conversa à mesa", en: "Conversation at the Table", fr: "Conversation à table",
           es: "Conversación en la mesa", it: "Conversazione a tavola", de: "Gespräch am Tisch" } },
    { id: "wikidata_Q1167907", artista: "Pierre-Auguste Renoir", data: "1880–81",
      tecnica: "Oil on canvas", medidas: "130.2 × 175.6 cm", museu: "The Phillips Collection, Washington",
      t: { pt: "O almoço dos barqueiros", en: "Luncheon of the Boating Party", fr: "Le Déjeuner des canotiers",
           es: "El almuerzo de los remeros", it: "La colazione dei canottieri", de: "Das Frühstück der Ruderer" } },
    { id: "wikidata_Q1239950", artista: "Edgar Degas", data: "1875–76",
      tecnica: "Oil on canvas", medidas: "92 × 68.5 cm", museu: "Musée d'Orsay, Paris",
      t: { pt: "No café (O absinto)", en: "In a Café (L'Absinthe)", fr: "Dans un café (L'Absinthe)",
           es: "En un café (La absenta)", it: "In un caffè (L'assenzio)", de: "In einem Café (Der Absinth)" } },
    { id: "seed_met_436579", artista: "Jean-Baptiste Greuze", data: "1756",
      tecnica: "Oil on canvas", medidas: "73 × 94 cm", museu: MET,
      url: "https://www.metmuseum.org/art/collection/search/436579",
      t: { pt: "Os ovos quebrados", en: "Broken Eggs", fr: "Les Œufs cassés",
           es: "Los huevos rotos", it: "Le uova rotte", de: "Die zerbrochenen Eier" } },
    { id: "commons_13274671", artista: "Monogrammist AS", data: "1871", museu: null,
      t: { pt: "A florista", en: "The Flower Girl", fr: "La Bouquetière",
           es: "La florista", it: "La fioraia", de: "Das Blumenmädchen" } },
    { id: "commons_160683150", artista: "Daniel Ridgway Knight", data: "c. 1903",
      tecnica: "Oil on canvas", medidas: "53.3 × 46.3 cm", museu: null,
      t: { pt: "Jeannine respigando", en: "Jeannine Gleaning", fr: "Jeannine glaneuse",
           es: "Jeannine espigando", it: "Jeannine spigolatrice", de: "Jeannine bei der Ährenlese" } },
    { id: "commons_140259298", artista: "Federico Andreotti", data: "",
      tecnica: "Oil on canvas", medidas: "154.9 × 110.5 cm", museu: null,
      t: { pt: "Galanteio bem-vindo", en: "Welcomed Attention", fr: "Une attention bienvenue",
           es: "Galanteo bienvenido", it: "Un'attenzione gradita", de: "Willkommene Aufmerksamkeit" } },
    { id: "wikidata_Q63928690", artista: "Berthe Morisot", data: "1893",
      tecnica: "Oil on canvas", medidas: "73 × 80 cm", museu: "Musée Marmottan Monet, Paris",
      url: "https://www.marmottan.fr/en/notice/5027/",
      t: { pt: "Julie Manet e sua galga Laërte", en: "Julie Manet and Her Greyhound Laërte",
           fr: "Julie Manet et sa levrette Laërte", es: "Julie Manet y su galga Laërte",
           it: "Julie Manet e la sua levriera Laërte", de: "Julie Manet mit ihrer Windhündin Laërte" } },
    { id: "commons_137907074", artista: "Ettore Tito", data: "c. 1915–20", museu: null,
      t: { pt: "Pescadoras", en: "Fisherwomen", fr: "Pêcheuses",
           es: "Pescadoras", it: "Pescatrici", de: "Fischerinnen" } },
    { id: "commons_2129783", artista: "Marie Bracquemond", data: "1880",
      tecnica: "Oil on canvas", medidas: "88 × 115 cm", museu: "Musée du Petit Palais, Genève",
      t: { pt: "No terraço em Sèvres", en: "On the Terrace at Sèvres", fr: "Sur la terrasse à Sèvres",
           es: "En la terraza de Sèvres", it: "Sulla terrazza a Sèvres", de: "Auf der Terrasse in Sèvres" } },
  ],
}];

async function aplicarFichasRevisadas(pool) {
  for (const c of ["ficha_estado TEXT", "ficha_anterior JSONB", "ficha_conferida_em BIGINT",
                   "ficha_manual BOOLEAN DEFAULT FALSE", "ficha_titulos JSONB",
                   "medium TEXT", "dimensions TEXT", "external_url TEXT"])
    await pool.query(`ALTER TABLE artworks ADD COLUMN IF NOT EXISTS ${c}`);
  for (const lote of FICHAS_REVISADAS) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [lote.chave]);
    if (ja.rows[0]) continue;
    let feitas = 0; const faltam = [];
    for (const f of lote.obras) {
      const ids = [].concat(f.id);
      const r = await pool.query(`
        SELECT id, title, artist, date, medium, dimensions, museum, external_url, ficha_anterior
          FROM artworks WHERE id = ANY($1)`, [ids]);
      if (!r.rows.length) { faltam.push(ids[0]); continue; }
      for (const o of r.rows) {
        const anterior = o.ficha_anterior || { title: o.title, artist: o.artist, date: o.date, medium: o.medium,
          dimensions: o.dimensions, museum: o.museum, external_url: o.external_url };
        await pool.query(`
          UPDATE artworks SET title=$2, artist=$3, date=$4,
                 medium=COALESCE($5, medium), dimensions=COALESCE($6, dimensions),
                 museum=$7, external_url=COALESCE($8, external_url),
                 ficha_titulos=$9::jsonb, ficha_anterior=$10::jsonb, ficha_manual=TRUE,
                 ficha_estado='aceita', ficha_conferida_em=EXTRACT(EPOCH FROM NOW())::BIGINT
           WHERE id=$1`,
          [o.id, f.t.en, f.artista, f.data, f.tecnica || null, f.medidas || null, f.museu,
           f.url || null, JSON.stringify(f.t), JSON.stringify(anterior)]);
        feitas++;
      }
    }
    const rel = `${feitas} fichas revisadas` + (faltam.length ? ` · ausentes: ${faltam.join(", ")}` : "");
    await pool.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`, [lote.chave, rel]);
    console.log(`🖼️  Coleções — ${lote.chave}: ${rel}`);
  }
}

// ─── Trocas de obras numa exposição publicada (aplicadas UMA vez) ───────────
// Cada troca mantém a posição da obra que sai; a nota da obra antiga não passa
// para a nova. `apagar` remove coleções em rascunho que não servem mais.
const TROCAS_EXPOSICAO = [{
  chave: "olhares-trocas-2026-12-06", colecao: "olhares",
  trocas: {
    "seed_met_436579": "seed_aic_15401",             // Greuze, Broken Eggs → Glackens, At Mouquin's
    "commons_13274671": "wikidata_Q111803475",       // Monogrammist AS → De Nittis, Signora del cane
    "commons_140259298": "europeana_90402_SK_A_3584", // Andreotti → Breitner, Girl in a White Kimono
  },
  apagar: ["olhares-previa"],
}, {
  chave: "olhares-trocas-2-2026-12-06", colecao: "olhares",
  trocas: {
    "commons_160683150": "commons_57965651",   // Ridgway Knight, Jeannine Gleaning → Grigorescu, La mare
    "commons_137907074": "seed_aic_84076",     // Ettore Tito, Fisherwomen → Degas, Café Singer
  },
}];

// Limpeza de campos com ruído nas obras de uma exposição (aplicada UMA vez).
// Só corrige quando o valor atual é o ruído conhecido (`se`), para não apagar
// uma correção feita à mão depois.
const LIMPEZAS_OBRAS = [{
  chave: "olhares-limpeza-2026-12-06",
  itens: [
    { id: "commons_14688814",  campo: "credit", se: "%dead link%", valor: "Domínio Público — Wikimedia Commons" }, // Pagliano
    { id: "commons_137907074", campo: "credit", se: "%facebook%",  valor: "Domínio Público — Wikimedia Commons" }, // Tito
    { id: "commons_160683150", campo: "credit", se: "%&amp;%",     valor: "Domínio Público — Wikimedia Commons" }, // Ridgway Knight
    { id: "commons_137907074", campo: "style",  se: "Symbolism",   valor: null },                                  // Tito
    { id: "commons_2129783",   campo: "style",  se: "printing",    valor: "Impressionism" },                       // Bracquemond
    { id: "commons_132663096", campo: "style",  se: "realism",     valor: "Realism" },                             // Madrazo
  ],
}];

async function aplicarLimpezasObras(pool) {
  for (const l of LIMPEZAS_OBRAS) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [l.chave]);
    if (ja.rows[0]) continue;
    let n = 0;
    for (const it of l.itens) {
      if (!["credit", "style"].includes(it.campo)) continue;
      const r = await pool.query(
        `UPDATE artworks SET ${it.campo}=$2 WHERE id=$1 AND ${it.campo} ILIKE $3`, [it.id, it.valor, it.se]);
      n += r.rowCount;
    }
    await pool.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`, [l.chave, `${n} campo(s) limpo(s)`]);
    console.log(`🖼️  Coleções — ${l.chave}: ${n} campo(s) limpo(s)`);
  }
}

// Nova ordem de uma exposição (aplicada UMA vez). Obras que não estiverem na
// lista mantêm a posição relativa, depois das listadas.
const ORDENS_EXPOSICAO = [{
  chave: "olhares-ordem-2026-12-06", colecao: "olhares",
  // Pagliano passa para antes de Grigorescu; Madrazo, para antes de Zandomeneghi
  ordem: ["seed_met_436162", "seed_met_436001", "seed_met_760942", "wikidata_Q50772913", "commons_14688814", "wikidata_Q38045762", "wikidata_Q130520928", "commons_132663096", "wikidata_Q125582625", "wikidata_Q1167907", "wikidata_Q1239950", "seed_aic_15401", "wikidata_Q111803475", "commons_160683150", "europeana_90402_SK_A_3584", "wikidata_Q63928690", "commons_137907074", "commons_2129783"],
}, {
  chave: "olhares-ordem-2-2026-12-06", colecao: "olhares",
  // praia (Grigorescu) no lugar da camponesa; Julie Manet; a cantora; a moça de quimono; o terraço
  ordem: ["seed_met_436162", "seed_met_436001", "seed_met_760942", "wikidata_Q50772913", "commons_14688814", "wikidata_Q38045762", "wikidata_Q130520928", "commons_132663096", "wikidata_Q125582625", "wikidata_Q1167907", "wikidata_Q1239950", "seed_aic_15401", "wikidata_Q111803475", "commons_57965651", "wikidata_Q63928690", "seed_aic_84076", "europeana_90402_SK_A_3584", "commons_2129783"],
}];

async function aplicarOrdensExposicao(pool) {
  for (const o of ORDENS_EXPOSICAO) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [o.chave]);
    if (ja.rows[0]) continue;
    const { rows } = await pool.query(
      `SELECT obra_id FROM colecao_obras WHERE colecao=$1 ORDER BY ordem`, [o.colecao]);
    if (!rows.length) continue;
    const atuais = rows.map(r => r.obra_id);
    const nova = [...o.ordem.filter(id => atuais.includes(id)), ...atuais.filter(id => !o.ordem.includes(id))];
    for (const [i, id] of nova.entries())
      await pool.query(`UPDATE colecao_obras SET ordem=$3 WHERE colecao=$1 AND obra_id=$2`, [o.colecao, id, i + 1]);
    await pool.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`, [o.chave, `${nova.length} obras reordenadas`]);
    console.log(`🖼️  Coleções — ${o.chave}: ${nova.length} obras reordenadas`);
  }
}

async function aplicarTrocasExposicao(pool) {
  for (const a of TROCAS_EXPOSICAO) {
    const ja = await pool.query(`SELECT 1 FROM colecoes_sementes WHERE chave=$1`, [a.chave]);
    if (ja.rows[0]) continue;
    const c = await pool.query(`SELECT 1 FROM colecoes WHERE slug=$1`, [a.colecao]);
    if (!c.rows[0]) continue;
    let n = 0;
    for (const [velha, nova] of Object.entries(a.trocas)) {
      const r = await pool.query(`
        UPDATE colecao_obras SET obra_id=$3, nota_pt=NULL
         WHERE colecao=$1 AND obra_id=$2
           AND NOT EXISTS (SELECT 1 FROM colecao_obras WHERE colecao=$1 AND obra_id=$3)`,
        [a.colecao, velha, nova]);
      n += r.rowCount;
    }
    let apagadas = 0;
    for (const slug of a.apagar || []) {
      const r = await pool.query(`DELETE FROM colecoes WHERE slug=$1 AND publicada = FALSE`, [slug]);
      apagadas += r.rowCount;
    }
    const rel = `${n} troca(s) em ${a.colecao}` + (apagadas ? ` · ${apagadas} rascunho(s) apagado(s)` : "");
    await pool.query(`INSERT INTO colecoes_sementes (chave, relatorio) VALUES ($1,$2)`, [a.chave, rel]);
    console.log(`🖼️  Coleções — ${a.chave}: ${rel}`);
  }
}

function normalizar(t) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

async function sincronizarTextos(pool) {
  let n = 0;
  for (const [slug, tx] of Object.entries(TEXTOS_EXPOSICOES)) {
    const { rows } = await pool.query(`SELECT * FROM colecoes WHERE slug=$1`, [slug]);
    const c = rows[0];
    if (!c || normalizar(c.texto_pt) !== normalizar(tx.pt)) continue;
    for (const L of ["en", "fr", "es", "it", "de"]) {
      if (tx[L] && !String(c[`texto_${L}`] || "").trim()) {
        await pool.query(`UPDATE colecoes SET texto_${L}=$2 WHERE slug=$1`, [slug, tx[L]]);
        n++;
      }
    }
  }
  return n;
}

function montarColecoes(app, pool) {

  // ── Migração idempotente ───────────────────────────────────────────────────
  (async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS colecoes (
          slug        TEXT PRIMARY KEY,
          titulo_pt   TEXT NOT NULL,
          titulo_fr   TEXT, titulo_en TEXT, titulo_es TEXT, titulo_it TEXT, titulo_de TEXT,
          texto_pt    TEXT,
          texto_fr    TEXT, texto_en TEXT, texto_es TEXT, texto_it TEXT, texto_de TEXT,
          publicada   BOOLEAN NOT NULL DEFAULT FALSE,
          ordem       SMALLINT NOT NULL DEFAULT 0,
          criada_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS colecao_obras (
          colecao  TEXT NOT NULL REFERENCES colecoes(slug) ON DELETE CASCADE,
          obra_id  TEXT NOT NULL,
          ordem    SMALLINT NOT NULL DEFAULT 0,
          nota_pt  TEXT,
          PRIMARY KEY (colecao, obra_id)
        )`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_colecao_ordem ON colecao_obras (colecao, ordem)`);
      await pool.query(`ALTER TABLE colecoes ADD COLUMN IF NOT EXISTS curador TEXT`);
      await aplicarAtualizacoesTexto(pool);
      await aplicarSubstituicoesTexto(pool);
      const n = await sincronizarTextos(pool);
      if (n) console.log(`🖼️  Coleções — ${n} texto(s) de abertura traduzido(s)`);
      await aplicarSequencias(pool);
      await aplicarFichasRevisadas(pool);
      await aplicarTrocasExposicao(pool);
      await aplicarLimpezasObras(pool);
      await aplicarOrdensExposicao(pool);
      console.log("🖼️  Coleções — tabelas prontas");
    } catch (e) { console.log("🖼️  Coleções — migração:", e.message); }
  })();

  // ── API pública (consumida pelo frontend) ──────────────────────────────────

  // Lista as coleções publicadas, com contagem e capa
  app.get("/api/colecoes", async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT c.slug, c.titulo_pt, c.titulo_fr, c.titulo_en, c.titulo_es, c.titulo_it, c.titulo_de,
               c.texto_pt, c.texto_fr, c.texto_en, c.texto_es, c.texto_it, c.texto_de, c.curador,
               COUNT(co.obra_id)::int AS n,
               (SELECT a.image_url FROM colecao_obras x
                  JOIN artworks a ON a.id = x.obra_id
                 WHERE x.colecao = c.slug ORDER BY x.ordem LIMIT 1) AS capa
          FROM colecoes c
          LEFT JOIN colecao_obras co ON co.colecao = c.slug
         WHERE c.publicada = TRUE
         GROUP BY c.slug ORDER BY c.ordem, c.titulo_pt`);
      res.json({ colecoes: rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Uma coleção com as obras NA ORDEM definida
  app.get("/api/colecao/:slug", async (req, res) => {
    try {
      const c = await pool.query(`SELECT * FROM colecoes WHERE slug = $1`, [req.params.slug]);
      if (!c.rows[0]) return res.status(404).json({ error: "coleção não encontrada" });
      const o = await pool.query(`
        SELECT a.*, co.ordem, co.nota_pt
          FROM colecao_obras co JOIN artworks a ON a.id = co.obra_id
         WHERE co.colecao = $1 ORDER BY co.ordem, a.title`, [req.params.slug]);
      res.json({
        colecao: c.rows[0],
        results: o.rows.map(r => ({
          id: r.id, title: r.title, artist: r.artist, date: r.date, medium: r.medium,
          dimensions: r.dimensions, origin: r.origin, style: r.style, museum: r.museum,
          description: r.description, credit: r.credit, imageUrl: r.image_url,
          imageHd: r.hd_url || r.image_url, externalUrl: r.external_url, alaId: r.ala_id,
          nota: r.nota_pt, titulos: r.ficha_titulos || null,
          wiki: { en:r.wiki_en, fr:r.wiki_fr, es:r.wiki_es, it:r.wiki_it, pt:r.wiki_pt, de:r.wiki_de },
        })),
      });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ── API do painel ──────────────────────────────────────────────────────────

  app.post("/api/colecoes/salvar", async (req, res) => {
    try {
      const b = req.body || {};
      if (!b.slug || !b.titulo_pt) return res.status(400).json({ error: "slug e titulo_pt obrigatórios" });
      await pool.query(`
        INSERT INTO colecoes (slug, titulo_pt, titulo_fr, titulo_en, titulo_es, titulo_it, titulo_de,
                              texto_pt, publicada, ordem,
                              texto_fr, texto_en, texto_es, texto_it, texto_de, curador)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT (slug) DO UPDATE SET
          titulo_pt=EXCLUDED.titulo_pt, titulo_fr=EXCLUDED.titulo_fr, titulo_en=EXCLUDED.titulo_en,
          titulo_es=EXCLUDED.titulo_es, titulo_it=EXCLUDED.titulo_it, titulo_de=EXCLUDED.titulo_de,
          texto_pt=EXCLUDED.texto_pt, publicada=EXCLUDED.publicada, ordem=EXCLUDED.ordem,
          texto_fr=EXCLUDED.texto_fr, texto_en=EXCLUDED.texto_en, texto_es=EXCLUDED.texto_es,
          texto_it=EXCLUDED.texto_it, texto_de=EXCLUDED.texto_de, curador=EXCLUDED.curador`,
        [b.slug, b.titulo_pt, b.titulo_fr || null, b.titulo_en || null, b.titulo_es || null,
         b.titulo_it || null, b.titulo_de || null, b.texto_pt || null,
         b.publicada !== false, parseInt(b.ordem || 0, 10),
         b.texto_fr || null, b.texto_en || null, b.texto_es || null, b.texto_it || null, b.texto_de || null,
         (b.curador || "").trim() || null]);
      res.json({ ok: true, slug: b.slug });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Busca obras publicadas por título ou autor — para montar a coleção
  app.get("/api/colecoes/buscar", async (req, res) => {
    try {
      const q = String(req.query.q || "").trim();
      if (!q) return res.json({ obras: [] });
      const { rows } = await pool.query(`
        SELECT id, title, artist, date, ala_id, image_url
          FROM artworks
         WHERE image_url IS NOT NULL AND image_url <> ''
           AND COALESCE(status,'publicada') = 'publicada'
           AND (title ILIKE $1 OR artist ILIKE $1)
         LIMIT 12`, [`%${q}%`]);
      res.json({ obras: rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Acrescenta obra ao fim da coleção
  app.post("/api/colecoes/adicionar", async (req, res) => {
    try {
      const { colecao, obra_id } = req.body || {};
      if (!colecao || !obra_id) return res.status(400).json({ error: "colecao e obra_id obrigatórios" });
      const m = await pool.query(`SELECT COALESCE(MAX(ordem),0)+1 AS n FROM colecao_obras WHERE colecao=$1`, [colecao]);
      await pool.query(
        `INSERT INTO colecao_obras (colecao, obra_id, ordem) VALUES ($1,$2,$3)
         ON CONFLICT (colecao, obra_id) DO NOTHING`, [colecao, obra_id, m.rows[0].n]);
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/colecoes/remover", async (req, res) => {
    try {
      const { colecao, obra_id } = req.body || {};
      await pool.query(`DELETE FROM colecao_obras WHERE colecao=$1 AND obra_id=$2`, [colecao, obra_id]);
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Reordena: recebe a lista de ids na ordem desejada
  app.post("/api/colecoes/ordenar", async (req, res) => {
    try {
      const { colecao, ids } = req.body || {};
      if (!colecao || !Array.isArray(ids)) return res.status(400).json({ error: "colecao e ids obrigatórios" });
      for (let i = 0; i < ids.length; i++)
        await pool.query(`UPDATE colecao_obras SET ordem=$3 WHERE colecao=$1 AND obra_id=$2`, [colecao, ids[i], i + 1]);
      res.json({ ok: true, total: ids.length });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ── Painel /colecoes ───────────────────────────────────────────────────────
  app.get("/colecoes", async (req, res) => {
    const slug = (req.query.c || "").trim();
    let lista = [], atual = null, obras = [];
    try {
      const l = await pool.query(`
        SELECT c.slug, c.titulo_pt, c.publicada, COUNT(co.obra_id)::int AS n
          FROM colecoes c LEFT JOIN colecao_obras co ON co.colecao=c.slug
         GROUP BY c.slug ORDER BY c.ordem, c.titulo_pt`);
      lista = l.rows;
      if (slug) {
        const a = await pool.query(`SELECT * FROM colecoes WHERE slug=$1`, [slug]);
        atual = a.rows[0] || null;
        const o = await pool.query(`
          SELECT a.id, a.title, a.artist, a.date, a.ala_id, a.image_url, co.ordem
            FROM colecao_obras co JOIN artworks a ON a.id=co.obra_id
           WHERE co.colecao=$1 ORDER BY co.ordem`, [slug]);
        obras = o.rows;
      }
    } catch (e) { return res.status(500).send(`<pre style="color:red">${esc(e.message)}</pre>`); }

    const tabs = lista.map(c => `<a href="/colecoes?c=${encodeURIComponent(c.slug)}"
        style="display:inline-block;padding:6px 12px;border-radius:8px;font-size:12px;text-decoration:none;
        border:1px solid ${c.slug===slug?"#1D9E75":"#2a2a2a"};background:${c.slug===slug?"#1D9E7522":"#141414"};
        color:${c.slug===slug?"#1D9E75":"#aaa"}">${esc(c.titulo_pt)} (${c.n})${c.publicada?"":" ·rascunho"}</a>`).join("");

    const cards = obras.map((o, i) => `<div class="card" data-id="${esc(o.id)}">
        <div class="pos">${i+1}</div>
        <img src="${esc(o.image_url)}" loading="lazy" alt="">
        <div class="info"><div class="t">${esc(o.title)}</div>
          <div class="m">${esc(o.artist||"")} ${o.date?"· "+esc(o.date):""}</div>
          <div class="a">${esc(o.ala_id||"")}</div></div>
        <div class="acs">
          <button onclick="mover('${esc(o.id)}',-1)">↑</button>
          <button onclick="mover('${esc(o.id)}',1)">↓</button>
          <button onclick="remover('${esc(o.id)}')">✕</button>
        </div></div>`).join("");

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Germanus — Coleções</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0a0a0a;color:#e0e0e0;font-family:-apple-system,Segoe UI,sans-serif;padding:24px;max-width:1000px;margin:0 auto}
h1{font-size:20px;color:#fff}.sub{color:#666;font-size:12px;margin:4px 0 18px}a{color:#378ADD;text-decoration:none}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:18px}
.box{background:#101010;border:1px solid #222;border-radius:10px;padding:14px;margin-bottom:16px}
.box h3{font-size:12px;color:#ccc;margin-bottom:8px}
label{display:block;font-size:10px;color:#666;text-transform:uppercase;letter-spacing:.5px;margin:10px 0 4px}
input,textarea{width:100%;background:#0a0a0a;border:1px solid #2a2a2a;border-radius:6px;color:#ddd;padding:8px 10px;font-size:13px;font-family:inherit}
textarea{min-height:90px;resize:vertical;line-height:1.5}
.row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
button{padding:7px 13px;border-radius:7px;border:1px solid #2a2a2a;background:#161616;color:#ccc;cursor:pointer;font-size:12px}
button.go{background:#1D9E7522;border-color:#1D9E7555;color:#5fd6a8}
.card{display:flex;align-items:center;gap:12px;background:#121212;border:1px solid #1e1e1e;border-radius:8px;padding:8px;margin-bottom:6px}
.card img{width:56px;height:56px;object-fit:cover;border-radius:5px;background:#1a1a1a}
.card .pos{width:22px;text-align:center;color:#555;font-size:12px}
.card .info{flex:1;min-width:0}
.card .t{font-size:13px;color:#fff}.card .m{font-size:11px;color:#888}.card .a{font-size:10px;color:#BA7517}
.card .acs{display:flex;gap:4px}
.res{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #161616}
.res img{width:40px;height:40px;object-fit:cover;border-radius:4px}
.res .t{flex:1;font-size:12px;color:#ddd}
</style></head><body>
<h1>GERMANUS.Art — Coleções</h1>
<p class="sub"><a href="/banco">← banco</a> · <a href="/curadoria">curadoria</a> · <a href="/museus">museus</a> · a ordem das obras é o argumento da coleção</p>

<div class="tabs">${tabs || '<span style="color:#555;font-size:12px">Nenhuma coleção ainda.</span>'}</div>

<div class="box">
  <h3>${atual ? "Editar coleção" : "Nova coleção"}</h3>
  <div class="row">
    <div><label>slug</label><input id="f_slug" value="${esc(atual?.slug||"")}"></div>
    <div><label>ordem no site</label><input id="f_ordem" type="number" value="${atual?.ordem||0}"></div>
    <div><label>publicada</label><input id="f_pub" value="${atual? String(atual.publicada) : "true"}"></div>
  </div>
  <div class="row">
    <div><label>título PT</label><input id="f_pt" value="${esc(atual?.titulo_pt||"")}"></div>
    <div><label>título FR</label><input id="f_fr" value="${esc(atual?.titulo_fr||"")}"></div>
    <div><label>título EN</label><input id="f_en" value="${esc(atual?.titulo_en||"")}"></div>
  </div>
  <div class="row">
    <div><label>título ES</label><input id="f_es" value="${esc(atual?.titulo_es||"")}"></div>
    <div><label>título IT</label><input id="f_it" value="${esc(atual?.titulo_it||"")}"></div>
    <div><label>título DE</label><input id="f_de" value="${esc(atual?.titulo_de||"")}"></div>
  </div>
  <div><label>curador (aparece como "Curador Nome" na sala, traduzido em cada idioma)</label><input id="f_curador" value="${esc(atual?.curador||"")}"></div>
  <label>texto de abertura (PT)</label><textarea id="f_texto">${esc(atual?.texto_pt||"")}</textarea>
  <p style="font-size:11px;color:#888;margin:10px 0 0">Texto de abertura nos outros idiomas — sem texto, o visitante vê o inglês e, na falta dele, o português.</p>
  ${["en","fr","es","it","de"].map(L => `<label>texto de abertura (${L.toUpperCase()})</label><textarea id="f_texto_${L}" style="min-height:70px">${esc(atual?.["texto_" + L]||"")}</textarea>`).join("")}
  <div style="margin-top:10px"><button class="go" onclick="salvar()">salvar coleção</button>
  <span id="msg" style="font-size:12px;color:#666;margin-left:10px"></span></div>
</div>

${slug ? `
<div class="box">
  <h3>Acrescentar obras — busque por título ou autor</h3>
  <input id="busca" placeholder="ex.: Absinthe, Courbet, Renoir…" onkeydown="if(event.key==='Enter')buscar()">
  <div id="res" style="margin-top:10px"></div>
</div>

<div class="box">
  <h3>Obras da coleção — ${obras.length} · a ordem é esta</h3>
  ${cards || '<p style="color:#555;font-size:12px">Nenhuma obra ainda.</p>'}
</div>` : '<p style="color:#555;font-size:12px">Escolha ou crie uma coleção para montar a sequência.</p>'}

<script>
var SLUG = ${JSON.stringify(slug)};
var g = function(i){ return document.getElementById(i); };

async function salvar(){
  var b = { slug:g('f_slug').value.trim(), ordem:g('f_ordem').value,
    publicada: g('f_pub').value.trim() !== 'false',
    titulo_pt:g('f_pt').value, titulo_fr:g('f_fr').value, titulo_en:g('f_en').value,
    titulo_es:g('f_es').value, titulo_it:g('f_it').value, titulo_de:g('f_de').value,
    texto_pt:g('f_texto').value,
    texto_en:g('f_texto_en').value, texto_fr:g('f_texto_fr').value, texto_es:g('f_texto_es').value,
    texto_it:g('f_texto_it').value, texto_de:g('f_texto_de').value,
    curador:g('f_curador').value };
  if(!b.slug || !b.titulo_pt) return alert('slug e título PT são obrigatórios');
  g('msg').textContent = 'salvando…';
  var d = await (await fetch('/api/colecoes/salvar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})).json();
  if(d.ok) location.href = '/colecoes?c=' + encodeURIComponent(b.slug);
  else g('msg').textContent = 'erro: ' + (d.error||'');
}
async function buscar(){
  var q = g('busca').value.trim(); if(!q) return;
  var d = await (await fetch('/api/colecoes/buscar?q='+encodeURIComponent(q))).json();
  g('res').innerHTML = (d.obras||[]).map(function(o){
    return '<div class="res"><img src="'+o.image_url+'"><span class="t">'+o.title+
      ' <span style="color:#777">· '+(o.artist||'')+'</span></span>'+
      '<button onclick="adicionar(\\''+o.id+'\\')">+ adicionar</button></div>';
  }).join('') || '<p style="color:#555;font-size:12px">Nada encontrado no acervo publicado.</p>';
}
async function adicionar(id){
  await fetch('/api/colecoes/adicionar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({colecao:SLUG,obra_id:id})});
  location.reload();
}
async function remover(id){
  if(!confirm('Tirar da coleção?')) return;
  await fetch('/api/colecoes/remover',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({colecao:SLUG,obra_id:id})});
  location.reload();
}
async function mover(id, delta){
  var ids = Array.prototype.map.call(document.querySelectorAll('.card'), function(c){ return c.dataset.id; });
  var i = ids.indexOf(id), j = i + delta;
  if(i<0 || j<0 || j>=ids.length) return;
  ids[i] = ids[j]; ids[j] = id;
  await fetch('/api/colecoes/ordenar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({colecao:SLUG, ids:ids})});
  location.reload();
}
</script>
</body></html>`);
  });

  console.log("🖼️  Coleções montadas — /colecoes");
}

module.exports = { montarColecoes };
