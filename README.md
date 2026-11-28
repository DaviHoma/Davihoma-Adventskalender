# DavihomaCoin – kostenlos mit GitHub Pages + Supabase

Die Seite liegt bei **GitHub Pages**, Konten, Coins, Codes und Shop in einer **Supabase-Datenbank**.
Die Anmeldung läuft über **Twitch** (kein eigenes Passwort, niemand kann sich als jemand anderes ausgeben).

> Wichtig vorab: Diese Version konnte ich nicht gegen einen echten Supabase-Dienst testen (ich hatte hier keinen Netzzugang).
> Bitte arbeite nach dem Aufbau die **Prüfliste ganz unten** ab, bevor die Community die Seite bekommt.

## Was du brauchst (alles kostenlos)
- ein GitHub-Konto
- ein Supabase-Konto
- ein Twitch-Konto mit aktivierter Zwei-Faktor-Anmeldung (verlangt Twitch für die Entwicklerkonsole)

## Schritt 1: Supabase-Projekt anlegen
1. Auf supabase.com anmelden, **New project**. Region in Europa wählen (z. B. Frankfurt), ein Datenbank-Passwort vergeben und **aufschreiben**.
2. Warten, bis das Projekt fertig ist.

## Schritt 2: Datenbank einrichten
1. Links **SQL Editor** öffnen, **New query**.
2. Den kompletten Inhalt von `supabase/setup.sql` einfügen und **Run** klicken. Es muss „Success“ erscheinen.
   Das legt Tabellen, Sicherheitsregeln und alle Funktionen an. Besucher kommen danach nur über die erlaubten Funktionen an Daten.

## Schritt 3: Twitch-Anmeldung einrichten
1. Auf dev.twitch.tv/console anmelden, **Register Your Application**.
2. Name frei wählen, bei **OAuth Redirect URLs** eintragen: `https://DEIN-PROJEKT.supabase.co/auth/v1/callback`
   (die Adresse findest du in Supabase unter Project Settings > API > Project URL, hinten `/auth/v1/callback` anhängen).
3. Kategorie **Website Integration**, Client-Typ **Confidential**. Danach **Client ID** kopieren und **New Secret** erzeugen.
4. In Supabase: **Authentication > Sign In / Providers > Twitch** einschalten, Client ID und Secret einfügen, speichern.
5. **Wichtig für die Sicherheit:** In derselben Liste **alle anderen Anmeldearten ausschalten**, vor allem **Email**, und bei Bedarf „Allow new users to sign up“ nur für Twitch zulassen. Sonst könnte sich jemand ohne Twitch ein Konto erstellen.
6. **Authentication > URL Configuration:** Bei **Site URL** und **Redirect URLs** die spätere Seitenadresse eintragen: `https://DEIN-GITHUB-NAME.github.io/DEIN-REPO/`

## Schritt 4: Seite bei GitHub veröffentlichen
1. Auf github.com ein neues Repository anlegen, **Public** (für kostenloses GitHub Pages nötig). Es steht kein Geheimnis im Code.
2. In `docs/config.js` die **Project URL** und den **Publishable key** aus Supabase (Project Settings > API Keys) eintragen. Niemals den Secret key!
3. Alle Dateien dieses Ordners hochladen (Add file > Upload files).
4. **Settings > Pages**: Source = *Deploy from a branch*, Branch `main`, Ordner `/docs`, Save.
5. Nach ein bis zwei Minuten ist die Seite unter der Adresse aus Schritt 3.6 erreichbar.

## Schritt 5: Admins festlegen
1. Jede Person, die Admin sein soll, meldet sich **einmal** auf der Seite mit Twitch an.
2. Danach im Supabase **SQL Editor** diesen Befehl ausführen (Namen anpassen, kleingeschrieben):
```sql
insert into public.admins(user_id)
select id from public.profiles
where name in ('kogario','masterluke243','einfachjustino','nicki2301z','zcandytv','davihoma')
on conflict do nothing;
```
3. Admins sehen nach dem Neuladen die Kachel **Admin-Bereich**. Admin sein heißt: an das Twitch-Konto gebunden, ein Passwort gibt es nicht.
   Admin entfernen: `delete from public.admins where user_id = (select id from public.profiles where name = 'name');`

