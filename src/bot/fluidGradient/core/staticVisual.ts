import type { FluidGradientColorPack } from "../palette";

type HslColor = readonly [hue: number, saturation: number, lightness: number];

interface PaletteFamily {
  background: HslColor;
  colors: readonly [HslColor, HslColor, HslColor, HslColor];
  hueVariance: number;
}

const paletteFamilies: readonly PaletteFamily[] = [
  { background: [258, 70, 85], colors: [[331, 92, 69], [272, 86, 61], [222, 91, 64], [25, 94, 74]], hueVariance: 9 },
  { background: [18, 92, 74], colors: [[8, 95, 58], [28, 96, 62], [350, 82, 42], [48, 95, 72]], hueVariance: 7 },
  { background: [183, 68, 77], colors: [[174, 81, 50], [197, 90, 57], [230, 82, 60], [145, 72, 66]], hueVariance: 10 },
  { background: [103, 70, 78], colors: [[80, 88, 60], [135, 72, 52], [164, 82, 55], [45, 93, 69]], hueVariance: 9 },
  { background: [286, 68, 80], colors: [[285, 82, 60], [324, 89, 65], [252, 82, 61], [198, 83, 69]], hueVariance: 10 },
  { background: [14, 85, 79], colors: [[5, 91, 66], [345, 88, 63], [171, 70, 56], [195, 85, 66]], hueVariance: 8 },
  { background: [218, 28, 58], colors: [[218, 35, 35], [12, 76, 66], [238, 36, 48], [192, 44, 61]], hueVariance: 6 },
  { background: [43, 45, 92], colors: [[28, 61, 83], [152, 34, 78], [205, 47, 83], [326, 43, 86]], hueVariance: 7 },
  { background: [338, 86, 79], colors: [[336, 92, 64], [50, 94, 63], [153, 78, 58], [209, 91, 65]], hueVariance: 9 },
  { background: [250, 32, 44], colors: [[246, 42, 30], [292, 60, 44], [345, 72, 58], [197, 76, 58]], hueVariance: 7 },
  { background: [196, 68, 85], colors: [[190, 82, 61], [215, 89, 68], [263, 76, 70], [158, 62, 69]], hueVariance: 8 },
  { background: [24, 55, 69], colors: [[18, 71, 50], [35, 75, 59], [105, 41, 48], [185, 44, 52]], hueVariance: 6 },
  { background: [48, 84, 79], colors: [[47, 94, 60], [25, 91, 59], [274, 72, 55], [315, 79, 66]], hueVariance: 8 },
  { background: [15, 17, 76], colors: [[220, 14, 28], [7, 55, 61], [24, 24, 74], [196, 28, 55]], hueVariance: 5 },
];

const clamp = (value: number, minimum: number, maximum: number) =>
  Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : minimum;

/** Creates a stable positive numeric hash for a string. */
const hashString = (value: string) => {
  let hash = 17;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 131 + value.charCodeAt(index)) % 4294967291;
  }

  return hash;
};

/** Produces a stable zero-to-one value for an independent palette channel. */
const seededUnit = (hash: number, channel: number) => {
  const prime = 1000003;
  const multiplier = channel * 9301 + 49297;

  return ((hash * multiplier + channel * 233280) % prime) / prime;
};

/** Applies subtle seeded variation without changing a palette family's identity. */
const createHsl = (
  color: HslColor,
  hash: number,
  channel: number,
  hueShift: number,
) => {
  const [hue, saturation, lightness] = color;
  const localHueShift = (seededUnit(hash, channel) - 0.5) * 4;
  const saturationShift = (seededUnit(hash, channel + 19) - 0.5) * 8;
  const lightnessShift = (seededUnit(hash, channel + 37) - 0.5) * 8;
  const resolvedHue = (hue + hueShift + localHueShift + 360) % 360;

  return `hsl(${resolvedHue.toFixed(1)} ${clamp(saturation + saturationShift, 18, 98).toFixed(1)}% ${clamp(lightness + lightnessShift, 24, 94).toFixed(1)}%)`;
};

/** Converts a string into a deterministic palette selected from varied color families. */
export const createOrbIconPalette = (
  shapeReference: string,
): FluidGradientColorPack => {
  const source = shapeReference.trim().toLowerCase() || "voice";
  const hash = hashString(source);
  const familyIndex = Math.floor(hash / 97) % paletteFamilies.length;
  const family = paletteFamilies[familyIndex];
  const hueShift =
    (seededUnit(hash, 3) - 0.5) * family.hueVariance * 2;

  return {
    background: createHsl(family.background, hash, 5, hueShift),
    colors: [
      createHsl(family.colors[0], hash, 7, hueShift),
      createHsl(family.colors[1], hash, 11, hueShift),
      createHsl(family.colors[2], hash, 13, hueShift),
      createHsl(family.colors[3], hash, 17, hueShift),
    ],
    surface: "#ffffff",
  };
};

/** Creates stable cloud positions so references vary in color and composition. */
const createCloudLayout = (shapeReference: string) => {
  const hash = hashString(shapeReference.trim().toLowerCase() || "voice");
  const unit = (divisor: number) =>
    (Math.floor(hash / divisor) % 100) / 100;

  return {
    firstX: 12 + unit(7) * 24,
    firstY: 14 + unit(17) * 24,
    secondX: 68 + unit(31) * 20,
    secondY: 12 + unit(47) * 28,
    thirdX: 62 + unit(67) * 24,
    thirdY: 66 + unit(89) * 20,
  };
};

/** Creates the shared static CSS cloud background used by OrbIcon and StaticBox. */
export const createStaticGradientBackground = (
  shapeReference: string,
  colorPack: FluidGradientColorPack,
) => {
  const layout = createCloudLayout(shapeReference);
  const [first, second, third, fourth] = colorPack.colors;

  return `
    radial-gradient(circle at ${layout.firstX}% ${layout.firstY}%, ${first} 0%, ${first} 18%, transparent 58%),
    radial-gradient(circle at ${layout.secondX}% ${layout.secondY}%, ${second} 0%, ${second} 20%, transparent 60%),
    radial-gradient(circle at ${layout.thirdX}% ${layout.thirdY}%, ${third} 0%, ${third} 22%, transparent 62%),
    linear-gradient(145deg, ${fourth} 4%, ${second} 48%, ${first} 96%)
  `;
};
