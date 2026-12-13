# namine-anime

Eigenes Repo mit einer angepassten AniWorld-Erweiterung, nachdem AniWorld die Seitenstruktur umgestellt hat
und die Erweiterung aus dem yuzono-Repo nicht mehr lädt.

## Mangayomi (Android, Windows, Linux)

Durchsuchen → Erweiterungen → Repositorys → Hinzufügen:

```
https://raw.githubusercontent.com/Aaronreitz/namine-anime/main/anime_index.json
```

Danach unter den Anime-Erweiterungen **AniWorld (neu)** installieren.

## Aniyomi (Android)

Einstellungen → Durchsuchen → Erweiterungs-Repos → Hinzufügen:

```
https://raw.githubusercontent.com/Aaronreitz/namine-anime/main/index.min.json
```

**Vorher die alte AniWorld-Erweiterung deinstallieren.** Sie ist mit einem anderen Schlüssel signiert,
deshalb lässt Android die neue nicht darüber installieren. Bibliothek und Verlauf bleiben erhalten.

## Inhalt

- `aniworld.js`, `anime_index.json`: Mangayomi-JS-Erweiterung
- `index.min.json`, `repo.json`, `apk/`, `icon/`: Aniyomi-Erweiterung, gebaut aus einem Fork von
  [yuzono/anime-extensions](https://github.com/yuzono/anime-extensions) (Apache-2.0)
