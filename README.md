# Caja Familiar 💰

App para llevar la **caja de gastos e ingresos del hogar**, compartida en **tiempo real** entre los teléfonos de la familia. Funciona en **iPhone y Android** (es una app web instalable, PWA), y permite **dictar los gastos por voz**, incluso con **doble toque en la parte de atrás del teléfono**.

## Qué hace

- **Ingresos** con su origen (Sueldo, Alquiler cobrado, Changas…; la lista se edita en Ajustes).
- **Gastos** con categoría, medio de pago, fecha y quién lo hizo.
- **Caja en tiempo real**: saldo del mes, saldo acumulado, gastos por categoría, ingresos por origen y por integrante. Cuando alguien carga algo, aparece al instante en todos los teléfonos.
- **Dictado por voz**: "*Gasté 15 mil en el súper con débito*" se guarda solo como Gasto $15.000, concepto "Súper", categoría Supermercado, medio Débito.
  - Entiende números en cifras o palabras ("quince mil quinientos"), "lucas", "palos", "mil", "millones".
  - Detecta ingresos ("cobré el sueldo 850 mil", "me depositaron…").
  - **Si no se entiende el concepto**: guarda igual el monto y abre el formulario para escribir el concepto a mano.
  - **Si no se entiende el monto**: abre el formulario con lo dictado para completar.
  - Después de guardar aparecen los botones **Editar** y **Deshacer**.
- Todo movimiento se puede editar o borrar tocándolo en la lista.
- **Funciona sin señal**: se guarda en el teléfono y se sincroniza al volver la conexión.
- Exportar a CSV (se abre en Excel / Google Sheets).

---

## 1. Publicar la app (una sola vez)

La app son archivos estáticos; hay que ponerlos en una dirección web con HTTPS. La opción gratis más simple es **GitHub Pages**:

1. En GitHub, en este repositorio: **Settings → Pages**.
2. En *Source* elegí **Deploy from a branch**, la rama donde está el código y la carpeta `/ (root)`. Guardá.
3. En un minuto queda publicada en `https://<tu-usuario>.github.io/<repositorio>/`.

(También sirve Firebase Hosting, Netlify o Vercel.)

## 2. Activar la sincronización en tiempo real (una sola vez, gratis)

Sin esto la app funciona, pero cada teléfono tiene sus propios datos. Para compartir la caja:

1. Entrá a <https://console.firebase.google.com> → **Agregar proyecto** (podés desactivar Google Analytics).
2. **Compilación → Authentication → Comenzar → Anónimo → Habilitar**.
3. **Compilación → Firestore Database → Crear base de datos** (modo producción, ubicación `southamerica-east1` si estás en Argentina).
4. En Firestore, pestaña **Reglas**, pegá el contenido del archivo [`firestore.rules`](firestore.rules) y **Publicar**.
5. **Configuración del proyecto (⚙️) → Tus apps → Web (`</>`)**, registrá la app y copiá el objeto `firebaseConfig`.
6. En Authentication → **Configuración → Dominios autorizados**, agregá el dominio donde publicaste (ej. `tu-usuario.github.io`).
7. Abrí la app en tu teléfono → **Ajustes → Sincronización del hogar**, pegá el `firebaseConfig` y tocá **Crear hogar y sincronizar**. Lo que ya habías cargado se sube.
8. Tocá **Invitar a otro teléfono** y mandá el link por WhatsApp. Cada integrante lo abre y queda vinculado a la misma caja.

> El plan gratuito de Firebase (Spark) alcanza de sobra para una familia.

## 3. Instalar en cada teléfono

- **iPhone (Safari)**: abrí la app → botón **Compartir** → **Agregar a pantalla de inicio**.
- **Android (Chrome)**: abrí la app → menú ⋮ → **Instalar app** (o "Agregar a pantalla principal").

En **Ajustes → Este teléfono** cada uno pone su nombre, así queda registrado quién cargó cada gasto.

## 4. Dictar con doble toque atrás del teléfono

### iPhone (iPhone 8 o posterior, iOS 14+) — recomendado con Atajo

1. Abrí la app **Atajos** → **+** (nuevo atajo), nombralo "Cargar gasto".
2. Agregá la acción **Dictar texto** (Idioma: Español (Argentina); Dejar de escuchar: *Después de una pausa*).
3. Agregá la acción **URL** con: `https://TU-DIRECCION/?texto=` y al final insertá la variable **Texto dictado**.
   (La dirección exacta está en la app, en Ajustes → "Dictado con doble toque").
4. Agregá la acción **Abrir URL**.
5. Ir a **Configuración → Accesibilidad → Tocar → Toque posterior → Doble toque** y elegí el atajo **Cargar gasto**.

Listo: doble toque atrás → hablás → se abre la caja con el gasto ya cargado (o con el formulario si algo no se entendió).

> Alternativa más simple: en el paso 3 usá `https://TU-DIRECCION/?dictar=1` sin el dictado del atajo; se abre la app con el micrófono de la app.

### Android

El doble toque trasero depende del fabricante:

- **Google Pixel (Android 12+)**: Configuración → Sistema → Gestos → **Toque rápido** → *Abrir app* → elegí **Caja**.
- **Samsung**: instalá **Good Lock** (Galaxy Store) → módulo **RegiStar** → **Back-Tap** → acción de doble toque → *Abrir app* → **Caja**.
- **Otros (Xiaomi, Motorola, etc.)**: buscá "toque trasero"/"back tap" en Configuración, o usá la app gratuita **Tap, Tap** (Android 7+).

Después, en la app: **Ajustes → Este teléfono → "Abrir la app directo en modo dictado"**. Así, cada vez que la abras con el doble toque arranca escuchando.

También podés mantener apretado el ícono de la app → **Dictar gasto**.

## Ejemplos de frases

| Decís | Se carga |
|---|---|
| "Gasté 15 mil en el súper" | Gasto $15.000 · Súper · Supermercado |
| "Nafta 25 lucas con tarjeta" | Gasto $25.000 · Nafta · Transporte · Crédito |
| "Juana pagó el colegio 120 mil con transferencia" | Gasto $120.000 · Colegio · Educación · Juana |
| "Cobré el sueldo 850.000" | Ingreso $850.000 · Sueldo |
| "Treinta mil… eh…" | Gasto $30.000 y abre el formulario para escribir el concepto |

## Archivos

- `index.html`, `styles.css`, `app.js` — la app.
- `parser.js` — interpreta lo dictado (monto, concepto, categoría, medio, quién).
- `store.js` — datos: Firebase Firestore en tiempo real, o local si no está configurado.
- `sw.js`, `manifest.json`, `icons/` — instalación y funcionamiento sin conexión.
- `firestore.rules` — reglas de seguridad de la base.
