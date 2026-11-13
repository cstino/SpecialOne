// Pagina di prova del campo 2D: i dati delle due squadre arrivano incorporati nella pagina (vedi costruisci.mjs)
import { avviaDiretta } from '../diretta.js';

const dati = JSON.parse(document.getElementById('dati').textContent);
avviaDiretta(document.getElementById('diretta'), dati.squadre, dati.stemmi, dati.foto, dati.sfondi ?? [], dati.suoni ?? {}, dati.loghi ?? [], dati.casiDivise ?? [], dati.frasi ?? []);
if (dati.casiDivise?.length) document.getElementById('rigaDivise').hidden = false;
if (dati.suoni?.golCasa || dati.suoni?.tifo) document.getElementById('suoni').hidden = false;
if (dati.sfondi?.length) document.getElementById('prati').hidden = false;
