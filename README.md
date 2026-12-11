# Detour

New walking and running loops in San Francisco, built around the terrain you feel like that day.

Type where you're starting (or use your location), optionally a place or street to go through, and whether to finish back at the start or somewhere else, like your hotel. Then pick walk or run, a distance, how hilly you want it, how many stairs, and how many steep hills to run up. Detour tries loops in every direction from your start, checks each one against real elevation and real stairways, and shows the best fits as trail-guide style cards. Mark a route as done and the next suggestions steer away from those streets.

## Run it

```bash
npm install
npm run dev
```

`npm run dev` serves the app with hot reload at http://localhost:5173 (and on your wifi address, so you can open it on a phone). `npm start` builds it first and serves the built version at http://localhost:4173.

Keep the project folder name free of colons. Vite refuses to serve any path containing `:`.

## How it works

- **Routing:** walking directions from two free OpenStreetMap community servers (Valhalla and OSRM, no key). Requests are spread across them, and if one is down the other covers. The app draws loop shapes from the start, plus loops that detour through nearby stairways and hilltops, then snaps them to real streets and paths. It corrects each loop toward the distance you asked for.
- **Addresses:** suggestions as you type come from Photon (Komoot's free OpenStreetMap search). Pressing Go looks up exactly what was typed with Nominatim (OpenStreetMap's own search), which is better at cross streets. Both are limited to San Francisco. Recent places are kept on the phone.
- **Going through a place or street:** a place is a point the walk passes. A street (like The Embarcadero) is followed for a stretch of 400 m to 1.1 km, entered and left wherever best fits the way from start to finish. Stairs and hills near the way get worked in to match the terrain settings, and if the places are further apart than the distance asked for, the walk is as long as it needs to be.
- **Elevation:** `public/sf-elevation.bin` is a 50 m grid of the city sampled from USGS 10 m data. It ships with the app, so hills need no network call. Grade, total climb, flat share and steep climbs (8%+ for at least 80 m) are worked out from it.
- **Stairs:** `src/data/sfStairs.ts` holds 577 real stairways from OpenStreetMap. A route counts a stairway when it actually runs along it.
- **Fit score:** `src/lib/score.ts` is a set of plain penalties (distance off, climb per mile off, too many or too few stairs and steep climbs, streets you have already done).
- **History:** done and saved routes live in the browser's local storage. No account, no backend.
- **Offline fallback:** if routing is unreachable, the app shows loops stored in `src/data/demoRoutes.ts` (refresh them with `npm run bake-demo`).

Optional but smart for a live demo: set `VITE_ORS_KEY` in `.env` (free key from openrouteservice.org). The app then uses OpenRouteService first and the community servers as backup. The community servers are shared and can refuse traffic. This path has not been tested with a real key yet.

## Data credits

Map data and stairways © OpenStreetMap contributors (ODbL). Elevation from the USGS National Elevation Dataset via opentopodata.org.
