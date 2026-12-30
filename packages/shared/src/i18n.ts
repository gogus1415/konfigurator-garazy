import type { Lang, Localized } from './schemas.js';

const pl = {
  // Steps
  'step.dimensions': 'Wymiary',
  'step.roof': 'Dach',
  'step.walls': 'Ściany i kolory',
  'step.openings': 'Bramy i drzwi',
  'step.addons': 'Dodatki',
  'step.summary': 'Podsumowanie',
  'nav.next': 'Dalej',
  'nav.back': 'Wstecz',
  'nav.stepOf': 'Krok {n} z {total}',

  // Dimensions
  'dim.width': 'Szerokość',
  'dim.length': 'Długość',
  'dim.height': 'Wysokość ściany',
  'dim.ridge': 'Wysokość w kalenicy',
  'dim.area': 'Powierzchnia',
  'dim.decrease': 'Zmniejsz: {label}',
  'dim.increase': 'Zwiększ: {label}',
  'unit.m': 'm',
  'unit.m2': 'm²',

  // Roof
  'roof.type': 'Rodzaj dachu',
  'roof.gable': 'Dwuspadowy',
  'roof.mono': 'Jednospadowy',
  'roof.slope': 'Kierunek spadku',
  'roof.slope.back': 'W tył',
  'roof.slope.front': 'W przód',
  'roof.slope.left': 'W lewo',
  'roof.slope.right': 'W prawo',
  'roof.pitch': 'Kąt dachu',
  'roof.pitchInfo': 'Dobrany kąt wynika z wymiarów garażu.',
  'roof.cladding': 'Pokrycie dachu',
  'roof.color': 'Kolor dachu',

  // Walls
  'walls.cladding': 'Pokrycie ścian',
  'walls.color': 'Kolor ścian',
  'walls.trimColor': 'Kolor obróbek i narożników',
  'walls.openingColor': 'Kolor bram i drzwi',
  'walls.slatColor': 'Kolor lameli',
  'walls.sameAsWalls': 'Jak ściany',

  // Openings
  'openings.gates': 'Bramy',
  'openings.doorsWindows': 'Drzwi i okna',
  'openings.addGate': 'Dodaj bramę',
  'openings.addDoor': 'Dodaj drzwi',
  'openings.addWindow': 'Dodaj okno',
  'openings.remove': 'Usuń',
  'openings.wall': 'Ściana',
  'openings.position': 'Położenie',
  'openings.size': 'Wymiar',
  'openings.model': 'Rodzaj',
  'openings.gate': 'Brama',
  'openings.door': 'Drzwi',
  'openings.window': 'Okno',
  'openings.empty': 'Brak. Dodaj drzwi lub okno na dowolnej ścianie.',
  'openings.noRoom': 'Na tej ścianie nie ma już miejsca.',
  'openings.noWalls':
    'Ta konstrukcja nie ma ścian z blachy. Bramę, drzwi lub okno dodasz po zmianie ściany na blachę w kroku „Ściany i kolory”.',
  'openings.dragHint': 'Przeciągnij element na modelu albo użyj suwaka.',
  'openings.limitGates': 'Maksymalnie {max} bramy.',
  'openings.fromLeft': '{value} m od lewego narożnika',
  'wall.front': 'Przód',
  'wall.back': 'Tył',
  'wall.left': 'Lewa',
  'wall.right': 'Prawa',

  // Addons
  'addons.title': 'Dodatki',

  // Viewer
  'view.front': 'Przód',
  'view.side': 'Bok',
  'view.threeQuarter': '3/4',
  'view.top': 'Góra',
  'view.dimensions': 'Wymiary',
  'view.open': 'Otwórz bramy',
  'view.close': 'Zamknij bramy',
  'view.cameraPresets': 'Widok kamery',
  'view.ar': 'Zobacz na swojej działce',
  'view.arShort': 'Zobacz u siebie',
  'view.photo': 'Wstaw w zdjęcie',
  'view.loading': 'Wczytywanie modelu',

  // Summary
  'summary.title': 'Podsumowanie',
  'summary.dimensions': 'Wymiary',
  'summary.roof': 'Dach',
  'summary.walls': 'Ściany',
  'summary.colors': 'Kolory',
  'summary.openings': 'Bramy, drzwi i okna',
  'summary.addons': 'Dodatki',
  'summary.none': 'Brak',
  'summary.priceFrom': 'Orientacyjnie {min} – {max}',
  'summary.copyLink': 'Kopiuj link do konfiguracji',
  'summary.linkCopied': 'Link skopiowany',
  'summary.sendInquiry': 'Wyślij zapytanie',
  'summary.issues': 'Do poprawienia przed wysłaniem',

  // Form
  'form.title': 'Zapytanie o wycenę',
  'form.intro': 'Producent odpowie z wyceną. Wysłanie zapytania niczego nie zamawia.',
  'form.name': 'Imię i nazwisko',
  'form.phone': 'Telefon',
  'form.email': 'E-mail',
  'form.postalCode': 'Kod pocztowy miejsca montażu',
  'form.message': 'Wiadomość (opcjonalnie)',
  'form.consent': 'Zgoda',
  'form.submit': 'Wyślij zapytanie',
  'form.sending': 'Wysyłanie…',
  'form.cancel': 'Wróć do konfiguracji',
  'form.attachPhoto': 'Dołączę zdjęcie działki z garażem',
  'form.error.required': 'Uzupełnij to pole.',
  'form.error.email': 'Podaj poprawny adres e-mail.',
  'form.error.phone': 'Podaj numer telefonu (min. 6 cyfr).',
  'form.error.postalCode': 'Kod w formacie 00-000.',
  'form.error.consent': 'Bez zgody nie możemy przekazać zapytania.',
  'form.error.send': 'Nie udało się wysłać zapytania. Spróbuj ponownie za chwilę.',
  'form.error.rate': 'Za dużo zapytań w krótkim czasie. Spróbuj za kilka minut.',

  // Thank you
  'thanks.title': 'Zapytanie wysłane',
  'thanks.number': 'Numer zapytania',
  'thanks.link': 'Link do Twojej konfiguracji',
  'thanks.newConfig': 'Nowa konfiguracja',
  'thanks.demoNote': 'Wersja demonstracyjna: zapytanie zapisano tylko w tej przeglądarce.',

  // AR
  'ar.title': 'Zobacz na swojej działce',
  'ar.preparing': 'Przygotowuję model 1:1…',
  'ar.start': 'Uruchom AR',
  'ar.hint':
    'Skieruj telefon na podłoże i postaw garaż w wybranym miejscu. Model ma rzeczywiste wymiary.',
  'ar.unsupported':
    'To urządzenie nie obsługuje AR. Zeskanuj kod telefonem, aby otworzyć tę konfigurację.',
  'ar.close': 'Zamknij',
  'ar.download': 'Pobierz model (GLB)',

  // Photo
  'photo.title': 'Garaż na zdjęciu działki',
  'photo.choose': 'Wybierz zdjęcie',
  'photo.intro':
    'Zrób zdjęcie miejsca, w którym ma stanąć garaż. Najlepiej z wysokości oczu, z widocznym podłożem.',
  'photo.dragHint': 'Przeciągnij garaż w miejsce, w którym ma stanąć.',
  'photo.dragHintTouch': 'Dwoma palcami obrócisz go i zmienisz wielkość.',
  'photo.sizeHint': '100% to rzeczywisty rozmiar na zdjęciu zrobionym z wysokości oczu.',
  'photo.turn90': 'Obróć o 90°',
  'photo.turnHandle': 'Obróć garaż: przeciągnij w bok',
  'photo.area': 'Garaż na zdjęciu. Strzałki przesuwają garaż.',
  'photo.perspective': 'Popraw perspektywę',
  'photo.perspectiveHint':
    'Ustaw poziomą linię na horyzoncie, czyli tam, gdzie ziemia styka się z niebem. Końce linii przesuwasz osobno, gdy zdjęcie jest przekrzywione. Kratki mają 1 × 1 m i powinny leżeć płasko na ziemi.',
  'photo.horizonLeft': 'Horyzont, lewy koniec',
  'photo.horizonRight': 'Horyzont, prawy koniec',
  'photo.horizonLine': 'Horyzont',
  'photo.error': 'Nie udało się otworzyć tego zdjęcia. Wybierz plik JPG lub PNG.',
  'photo.rotate': 'Obrót',
  'photo.scale': 'Wielkość',
  'photo.reset': 'Ustaw od nowa',
  'photo.save': 'Zapisz i dołącz do zapytania',
  'photo.download': 'Pobierz PNG',
  'photo.saved': 'Zdjęcie dołączone do zapytania',
  'photo.change': 'Zmień zdjęcie',
  'photo.privacy':
    'Zdjęcie zostaje na Twoim urządzeniu, dopóki nie wyślesz zapytania. Dane lokalizacji są usuwane.',

  // Validation
  'issue.range': '{field}: dopuszczalny zakres to {min}–{max} m.',
  'issue.openingTooWide': '{opening} nie mieści się na ścianie ({wall}).',
  'issue.openingTooHigh':
    '{opening} jest za wysoka dla tej ściany. Zwiększ wysokość ściany do co najmniej {min} m albo wybierz niższy wymiar.',
  'issue.openingCorner':
    '{opening} jest za blisko narożnika. Zachowaj co najmniej {gap} m odstępu.',
  'issue.openingOverlap': '{opening} nachodzi na inny element na ścianie ({wall}).',
  'issue.tooManyGates': 'Można dodać najwyżej {max} bramy.',
  'issue.unknownOption': 'Wybrana opcja nie jest już dostępna: {value}.',
  'step.model': 'Model',
  'model.title': 'Wybierz model',
  'model.info': 'Model ustawia wymiary i wyposażenie – wszystko możesz potem zmienić.',
  'product.garage': 'Garaż',
  'product.carport': 'Wiata',
  'product.kennel': 'Kojec',
  'product.shelter': 'Zadaszenie',
  'summary.product': 'Rodzaj',
  'roof.flat': 'Płaski',
  'roof.flatInfo':
    'Spadek {pitch}° ukryty za attyką – nowoczesna, prosta bryła. Kierunek odpływu wybierz poniżej.',
  'house.photo': 'Zobacz na zdjęciu swojego domu',
  'walls.infill': 'Ściany',
  'walls.infillInfo': 'Ściana z blachy, z lameli albo otwarta (same słupy).',
  'infill.clad': 'Blacha',
  'infill.open': 'Otwarta',
  'infill.slats': 'Lamele',
  'annex.title': 'Wiata przy garażu',
  'annex.one': 'Wiata',
  'annex.width': 'Szerokość wiaty',
  'annex.front': 'Przód wiaty',
  'annex.back': 'Tył wiaty',
  'annex.outer': 'Bok wiaty',
  'annex.clearance': 'Prześwit pod wiatą: {value} m',
  'annex.summary': 'wiata {side}, {width} m',
  'house.title': 'Ustawienie',
  'house.none': 'Wolnostojąca',
  'house.attached': 'Przy ścianie domu',
  'house.side': 'Strona domu',
  'house.info': 'Wiata dostawiona do domu: od strony budynku bez słupów, dach opada od ściany.',
  'house.summary': 'przy ścianie domu ({wall})',
  'issue.openingOnOpenWall':
    '{opening}: ściana ({wall}) jest otwarta – przenieś element na ścianę z blachy.',
  'issue.openingOnSlats': '{opening}: na ścianie z lameli można umieścić tylko drzwi.',
  'issue.openingOnHouse': '{opening}: po tej stronie ({wall}) stoi dom.',
  'issue.annexLow':
    'Prześwit pod wiatą to tylko {value} m – zwiększ wysokość ściany albo zmniejsz szerokość wiaty.',
  'issue.annexRange': 'Szerokość wiaty: dopuszczalny zakres to {min}–{max} m.',
  'issue.annexHouse': 'Wiata boczna nie może stać po stronie domu.',

  'step.short.model': 'Model',
  'step.short.dimensions': 'Wymiary',
  'step.short.roof': 'Dach',
  'step.short.walls': 'Ściany',
  'step.short.openings': 'Bramy',
  'step.short.addons': 'Dodatki',
  'step.short.summary': 'Zapytanie',
  'roof.pitchAuto': 'Dobrany',
  'roof.pitchTooHigh': 'Szare kąty dałyby za wysoki dach przy tych wymiarach.',
  'roof.frontOverhang': 'Wysunięcie dachu z przodu',
  'roof.frontOverhangNone': 'Bez',
  'roof.frontOverhangGutter': 'Rynna z przodu będzie na końcu wysuniętego dachu.',
  'annex.at.left': 'Z lewej',
  'annex.at.right': 'Z prawej',
  'annex.at.back': 'Z tyłu',
  'annex.at.front': 'Z przodu',
  'annex.left': 'Lewy bok wiaty',
  'annex.right': 'Prawy bok wiaty',
  'annex.limit': 'Najwyżej {max}.',
  'recess.title': 'Wnęki w narożnikach',
  'recess.info': 'Wcięcie pod dachem, np. zadaszone wejście lub miejsce na drewno.',
  'recess.width': 'Szerokość wnęki',
  'recess.depth': 'Głębokość wnęki',
  'recess.summary': 'wnęka: {corner}, {width} × {depth} m',
  'recess.noRoom': 'Wnęka nie zmieści się obok bramy, drzwi lub okna. Przesuń je albo zmniejsz.',
  'corner.frontLeft': 'Przód, lewy',
  'corner.frontRight': 'Przód, prawy',
  'corner.backLeft': 'Tył, lewy',
  'corner.backRight': 'Tył, prawy',
  'frame.title': 'Profil konstrukcji',
  'summary.frame': 'Konstrukcja',
  'dim.clearOpening': 'Wjazd',
  'issue.recess':
    'Wnęka ({corner}) nie mieści się przy tych wymiarach. Zmniejsz ją albo powiększ garaż.',
  'contact.call': 'Zadzwoń',
  'contact.callLabel': 'Zadzwoń: {phone}',
  'contact.question': 'Masz pytanie? Zadzwoń',

  // Misc
  'common.close': 'Zamknij',
  'common.language': 'Język',
  'common.demo': 'Wersja demonstracyjna',
  'common.error': 'Coś poszło nie tak. Odśwież stronę.',
  'common.webglMissing':
    'Twoja przeglądarka nie obsługuje grafiki 3D (WebGL). Konfiguracja nadal działa, ale bez podglądu.',
} as const;

