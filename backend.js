import { firebaseConfig, users } from "./config.js";
export const DEMO = firebaseConfig.apiKey === "HIER_EINFUEGEN";
const V = "https://www.gstatic.com/firebasejs/12.0.0/";
let fs, au, db, auth;

// ---- Demo-Speicher (nur im Arbeitsspeicher) ----
const mem = {}, subs = {};
const col = c => (mem[c] ||= new Map());
const emit = c => (subs[c] || []).forEach(cb => cb([...col(c)].map(([id, d]) => ({ id, ...d }))));

export async function init() {
  if (DEMO) return;
  const app = await import(V + "firebase-app.js");
  au = await import(V + "firebase-auth.js");
  fs = await import(V + "firebase-firestore.js");
  const a = app.initializeApp(firebaseConfig);
  auth = au.getAuth(a); db = fs.getFirestore(a);
  await au.setPersistence(auth, au.inMemoryPersistence);
}
export async function login(i, pin) {
  if (DEMO) { if (pin !== "123456") throw new Error("pin"); return; }
  await au.signInWithEmailAndPassword(auth, users[i].email, pin);
}
export async function changePin(pin) {
  if (!DEMO) await au.updatePassword(auth.currentUser, pin);
}
export function watchDoc(c, id, cb, onErr) {
  if (DEMO) { const f = () => cb(col(c).get(id) || {}); (subs[c] ||= []).push(f); f(); return () => subs[c] = subs[c].filter(x => x !== f); }
  return fs.onSnapshot(fs.doc(db, c, id), s => cb(s.data() || {}), onErr);
}
export async function logout() { if (!DEMO) await au.signOut(auth); }

export function watch(c, cb, onErr) {
  if (DEMO) { (subs[c] ||= []).push(cb); emit(c); return () => subs[c] = subs[c].filter(x => x !== cb); }
  return fs.onSnapshot(fs.collection(db, c), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), onErr);
}
export const newId = c => DEMO ? crypto.getRandomValues(new Uint32Array(2)).join("") : fs.doc(fs.collection(db, c)).id;
export async function save(c, id, data) {
  if (DEMO) { col(c).set(id, { ...col(c).get(id), ...data }); emit(c); return; }
  await fs.setDoc(fs.doc(db, c, id), data, { merge: true });
}
export async function remove(c, id) {
  if (DEMO) { col(c).delete(id); emit(c); return; }
  await fs.deleteDoc(fs.doc(db, c, id));
}
export async function getDocData(c, id) {
  if (DEMO) return col(c).get(id);
  return (await fs.getDoc(fs.doc(db, c, id))).data();
}
