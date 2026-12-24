// ===== HIER ANPASSEN =====
// 1) Firebase-Konsole > Projekteinstellungen > Deine Apps > Web-App > Konfiguration hier einfügen
export const firebaseConfig = {
  apiKey: "HIER_EINFUEGEN",
  authDomain: "HIER_EINFUEGEN",
  projectId: "HIER_EINFUEGEN",
  appId: "HIER_EINFUEGEN"
};

// 2) Die zwei Benutzer. Die E-Mail muss exakt so in Firebase > Authentication angelegt werden.
//    Die PIN ist das Passwort dort (min. 6, empfohlen 8 Ziffern). Die PIN steht NICHT im Code.
export const users = [
  { name: "Leon Avdija",    email: "leon@familie.intern" },
  { name: "Xhemajl Avdija", email: "xhemajl@familie.intern" }
];

export const autoLogoutMinutes = 10;