export type MessageKey = keyof typeof pl;

const de: Record<MessageKey, string> = {
  'step.dimensions': 'Maße',
  'step.roof': 'Dach',
  'step.walls': 'Wände und Farben',
  'step.openings': 'Tore und Türen',
  'step.addons': 'Extras',
  'step.summary': 'Zusammenfassung',
  'nav.next': 'Weiter',
  'nav.back': 'Zurück',
  'nav.stepOf': 'Schritt {n} von {total}',

  'dim.width': 'Breite',
  'dim.length': 'Länge',
  'dim.height': 'Wandhöhe',
  'dim.ridge': 'Firsthöhe',
  'dim.area': 'Fläche',
  'dim.decrease': 'Verringern: {label}',
  'dim.increase': 'Erhöhen: {label}',
  'unit.m': 'm',
  'unit.m2': 'm²',

  'roof.type': 'Dachform',
  'roof.gable': 'Satteldach',
  'roof.mono': 'Pultdach',
  'roof.slope': 'Gefällerichtung',
  'roof.slope.back': 'Nach hinten',
  'roof.slope.front': 'Nach vorne',
  'roof.slope.left': 'Nach links',
  'roof.slope.right': 'Nach rechts',
  'roof.pitch': 'Dachneigung',
  'roof.pitchInfo': 'Die automatische Neigung ergibt sich aus den Maßen.',
  'roof.cladding': 'Dacheindeckung',
  'roof.color': 'Dachfarbe',

  'walls.cladding': 'Wandverkleidung',
  'walls.color': 'Wandfarbe',
  'walls.trimColor': 'Farbe der Kantenteile',
  'walls.openingColor': 'Farbe von Toren und Türen',
  'walls.slatColor': 'Farbe der Lamellen',
  'walls.sameAsWalls': 'Wie Wände',

  'openings.gates': 'Tore',
  'openings.doorsWindows': 'Türen und Fenster',
  'openings.addGate': 'Tor hinzufügen',
  'openings.addDoor': 'Tür hinzufügen',
  'openings.addWindow': 'Fenster hinzufügen',
  'openings.remove': 'Entfernen',
  'openings.wall': 'Wand',
  'openings.position': 'Position',
  'openings.size': 'Größe',
  'openings.model': 'Art',
  'openings.gate': 'Tor',
  'openings.door': 'Tür',
  'openings.window': 'Fenster',
  'openings.empty': 'Keine. Fügen Sie eine Tür oder ein Fenster an einer beliebigen Wand hinzu.',
  'openings.noRoom': 'An dieser Wand ist kein Platz mehr.',
  'openings.noWalls':
    'Diese Konstruktion hat keine Blechwände. Tor, Tür oder Fenster fügen Sie hinzu, nachdem Sie im Schritt „Wände und Farben“ eine Wand auf Blech umgestellt haben.',
  'openings.dragHint': 'Element am Modell verschieben oder den Schieberegler nutzen.',
  'openings.limitGates': 'Höchstens {max} Tore.',
  'openings.fromLeft': '{value} m von der linken Ecke',
  'wall.front': 'Vorne',
  'wall.back': 'Hinten',
  'wall.left': 'Links',
  'wall.right': 'Rechts',

  'addons.title': 'Extras',

  'view.front': 'Vorne',
  'view.side': 'Seite',
  'view.threeQuarter': '3/4',
  'view.top': 'Oben',
  'view.dimensions': 'Maße',
  'view.open': 'Tore öffnen',
  'view.close': 'Tore schließen',
  'view.cameraPresets': 'Kameraansicht',
  'view.ar': 'Auf dem eigenen Grundstück ansehen',
  'view.arShort': 'Bei mir ansehen',
  'view.photo': 'In Foto einfügen',
  'view.loading': 'Modell wird geladen',

  'summary.title': 'Zusammenfassung',
  'summary.dimensions': 'Maße',
  'summary.roof': 'Dach',
  'summary.walls': 'Wände',
  'summary.colors': 'Farben',
  'summary.openings': 'Tore, Türen und Fenster',
  'summary.addons': 'Extras',
  'summary.none': 'Keine',
  'summary.priceFrom': 'Richtwert {min} – {max}',
  'summary.copyLink': 'Link zur Konfiguration kopieren',
  'summary.linkCopied': 'Link kopiert',
  'summary.sendInquiry': 'Anfrage senden',
  'summary.issues': 'Vor dem Senden zu korrigieren',

  'form.title': 'Angebotsanfrage',
  'form.intro': 'Der Hersteller meldet sich mit einem Angebot. Die Anfrage ist unverbindlich.',
  'form.name': 'Vor- und Nachname',
  'form.phone': 'Telefon',
  'form.email': 'E-Mail',
  'form.postalCode': 'Postleitzahl des Aufstellorts',
  'form.message': 'Nachricht (optional)',
  'form.consent': 'Einwilligung',
  'form.submit': 'Anfrage senden',
  'form.sending': 'Wird gesendet…',
  'form.cancel': 'Zurück zur Konfiguration',
  'form.attachPhoto': 'Foto des Grundstücks mit Garage anhängen',
  'form.error.required': 'Bitte ausfüllen.',
  'form.error.email': 'Bitte eine gültige E-Mail-Adresse angeben.',
  'form.error.phone': 'Bitte eine Telefonnummer angeben (mind. 6 Ziffern).',
  'form.error.postalCode': 'PLZ im Format 00000.',
  'form.error.consent': 'Ohne Einwilligung können wir die Anfrage nicht weiterleiten.',
  'form.error.send': 'Die Anfrage konnte nicht gesendet werden. Bitte später erneut versuchen.',
  'form.error.rate': 'Zu viele Anfragen in kurzer Zeit. Bitte in einigen Minuten erneut versuchen.',

  'thanks.title': 'Anfrage gesendet',
  'thanks.number': 'Anfragenummer',
  'thanks.link': 'Link zu Ihrer Konfiguration',
  'thanks.newConfig': 'Neue Konfiguration',
  'thanks.demoNote': 'Demoversion: Die Anfrage wurde nur in diesem Browser gespeichert.',

  'ar.title': 'Auf dem eigenen Grundstück ansehen',
  'ar.preparing': 'Modell im Maßstab 1:1 wird vorbereitet…',
  'ar.start': 'AR starten',
  'ar.hint':
    'Richten Sie das Telefon auf den Boden und platzieren Sie die Garage. Das Modell hat echte Maße.',
  'ar.unsupported':
    'Dieses Gerät unterstützt kein AR. Scannen Sie den Code mit dem Telefon, um diese Konfiguration zu öffnen.',
  'ar.close': 'Schließen',
  'ar.download': 'Modell herunterladen (GLB)',

  'photo.title': 'Garage im Foto des Grundstücks',
  'photo.choose': 'Foto auswählen',
  'photo.intro': 'Fotografieren Sie den geplanten Standort aus Augenhöhe, mit sichtbarem Boden.',
  'photo.dragHint': 'Ziehen Sie die Garage an den gewünschten Platz.',
  'photo.dragHintTouch': 'Mit zwei Fingern drehen Sie sie und ändern die Größe.',
  'photo.sizeHint': '100% ist die reale Größe bei einem Foto aus Augenhöhe.',
  'photo.turn90': 'Um 90° drehen',
  'photo.turnHandle': 'Garage drehen: seitlich ziehen',
  'photo.area': 'Garage im Foto. Pfeiltasten verschieben die Garage.',
  'photo.perspective': 'Perspektive anpassen',
  'photo.perspectiveHint':
    'Legen Sie die waagerechte Linie auf den Horizont, also dorthin, wo der Boden den Himmel berührt. Die Enden lassen sich einzeln verschieben, wenn das Foto schief ist. Die Felder sind 1 × 1 m groß und sollten flach auf dem Boden liegen.',
  'photo.horizonLeft': 'Horizont, linkes Ende',
  'photo.horizonRight': 'Horizont, rechtes Ende',
  'photo.horizonLine': 'Horizont',
  'photo.error': 'Dieses Foto konnte nicht geöffnet werden. Wählen Sie eine JPG- oder PNG-Datei.',
  'photo.rotate': 'Drehung',
  'photo.scale': 'Größe',
  'photo.reset': 'Neu platzieren',
  'photo.save': 'Speichern und an Anfrage anhängen',
  'photo.download': 'PNG herunterladen',
  'photo.saved': 'Foto an Anfrage angehängt',
  'photo.change': 'Foto ändern',
  'photo.privacy':
    'Das Foto bleibt auf Ihrem Gerät, bis Sie die Anfrage senden. Standortdaten werden entfernt.',

  'issue.range': '{field}: zulässiger Bereich {min}–{max} m.',
  'issue.openingTooWide': '{opening} passt nicht an die Wand ({wall}).',
  'issue.openingTooHigh':
    '{opening} ist zu hoch für diese Wand. Erhöhen Sie die Wandhöhe auf mindestens {min} m oder wählen Sie eine niedrigere Größe.',
  'issue.openingCorner': '{opening} ist zu nah an der Ecke. Mindestabstand {gap} m.',
  'issue.openingOverlap': '{opening} überschneidet sich mit einem anderen Element ({wall}).',
  'issue.tooManyGates': 'Höchstens {max} Tore möglich.',
  'issue.unknownOption': 'Die gewählte Option ist nicht mehr verfügbar: {value}.',
  'step.model': 'Modell',
  'model.title': 'Modell wählen',
  'model.info': 'Das Modell setzt Maße und Ausstattung – alles lässt sich danach ändern.',
  'product.garage': 'Garage',
  'product.carport': 'Carport',
  'product.kennel': 'Hundezwinger',
  'product.shelter': 'Unterstand',
  'summary.product': 'Art',
  'roof.flat': 'Flach',
  'roof.flatInfo':
    '{pitch}° Gefälle hinter einer Attika – moderne, klare Form. Die Ablaufrichtung wählen Sie unten.',
  'house.photo': 'Auf einem Foto Ihres Hauses ansehen',
  'walls.infill': 'Wände',
  'walls.infillInfo': 'Wand aus Blech, aus Lamellen oder offen (nur Pfosten).',
  'infill.clad': 'Blech',
  'infill.open': 'Offen',
  'infill.slats': 'Lamellen',
  'annex.title': 'Anbau-Carport',
  'annex.one': 'Anbau',
  'annex.width': 'Breite des Anbaus',
  'annex.front': 'Anbau vorne',
  'annex.back': 'Anbau hinten',
  'annex.outer': 'Anbau Seite',
  'annex.clearance': 'Durchfahrtshöhe: {value} m',
  'annex.summary': 'Anbau {side}, {width} m',
  'house.title': 'Aufstellung',
  'house.none': 'Freistehend',
  'house.attached': 'An der Hauswand',
  'house.side': 'Hausseite',
  'house.info': 'An das Haus angebaut: zur Hauswand ohne Pfosten, das Dach fällt von der Wand ab.',
  'house.summary': 'an der Hauswand ({wall})',
  'issue.openingOnOpenWall':
    '{opening}: Die Wand ({wall}) ist offen – bitte auf eine Blechwand setzen.',
  'issue.openingOnSlats': '{opening}: In einer Lamellenwand sind nur Türen möglich.',
  'issue.openingOnHouse': '{opening}: Auf dieser Seite ({wall}) steht das Haus.',
  'issue.annexLow':
    'Die Durchfahrtshöhe unter dem Anbau beträgt nur {value} m – Wand erhöhen oder Anbau schmaler wählen.',
  'issue.annexRange': 'Breite des Anbaus: zulässig sind {min}–{max} m.',
  'issue.annexHouse': 'Der Anbau kann nicht auf der Hausseite stehen.',

  'step.short.model': 'Modell',
  'step.short.dimensions': 'Maße',
  'step.short.roof': 'Dach',
  'step.short.walls': 'Wände',
  'step.short.openings': 'Tore',
  'step.short.addons': 'Extras',
  'step.short.summary': 'Anfrage',
  'roof.pitchAuto': 'Automatisch',
  'roof.pitchTooHigh': 'Graue Neigungen ergeben bei diesen Maßen ein zu hohes Dach.',
  'roof.frontOverhang': 'Dachüberstand vorne',
  'roof.frontOverhangNone': 'Ohne',
  'roof.frontOverhangGutter': 'Die vordere Rinne sitzt am Ende des Überstands.',
  'annex.at.left': 'Links',
  'annex.at.right': 'Rechts',
  'annex.at.back': 'Hinten',
  'annex.at.front': 'Vorne',
  'annex.left': 'Anbau linke Seite',
  'annex.right': 'Anbau rechte Seite',
  'annex.limit': 'Höchstens {max}.',
  'recess.title': 'Eckaussparungen',
  'recess.info': 'Aussparung unter dem Dach, z. B. überdachter Eingang oder Holzlager.',
  'recess.width': 'Breite der Aussparung',
  'recess.depth': 'Tiefe der Aussparung',
  'recess.summary': 'Aussparung: {corner}, {width} × {depth} m',
  'recess.noRoom':
    'Neben Tor, Tür oder Fenster ist kein Platz. Verschieben oder verkleinern Sie sie.',
  'corner.frontLeft': 'Vorne links',
  'corner.frontRight': 'Vorne rechts',
  'corner.backLeft': 'Hinten links',
  'corner.backRight': 'Hinten rechts',
  'frame.title': 'Rahmenprofil',
  'summary.frame': 'Konstruktion',
  'dim.clearOpening': 'Einfahrt',
  'issue.recess':
    'Die Aussparung ({corner}) passt nicht zu diesen Maßen. Verkleinern Sie sie oder vergrößern Sie die Garage.',
  'contact.call': 'Anrufen',
  'contact.callLabel': 'Anrufen: {phone}',
  'contact.question': 'Fragen? Rufen Sie an',

  'common.close': 'Schließen',
  'common.language': 'Sprache',
  'common.demo': 'Demoversion',
  'common.error': 'Etwas ist schiefgelaufen. Bitte Seite neu laden.',
  'common.webglMissing':
    'Ihr Browser unterstützt keine 3D-Grafik (WebGL). Die Konfiguration funktioniert trotzdem, aber ohne Vorschau.',
};

export const messages: Record<Lang, Record<MessageKey, string>> = { pl, de };

export type MessageParams = Record<string, string | number>;

export function format(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) =>
    params[k] === undefined ? m : String(params[k]),
  );
}

export function t(lang: Lang, key: MessageKey, params?: MessageParams): string {
  return format(messages[lang][key] ?? messages.pl[key], params);
}

/** Pick a translation of tenant-provided text, falling back to Polish. */
export function loc(text: Localized | undefined, lang: Lang): string {
  if (!text) return '';
  return text[lang] ?? text.pl;
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/** Format a length/area with locale decimal separator (e.g. "6,25"). */
export function formatNumber(lang: Lang, value: number, fractionDigits = 2): string {
  const key = `${lang}:${fractionDigits}`;
  let f = numberFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'pl-PL', {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    numberFormats.set(key, f);
  }
  return f.format(value);
}

export function formatMoney(lang: Lang, value: number, currency: 'PLN' | 'EUR'): string {
  return new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'pl-PL', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}
