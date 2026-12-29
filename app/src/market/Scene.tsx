// Original drawings, one per kind of thing. Colours come from the theme, so the same car looks at home in daylight or at midnight.
// They're illustrations: no real model, building or company is shown.
import type { ReactNode } from "react";

const wheels = (a: number, b: number, y: number, r: number) => [a, b].map(x => <g key={x}>
  <circle cx={x} cy={y} r={r} className="ink" /><circle cx={x} cy={y} r={r * .66} className="metal" /><circle cx={x} cy={y} r={r * .5} className="ink" />
  {[0, 36, 72, 108, 144].map(t => <path key={t} d={`M${x - r * .62} ${y}H${x + r * .62}`} transform={`rotate(${t} ${x} ${y})`} className="spoke" />)}
</g>);
const road = <><path d="M0 392H1200V520H0Z" className="ground" /><path d="M0 392H1200" className="line" /></>;
const windows = (x: number, y: number, cols: number, rows: number, w: number, h: number, gap: number) => Array.from({ length: cols * rows }, (_, i) =>
  <rect key={i} x={x + (i % cols) * (w + gap)} y={y + Math.floor(i / cols) * (h + gap)} width={w} height={h} className={(i * 7 + rows) % 5 < 2 ? "lit" : "glass"} />);

const hatch = <>{road}
  <path d="M120 392V196H470V392M150 392V230H440V392" className="line" /><path d="M150 264H440M150 298H440M150 332H440" className="line soft" />
  <g transform="translate(330 24)"><ellipse cx="370" cy="372" rx="310" ry="10" className="shadow" />
    <path d="M92 340C88 300 104 270 150 258L236 240C270 196 316 166 390 162H500C556 164 594 198 620 242C650 254 662 286 656 340Z" className="body" />
    <path d="M262 238C290 204 322 186 384 184H396V238ZM414 184H496C536 186 562 208 582 238H414Z" className="glass" />
    <path d="M118 296H640M404 246V332" className="crease" /><path d="M98 284L142 276 136 296H96Z" className="lamp" /><path d="M640 262L654 290H632Z" className="tail" />
    {wheels(208, 550, 342, 46)}</g></>;
const saloon = <>{road}
  {[80, 260, 440, 620, 800, 980].map(x => <path key={x} d={`M${x} 392V120Q${x + 70} 50 ${x + 140} 120V392`} className="line soft" />)}
  <g transform="translate(210 14)"><ellipse cx="400" cy="382" rx="380" ry="9" className="shadow" />
    <path d="M36 344C34 306 52 282 108 268L262 244C314 206 364 184 446 182H506C580 184 628 212 668 240L754 252C784 262 792 300 786 344Z" className="body" />
    <path d="M286 244C332 214 372 202 438 200H450V244ZM466 200H504C560 202 598 220 628 244H466Z" className="glass" />
    <path d="M58 298C260 282 560 282 780 296M456 250V338M622 250C630 280 626 312 610 338" className="crease" /><path d="M46 290L116 276 104 300H42Z" className="lamp" /><path d="M748 268L786 276 788 296H742Z" className="tail" />
    {wheels(176, 640, 346, 50)}</g></>;
const supercar = <>{road}
  <path d="M0 392L250 90H950L1200 392" className="line soft" /><path d="M300 90V60H900V90" className="line" /><path d="M330 96H870" className="beam" />
  <g transform="translate(200 20)"><ellipse cx="410" cy="376" rx="400" ry="8" className="shadow" />
    <path d="M22 344C24 324 70 306 194 288C276 246 350 220 440 216C530 214 606 236 672 262L772 266C800 274 806 312 797 344Z" className="body" />
    <path d="M282 281C334 250 384 235 440 233L462 233 492 277Z" className="glass" /><path d="M566 292L626 286 604 314 556 312Z" className="ink" />
    <path d="M60 326C240 304 380 300 500 320M496 236C570 240 610 252 648 268" className="crease" /><path d="M66 312L146 294 124 316Z" className="lamp" /><path d="M740 280H796L798 290H736Z" className="tail" />
    <path d="M704 263L724 246H806V251H730L718 264Z" className="body" />{wheels(182, 660, 344, 50)}</g></>;
const terrace = <>{road}{[90, 300, 510, 720, 930].map((x, i) => <g key={x}>
    <path d={`M${x} 392V210L${x + 95} 140L${x + 190} 210V392Z`} className={i % 2 ? "body" : "tone"} /><path d={`M${x + 140} 166V118H${x + 164}V184`} className="tone" />
    <rect x={x + 26} y="236" width="48" height="52" className={i % 3 ? "glass" : "lit"} /><rect x={x + 112} y="236" width="48" height="52" className="glass" />
    <rect x={x + 26} y="318" width="48" height="52" className={i % 2 ? "lit" : "glass"} /><path d={`M${x + 116} 392V318H${x + 156}V392Z`} className="ink" /></g>)}</>;
