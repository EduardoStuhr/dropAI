import React, { useId } from "react";
import { concepts, type Concept } from "./model";

export function Mark({ c }: { c: Concept }) {
  return (
    <span className="word" aria-label={concepts[c].name}>
      <svg
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        strokeWidth={c === "A" ? 1.6 : 3}
        aria-hidden="true"
      >
        {c === "A" ? (
          <>
            <path d="M3 9Q24 9 24 43Q24 9 45 9Q45 32 24 43Q3 32 3 9Z" />
            <path d="M24 3Q10 18 24 43Q38 18 24 3Z" />
          </>
        ) : c === "B" ? (
          <path
            fill="currentColor"
            stroke="none"
            d="M2 6H13L26 31L20 42ZM19 6H30L35 16L29 27ZM35 6H46L40 12Z"
          />
        ) : (
          <>
            <path
              fill="#FFD85A"
              d="M22 8C28 -3 39 4 37 14C51 12 49 28 40 29C47 42 30 47 25 37C19 49 6 43 10 32C-4 32 0 15 10 17C4 5 18 1 22 8Z"
            />
            <path d="M17 19v5m12-5v5m-10 4q4 4 8 0" />
          </>
        )}
      </svg>
      <span>{concepts[c].name}</span>
    </span>
  );
}
const palette = [
  ["#E1AD74", "#AA5F3D", "#743D2A", "#432519"],
  ["#F5E7C9", "#DEC398", "#A48761", "#6A5037"],
  ["#B6BE9B", "#778462", "#505837", "#30351E"],
  ["#F5EBDB", "#DDD3BC", "#AB977F", "#514434"],
];
export function Art({
  c,
  what,
  view = 0,
  scene = false,
}: {
  c: Concept;
  what: string;
  view?: number;
  scene?: boolean;
}) {
  const id = "art" + useId().replace(/[^a-z0-9]/gi, "");
  const tech = c === "B",
    fun = c === "C",
    ink = tech ? "#154bc4" : fun ? "#302046" : "#472814";
  const ref = (n: string | number) => "url(#" + id + n + ")";
  const color = (i: number) =>
    tech
      ? "#f6f9ff"
      : fun
        ? ["#ff926f", "#FFDA58", "#b6a0ec", "#bfe3ba"][i]
        : ref(i);
  const shade = (i: number) =>
    tech
      ? ref("h")
      : fun
        ? ["#e4584c", "#e8a92f", "#8672c7", "#72ba92"][i]
        : palette[i][2];
  const face = (x: number, y: number) => (
    <g
      transform={"translate(" + x + " " + y + ")"}
      stroke={ink}
      strokeWidth="5"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M-18 -8v10m36 -10v10M-10 8q10 17 20 0" />
      <path stroke="#FD695D" strokeWidth="8" d="M-34 6h6m56 0h6" />
    </g>
  );
  function bag(i: number, mesh = false) {
    const line = fun ? 6 : tech ? 2.3 : 1.1;
    return (
      <g
        stroke={ink}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeWidth={line}
      >
        {!tech && (
          <ellipse
            cx="200"
            cy="253"
            rx="175"
            ry="22"
            fill={fun ? "#302046" : "#2D140C"}
            opacity={fun ? ".14" : ".54"}
            stroke="none"
            filter={fun ? "" : ref("blur")}
          />
        )}
        <path
          d="M113 57Q123 17 159 17H236Q269 18 282 57L254 62Q246 37 231 37H160Q144 37 137 64Z"
          fill={shade(i)}
        />
        <path
          d="M116 55Q122 22 157 21H234Q267 22 275 52"
          stroke={tech || fun ? ink : "#fff3d9"}
          fill="none"
          strokeDasharray="3 4"
          opacity=".7"
          strokeWidth="1.4"
        />
        <path
          d="M39 112Q40 78 69 68L96 55Q106 49 136 49H325Q370 49 374 90L377 193Q378 217 350 233L312 252H86Q40 250 39 217Z"
          fill={shade(i)}
        />
        <path
          d="M40 118Q36 83 73 65L94 56Q110 49 145 49H327Q357 49 368 70L324 92L42 126Z"
          fill={color(i)}
        />
        <path
          d="M67 119Q66 62 111 61H317Q360 61 360 98V213"
          stroke={tech || fun ? ink : palette[i][3]}
          fill="none"
          strokeWidth={fun ? 6 : 4}
        />
        <path
          d="M66 117Q64 62 111 61H317Q360 61 360 98V213"
          stroke={tech || fun ? "white" : "#ecd7aa"}
          fill="none"
          strokeWidth="1.8"
          strokeDasharray="1 3"
        />
        <path
          d="M35 118Q35 76 78 76H291Q335 76 335 118V210Q335 253 292 253H78Q35 253 35 211Z"
          fill={color(i)}
        />
        {!fun && !tech && (
          <rect
            x="36"
            y="77"
            width="298"
            height="175"
            rx="40"
            stroke="#f4deb7"
            strokeWidth="3"
            opacity=".45"
            fill={ref("fabric")}
          />
        )}
        <rect
          x="44"
          y="85"
          width="282"
          height="159"
          rx="34"
          fill="none"
          stroke={fun || tech ? ink : "#ffeed2"}
          strokeWidth="1.65"
          opacity=".8"
          strokeDasharray="4 4"
        />
        {mesh ? (
          <>
            <rect
              x="63"
              y="104"
              width="244"
              height="121"
              rx="22"
              fill={tech ? "white" : shade(i)}
            />
            <rect
              x="63"
              y="104"
              width="244"
              height="121"
              rx="22"
              stroke="none"
              fill={ref("grid")}
            />
            <path
              d="M75 110L289 218"
              stroke={tech ? ink : "#f9dbb3"}
              strokeWidth="1"
              opacity=".18"
            />
          </>
        ) : (
          <path
            fill="none"
            d="M48 130Q123 143 320 128"
            strokeWidth={line * 1.3}
          />
        )}
        <g
          transform="translate(285 62) rotate(14)"
          fill={tech ? "white" : fun ? "#fff9e2" : ref("metal")}
          strokeWidth={fun ? 4 : 1.4}
        >
          <rect x="-14" y="-7" width="26" height="12" rx="4" />
          <path
            fillRule="evenodd"
            d="M-6 0Q0 -6 6 0L11 35Q0 44 -11 35ZM-4 21L-5 31H5L4 21Z"
          />
        </g>
        {fun ? (
          face(183, mesh ? 164 : 180)
        ) : (
          <g transform="translate(151 154)" strokeWidth="1.2">
            <rect
              width="66"
              height="31"
              rx="3"
              fill={tech ? "#fff" : "#e7d6b9"}
              stroke={ink}
            />
            <path
              d="M23 9Q34 10 33 24Q34 10 44 9Q43 20 33 24Q23 20 23 9"
              fill="none"
              stroke={ink}
              strokeWidth="1.6"
            />
            {tech && <path d="M6 5h6m42 20h6" />}
          </g>
        )}
      </g>
    );
  }
  function roller() {
    return (
      <g
        transform="translate(14 -17) rotate(28 200 150)"
        stroke={ink}
        strokeWidth={fun ? 6 : tech ? 2.3 : 1.5}
      >
        <rect x="180" y="160" width="47" height="156" rx="23" fill={color(0)} />
        <circle cx="203" cy="291" r="9" fill={tech || fun ? "white" : ink} />
        <rect x="160" y="135" width="87" height="60" rx="19" fill={shade(0)} />
        <ellipse cx="76" cy="110" rx="34" ry="64" fill={shade(0)} />
        <path
          d="M76 46H322Q393 104 322 174H76C32 170 32 50 76 46Z"
          fill={tech ? "white" : fun ? "#ABE4A2" : ref("roll")}
        />
        <ellipse cx="322" cy="110" rx="34" ry="64" fill={color(0)} />
        <ellipse cx="322" cy="110" rx="17" ry="34" fill={shade(0)} />
        <path
          d="M93 47Q36 91 93 173M278 47Q219 104 278 173"
          strokeDasharray="5 5"
          opacity=".65"
          fill="none"
          strokeWidth="2"
        />
        {fun && face(170, 115)}
      </g>
    );
  }
  function object() {
    if (what === "mala")
      return (
        <g transform="translate(20 -10) scale(.87)">
          <g transform="translate(0 95) scale(1 .99)">{bag(2)}</g>
          <g transform="translate(8 50)">{bag(0)}</g>
          <g transform="translate(21 4)">{bag(1, true)}</g>
        </g>
      );
    if (what === "rolo") return roller();
    if (what === "dupla")
      return (
        <>
          <g transform="translate(5 5) scale(.83)">{bag(1, true)}</g>
          <g transform="translate(138 123) scale(.66)">{bag(2)}</g>
        </>
      );
    return bag(fun ? 0 : 2);
  }
  const label = scene
    ? "Natureza-morta com organizadores em luz de fim de tarde"
    : (
        {
          mala: "Estudo dos organizadores sobrepostos",
          cabos: "Estojo com alça ilustrada",
          rolo: "Rolo inclinado",
          dupla: "Organizador ao lado do estojo",
        } as Record<string, string>
      )[what];
  return (
    <svg
      className="object-art"
      role="img"
      aria-label={label + " • ilustração demonstrativa"}
      viewBox={scene ? "0 0 1500 770" : "-20 -10 440 340"}
      preserveAspectRatio={scene ? "xMidYMid slice" : "xMidYMid meet"}
    >
      <defs>
        {palette.map((colors, i) => (
          <linearGradient key={i} id={id + i} x2=".28" y2="1">
            {colors.map((s, j) => (
              <stop key={j} offset={[0, 0.47, 0.93, 1][j]} stopColor={s} />
            ))}
          </linearGradient>
        ))}
        <linearGradient id={id + "roll"} x2="0" y2="1">
          <stop stopColor="#baad96" />
          <stop offset=".23" stopColor="#fff6db" />
          <stop offset="1" stopColor="#a18069" />
        </linearGradient>
        <linearGradient id={id + "metal"}>
          <stop stopColor="#67402b" />
          <stop offset=".5" stopColor="#f9d488" />
          <stop offset="1" stopColor="#945b2a" />
        </linearGradient>
        <linearGradient id={id + "wall"} x2="1" y2=".28">
          <stop stopColor="#2e1c1a" />
          <stop offset=".46" stopColor="#86462e" />
          <stop offset="1" stopColor="#e9a86b" />
        </linearGradient>
        <linearGradient id={id + "shelf"} x2=".8" y2=".24">
          <stop stopColor="#754732" />
          <stop offset="1" stopColor="#efbd83" />
        </linearGradient>
        <pattern
          id={id + "grid"}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 0L7 7M7 0L0 7"
            stroke={tech || fun ? ink : "#F7D5A1"}
            strokeWidth=".9"
            opacity=".65"
          />
        </pattern>
        <pattern
          id={id + "h"}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 6L6 0" stroke={ink} strokeWidth="1.1" />
        </pattern>
        <pattern
          id={id + "fabric"}
          width="3"
          height="3"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 0H3V3"
            stroke="#402613"
            fill="none"
            opacity=".16"
            strokeWidth=".7"
          />
        </pattern>
        <filter id={id + "blur"} x="-35%" y="-100%" width="170%" height="300%">
          <feGaussianBlur stdDeviation="11" />
        </filter>
        {scene && (
          <filter id={id + "grain"}>
            <feTurbulence
              baseFrequency=".57"
              numOctaves="2"
              stitchTiles="stitch"
            />
          </filter>
        )}
      </defs>
      {scene ? (
        <>
          <rect width="1500" height="770" fill={ref("wall")} />
          <path
            d="M575 770L1030 0H1440L967 770M1030 770L1500 20V440L1320 770"
            fill="#ffcc85"
            opacity=".36"
            filter={ref("blur")}
          />
          <g
            fill="#462219"
            opacity=".38"
            filter={ref("blur")}
            transform="translate(1435 170) rotate(-30)"
          >
            {Array.from({ length: 9 }, (_, i) => (
              <path
                key={i}
                d="M0 0Q-198 -210 -380 -130Q-186 -155 0 0"
                transform={"rotate(" + i * 13 + ")"}
              />
            ))}
          </g>
          <path d="M0 639L1500 512V770H0Z" fill={ref("shelf")} />
          <path d="M574 677L1510 580V780H574Z" fill="#5B3223" />
          <path
            d="M566 672L826 577L1500 512V621L650 735Z"
            fill={ref("shelf")}
          />
          <g transform="translate(695 235) rotate(-8) scale(1.9 1.73)">
            {bag(0, true)}
          </g>
          <g transform="translate(849 343) rotate(5) scale(1.36 1.22)">
            {bag(1)}
          </g>
          <g transform="translate(595 407) rotate(-12) scale(1.23 1.32)">
            {bag(2)}
          </g>
          <rect
            width="1500"
            height="770"
            filter={ref("grain")}
            opacity=".115"
            style={{ mixBlendMode: "soft-light" }}
          />
        </>
      ) : (
        <>
          {tech && (
            <g fill="none" stroke={ink} strokeWidth="1.5">
              <path strokeDasharray="4 6" d="M-5 151H405M200 0V325" />
              <path d="M15 15h25M15 15v25M385 290h-25m25 0v-25M15 290h25m-25 0v-25M385 15h-25m25 0v25" />
            </g>
          )}
          <g
            transform={
              view === 1
                ? "translate(-180 -60) scale(1.95)"
                : view === 2
                  ? "translate(42 56) rotate(-16 190 140) scale(.8)"
                  : fun
                    ? "rotate(-7 200 160)"
                    : "rotate(-4 200 160)"
            }
          >
            {object()}
          </g>
          {fun && (
            <g fill="#ffcf38" stroke="#302046" strokeWidth="4">
              <path d="M64 11Q68 39 89 42Q66 47 64 73Q61 48 37 42Q58 39 64 11ZM362 212Q365 242 386 244Q362 250 362 274Q357 249 338 244Q358 239 362 212Z" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}
