import React from "react";
import { Art, Mark } from "../studio/Art";
import { angles, type Campaign, type Format } from "./plan";
import { ArrowUpRight } from "lucide-react";
export function Creative({
  x,
  format,
  slide = 0,
  alt = false,
}: {
  x: Campaign;
  format: Format;
  slide?: number;
  alt?: boolean;
}) {
  const { brand: b, idea, product } = x;
  const shape =
    format === "Banner"
      ? "wide"
      : format === "Feed" || format === "Carrossel"
        ? "feed"
        : "tall";
  const angle = angles[idea];
  const text = alt
    ? angle[6]
    : slide === 1
      ? angle[4]
      : slide === 2
        ? x.cta
        : x.title;
  return (
    <div
      className={"m-print print-" + b + " " + shape + " motif-" + (idea % 3)}
      role="img"
      aria-label={
        b +
        " • " +
        format +
        " • " +
        product.name +
        " • " +
        text +
        " • " +
        x.disclosure
      }
    >
      <div className="m-sheet">
        <svg
          className="m-pattern"
          viewBox="0 0 400 500"
          aria-hidden="true"
          preserveAspectRatio="none"
          fill="none"
          stroke="currentColor"
        >
          {b === "A" ? (
            <>
              {Array.from({ length: 9 }, (_, i) => (
                <path
                  key={i}
                  d={
                    "M" +
                    (115 + i * 17) +
                    " 560 Q-80 " +
                    (220 + i * 16) +
                    " 460 " +
                    (100 + i * 9)
                  }
                />
              ))}
            </>
          ) : b === "B" ? (
            <>
              <path
                d="M20 232h360M20 430h360M62 196v256M338 196v256"
                strokeDasharray="3 5"
              />
              <circle cx="204" cy="325" r="112" />
              <circle cx="204" cy="325" r="98" />
              <path
                d="M199 325h10m-5-5v10M22 210v-16h16M362 194h16v16M378 424v16h-16M38 440h-16v-16"
                strokeWidth="3"
              />
            </>
          ) : (
            <>
              <path
                d="M-30 380Q40 110 270 215T415 100L440 555H-20Z"
                fill="#FFD85A"
                strokeWidth="3"
              />
              <path
                d="M24 241l28-17-9 27 23 15-29 7-11 24-9-33-20-8z M339 317l15 25 30-6-16 25 13 26-28-8-20 20 3-30-24-13 29-8z"
                fill="#fff9de"
                strokeWidth="4"
              />
              <path
                d="M318 55Q349 20 337 56T360 58T389 62"
                strokeWidth="6"
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
        <div className="m-logo">
          <Mark c={b} />
        </div>
        <div className={text.length > 25 ? "m-line long" : "m-line"}>
          <span>
            {b === "A" ? "Caderno" : b === "B" ? "FIG." : "Turma"} 0{idea + 1}{" "}
            {["Carrossel", "Story"].includes(format)
              ? " / " + (slide + 1) + " de 3"
              : ""}
          </span>
          <strong>{text}</strong>
        </div>
        <div className="m-object">
          <Motif idea={idea} />
          <Art
            c={b}
            what={product.slug}
            view={slide === 1 ? 1 : slide === 2 ? 2 : idea % 3 === 2 ? 2 : 0}
          />
        </div>
        <div className="m-imprint">
          <span>{x.disclosure}</span>
          <ArrowUpRight />
        </div>
      </div>
    </div>
  );
}
export function Motif({ idea }: { idea: number }) {
  return (
    <svg
      className="m-motif"
      viewBox="0 0 400 250"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      {
        [
          <g>
            {[18, 32, 46].map((y, i) => (
              <rect
                key={i}
                x={30 + i * 8}
                y={y}
                width="310"
                height="167"
                rx="25"
                transform="rotate(-9,200,128)"
              />
            ))}
          </g>,
          <g>
            <path
              d="M9 188 Q-18 7 159 40 T373 76 Q438 230 185 216 T44 122"
              strokeDasharray="5 8"
              strokeWidth="4"
            />
            <circle cx="368" cy="185" r="9" fill="currentColor" />
            <path d="M18 31l42-20-14 44-6-21Z" fill="currentColor" />
          </g>,
          <g transform="rotate(16,200,125)">
            {["#ae6340", "#ffcf65", "#97be9a", "#dfb69d"].map((color, i) => (
              <rect
                key={i}
                x={40 + 85 * i}
                y="12"
                width="78"
                height="224"
                rx="39"
                stroke="none"
                fill={color}
              />
            ))}
          </g>,
          <path
            strokeWidth="6"
            d="M-20 84C126 247-3 275 53 92S270 285 337 160S414 180 410 220"
          />,
          <g transform="rotate(-17,200,125)">
            <rect
              x="16"
              y="52"
              width="366"
              height="157"
              rx="8"
              strokeWidth="5"
            />
            <path d="M31 63v42m8-42v24m8-24v24m8-24v24m8-24v42M340 192h27v-23" />
          </g>,
          <g>
            <path
              fill="currentColor"
              stroke="none"
              d="M11 201 291 9 396 62 137 246Z"
            />
            <path d="M30 91l10-32 22-16m276 169 26-19 11-30" strokeWidth="6" />
          </g>,
          <g>
            {[48, 72, 106, 119].map((r) => (
              <circle
                key={r}
                cx="201"
                cy="122"
                r={r}
                strokeWidth={r === 106 ? 10 : 3}
              />
            ))}
          </g>,
          <g strokeWidth="4">
            <rect x="48" y="45" width="304" height="150" rx="40" />
            <rect x="20" y="110" width="360" height="101" rx="25" />
            <path d="M52 211v15m298-15v15M50 185h297M200 45v65M76 100l16-32 52 14-11 28" />
          </g>,
          <g fill="currentColor">
            {Array.from({ length: 35 }, (_, i) => (
              <circle
                key={i}
                cx={30 + (i % 7) * 56}
                cy={23 + Math.floor(i / 7) * 50}
                r={(i % 3) * 4 + 4}
              />
            ))}
          </g>,
        ][idea]
      }
    </svg>
  );
}
