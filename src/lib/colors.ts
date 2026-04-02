/**
 * Hues & Cues style color grid - 30 columns x 16 rows = 480 colors
 *
 * The grid is designed to mimic the real Hues & Cues game board:
 * - Columns (0-29) sweep through hues (0°-348° in 12° increments)
 * - Rows (0-15) vary saturation and lightness to create rich color variety
 *
 * Row layout (designed to match the real board's appearance):
 *   Rows 0-1:   Very light / pastel (high lightness, medium saturation)
 *   Rows 2-3:   Light (high lightness, higher saturation)
 *   Rows 4-5:   Medium-light / vivid light
 *   Rows 6-7:   Pure vivid / fully saturated at medium lightness
 *   Rows 8-9:   Rich / slightly darker vivid
 *   Rows 10-11:  Medium-dark / muted
 *   Rows 12-13:  Dark / deep
 *   Rows 14-15:  Very dark / near-black tones
 */

// --- HSL to Hex conversion ---
function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(100, s));
  l = Math.max(0, Math.min(100, l));

  const sNorm = s / 100;
  const lNorm = l / 100;

  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;

  let r = 0, g = 0, b = 0;

  if (h < 60)       { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else              { r = c; g = 0; b = x; }

  const toHex = (val: number) => {
    const hex = Math.round((val + m) * 255).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// --- Grid dimensions ---
export const GRID_COLS = 30;
export const GRID_ROWS = 16;

/**
 * Row definitions: each row has a specific saturation and lightness.
 * This creates the characteristic Hues & Cues gradient from
 * light pastels at top to deep darks at bottom.
 *
 * Format: [saturation%, lightness%]
 */
const ROW_PARAMS: [number, number][] = [
  // Top rows: very light pastels
  [40, 92],   // Row 0:  very pale / almost white tints
  [50, 85],   // Row 1:  light pastels
  [60, 78],   // Row 2:  pastels
  [70, 72],   // Row 3:  light colors
  // Upper-middle: vivid lights
  [80, 65],   // Row 4:  medium-light vivid
  [90, 58],   // Row 5:  light-medium vivid
  // Middle: pure vivid colors (the "hero" row of the board)
  [100, 50],  // Row 6:  fully saturated, pure hues
  [95, 45],   // Row 7:  vivid, slightly deeper
  // Lower-middle: rich darker colors
  [85, 40],   // Row 8:  rich medium
  [75, 35],   // Row 9:  medium-dark
  // Dark muted
  [65, 30],   // Row 10: muted dark
  [55, 26],   // Row 11: darker muted
  // Deep darks
  [50, 22],   // Row 12: deep
  [45, 18],   // Row 13: very deep
  // Near-black
  [40, 14],   // Row 14: near-black with color
  [35, 10],   // Row 15: darkest tones
];

/**
 * Generate the 30x16 color grid.
 * Each column steps through hue (0° to 348° in 12° steps).
 * Each row uses a fixed saturation/lightness combination.
 */
function generateGrid(): string[][] {
  const grid: string[][] = [];

  for (let row = 0; row < GRID_ROWS; row++) {
    const [saturation, lightness] = ROW_PARAMS[row];
    const rowColors: string[] = [];

    for (let col = 0; col < GRID_COLS; col++) {
      const hue = col * 12; // 0, 12, 24, ... 348
      rowColors.push(hslToHex(hue, saturation, lightness));
    }

    grid.push(rowColors);
  }

  return grid;
}

/**
 * COLORS - 2D array of hex color strings [row][col]
 * 16 rows x 30 columns = 480 unique colors
 */
export const COLORS: string[][] = generateGrid();

/**
 * COLOR_NAMES - Set of banned color name words for clue-giving.
 * Players cannot use these words (or their variations) as clues.
 * Includes common color names, their plurals, and adjective forms.
 */
export const COLOR_NAMES: Set<string> = new Set([
  // Primary & secondary colors
  'red', 'reds', 'reddish',
  'blue', 'blues', 'bluish',
  'green', 'greens', 'greenish',
  'yellow', 'yellows', 'yellowish',
  'orange', 'oranges', 'orangish',
  'purple', 'purples', 'purplish',
  'pink', 'pinks', 'pinkish',
  'brown', 'browns', 'brownish',
  'black', 'blacks', 'blackish',
  'white', 'whites', 'whitish',
  'gray', 'grays', 'grayish',
  'grey', 'greys', 'greyish',

  // Tertiary / extended basics
  'cyan', 'magenta', 'teal',
  'navy', 'maroon', 'olive',
  'lime', 'aqua',

  // Named colors - warm
  'coral', 'salmon',
  'crimson', 'scarlet',
  'vermillion', 'vermilion',
  'rust', 'rusty',
  'amber',
  'gold', 'golden',
  'bronze',
  'copper',
  'peach', 'peachy',
  'apricot',
  'rouge',
  'tangerine',
  'sienna',
  'umber',
  'ochre', 'ocher',
  'mahogany',
  'burgundy',
  'maroon',
  'ruby',
  'garnet',
  'cherry',
  'cranberry',
  'raspberry',
  'strawberry',
  'tomato',
  'paprika',
  'cinnamon',
  'ginger',
  'caramel',
  'butterscotch',
  'honey',
  'mustard',
  'saffron',
  'marigold',
  'sunflower',
  'dandelion',
  'lemon',
  'canary',
  'banana',
  'flax',
  'wheat',
  'sand', 'sandy',
  'tan',
  'buff',
  'khaki',
  'beige',
  'cream', 'creamy',
  'ivory',
  'eggshell',
  'vanilla',
  'champagne',
  'parchment',
  'bisque',
  'ecru',
  'taupe',
  'fawn',
  'camel',

  // Named colors - cool
  'azure',
  'cobalt',
  'cerulean',
  'sapphire',
  'indigo',
  'periwinkle',
  'cornflower',
  'denim',
  'steel',
  'slate',
  'powder',

  // Named colors - green family
  'emerald',
  'jade',
  'sage',
  'mint', 'minty',
  'chartreuse',
  'olive',
  'forest',
  'hunter',
  'kelly',
  'shamrock',
  'clover',
  'moss',
  'fern',
  'pine',
  'juniper',
  'basil',
  'pistachio',
  'avocado',
  'pear',
  'celery',
  'seafoam',
  'spruce',

  // Named colors - purple/pink family
  'violet', 'violets',
  'lavender',
  'lilac',
  'plum',
  'mauve',
  'fuchsia',
  'orchid',
  'amethyst',
  'grape',
  'eggplant',
  'mulberry',
  'boysenberry',
  'wine',
  'sangria',
  'berry',
  'magenta',
  'hot pink', 'hotpink',
  'bubblegum',
  'flamingo',
  'blush',
  'rose', 'rosy',
  'dusty rose',

  // Named colors - blue-green family
  'turquoise',
  'aquamarine',
  'tiffany',

  // Metals & minerals
  'silver', 'silvery',
  'platinum',
  'pewter',
  'charcoal',
  'graphite',
  'obsidian',
  'onyx',
  'jet',
  'topaz',
  'opal',

  // Other
  'alabaster',
  'ebony',
  'sepia',

  // Color-adjacent descriptors that name colors
  'scarlet',
  'vermillion',
  'carmine',
  'cerise',

  // Common color modifiers that ARE color names
  'pastel',
  'neon',
  'fluorescent',

  // The word "color" / "colour" itself
  'color', 'colour',
  'hue', 'hues',
  'shade', 'shades',
  'tint', 'tints',
  'tone', 'tones',
  'pigment',
  'dye',
  'paint',
  'chromatic',
  'chroma',
  'saturation',
  'saturated',
  'desaturated',
  'monochrome',
  'polychrome',

  // Rainbow
  'rainbow',
  'spectrum',
  'prism',
  'prismatic',

  // Hex / RGB references
  'hex',
  'rgb',
  'hsl',
  'cmyk',
]);

/**
 * Get the hex color at a specific grid position.
 * Returns null if coordinates are out of bounds.
 */
export function getColorAt(row: number, col: number): string | null {
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) {
    return null;
  }
  return COLORS[row][col];
}

/**
 * Get a random target color from the grid.
 * Returns the row, column, and hex color string.
 */
export function getRandomTarget(): { row: number; col: number; color: string } {
  const row = Math.floor(Math.random() * GRID_ROWS);
  const col = Math.floor(Math.random() * GRID_COLS);
  return {
    row,
    col,
    color: COLORS[row][col],
  };
}

/**
 * Calculate Manhattan distance between two grid positions.
 * Used for scoring in the game.
 */
export function gridDistance(
  r1: number, c1: number,
  r2: number, c2: number
): number {
  return Math.abs(r1 - r2) + Math.abs(c1 - c2);
}

/**
 * Check if a grid position is within a given radius of a target.
 * The game uses rectangular zones, not circular.
 */
export function isWithinZone(
  targetRow: number, targetCol: number,
  guessRow: number, guessCol: number,
  radius: number
): boolean {
  return (
    Math.abs(targetRow - guessRow) <= radius &&
    Math.abs(targetCol - guessCol) <= radius
  );
}

/**
 * Check if a clue word is banned (is a color name).
 * Case-insensitive check.
 */
export function isBannedWord(word: string): boolean {
  return COLOR_NAMES.has(word.toLowerCase().trim());
}

/**
 * Check if any word in a clue phrase is banned.
 * Splits on spaces and checks each word.
 */
export function containsBannedWord(clue: string): boolean {
  const words = clue.toLowerCase().trim().split(/\s+/);
  return words.some(word => COLOR_NAMES.has(word));
}
