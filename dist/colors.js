/** Colour name -> Bambu PLA Basic sRGB hex. Red/Yellow/Blue are matched to printed plates; the rest are
 *  Bambu's published PLA Basic colours (Light Purple and Gray are approximate). */
export const PLA_BASIC = {
    red: '#C12E1F',
    yellow: '#F4EE2A',
    blue: '#0086D6',
    'light blue': '#5CC4EE',
    'dark blue': '#0A2989',
    green: '#00AE42',
    'light green': '#A5DB8C',
    orange: '#FF6A13',
    pink: '#F55A74',
    purple: '#5E43B7',
    'light purple': '#A18CD4',
    gray: '#9D9FA1',
    white: '#FFFFFF',
    black: '#1A1A1A',
    brown: '#7D6556',
    'light brown': '#C6A57F',
    gold: '#E4BD68',
    silver: '#A6A9AA'
};
/** "Light Purple" or "#a18cd4" -> "#A18CD4". Throws on an unknown name so a typo never renders silently. */
export function resolveColor(c) {
    const s = c.trim();
    if (/^#[0-9a-f]{6}$/i.test(s))
        return s.toUpperCase();
    const hex = PLA_BASIC[s.toLowerCase()];
    if (!hex)
        throw new Error(`unknown colour "${c}" (know: ${Object.keys(PLA_BASIC).join(', ')})`);
    return hex;
}
