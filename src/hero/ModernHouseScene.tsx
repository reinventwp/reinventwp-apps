// Copied from reinventwp-next src/content/HomePage/sections/hero/ModernHouseScene.tsx (the homepage story); keep the two in step.
import SceneSvg, { PLOT, SITE_NAME } from './SceneSvg'

/** Slat positions across the timber upper floor. */
const slats = Array.from({ length: 19 }, (_, index) => 552 + index * 12)

/**
 * The same plot, rebuilt: a clean modern house on a clear day. Drawn with one light, the sun high on the right:
 * faces towards it are bright, glass carries the sky, and everything leaves a soft shadow on the lawn.
 */
export default function ModernHouseScene() {
  return (
    <SceneSvg>
      <defs>
        <linearGradient id="hh-mod-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#EEF7FF" />
          <stop offset="0.55" stopColor="#C6E4FB" />
          <stop offset="1" stopColor="#A4D1F5" />
        </linearGradient>
        <radialGradient id="hh-mod-glow">
          <stop offset="0" stopColor="#FFF4C6" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#FFEFB5" stopOpacity="0.45" />
          <stop offset="1" stopColor="#FFEFB5" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hh-mod-cloud" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DCEBF8" />
        </linearGradient>
        <linearGradient id="hh-mod-lawn" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#9EDB97" />
          <stop offset="1" stopColor="#62B56B" />
        </linearGradient>
        <linearGradient id="hh-mod-path" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#F4F7FA" />
          <stop offset="1" stopColor="#CCD6E0" />
        </linearGradient>
        <radialGradient id="hh-mod-shade">
          <stop offset="0" stopColor="#123B2A" stopOpacity="0.34" />
          <stop offset="1" stopColor="#123B2A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hh-mod-wall" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#D6E0EA" />
          <stop offset="0.6" stopColor="#F7FAFC" />
          <stop offset="1" stopColor="#FFFFFF" />
        </linearGradient>
        <linearGradient id="hh-mod-glass" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#E3F5FF" />
          <stop offset="0.45" stopColor="#9BD3F5" />
          <stop offset="1" stopColor="#4F9FDF" />
        </linearGradient>
        <linearGradient id="hh-mod-timber" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#B9824B" />
          <stop offset="0.6" stopColor="#D2A06A" />
          <stop offset="1" stopColor="#E3B782" />
        </linearGradient>
        <linearGradient id="hh-mod-slab" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#CBD6E1" />
        </linearGradient>
        <linearGradient id="hh-mod-under" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#0E2A40" stopOpacity="0.3" />
          <stop offset="1" stopColor="#0E2A40" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hh-mod-solar" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#3C7ACB" />
          <stop offset="1" stopColor="#14386E" />
        </linearGradient>
        <linearGradient id="hh-mod-door" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#8E5F33" />
          <stop offset="1" stopColor="#BE8850" />
        </linearGradient>
        <radialGradient cx="0.68" cy="0.28" id="hh-mod-leaf" r="0.8">
          <stop offset="0" stopColor="#9BE0A0" />
          <stop offset="0.55" stopColor="#57AE6C" />
          <stop offset="1" stopColor="#2C7A4B" />
        </radialGradient>
        <linearGradient id="hh-mod-trunk" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#6B4326" />
          <stop offset="1" stopColor="#A2703F" />
        </linearGradient>
        <linearGradient id="hh-mod-car" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#6DB6F5" />
          <stop offset="0.5" stopColor="#3F8FDC" />
          <stop offset="1" stopColor="#2566AE" />
        </linearGradient>
      </defs>

      <rect fill="url(#hh-mod-sky)" height="800" width="1200" />

      {/* The sun, high on the right. */}
      <circle className="hh-pulse hh-c" cx="850" cy="440" fill="url(#hh-mod-glow)" r="170" />
      <circle cx="850" cy="440" fill="#FFE391" r="30" />
      <circle cx="850" cy="440" fill="#FFF3C4" r="20" />

      <g className="hh-drift" fill="url(#hh-mod-cloud)">
        <ellipse cx="238" cy="492" rx="78" ry="22" />
        <ellipse cx="200" cy="476" rx="42" ry="24" />
        <ellipse cx="262" cy="468" rx="52" ry="32" />
        <ellipse cx="1010" cy="388" rx="86" ry="24" />
        <ellipse cx="970" cy="372" rx="46" ry="26" />
        <ellipse cx="1040" cy="364" rx="56" ry="34" />
      </g>
      <g fill="url(#hh-mod-cloud)" opacity="0.7">
        <ellipse cx="520" cy="400" rx="52" ry="14" />
        <ellipse cx="500" cy="390" rx="28" ry="15" />
        <ellipse cx="542" cy="386" rx="32" ry="19" />
      </g>

      {/* Land: far hills pale in the haze, then the lawn. */}
      <path d="M0 690 C 140 640 300 662 470 688 S 800 640 1000 676 S 1150 656 1200 664 V800 H0Z" fill="#C9E6D6" />
      <path d="M0 716 C 180 688 360 706 560 714 S 900 690 1200 712 V800 H0Z" fill="#AEDCB4" />
      <path d="M0 742 C 200 734 400 746 600 741 S 1000 735 1200 744 V800 H0Z" fill="url(#hh-mod-lawn)" />
      <g opacity="0.16" stroke="#FFFFFF" strokeWidth="5">
        <path d="M0 756 C 300 748 700 760 1200 752" fill="none" />
        <path d="M0 776 C 300 768 700 782 1200 772" fill="none" />
      </g>

      <g transform={PLOT}>
        {/* Soft shadows on the lawn, thrown away from the sun. */}
        <ellipse cx="596" cy="743" fill="url(#hh-mod-shade)" rx="190" ry="11" />
        <ellipse cx="400" cy="744" fill="url(#hh-mod-shade)" rx="62" ry="7" />
        <ellipse cx="866" cy="748" fill="url(#hh-mod-shade)" rx="66" ry="6" />

        <polygon fill="url(#hh-mod-path)" points="640,740 686,740 760,790 600,790" />

        {/* Tree and shrubs. */}
        <rect fill="url(#hh-mod-trunk)" height="100" width="11" x="412" y="642" />
        <circle cx="390" cy="636" fill="url(#hh-mod-leaf)" r="31" />
        <circle cx="446" cy="634" fill="url(#hh-mod-leaf)" r="31" />
        <circle cx="417" cy="606" fill="url(#hh-mod-leaf)" r="46" />
        <ellipse cx="462" cy="737" fill="url(#hh-mod-leaf)" rx="24" ry="12" />
        <ellipse cx="748" cy="738" fill="url(#hh-mod-leaf)" rx="20" ry="10" />

        {/* Lower floor: white, with a wall of glass that carries the sky. */}
        <rect fill="url(#hh-mod-wall)" height="88" width="236" x="486" y="652" />
        <rect fill="#0E2A40" height="68" opacity="0.2" width="124" x="500" y="666" />
        <rect fill="url(#hh-mod-glass)" height="64" width="120" x="502" y="668" />
        <rect fill="#2E6A9E" height="22" opacity="0.35" rx="3" width="46" x="560" y="710" />
        <path d="M528 732 V700 M520 700 h16 l-4 -12 h-8 Z" fill="#2E6A9E" opacity="0.4" stroke="#2E6A9E" strokeOpacity="0.4" strokeWidth="2" />
        <polygon fill="#FFFFFF" opacity="0.3" points="512,668 536,668 516,732 502,732 502,700" />
        <polygon fill="#FFFFFF" opacity="0.18" points="590,668 600,668 578,732 568,732" />
        <path d="M542 668 V732 M582 668 V732" stroke="#FFFFFF" strokeWidth="3" />

        <rect fill="#0E2A40" height="68" opacity="0.18" width="38" x="644" y="674" />
        <rect fill="url(#hh-mod-door)" height="64" width="34" x="646" y="676" />
        <rect fill="#CDEBFD" height="40" opacity="0.8" rx="1.5" width="5" x="668" y="686" />
        <rect fill="#F4E3CF" height="14" rx="1.5" width="3" x="652" y="702" />
        <text fill="#0E4F7E" fontFamily="Inter, Arial, sans-serif" fontSize="7.4" fontWeight="800" lengthAdjust="spacing" textAnchor="middle" textLength="66" x="672" y="668">
          {SITE_NAME}
        </text>

        {/* Roof terrace on the left. */}
        <rect fill="#BFE3FA" height="20" opacity="0.6" width="56" x="486" y="626" />
        <rect fill="#FFFFFF" height="2" width="58" x="485" y="625" />
        <rect fill="url(#hh-mod-slab)" height="8" width="72" x="476" y="645" />

        {/* Upper floor: a timber box that overhangs on the right, shading the wall below. */}
        <rect fill="url(#hh-mod-under)" height="20" width="182" x="540" y="652" />
        <rect fill="url(#hh-mod-timber)" height="74" width="236" x="540" y="578" />
        {slats.map((x) => (
          <line key={x} opacity="0.55" stroke="#9C6B3A" strokeWidth="1.6" x1={x} x2={x} y1="578" y2="652" />
        ))}
        <rect fill="#0E2A40" height="42" opacity="0.22" width="154" x="558" y="594" />
        <rect fill="url(#hh-mod-glass)" height="38" width="150" x="560" y="596" />
        <polygon fill="#FFFFFF" opacity="0.3" points="574,596 598,596 584,634 560,634" />
        <path d="M610 596 V634 M660 596 V634" stroke="#FFFFFF" strokeWidth="3" />
        <rect fill="url(#hh-mod-under)" height="12" width="236" x="540" y="578" />
        <rect fill="#8E99A6" height="88" width="6" x="764" y="652" />
        <rect fill="#C3CDD8" height="88" width="2" x="768" y="652" />
        <rect fill="url(#hh-mod-slab)" height="9" width="256" x="530" y="570" />

        {/* Solar panels. */}
        <polygon fill="url(#hh-mod-solar)" points="566,570 606,570 612,555 572,555" />
        <polygon fill="url(#hh-mod-solar)" points="622,570 662,570 668,555 628,555" />
        <path d="M586 570 L592 555 M642 570 L648 555 M569 562.5 H609 M625 562.5 H665" stroke="#8FBDF0" strokeWidth="1" />
        <polygon fill="#FFFFFF" opacity="0.35" points="596,556 604,556 600,566 592,566" />

        {/* An electric car, charging. */}
        <rect fill="#8E99A6" height="26" rx="1.5" width="5" x="800" y="716" />
        <circle className="hh-blink" cx="802.5" cy="720" fill="#35D07F" r="2" />
        <path d="M804 728 q10 10 20 2" fill="none" stroke="#22313F" strokeWidth="1.5" />
        <path d="M822 722 q2 -18 22 -20 h30 q16 2 24 16 h10 q8 2 8 12 v6 h-96 v-8 q0 -6 2 -6 Z" fill="url(#hh-mod-car)" />
        <path d="M826 722 h82" opacity="0.5" stroke="#CFE8FF" strokeWidth="1.5" />
        <path d="M846 706 h26 q10 2 16 12 h-44 Z" fill="url(#hh-mod-glass)" />
        <circle cx="840" cy="738" fill="#1B2733" r="9.5" />
        <circle cx="898" cy="738" fill="#1B2733" r="9.5" />
        <circle cx="840" cy="738" fill="#C9D3DD" r="4.5" />
        <circle cx="898" cy="738" fill="#C9D3DD" r="4.5" />
        <circle cx="840" cy="738" fill="#7C8894" r="1.6" />
        <circle cx="898" cy="738" fill="#7C8894" r="1.6" />
      </g>
    </SceneSvg>
  )
}
