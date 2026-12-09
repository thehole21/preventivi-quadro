# JoFa Studio Lab

Editor React e Three.js per disegnare quadri in legno a rilievo, con server HTTP Node.js.

## Avvio

Richiede Node.js 22.12 o successivo.

```sh
npm ci
npm run dev
```

Per servire la build con Node.js:

```sh
npm run build
npm start
```

Il server di produzione risponde su http://127.0.0.1:4174. Usa le variabili PORT e HOST per cambiarne la configurazione.

## Strumenti

- Dimensioni, spessore, spostamento e supporto indipendenti per ogni pannello.
- Sagome base e contorni liberi chiusi in 2D, con estrusione in 3D.
- Venatura, palette, sfumature lineari, pennello morbido, gomma e pressione con penne compatibili con Pointer Events.
- Profondità per ogni tratto in centimetri. I valori positivi sollevano la superficie, i valori negativi la scavano. Il taglio passante riguarda il pannello attivo. Puoi modificare anche un tratto già disegnato.
- Gli scavi aprono tagli passanti bloccati nei pannelli fisicamente sopra, nelle sole aree sovrapposte. Cambia il tratto sul pannello di origine per aggiornare i tagli ereditati.
- Frese piatta, tonda, a V e sfumata. Diametro in millimetri e profondità in centimetri.
- Seghetto con guida a punti, segmenti o curve raccordate e larghezza lama in millimetri. Una guida chiusa può svuotare l’interno.
- Profili di cornice, vista esplosa, viste da studio e ambienti 3D.
- PNG dell’inquadratura attiva fino a 4.096 pixel sul lato maggiore. In modalità Disegno, il PNG è una composizione frontale.
- Salvataggio automatico del progetto corrente nel browser. Scarica un file JSON per archiviare un progetto o riaprirlo su un altro dispositivo.

Le foto nella sezione di riferimento sono immagini delle opere di JoFa Studio. Estuario usa il fronte fotografico originale e contorni ricavati dall’immagine. Duna usa il riferimento visivo del progetto con rilievi ricostruiti. Basalto rimane un preset di palette e sagome. Le essenze e il quadro modificabile sono simulazioni visive. La vista Soggiorno usa una fotografia reale e conserva le proporzioni dell’immagine anche nel PNG. La fotocomposizione offre una stima visiva della scala.

## Crediti

- Foto Soggiorno di [Max Vakhtbovych](https://www.pexels.com/photo/couch-in-room-8092177/) con [licenza Pexels](https://www.pexels.com/license/).
- Texture fotografiche Wood092 di [ambientCG](https://ambientcg.com/view?id=Wood092), CC0 1.0.
