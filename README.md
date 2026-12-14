# Ticho – meditační časovač

Jednoduchá webová aplikace (PWA) na meditaci, primárně pro mobil.

## Funkce

- **Časovač** – nastavení tažením po kruhu, tlačítky ± nebo předvolbami (1–120 min).
- **Příprava** – volitelný čas na usazení (10 s – 1 min) před začátkem meditace.
- **Zvuk na začátku i na konci** – začne skoro neslyšně, pozvolna (exponenciálně) se zesílí
  na cílovou hlasitost a po nastavené době plynule utichne.
- **Výběr zvuku** – tibetská mísa, zpívající mísa, gong, zvonek, zvonkohra. Všechny zvuky
  se generují přímo v prohlížeči (Web Audio API), žádné zvukové soubory.
- **Nastavení** – cílová hlasitost, délka náběhu, celková délka zvuku.
- **Tmavý režim během meditace** – displej zůstane zapnutý (Wake Lock), ale skoro černý.
  Po skončení zůstane obrazovka černá, dokud se jí nedotkneš.
- **Pozastavení ťuknutím** – meditace se zastaví, obrazovka se rozsvítí a zazní krátký zvuk,
  abys věděl(a), že se to stalo (třeba omylem). Pak: Pokračovat / +5 min / Ukončit (podržením).
  Po 5 minutách pauzy se meditace ukončí sama.
- **Historie** – seznam meditací, celkový čas, série dní v řadě. Ukládá se jen v telefonu.
- **Offline** – po prvním načtení funguje i bez internetu.

## Spuštění lokálně

Stačí libovolný statický server, např.:

```sh
python3 -m http.server 8000
```

a otevřít http://localhost:8000.

## Nasazení (GitHub Pages)

Workflow `.github/workflows/pages.yml` nasadí aplikaci při každém pushi do větve `main`.
Jednorázově je potřeba v repozitáři zapnout **Settings → Pages → Source: GitHub Actions**.
Aplikace pak běží na `https://<uživatel>.github.io/meditation-app/`.

Při vydání nové verze zvyš `CACHE` v `sw.js` (a `APP_VERSION` v `js/app.js`),
aby se staré soubory v telefonech spolehlivě nahradily.

## Instalace na telefon

- **iPhone (Safari):** Sdílet → Přidat na plochu
- **Android (Chrome):** ⋮ → Přidat na plochu / Instalovat aplikaci

## Omezení

Během meditace nech telefon odemčený (aplikace drží displej zapnutý a černý).
Po zamčení telefonu prohlížeč, hlavně na iPhonu, nemusí zvuk přehrát.
