// Interpreta frases dictadas en español rioplatense y devuelve un movimiento.
// Ej: "gasté 15 mil en el súper con débito" -> {tipo:'gasto', monto:15000, concepto:'Súper', categoria:'Supermercado', medio:'Débito'}

const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const UNITS = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600,
  setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};
const MULT = { mil: 1e3, luca: 1e3, lucas: 1e3, k: 1e3, millon: 1e6, millones: 1e6, palo: 1e6, palos: 1e6, mango: 1, mangos: 1 };

const INCOME_WORDS = /\b(ingreso|ingresaron|ingrese|cobre|cobramos|cobro|me pagaron|nos pagaron|me depositaron|deposito|entraron|entro|sueldo|aguinaldo|gane|ganamos|vendi|vendimos|honorarios|me transfirieron|recibi|recibimos)\b/;

const CAT_RULES = [
  ['Supermercado', /\b(super|supermercado|mercado|almacen|chino|carrefour|coto|dia|jumbo|disco|vea|changomas|verduleria|carniceria|panaderia|fiambreria|dietetica|comida|mercaderia|pan|leche|carne|asado|pollo|verdura|verduras|fruta|frutas|huevos)\b/],
  ['Servicios', /\b(luz|gas|agua|internet|wifi|telefono|celular|cable|edenor|edesur|metrogas|aysa|movistar|personal|claro|telecentro|fibertel|abl|expensas|seguro)\b/],
  ['Vivienda', /\b(alquiler|hipoteca|plomero|electricista|pintura|ferreteria|arreglo|reparacion|mueble|limpieza)\b/],
  ['Transporte', /\b(nafta|combustible|gasoil|ypf|shell|axion|sube|colectivo|tren|subte|taxi|uber|cabify|didi|peaje|estacionamiento|cochera|patente|mecanico|auto|service)\b/],
  ['Salud', /\b(farmacia|remedio|remedios|medicamento|medico|doctor|dentista|odontologo|prepaga|osde|swiss|galeno|obra social|analisis|clinica|psicologo)\b/],
  ['Educación', /\b(colegio|escuela|cuota|jardin|facultad|universidad|libros|utiles|curso|profesor|clases)\b/],
  ['Ocio', /\b(cine|restaurant|restaurante|bar|cerveza|salida|delivery|pedidosya|rappi|pizza|helado|netflix|spotify|disney|hbo|max|youtube|juego|vacaciones|viaje)\b/],
  ['Ropa', /\b(ropa|zapatillas|zapatos|remera|pantalon|campera|calzado)\b/],
  ['Mascotas', /\b(veterinario|veterinaria|perro|gato|alimento balanceado|mascota)\b/],
  ['Impuestos', /\b(impuesto|afip|arca|monotributo|ganancias|arba|agip|rentas|municipal)\b/],
];

const MEDIO_RULES = [
  ['Efectivo', /\b(efectivo|cash|en mano)\b/],
  ['Débito', /\b(debito)\b/],
  ['Crédito', /\b(credito|tarjeta|visa|master|mastercard|amex|en cuotas)\b/],
  ['Transferencia', /\b(transferencia|transferi|cbu|alias)\b/],
  ['Mercado Pago', /\b(mercado ?pago|mp|qr)\b/],
];

const FILLER = new Set(('gaste gastamos gasto pague pagamos pago compre compramos compra puse pusimos carga cargar cargame anota anotame ' +
  'en el la los las de del al por para un una unos unas con y pesos peso plata total fue fueron me nos hoy ayer ' +
  'ingreso ingresaron ingrese cobre cobramos cobro pagaron depositaron entraron entro recibi recibimos transfirieron ' +
  'gane ganamos vendi vendimos que es son $ ars').split(' '));
// Palabras de medio de pago que no deben quedar en el concepto
const MEDIO_WORDS = /^(efectivo|cash|debito|credito|tarjeta|visa|master|mastercard|amex|transferencia|qr|cuotas)$/;