const villa = <>{road}<path d="M60 392C120 250 220 250 260 392M960 392C1010 220 1120 220 1170 392" className="tone" />
  <path d="M250 392V292H980V392Z" className="tone" /><path d="M200 292V276H1010V292Z" className="body" /><path d="M420 276V166H900V276Z" className="body" /><path d="M390 166V150H960V166Z" className="metal" />
  {windows(444, 186, 6, 1, 62, 70, 12)}{windows(284, 308, 8, 1, 72, 72, 12)}<path d="M160 430H700L640 474H90Z" className="glass" /><path d="M200 446H560" className="beam" /></>;
const tower = <>{[60, 190, 320, 860, 990, 1090].map((x, i) => <path key={x} d={`M${x} 520V${300 - (i * 53) % 130}H${x + 100}V520Z`} className="tone" />)}
  {windows(76, 330, 3, 5, 14, 16, 14)}{windows(876, 350, 3, 5, 14, 16, 14)}
  <path d="M440 520V150H760V520Z" className="body" /><path d="M400 150V134H800V150Z" className="metal" /><path d="M480 134V62H730V134Z" className="body" /><path d="M456 62V50H756V62Z" className="metal" />
  {windows(496, 76, 5, 1, 38, 46, 7)}{windows(462, 170, 6, 9, 38, 24, 10)}</>;
const shop = <>{road}<path d="M240 392V130H960V392Z" className="tone" /><path d="M240 130V112H960V130Z" className="metal" /><path d="M280 392V232H640V392ZM820 392V232H920V392Z" className="ink" />
  <path d="M292 380V244H454V380ZM466 380V244H628V380Z" className="lit" /><path d="M690 392V232H780V392Z" className="body" /><path d="M700 300V244H770V300Z" className="glass" /><path d="M830 380V244H910V380Z" className="glass" />
  {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <path key={i} d={`M${264 + i * 50} 178H${314 + i * 50}L${318 + i * 50} 232H${260 + i * 50}Z`} className={i % 2 ? "body" : "metal"} />)}
  <path d="M320 380V330H400V380M500 380V344H590V380" className="line" /></>;
const office = <>{road}<path d="M330 392V60L720 20V392Z" className="body" /><path d="M720 392V20L930 90V392Z" className="tone" />
  {windows(356, 92, 8, 7, 34, 26, 10)}{windows(742, 110, 4, 7, 32, 26, 12)}<path d="M100 392V210H300V392Z" className="tone" />{windows(118, 230, 5, 4, 24, 20, 10)}<path d="M470 392V346H590V392Z" className="lit" /></>;
const boardroom = <><path d="M0 0H1200V330H0Z" className="tone" />{[70, 190, 330, 480, 610, 760, 900, 1040].map((x, i) => <path key={x} d={`M${x} 330V${230 - (i * 67) % 150}H${x + 90}V330Z`} className="body" />)}
  {windows(88, 250, 3, 3, 12, 12, 12)}{windows(500, 220, 3, 4, 12, 12, 12)}{windows(920, 240, 3, 3, 12, 12, 12)}{[0, 300, 600, 900, 1200].map(x => <path key={x} d={`M${x} 0V330`} className="line" />)}
  <path d="M0 330H1200V520H0Z" className="ground" /><path d="M180 420L330 360H870L1020 420Z" className="metal" /><path d="M180 420H1020V438H180Z" className="ink" />
  {[250, 390, 530, 670, 810, 950].map(x => <path key={x} d={`M${x - 34} 500V438Q${x} 404 ${x + 34} 438V500Z`} className="body" />)}<path d="M420 384H780" className="beam" /></>;

const SCENES: Record<string, ReactNode> = { hatch, saloon, supercar, terrace, villa, tower, shop, office, boardroom };
const BY_CATEGORY: Record<string, string> = {
  everyday: "hatch", performance: "hatch", premium: "saloon", saloon: "saloon", sports: "supercar", supercar: "supercar", hypercar: "supercar", collectible: "supercar",
  apartment: "office", house: "terrace", investment: "terrace", penthouse: "tower", mansion: "villa", estate: "villa", development: "tower",
  small_business: "shop", freelance: "shop", startup: "office", partnership: "office", contract: "office", acquisition: "shop", corporate: "boardroom",
};
export const HERO = { drive: { select: "hatch", prestige: "saloon", signature: "supercar" }, estates: { select: "terrace", prestige: "villa", signature: "tower" }, partners: { select: "shop", prestige: "office", signature: "boardroom" } } as const;

export function Scene({ name, tint = 0 }: { name: string; tint?: number }) {
  return <svg className={`scene tint-${tint % 4}`} viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">{SCENES[name]}</svg>;
}
export const CardScene = ({ category, id }: { category: string; id: string }) => <Scene name={BY_CATEGORY[category] ?? "office"} tint={parseInt(id.slice(-2), 16) || 0} />;
