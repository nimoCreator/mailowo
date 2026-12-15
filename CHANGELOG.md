# Changelog

Wszystkie zmiany w Mailowo. Format: `## [wersja] - RRRR-MM-DD`, najnowsze na górze.

## [0.4.3] - 2026-12-15

- Outlook: licznik bierze tylko liczbę nieprzeczytanych w Odebranych, a nie łączną liczbę wiadomości w folderze (wcześniej mógł pokazywać 99+).

## [0.4.2] - 2026-12-15

- Obwódka wybranej skrzynki ma teraz kształt ikonki (zaokrąglony kwadrat) zamiast kółka.

## [0.4.1] - 2026-12-15

- Skróty klawiszowe: Ctrl+1…9 przełącza na konto o tym numerze, Ctrl+0 na ostatnie, Ctrl+Tab i Ctrl+Shift+Tab na następne i poprzednie, Ctrl+R przeładowuje bieżącą zakładkę.
- Podpowiedź na zakładce pokazuje jej skrót.

## [0.4.0] - 2026-12-15

- Synchronizacja kont i ustawień między komputerami przez prywatny Gist na Twoim GitHubie (Ustawienia > Synchronizacja). Wystarczy token z uprawnieniem „gist”.
- Przy pierwszym połączeniu listy kont z obu komputerów się łączą, potem wygrywa nowsza zmiana. Usunięcie konta na jednym komputerze usuwa je też na drugim.
- Synchronizowane są konta (nazwa, adres, kolor, ikonka) oraz motyw, język, powiadomienia i usypianie. Hasła, tokeny i logowania zostają na każdym komputerze osobno.

## [0.3.0] - 2026-12-15

- Połączenie z Claude przez MCP: w ustawieniach włączasz „Pozwól Claude czytać moją pocztę”, a przycisk „Dodaj do Claude Desktop” sam dopisuje Mailowo do Claude Desktop. Jest też polecenie do skopiowania dla Claude Code.
- Claude może sprawdzić nieprzeczytane maile ze wszystkich kont i zrobić podsumowanie. Gmail działa od razu po zalogowaniu w Mailowo.
- Opcjonalny dostęp IMAP w edycji konta („Dostęp dla Claude”): Claude może wtedy szukać i czytać całe wiadomości. Jest przycisk testu połączenia, a hasło szyfruje Windows i zostaje na komputerze.
- Wszystko działa tylko do odczytu i lokalnie: Claude nie wysyła, nie usuwa i nie oznacza maili jako przeczytane.

## [0.2.0] - 2026-12-15

- Język polski i angielski: przełącznik z flagami w ustawieniach i na ekranie powitalnym. Przy pierwszym uruchomieniu Mailowo wybiera język systemu.
- Szybkie przełączanie trybu jasnego i ciemnego przyciskiem w pasku bocznym (oraz motyw systemowy w ustawieniach).
- Nowy wygląd: niebieski akcent, zaokrąglone przyciski, animowane okna, liczniki i ekran powitalny.
- Powiadomienia z Gmaila pokazują nadawcę i temat (przy kilku nowych listach: lista nadawców i tematów). Kliknięcie otwiera właściwe konto.
- Przycisk „Wyślij testowe powiadomienie” w ustawieniach.
- Menu konta, menu w zasobniku i komunikaty aktualizacji też są tłumaczone.

## [0.1.3] - 2026-12-15

- Outlook i poczta przez WWW nie otwierają się już w zewnętrznej przeglądarce: przekierowania logowania (Microsoft, logowanie uczelni lub firmy, webmail hostingu) zostają w zakładce.
- Okno „Wybierz passkey” nie wyskakuje samo na żadnej stronie (także przy logowaniu Microsoft). Passkey nadal można wybrać ręcznie.
- Linki z treści maili dalej otwierają się w domyślnej przeglądarce.

## [0.1.2] - 2026-12-14

- Logowanie do Google i Microsoftu otwiera się w samej zakładce zamiast w osobnym oknie.
- Na stronie logowania Google Mailowo wygląda jak zwykły Chrome (spójne nagłówki i dane przeglądarki).
- Koniec z ciągle wyskakującym oknem „Wybierz passkey”: od razu widać pole hasła, a passkey można wybrać ręcznie.
- Nowa opcja w menu konta Gmail (prawy przycisk): „Tryb zgodności logowania Google”, na wypadek gdyby Google dalej blokował logowanie.

## [0.1.1] - 2026-12-14

- Poprawka logowania do Google: Mailowo nie powinno już pokazywać komunikatu „This browser or app may not be secure”.

## [0.1.0] - 2026-12-14

- Konta pocztowe w zakładkach: Gmail (dowolnie wiele kont), Outlook praca/szkoła, Outlook.com i dowolna poczta przez WWW.
- Każde konto ma osobną sesję: logujesz się raz, a Mailowo pamięta logowanie po restarcie.
- Liczniki nieprzeczytanych na zakładkach, suma na ikonie na pasku zadań i w zasobniku.
- Ikonka konta: inicjały w wybranym kolorze, awatar konta Gmail albo własny obrazek.
- Zmiana kolejności zakładek przeciąganiem, menu pod prawym przyciskiem (edycja, przeładowanie, uśpienie, usunięcie).
- Usypianie nieużywanych zakładek i ciche sprawdzanie nowych maili w tle.
- Powiadomienia Windows o nowych wiadomościach (globalnie i dla każdego konta).
- Ikonka w zasobniku z listą kont, chowanie okna do zasobnika i autostart z Windowsem.
- Ustawienia: motyw ciemny, jasny albo systemowy.
- Linki z maili otwierają się w domyślnej przeglądarce.

## [0.0.3] - 2026-12-14

- Sprawdzanie aktualizacji nie zostaje już w stanie „Sprawdzam…”: od razu pokazuje wynik albo komunikat.
- Przycisk „Pokaż dziennik błędów” otwiera folder z logami.
- Ogólniejsze teksty w aplikacji.

## [0.0.2] - 2026-12-14

- Błąd sprawdzania aktualizacji nie blokuje już aplikacji: po 30 sekundach bez odpowiedzi pokazuje się czytelny komunikat.
- Okno „Co nowego” pokazuje się tylko po aktualizacji i zamyka się klawiszem Esc albo przyciskiem OK.
- Dziennik błędów w folderze aplikacji (logs/main.log) do diagnozy problemów.

## [0.0.1] - 2026-12-13

- Pierwsza wersja: szkielet aplikacji Mailowo z paskiem bocznym na przyszłe konta.
- Automatyczne aktualizacje: aplikacja sama pobiera nowe wersje i proponuje restart.
- Okno „Co nowego” z historią wersji i datami wydań.
- Ciemny wygląd jako domyślny.
