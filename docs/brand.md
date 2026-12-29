# Brand guide

Black Diamond, 28 December 2026. Colours and corners live in `site/tokens.css`. The website and the app both load it.

## The idea

A black car in a dark showroom, one light, one metal. The car photograph does the showing off. Everything else stays quiet.

## Colour

| Name | Value | Use |
|---|---|---|
| Obsidian | `#060607` | Page background |
| Panel | `#0f1012` | Cards and forms |
| Platinum | `#f1f1f3` | Headings and main text |
| Grey platinum | `#b1b3ba` | Supporting text |
| Champagne gold | `#dcc291` | Things you can press, and the chosen one |
| Green, amber, red, blue | see the file | Status only, always with words |

Don't use gold for decoration. If everything is gold, nothing is.

## The marketplace's three looks

Select is **Pearl**, Prestige is **Midnight** and Signature is **Obsidian**. They live in `app/src/market/market.css` and re-use the same colour names, so components work in all three. The layouts differ too: Select puts search first, Prestige reads left to right, Signature shows one piece at a time. The drawings in `Scene.tsx` are original.

## Type

Manrope only. Page titles are light (300 to 350) and large. Buttons and labels are 600 to 700. Use sentence case. No all-caps labels, no numbered labels unless it's a real sequence, and no single coloured word in a heading.

## The diamond cut

Main buttons, plan cards, screenshots and the logo have two opposite corners cut off. Use `border-radius: var(--cut)` or `var(--cut-small)` with `corner-shape: bevel`. Browsers without that feature show soft curves instead. Inputs and rows keep plain corners.

## Movement

One opening per page at most. On the homepage the headlights come on, then the room. Other movement must answer a click. Everything stops when someone's device asks for reduced motion.

## Assets

| File | What | Rights |
|---|---|---|
| `site/drive.webp` | The car. An invented model with no maker's badge, made for this project | Project asset, AI-generated. Don't name or imply a real manufacturer |
| `site/showroom-*.webp` | Real app screens with fictional data. Remake with `scripts/capture-showroom.mjs` | Project asset |
| `site/og-image.jpg` | Picture shown when a link is shared. Source: `scripts/share-image.html` | Project asset |
| `site/favicon.svg`, `app/public/favicon.svg` | Logo mark | Project asset |
| `site/manrope.woff2` | Typeface | SIL Open Font License, `site/manrope-LICENSE.txt` |

## Divisions

Drive, Estates and Partners share the colours, type and cut. Each gets its own photograph and nothing else. Estates and Partners don't get one until they're real products.

## Claims

Never show made-up customers, results or partnerships. Label sample data "fictional". Label unbuilt features "In development". The website tests check plan cards against [what works today](features.md).