## Schritt 6: Pause verhindern (wichtig beim Gratis-Tarif)
Supabase pausiert kostenlose Projekte nach 7 Tagen ohne Datenbank-Aktivität. Im Dezember sorgt die Community selbst für Aktivität. Für ruhige Zeiten:
1. In GitHub: **Settings > Secrets and variables > Actions > New repository secret**: `SUPABASE_URL` (Project URL) und `SUPABASE_KEY` (Publishable key).
2. Der Workflow `.github/workflows/keepalive.yml` pingt dann alle 3 Tage die Datenbank an. Unter **Actions** einmal „Supabase wach halten“ manuell starten und prüfen, dass er grün ist.
3. Soweit ich weiß, schaltet GitHub geplante Workflows bei öffentlichen Repos nach langer Inaktivität ab. Schau also ab und zu in den Actions-Tab.
Ist das Projekt doch pausiert, kann man es im Supabase-Dashboard mit einem Klick wieder starten, die Daten bleiben erhalten.

## Datensicherung
Der Gratis-Tarif hat **keine automatischen Backups**. Exportiere deshalb regelmäßig (am besten wöchentlich) im Supabase **Table Editor** die Tabellen `profiles`, `ledger` und `orders` als CSV.

## Einstellungen im Admin-Bereich
Codes erstellen, Countdown setzen, Türchen befüllen, Shop verwalten (Drag & Drop, Pfeile, Preis sortieren), Links, Währungsname, Testmodus, Coins buchen, Bestellungen abhaken.
Das Coin-Bild liegt als Datei `docs/coin.png` im Repository: einfach auf GitHub durch ein anderes Bild mit gleichem Namen ersetzen.

## Sicherheit, kurz erklärt
- Besucher haben **keinen direkten Zugriff auf Tabellen**, nur auf einzelne Funktionen. Coins werden nur in der Datenbank gebucht.
- Ein Code kann nicht doppelt oder von zu vielen Personen eingelöst werden (Zeile wird beim Einlösen gesperrt), ein Kauf nicht ohne Guthaben, Coins fallen nie unter 0.
- Einlöse-Versuche sind begrenzt (12 pro Minute und Konto), damit niemand Codes erraten kann. Nutze Codes mit kurzer Gültigkeit.
- Admin-Funktionen prüft die Datenbank bei jedem Aufruf. Alle Admin-Aktionen landen in der Tabelle `audit`.
- Der Publishable key im Code ist absichtlich öffentlich. Schutz kommt von den Datenbank-Regeln, nicht vom Verstecken des Schlüssels.
- **Grenze:** Wer sein Twitch-Konto umbenennt, behält Konto und Coins (die Bindung läuft über die Konto-ID), sein Anzeigename bleibt aber der alte.

## Prüfliste vor dem Start
1. Mit Twitch anmelden: Wird oben dein **richtiger Twitch-Name** angezeigt? (Falls nicht oder „user_xxxx“: Bescheid geben.)
2. Mit einem zweiten Twitch-Konto (oder Freund) anmelden: Ist es ein eigenes Konto mit 0 Coins?
3. Als Admin einen Code mit Wert 100 erstellen, mit dem zweiten Konto einlösen: +100. Nochmal einlösen: Fehlermeldung.
4. Code mit „Max. Einlösungen = 1“ von **zwei Konten gleichzeitig** einlösen lassen: nur eines gewinnt.
5. Mit dem zweiten Konto den Admin-Bereich versuchen: Die Kachel darf **nicht** erscheinen.
6. Shop-Kauf ohne genug Coins: Fehlermeldung, Coins bleiben gleich.
7. Testmodus einschalten, Türchen öffnen, Testmodus wieder **ausschalten**.
8. Shop im Admin-Bereich ändern: Sieht das zweite Konto die Änderung nach dem Neuladen?
