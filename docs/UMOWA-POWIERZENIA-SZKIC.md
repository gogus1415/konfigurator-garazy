# SZKIC – umowa powierzenia przetwarzania danych osobowych

> **To jest szkic roboczy, nie dokument prawny.** Przygotowany jako punkt wyjścia do rozmowy z prawnikiem. Wymaga weryfikacji, uzupełnienia i dostosowania przed podpisaniem. Nie używaj go bez sprawdzenia przez prawnika.

**Strony**

- **Administrator**: producent garaży korzystający z platformy (dalej „Producent”).
- **Podmiot przetwarzający**: dostawca platformy konfiguratora (dalej „Dostawca”).

## § 1. Przedmiot

1. Producent powierza Dostawcy przetwarzanie danych osobowych w imieniu Producenta, w zakresie niezbędnym do świadczenia usługi konfiguratora garaży, przyjmowania zapytań i udostępniania panelu (art. 28 RODO).
2. Dostawca przetwarza dane wyłącznie na udokumentowane polecenie Producenta.

## § 2. Zakres danych i kategorie osób

1. Osoby: klienci i potencjalni klienci Producenta wysyłający zapytania; pracownicy Producenta korzystający z panelu.
2. Dane klientów: imię i nazwisko, numer telefonu, adres e-mail, kod pocztowy, treść wiadomości, konfiguracja garażu, zdjęcie działki przesłane dobrowolnie (bez metadanych EXIF, w tym lokalizacji GPS – usuwanych automatycznie), adres IP (wyłącznie w logach technicznych i do ograniczania nadużyć).
3. Dane użytkowników panelu: e-mail, imię, skrót hasła (argon2), dane sesji.

## § 3. Cel i czas

1. Cel: obsługa zapytań ofertowych i kontakt z klientem.
2. Czas: przez okres obowiązywania umowy głównej. Zapytania są usuwane automatycznie po okresie retencji ustawionym przez Producenta (domyślnie 24 miesiące).
3. Po zakończeniu umowy Dostawca usuwa dane lub zwraca je Producentowi (eksport CSV / JSON) w terminie [__] dni.

## § 4. Obowiązki Dostawcy

1. Zachowanie poufności; dostęp tylko dla osób upoważnionych.
2. Środki bezpieczeństwa (art. 32 RODO), m.in.: szyfrowanie połączeń (TLS), izolacja danych producentów (testowana automatycznie), hasła haszowane argon2, sesje httpOnly, ograniczanie liczby zgłoszeń, kopie zapasowe bazy przed każdą aktualizacją, usuwanie metadanych zdjęć.
3. Pomoc Producentowi w realizacji praw osób (dostęp, usunięcie – funkcje eksportu i usunięcia danych klienta w panelu).
4. Zgłaszanie naruszeń ochrony danych Producentowi bez zbędnej zwłoki, nie później niż w ciągu [__] godzin od wykrycia.
5. Udostępnianie informacji niezbędnych do wykazania zgodności oraz umożliwienie audytu [warunki do ustalenia].

## § 5. Podprzetwarzający

1. Producent wyraża ogólną zgodę na podprzetwarzających: [dostawca serwera VPS – nazwa, kraj], [dostawca poczty SMTP – nazwa, kraj].
2. Dostawca informuje o planowanych zmianach z [__]-dniowym wyprzedzeniem; Producent może zgłosić sprzeciw.
3. Dane są przetwarzane na terenie EOG. [do potwierdzenia]

## § 6. Odpowiedzialność

[do uzupełnienia przez prawnika]

## § 7. Postanowienia końcowe

[do uzupełnienia przez prawnika – prawo właściwe, sąd, forma zmian]

---

_Wersja szkicu: 2026-12-20. Do weryfikacji przez prawnika._