function parseNumberToken(tok) {
  // "15.000" / "15 000" / "1500" / "1.500,50" / "2,5"
  let t = tok.replace(/\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

// Busca el monto. Devuelve {monto, start, end} sobre el array de tokens normalizados.
// Muletillas / ruidos del dictado
const HESIT = /^(e+h*|e+m+|m+|a+h+|o+h+|este|bueno|osea|nada|tipo|digamos|listo|ok|dale)$/;

const NOT_MONEY = /^(cuotas?|kilos?|kg|litros?|unidades?|veces|dias|meses|anos|horas|personas|porciones|x)$/;

function findAmount(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i].replace(/^\$/, '');
    if (NOT_MONEY.test(tokens[i + 1] || '')) continue;
    // Número con dígitos, posiblemente seguido de "mil", "lucas", "k", "millones"
    const m = tk.match(/^(\d[\d.,]*)(k|mil)?$/);
    if (m) {
      let n = parseNumberToken(m[1].replace(/[.,]$/, ''));
      if (n == null) continue;
      let end = i + 1;
      if (m[2]) n *= MULT[m[2]];
      else if (MULT[tokens[i + 1]] && MULT[tokens[i + 1]] > 1) { n *= MULT[tokens[i + 1]]; end++; }
      // "15 mil 500"
      if (n >= 1000 && n % 1000 === 0 && /^\d{1,3}$/.test(tokens[end] || '')) { n += parseInt(tokens[end], 10); end++; }
      return { monto: Math.round(n * 100) / 100, start: i, end };
    }
    // Número en palabras
    if (tk in UNITS) {
      let total = 0, current = 0, j = i, used = false;
      while (j < tokens.length) {
        const w = tokens[j];
        if (w in UNITS) { current += UNITS[w]; used = true; j++; continue; }
        if (w === 'y' && used && tokens[j + 1] in UNITS) { j++; continue; }
        if (w in MULT && MULT[w] > 1 && used) { total += (current || 1) * MULT[w]; current = 0; j++; continue; }
        if (/^\d+$/.test(w) && used && total > 0) { current += parseInt(w, 10); j++; continue; }
        break;
      }
      const n = total + current;
      // "un"/"una" sueltos son artículos, no montos
      if (n > 1 || (n === 1 && j - i > 1)) return { monto: n, start: i, end: j };
    }
    // "mil" solo = 1000 ("mil pesos de pan")
    if (tk === 'mil' || tk === 'luca') {
      let n = 1000, end = i + 1;
      if (tokens[end] in UNITS) { n += UNITS[tokens[end]]; end++; }
      return { monto: n, start: i, end };
    }
  }
  return null;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function parseDictado(text, { categorias = [], origenes = [], integrantes = [] } = {}) {
  const raw = (text || '').trim();
  const clean = (s) => s.replace(/[¿?¡!;:"]/g, ' ').replace(/(\d)\s*\$/g, '$1').replace(/\$\s*(\d)/g, '$1');
  const norm = clean(strip(raw));
  const tokenize = (s) => s.split(/\s+/).filter(Boolean).map((t) => t.replace(/[,.]+$/, ''));
  const tokens = tokenize(norm);
  // Tokens originales (con tildes) alineados, para que el concepto conserve la ortografía
  let rawTokens = tokenize(clean(raw.toLowerCase()));
  if (rawTokens.length !== tokens.length) rawTokens = tokens;
  const res = { tipo: 'gasto', monto: null, concepto: '', categoria: null, origen: null, medio: '', integrante: null, raw, entendido: false };

  if (INCOME_WORDS.test(norm)) res.tipo = 'ingreso';

  const amt = findAmount(tokens);
  let idx = tokens.map((_, i) => i);
  if (amt) { res.monto = amt.monto; idx = idx.filter((i) => i < amt.start || i >= amt.end); }

  for (const [medio, re] of MEDIO_RULES) if (re.test(norm)) { res.medio = medio; break; }

  // Integrante mencionado ("Juana pagó la luz")
  for (const n of integrantes) {
    if (n && new RegExp(`\\b${strip(n)}\\b`).test(norm)) { res.integrante = n; break; }
  }

  const medioIdx = new Set();
  idx.forEach((i, k) => { if (new RegExp(MEDIO_WORDS.source).test(tokens[i]) && !/^(con)$/.test(tokens[i])) medioIdx.add(i);
    if (tokens[i] === 'mercado' && tokens[idx[k + 1]] === 'pago' && res.medio === 'Mercado Pago') { medioIdx.add(i); medioIdx.add(idx[k + 1]); } });
  const intName = res.integrante ? strip(res.integrante) : null;
  const conceptWords = idx.filter((i) => !medioIdx.has(i) && tokens[i] !== intName && !FILLER.has(tokens[i]) && !HESIT.test(tokens[i]) && tokens[i] !== '')
    .map((i) => rawTokens[i]);
  res.concepto = cap(conceptWords.join(' ').trim());

  if (res.tipo === 'gasto') {
    // Primero categorías del usuario mencionadas literalmente
    const userCat = categorias.find((c) => new RegExp(`\\b${strip(c)}\\b`).test(norm));
    if (userCat) res.categoria = userCat;
    else for (const [cat, re] of CAT_RULES) if (re.test(norm)) { res.categoria = cat; break; }
  } else {
    const o = origenes.find((x) => strip(x).split(/\s+/).some((w) => w.length > 3 && norm.includes(w)));
    res.origen = o || null;
    if (!res.concepto && o) res.concepto = o;
  }

  res.entendido = !!(res.monto && res.monto > 0 && res.concepto.length >= 2);
  return res;
}
