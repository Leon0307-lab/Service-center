# Familienakte einrichten (ca. 20 Minuten, am besten am PC)

## A) Firebase (Tarif "Spark", keine Zahlungsdaten nötig)
1. console.firebase.google.com > Projekt hinzufügen (Google Analytics aus).
2. Authentication > Loslegen > "E-Mail/Passwort" aktivieren.
3. Authentication > Users > Nutzer hinzufügen, zweimal:
   - leon@familie.intern     Passwort = deine PIN (nur Ziffern, 8 Stellen empfohlen)
   - xhemajl@familie.intern  Passwort = PIN deines Vaters
4. Authentication > Einstellungen > Nutzeraktionen: "Erstellen (Registrierung) aktivieren" ABSCHALTEN.
5. Firestore Database > Datenbank erstellen > Standort europe-west3 (Frankfurt) > Produktionsmodus.
6. Firestore > Regeln: Inhalt von firestore.rules einfügen, beide UIDs (aus Authentication > Users)
   eintragen, Veröffentlichen.
7. Projekteinstellungen > Deine Apps > Web (</>) > App registrieren > Werte in config.js eintragen.

## Gast Agush (nur Termine + Ärzte)
1. Authentication > Users > Nutzer hinzufügen: agush@familie.intern, Passwort = Einmal-PIN.
2. firestore.rules neu veröffentlichen (keine UIDs mehr nötig).
3. Einmal als Leon oder Xhemajl anmelden, BEVOR Agush sich anmeldet.
4. Sperren: Übersicht > "Zugang Agush Avdija".
PIN vergessen: Nutzer in Firebase löschen, neu anlegen, in der App "Neue PIN verlangen".

## B) GitHub Pages
1. Neues Repository (bei GitHub Free muss es für Pages öffentlich sein).
2. Hochladen: index.html, style.css, logo.webp, app.js, backend.js, print.js, config.js
3. Settings > Pages > Branch "main" / root > Save.
4. Firebase > Authentication > Einstellungen > Autorisierte Domains: DEINNAME.github.io hinzufügen.

Öffentlich ist damit nur der Programmcode. Die Daten liegen in Firebase und sind durch die Regeln geschützt.
NIEMALS Dokumente, Sicherungsdateien oder PINs ins Repository laden.

## Testen vorher
Solange in config.js "HIER_EINFUEGEN" steht, läuft die Seite als Demo (PIN 123456, nichts wird gespeichert).

## Drucken
A4, Skalierung 100 %, Ränder "Keine", Kopf-/Fußzeilen aus. Sonst sitzen die Faltmarken falsch.
