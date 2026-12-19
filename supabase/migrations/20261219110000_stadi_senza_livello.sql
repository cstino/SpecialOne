-- Arene di LootOne senza livello minimo della voce Stadio (committente, 19/12/2026): con il requisito 3/6/9 le arene
-- Ultimate e Special erano quasi impossibili da usare. La voce Stadio delle Risorse resta e vale per quello che fa gia':
-- bonus in casa (moltiplicatori_casa) e biglietti del casino' (casino_premi_partita). Tutti i controlli leggono questa regola,
-- quindi a zero si sbloccano usa-arena, prepartita e ridistribuzione delle Risorse.
CREATE OR REPLACE FUNCTION private.loot_regole()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select '{
    "prezzi": {"comune": 250, "rara": 500, "ultimate": 1000, "special": 2500},
    "limiti": {"comune": 5, "rara": 3, "ultimate": 1, "special": 1},
    "limite_giorno": 10,
    "bustina": {"prezzo": 250, "massimo": 20},
    "fasce": {
      "comune":   {"comune": 82, "rara": 15, "ultimate": 2.7, "special": 0.3},
      "rara":     {"rara": 88, "ultimate": 11, "special": 1},
      "ultimate": {"ultimate": 93, "special": 7},
      "special":  {"special": 100}
    },
    "premi": {
      "comune":   {"monete": 45, "bustine": 20, "oggetto": 35, "monete_da": 100, "monete_a": 350, "bustine_n": 1},
      "rara":     {"monete": 30, "bustine": 20, "oggetto": 50, "monete_da": 300, "monete_a": 800, "bustine_n": 3},
      "ultimate": {"monete": 0,  "bustine": 0,  "oggetto": 100},
      "special":  {"monete": 0,  "bustine": 0,  "oggetto": 100}
    },
    "rimborso": {"comune": 50, "rara": 200, "ultimate": 800, "special": 2000},
    "livello_stadio": {"comune": 0, "rara": 0, "ultimate": 0, "special": 0}
  }'::jsonb
$function$

;
