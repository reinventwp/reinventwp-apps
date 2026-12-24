// From reinventwp-next src/content/pages/suite/suiteTone.ts (the /suite page); keep the day values in step with it.
// Here the tone follows the light of the hour (../sun): every colour is a CSS variable with a day and a night value.
import type { SxProps, Theme } from '@mui/material'

const day = {
    gold: '#B8862E',
    goldDeep: '#8C6418',
    /** The small line over the title, straight on the silk: gold isn't readable there by day. */
    eyebrow: '#3D2A14',
    goldText: '#9A6A1E',
    brown: '#3D2A14',
    brownSoft: '#6B4A1F',
    paper: '#FFF8EC',
    peach: '#FDEFDC',
    line: 'rgba(184, 134, 46, 0.22)',
    lineStrong: 'rgba(184, 134, 46, 0.55)',
    /** The button and the PRO mark, and the text on them. */
    fill: '#8C6418',
    fillHover: '#6F4E12',
    onFill: '#FFFFFF',
    /** Left-to-right glow for bands and banners. */
    band: 'linear-gradient(90deg, #FFF8EC 0%, #FDEFDC 50%, #FCE3C4 100%)',
    /** The frosted panel on the silk. */
    glass: 'rgba(255, 251, 244, 0.6)',
    glassEdge: 'rgba(255, 255, 255, 0.7)',
    /** Lies on the silk, multiplied: white changes nothing. */
    shade: '#FFFFFF',
}

/** The same gold by lamplight: deep bronze, with cream text. */
const night: typeof day = {
    gold: '#E0B050',
    goldDeep: '#F0C670',
    eyebrow: '#F0C670',
    goldText: '#E0B96A',
    brown: '#FFF1D9',
    brownSoft: '#E8D2AC',
    paper: '#2E2114',
    peach: '#3B2A17',
    line: 'rgba(240, 198, 112, 0.24)',
    lineStrong: 'rgba(240, 198, 112, 0.55)',
    fill: '#E0B050',
    fillHover: '#F0C670',
    onFill: '#2A1B0A',
    band: 'linear-gradient(90deg, #2E2114 0%, #3B2A17 50%, #4A3418 100%)',
    glass: 'rgba(34, 23, 12, 0.55)',
    glassEdge: 'rgba(255, 226, 170, 0.18)',
    shade: '#46341F',
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
const variables = (set: typeof day) => Object.fromEntries(Object.entries(set).map(([name, value]) => [`--rwphub-suite-${kebab(name)}`, value]))

/** Both sets, on the whole page. */
export const suiteVariables = { ':root': variables(day), ':root[data-rwphub-theme="dark"]': variables(night) }

/** The Suite's warm, quiet tone. `cream` and `goldBright` are only for text on the pass, which is dark at every hour. */
const color = {
    ...(Object.fromEntries(Object.keys(day).map((name) => [name, `var(--rwphub-suite-${kebab(name)})`])) as typeof day),
    cream: '#FFF8EC',
    goldBright: '#DBA53A',
}

const gradient = {
    band: color.band,
    /** The Suite pass: deep warm brown. */
    pass: 'linear-gradient(135deg, #3D2A14 0%, #5A3D1B 100%)',
}

const button: SxProps<Theme> = {
    background: color.fill,
    color: color.onFill,
    '&:hover, &:focus, &:active': { background: color.fillHover, color: color.onFill },
}

const suiteTone = {
    button,
    color,
    gradient,
}

export default suiteTone
