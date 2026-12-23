// A small model of a civilisation, using Earth's own timeline as the yardstick.
// Year 0 is when farming begins (about 10,000 BCE). Earth's first satellite flew in 1957, which is year 11,957.
// Time runs at human scale in this chapter, so the star does not age while the civilisation grows.

const CIV_STAGES = [
    { name: 'Farming villages',  from: 0,     rate: 700, fact: 'On Earth, farming began about 12,000 years before the first satellite. A food surplus let some people stop farming and do other work.' },
    { name: 'Cities and writing', from: 6500,  rate: 500, fact: 'Earth\u2019s first cities and writing appeared about 6,500 years after farming began.' },
    { name: 'Industry',          from: 11750, rate: 12,  fact: 'Steam engines arrived about 11,750 years after farming began. From here, change comes much faster.' },
    { name: 'Electricity',       from: 11900, rate: 12,  fact: 'Power grids, radio and rockets all appeared within about a century.' },
    { name: 'Space age',         from: 11957, rate: 0,   fact: 'Sputnik 1 (4 October 1957) was a sphere 58 cm wide. It circled Earth about every 96 minutes at roughly 7.8 km/s.' },
];
const SPACE_YEAR = 11957;

// Fire is how people smelt metal, so a civilisation needs oxygen in a band where fire works but is not a constant disaster.
// Farming also needs a climate where crops grow. These limits are a simplified model.
const CIV_OXYGEN = [0.15, 0.35], CIV_TEMP = [273, 313];     // atmospheres of oxygen, kelvin

function civStage(years) {
    let s = 0;
    CIV_STAGES.forEach((st, i) => { if (years >= st.from) s = i; });
    return s;
}

// What is holding the civilisation back right now, or an empty string if nothing
function civProblem(p) {
    const o = oxygenPressure(p);
    if (p.temp < CIV_TEMP[0]) return 'Too cold for crops. Farming has stalled.';
    if (p.temp > CIV_TEMP[1]) return 'Too hot for crops. Farming has stalled.';
    if (o < CIV_OXYGEN[0]) return 'Too little oxygen for fire. Without it there is no metal, so progress has stalled.';
    if (o > CIV_OXYGEN[1]) return 'Fires burn out of control. Cities cannot be built, so progress has stalled.';
    return '';
}

// Years of civilisation that pass in `dt` real seconds at the given time speed
function civAdvance(years, dt, speed) {
    return Math.min(SPACE_YEAR, years + CIV_STAGES[civStage(years)].rate * dt * speed);
}

if (typeof module !== 'undefined') module.exports = { CIV_STAGES, SPACE_YEAR, civStage, civProblem, civAdvance };
