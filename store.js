// Capa de datos. Con Firebase configurado: Firestore en tiempo real (con caché offline).
// Sin Firebase: localStorage (solo este teléfono).

const FB_VER = '10.12.2';
const FB = (m) => `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-${m}.js`;

export const DEFAULT_META = {
  categorias: ['Supermercado', 'Servicios', 'Vivienda', 'Transporte', 'Salud', 'Educación', 'Ocio', 'Ropa', 'Mascotas', 'Impuestos', 'Otros'],
  origenes: ['Sueldo', 'Changas / extras', 'Alquiler cobrado', 'Otros ingresos'],
  integrantes: [],
  moneda: 'ARS',
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

class LocalStore {
  constructor() { this.kind = 'local'; this.movs = LS.get('caja.movs', []); this.meta = { ...DEFAULT_META, ...LS.get('caja.meta', {}) }; this.subs = []; this.metaSubs = []; }
  async init() {
    // Sincroniza pestañas del mismo teléfono
    window.addEventListener('storage', (e) => {
      if (e.key === 'caja.movs') { this.movs = LS.get('caja.movs', []); this._emit(); }
      if (e.key === 'caja.meta') { this.meta = { ...DEFAULT_META, ...LS.get('caja.meta', {}) }; this._emitMeta(); }
    });
  }
  onMovs(cb) { this.subs.push(cb); cb(this.movs); }
  onMeta(cb) { this.metaSubs.push(cb); cb(this.meta); }
  onStatus(cb) { cb({ online: false, text: 'Solo en este teléfono' }); }
  _emit() { this.subs.forEach((cb) => cb(this.movs)); }
  _emitMeta() { this.metaSubs.forEach((cb) => cb(this.meta)); }
  _save() { LS.set('caja.movs', this.movs); this._emit(); }
  async add(m) { const id = uid(); this.movs = [...this.movs, { ...m, id, createdAt: Date.now() }]; this._save(); return id; }
  async update(id, patch) { this.movs = this.movs.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m)); this._save(); }
  async remove(id) { this.movs = this.movs.filter((m) => m.id !== id); this._save(); }
  async setMeta(patch) { this.meta = { ...this.meta, ...patch }; LS.set('caja.meta', this.meta); this._emitMeta(); }
}

class FirebaseStore {
  constructor(config, household) { this.kind = 'firebase'; this.config = config; this.hh = household; }
  async init() {
    const [{ initializeApp }, auth, fs] = await Promise.all([import(FB('app')), import(FB('auth')), import(FB('firestore'))]);
    this.fs = fs;
    const app = initializeApp(this.config);
    const a = auth.getAuth(app);
    // Reutiliza la sesión guardada (sin ir a la red); solo inicia sesión la primera vez
    if (a.authStateReady) await a.authStateReady();
    if (!a.currentUser) await auth.signInAnonymously(a);
    this.db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
    this.col = fs.collection(this.db, 'hogares', this.hh, 'movimientos');
    this.metaRef = fs.doc(this.db, 'hogares', this.hh, 'config', 'meta');
    // En segundo plano: no demora la apertura de la app
    fs.getDoc(this.metaRef).then((snap) => {
      if (snap && !snap.exists()) fs.setDoc(this.metaRef, { ...DEFAULT_META, ...LS.get('caja.meta', {}) });
    }).catch(() => {});
  }
  onMovs(cb) {
    this.fs.onSnapshot(this.col, { includeMetadataChanges: true }, (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), _pending: d.metadata.hasPendingWrites })));
      this._status && this._status({ online: !snap.metadata.fromCache, text: snap.metadata.fromCache ? 'Sin conexión (se sincroniza al volver)' : 'Sincronizado en tiempo real' });
    }, (err) => this._status && this._status({ online: false, text: 'Error: ' + err.code }));
  }
  onMeta(cb) { this.fs.onSnapshot(this.metaRef, (d) => cb({ ...DEFAULT_META, ...(d.data() || {}) })); }
  onStatus(cb) { this._status = cb; }
  async add(m) {
    const ref = this.fs.doc(this.col);
    this.fs.setDoc(ref, { ...m, createdAt: Date.now() }); // no se espera: funciona offline
    return ref.id;
  }
  async update(id, patch) { this.fs.updateDoc(this.fs.doc(this.col, id), { ...patch, updatedAt: Date.now() }); }
  async remove(id) { this.fs.deleteDoc(this.fs.doc(this.col, id)); }
  async setMeta(patch) { this.fs.setDoc(this.metaRef, patch, { merge: true }); }
}

export function newHouseholdCode() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(r, (b) => abc[b % abc.length]).join('');
}

export function getSyncConfig() { return LS.get('caja.sync', null); }
export function setSyncConfig(v) { if (v) LS.set('caja.sync', v); else localStorage.removeItem('caja.sync'); }

export async function openStore() {
  const sync = getSyncConfig();
  if (sync && sync.config && sync.household) {
    const s = new FirebaseStore(sync.config, sync.household);
    try { await s.init(); return s; } catch (e) { console.error(e); alert('No se pudo conectar a Firebase: ' + e.message + '\nSe usará el modo local.'); }
  }
  const l = new LocalStore(); await l.init(); return l;
}
