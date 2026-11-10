// Pagina di prova del campo 2D: i dati delle due squadre arrivano incorporati nella pagina (vedi costruisci.mjs)
import { avviaDiretta } from '../diretta.js';

const dati = JSON.parse(document.getElementById('dati').textContent);
avviaDiretta(document.getElementById('diretta'), dati.squadre, dati.stemmi, dati.foto);
