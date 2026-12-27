// ===== HIER ANPASSEN =====
// 1) Firebase-Konsole > Projekteinstellungen > Deine Apps > Web-App > Konfiguration hier einfügen
export const firebaseConfig = {
  apiKey: "AIzaSyD2xxe5EK1d6ZwKPA8twoSdxsle2-wJ7jM",
  authDomain: "service-center-443f8.firebaseapp.com",
  projectId: "service-center-443f8",
  messagingSenderId: "170315743377",
  appId: "1:170315743377:web:d5090347685b11d011ff30"
};

// 2) Die Benutzer. Die E-Mail muss exakt so in Firebase > Authentication angelegt werden.
//    Die PIN ist das Passwort dort (min. 6, empfohlen 8 Ziffern). Die PIN steht NICHT im Code.
export const users = [
  { name: "Leon Avdija",    email: "leon@familie.intern" },
  { name: "Xhemajl Avdija", email: "xhemajl@familie.intern" },
  // Nur lesen: Termine + Ärzte. Die Einmal-PIN wird in Firebase angelegt, NICHT hier.
  { name: "Agush Avdija",   email: "agush@familie.intern", gast: true }
];

export const autoLogoutMinutes = 10;
